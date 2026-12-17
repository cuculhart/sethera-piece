// .chsvf（Sethera Veche エクスポート形式）→ Piece の kimetron Doc 変換。
// 封筒 {format:"cuculhart-sethera-veche", version:"1.x", app:"veche", doc}
// の検証と、Veche ネイティブ図形 kind（rect/ellipse/line/curve）→
// stroke/spline への kind 変換を行う（piece/zone/calc は共通基盤なのでそのまま）。

import type { Doc, WorldObject, WorldObjectStyle } from '@kimetron/core'
import { unitToPx } from '@kimetron/core'
import { LINE_COLORS, PIECE_COLORS } from '../colors'
import type { CurveData, LineCap, LineData, LineWeight } from '../types'
import { OUT_PORT, defaultLayer, emptyDoc } from './docio'

export const CHSVF_FORMAT = 'cuculhart-sethera-veche'

export class ChsvfError extends Error {
	constructor(
		readonly code: 'format' | 'version' | 'doc',
		readonly detail?: string
	) {
		super(`chsvf:${code}${detail ? `:${detail}` : ''}`)
	}
}

/** JSON パース結果が .chsvf 封筒かどうか */
export const isChsvf = (parsed: unknown): boolean =>
	!!parsed &&
	typeof parsed === 'object' &&
	(parsed as { format?: unknown }).format === CHSVF_FORMAT

type Fxy = { fx: number; fy: number }

/** shape.points の正規化頂点。Veche は bbox 正規化の {fx,fy} で持つが、
    world 座標 {x,y} のファイルも読めるようフォールバックする */
const shapePts = (o: WorldObject): Fxy[] =>
	(o.shape?.points ?? []).map((p) => {
		const q = p as Partial<Fxy> & { x?: number; y?: number }
		return typeof q.fx === 'number' && typeof q.fy === 'number'
			? { fx: q.fx, fy: q.fy }
			: {
					fx: o.w > 0 ? ((q.x ?? 0) - o.x) / o.w : 0,
					fy: o.h > 0 ? ((q.y ?? 0) - o.y) / o.h : 0,
				}
	})

const capOf = (v: unknown): LineCap | undefined =>
	v === 'arrow' || v === 'dot' ? v : undefined

const weightOf = (s?: WorldObjectStyle): LineWeight =>
	s?.double
		? 'double'
		: s?.dash
			? 'dash'
			: (s?.width ?? 1.5) >= 5
				? 'xbold'
				: (s?.width ?? 1.5) >= 2.5
					? 'bold'
					: 'thin'

// spline の w は 'double' 非対応（CurveData が二重線を持たない）
const curveWeightOf = (s?: WorldObjectStyle): CurveData['w'] => {
	const w = weightOf(s)
	return w === 'double' ? 'bold' : w
}

/** Veche の style.stroke（CSS 色）→ LineData.color。パレット色ならキー名、
    なければ CSS 色リテラルのまま（描画側が literalColor 経由で受理する） */
const lineColorOf = (s?: WorldObjectStyle): string | undefined => {
	const c = s?.stroke
	if (!c) return undefined
	return Object.entries(LINE_COLORS).find(([, v]) => v === c)?.[0] ?? c
}

/** Veche の style.fill（CSS 色）→ LineData.fill。lineColorOf と同じ規則 */
const fillColorOf = (s?: WorldObjectStyle): string | undefined => {
	const f = s?.fill
	if (!f) return undefined
	return (
		Object.entries(PIECE_COLORS).find(([, v]) => v.fill === f)?.[0] ?? f
	)
}

/** Veche 権限系フィールドを data から剥がす。エクスポート側で剥離済みだが
    改変ファイルの権限持ち込みを防ぐため import 側でも必ず行う */
const stripOwner = (o: WorldObject): Record<string, unknown> => {
	const d = { ...((o.data as Record<string, unknown> | undefined) ?? {}) }
	delete d.owner
	delete d.ownerName
	delete d.locked
	return d
}

/** ports 未設定時のフォールバック。calc の a/b は doc.origin に合わせる */
const portsFor = (kind: string, origin: Doc['origin']) =>
	kind === 'piece' || kind === 'zone'
		? [{ ...OUT_PORT }]
		: kind === 'calc'
			? [
					{ id: 'a', fx: 0, fy: origin === 'bottom-left' ? 0.7 : 0.3 },
					{ id: 'b', fx: 0, fy: origin === 'bottom-left' ? 0.28 : 0.72 },
					{ ...OUT_PORT },
				]
			: undefined

const EPS = 0.01
const eq = (a: number, b: number) => Math.abs(a - b) < EPS

/** Veche の2点直線（line）→ stroke。対角・水平・垂直に落ちるものだけ
    stroke にし、任意角度は spline に逃がして幾何を保全する。
    端点装飾は向きが逆転する場合に capStart/capEnd を入れ替える。
    src は換算前の元オブジェクト（shape.points の読み出し用） */
const convLine = (
	o: WorldObject,
	src: WorldObject,
	d: LineData
): WorldObject => {
	const pts = shapePts(src)
	const [p0, p1] =
		pts.length === 2 ? pts : [{ fx: 0, fy: 0 }, { fx: 1, fy: 1 }]
	const capS = capOf(src.style?.capStart)
	const capE = capOf(src.style?.capEnd)
	const toStroke = (diag: LineData['diag'], swapCaps = false): WorldObject => ({
		...o,
		kind: 'stroke',
		shape: undefined,
		style: undefined,
		ports: undefined,
		data: {
			...d,
			diag,
			capStart: swapCaps ? capE : capS,
			capEnd: swapCaps ? capS : capE,
		},
	})
	const toSpline = (): WorldObject => ({
		...o,
		kind: 'spline',
		shape: undefined,
		style: undefined,
		ports: undefined,
		data: {
			...d,
			w: d.w === 'double' ? 'bold' : d.w,
			pts: [p0, p1],
			capStart: capS,
			capEnd: capE,
		},
	})
	if (eq(p0.fx, 0) && eq(p0.fy, 0) && eq(p1.fx, 1) && eq(p1.fy, 1))
		return toStroke('down')
	if (eq(p0.fx, 1) && eq(p0.fy, 1) && eq(p1.fx, 0) && eq(p1.fy, 0))
		return toStroke('down', true)
	if (eq(p0.fx, 0) && eq(p0.fy, 1) && eq(p1.fx, 1) && eq(p1.fy, 0))
		return toStroke('up')
	if (eq(p0.fx, 1) && eq(p0.fy, 0) && eq(p1.fx, 0) && eq(p1.fy, 1))
		return toStroke('up', true)
	if (eq(p0.fy, p1.fy)) return toStroke(undefined, p0.fx > p1.fx)
	if (eq(p0.fx, p1.fx)) return toStroke(undefined, p0.fy > p1.fy)
	return toSpline()
}

/** Veche オブジェクト → Piece オブジェクト。null = 読み飛ばし */
function convertObject(
	o: WorldObject,
	k: number,
	origin: Doc['origin']
): WorldObject | null {
	// 下図（underlay）の実体は Veche サーバー上の画像参照なので移せない
	if (o.kind === 'underlay') return null
	const d = stripOwner(o)
	// Piece は o.group と data.groupId を両持ちする慣例に合わせる
	if (o.group && d.groupId === undefined) d.groupId = o.group
	const base: WorldObject = {
		...o,
		locked: false,
		x: o.x * k,
		y: o.y * k,
		w: o.w * k,
		h: o.h * k,
		layer: o.layer ?? defaultLayer(o.kind),
		ports: o.ports ?? portsFor(o.kind, origin),
		data: d,
	}
	// stroke/spline は極小 bbox だと描画が消えるので最低サイズを確保
	const cbase = { ...base, w: Math.max(base.w, 2), h: Math.max(base.h, 2) }
	switch (o.kind) {
		case 'rect':
		case 'ellipse': {
			const data: LineData = {
				...d,
				w: weightOf(o.style),
				color: lineColorOf(o.style),
				fill: fillColorOf(o.style),
			}
			if (o.kind === 'rect') data.rect = true
			else data.ellipse = true
			return {
				...cbase,
				kind: 'stroke',
				shape: undefined,
				style: undefined,
				ports: undefined,
				data,
			}
		}
		case 'line':
			return convLine(cbase, o, {
				...d,
				w: weightOf(o.style),
				color: lineColorOf(o.style),
			})
		case 'curve':
			return {
				...cbase,
				kind: 'spline',
				shape: undefined,
				style: undefined,
				ports: undefined,
				data: {
					...d,
					pts: shapePts(o),
					w: curveWeightOf(o.style),
					color: lineColorOf(o.style),
					capStart: capOf(o.style?.capStart),
					capEnd: capOf(o.style?.capEnd),
				} satisfies CurveData,
			}
		default:
			return base
	}
}

export interface ChsvfResult {
	doc: Doc
	/** Piece に対応しないため読み飛ばしたオブジェクト数（underlay 等） */
	dropped: number
}

/** .chsvf JSON → Piece の Doc。封筒・バージョン(major 1)・doc形を検証し、
    Veche ネイティブ図形を stroke/spline に変換する。
    世界単位（Veche は mm）は px に換算する — Piece のピース生成・用紙・
    スナップ・グリッド表示はすべて px 前提のため（見た目の大きさは不変） */
export function chsvfToDoc(parsed: unknown): ChsvfResult {
	if (!isChsvf(parsed)) throw new ChsvfError('format')
	const f = parsed as { version?: unknown; doc?: Doc }
	const major = String(f.version ?? '').split('.')[0]
	if (major !== '1') throw new ChsvfError('version', String(f.version))
	const src = f.doc
	if (!src || !Array.isArray(src.objects) || !Array.isArray(src.edges))
		throw new ChsvfError('doc')
	const origin = src.origin ?? 'top-left'
	const k = unitToPx(src.units ?? 'px')
	let dropped = 0
	const objects: WorldObject[] = []
	for (const o of src.objects) {
		const c = convertObject(o, k, origin)
		if (c) objects.push(c)
		else dropped++
	}
	const ids = new Set(objects.map((o) => o.id))
	const doc = emptyDoc()
	doc.origin = origin
	doc.grid = {
		...doc.grid,
		...src.grid,
		size: (src.grid?.size ?? 12) * k,
		// Piece のスナップは UI 既定 OFF に合わせる
		snap: false,
	}
	doc.objects = objects
	doc.edges = src.edges.filter(
		(e) => ids.has(e.from.obj) && ids.has(e.to.obj)
	)
	if (src.page)
		doc.page = {
			x: src.page.x * k,
			y: src.page.y * k,
			w: src.page.w * k,
			h: src.page.h * k,
		}
	return { doc, dropped }
}
