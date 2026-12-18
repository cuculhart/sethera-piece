// .chspf（cuculhart-sethera-piece-format）— Piece のネイティブ保存形式。
// idea/garakuta/extension.md のレジストリに従い、Veche の .chsvf と同じ
// 封筒構造 {format, version, app, doc} に kimetron Doc をそのまま入れる。
// paper/viewport は封筒レベルの Piece 固有フィールドで、
// 他実装（Veche 等）は読み飛ばしてよい。

import type { Doc } from '@kimetron/core'
import { unitToPx } from '@kimetron/core'
import { ChsvfError } from './chsvf'
import { DEFAULT_PAPER, type PaperCfg } from './paper'
import { emptyDoc, pageOf } from './docio'

export const CHSPF_FORMAT = 'cuculhart-sethera-piece'
export const CHSPF_VERSION = '1.0.0'

export const isChspf = (parsed: unknown): boolean =>
	!!parsed &&
	typeof parsed === 'object' &&
	(parsed as { format?: unknown }).format === CHSPF_FORMAT

export interface DocViewport {
	x: number
	y: number
	zoom: number
}

/** Piece 文書 → .chspf 封筒。doc.page は paper から再構成して正を取る */
export function docToChspf(
	doc: Doc,
	paper: PaperCfg,
	viewport: DocViewport
) {
	return {
		format: CHSPF_FORMAT,
		version: CHSPF_VERSION,
		app: 'piece' as const,
		doc: { ...doc, page: pageOf(paper) },
		paper,
		viewport,
	}
}

export interface ChspfResult {
	doc: Doc
	/** 封筒に paper が無い外部生成ファイルでは undefined */
	paper?: PaperCfg
	viewport?: DocViewport
}

/** .chspf JSON → Doc。封筒・バージョン(major 1)・doc形を検証する。
    Veche 向け変換（chsvfToDoc）とは違い中身は Piece ネイティブなので
    kind 変換はせず、世界単位の px 換算と doc 形の整備だけ行う */
export function chspfToDoc(parsed: unknown): ChspfResult {
	if (!isChspf(parsed)) throw new ChsvfError('format')
	const f = parsed as {
		version?: unknown
		doc?: Doc
		paper?: PaperCfg
		viewport?: DocViewport
	}
	const major = String(f.version ?? '').split('.')[0]
	if (major !== '1') throw new ChsvfError('version', String(f.version))
	const src = f.doc
	if (!src || !Array.isArray(src.objects) || !Array.isArray(src.edges))
		throw new ChsvfError('doc')
	const k = unitToPx(src.units ?? 'px')
	const scale = <T extends { x: number; y: number; w: number; h: number }>(
		o: T
	): T => (k === 1 ? o : { ...o, x: o.x * k, y: o.y * k, w: o.w * k, h: o.h * k })
	const objects = src.objects.map(scale)
	const ids = new Set(objects.map((o) => o.id))
	const doc: Doc = {
		...emptyDoc(),
		...src,
		units: 'px',
		grid: {
			...emptyDoc().grid,
			...src.grid,
			size: (src.grid?.size ?? 12) * k,
			// Piece のスナップは UI 既定 OFF に合わせる
			snap: false,
		},
		objects,
		edges: src.edges.filter(
			(e) => ids.has(e.from.obj) && ids.has(e.to.obj)
		),
		page: src.page ? scale(src.page) : undefined,
	}
	return {
		doc,
		paper:
			f.paper && typeof f.paper === 'object'
				? { ...DEFAULT_PAPER, ...f.paper }
				: undefined,
		viewport:
			f.viewport && typeof f.viewport.zoom === 'number'
				? f.viewport
				: undefined,
	}
}
