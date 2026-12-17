// .chsvf（Sethera Veche エクスポート）→ Piece Doc 変換のテスト。
// 実ファイル例は idea/garakuta/sethera/tmp/*.chsvf を参照。

import { describe, expect, it } from 'vitest'
import type { Doc, WorldObject } from '@kimetron/core'
import { ChsvfError, chsvfToDoc, isChsvf } from './chsvf'
import type { CurveData, LineData } from '../types'

const MM = 96 / 25.4 // unitToPx('mm')

const piece = (over: Partial<WorldObject> = {}): WorldObject => ({
	id: 'p1',
	kind: 'piece',
	x: -30,
	y: -10,
	w: 45,
	h: 20,
	layer: 1,
	ports: [{ id: 'out', fx: 1, fy: 0.5 }],
	data: { kind: 'text', color: 'grey', label: '商品1', value: null },
	...over,
})

const doc = (objects: WorldObject[], over: Partial<Doc> = {}): Doc => ({
	schemaVersion: 2,
	units: 'mm',
	origin: 'top-left',
	grid: { size: 10, snap: true },
	objects,
	edges: [],
	...over,
})

const chsvf = (d: Partial<Doc>, version = '1.0.0') => ({
	format: 'cuculhart-sethera-veche',
	version,
	app: 'veche' as const,
	doc: d,
})

describe('isChsvf', () => {
	it('封筒 format を検出する', () => {
		expect(isChsvf(chsvf(doc([])))).toBe(true)
		expect(isChsvf({ nodes: [] })).toBe(false)
		expect(isChsvf(null)).toBe(false)
		expect(isChsvf('x')).toBe(false)
	})
})

describe('chsvfToDoc: 封筒検証', () => {
	it('非 chsvf は format エラー', () => {
		expect(() => chsvfToDoc({ nodes: [] })).toThrowError(ChsvfError)
		expect(() => chsvfToDoc({ nodes: [] })).toThrowError('chsvf:format')
	})
	it('major 1 以外は version エラー', () => {
		const err = () => chsvfToDoc(chsvf(doc([]), '2.0.0'))
		expect(err).toThrowError(ChsvfError)
		expect(err).toThrowError('chsvf:version')
		expect(() => chsvfToDoc(chsvf(doc([]), '1.2.3'))).not.toThrow()
	})
	it('doc 形が不正なら doc エラー', () => {
		expect(() =>
			chsvfToDoc(chsvf({} as Partial<Doc>))
		).toThrowError('chsvf:doc')
	})
})

describe('chsvfToDoc: 共通部品のパススルー', () => {
	it('piece/zone/calc はそのまま採用し mm → px に換算する', () => {
		const z: WorldObject = {
			id: 'z1',
			kind: 'zone',
			x: -40,
			y: -20,
			w: 120,
			h: 200,
			layer: 0,
			ports: [{ id: 'out', fx: 1, fy: 0.5 }],
			data: { label: '集計', fn: 'sum' },
		}
		const { doc: d, dropped } = chsvfToDoc(chsvf(doc([piece(), z])))
		expect(dropped).toBe(0)
		expect(d.units).toBe('px')
		expect(d.origin).toBe('top-left')
		expect(d.grid.size).toBeCloseTo(10 * MM)
		expect(d.grid.snap).toBe(false)
		const p = d.objects.find((o) => o.id === 'p1')!
		expect(p.kind).toBe('piece')
		expect(p.x).toBeCloseTo(-30 * MM)
		expect(p.w).toBeCloseTo(45 * MM)
		expect(p.ports).toHaveLength(1)
		expect((p.data as { label?: string }).label).toBe('商品1')
		const zn = d.objects.find((o) => o.id === 'z1')!
		expect(zn.kind).toBe('zone')
		expect((zn.data as { fn?: string }).fn).toBe('sum')
	})

	it('ports 欠落の piece/zone/calc はフォールバックを補う', () => {
		const { doc: d } = chsvfToDoc(
			chsvf(
				doc([
					{ ...piece({ id: 'a' }), ports: undefined },
					{ ...piece({ id: 'b', kind: 'calc' }), ports: undefined },
				])
			)
		)
		expect(d.objects.find((o) => o.id === 'a')!.ports).toEqual([
			{ id: 'out', fx: 1, fy: 0.5 },
		])
		const cb = d.objects.find((o) => o.id === 'b')!.ports!
		expect(cb.map((p) => p.id)).toEqual(['a', 'b', 'out'])
	})

	it('bottom-left 原点では calc ポートを反転させる', () => {
		const { doc: d } = chsvfToDoc(
			chsvf(
				doc([{ ...piece({ id: 'b', kind: 'calc' }), ports: undefined }], {
					origin: 'bottom-left',
				})
			)
		)
		const a = d.objects[0].ports!.find((p) => p.id === 'a')!
		expect(a.fy).toBeCloseTo(0.7)
	})

	it('locked / owner / ownerName を剥がす', () => {
		const o = piece()
		o.locked = true
		o.data = { ...(o.data as object), owner: 'u1', ownerName: 'ホスト', locked: true }
		const { doc: d } = chsvfToDoc(chsvf(doc([o])))
		const p = d.objects[0]
		expect(p.locked).toBe(false)
		const dd = p.data as Record<string, unknown>
		expect(dd.owner).toBeUndefined()
		expect(dd.ownerName).toBeUndefined()
		expect(dd.locked).toBeUndefined()
	})
})

describe('chsvfToDoc: 図形 kind 変換', () => {
	it('rect → stroke + rect:true（色はパレット一致→キー、不一致→リテラル）', () => {
		const r: WorldObject = {
			id: 'r1',
			kind: 'rect',
			x: 0,
			y: 0,
			w: 40,
			h: 25,
			layer: 1,
			style: { fill: '#fef3c7', stroke: '#1e40af', width: 1.5 },
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([r])))
		const s = d.objects[0]
		expect(s.kind).toBe('stroke')
		expect(s.w).toBeCloseTo(40 * MM)
		const data = s.data as LineData
		expect(data.rect).toBe(true)
		expect(data.fill).toBe('yellow') // '#fef3c7' = PIECE_COLORS.yellow
		expect(data.color).toBe('#1e40af') // パレット外 → リテラル
		expect(data.w).toBe('thin')
	})

	it('ellipse → stroke + ellipse:true', () => {
		const e: WorldObject = {
			id: 'e1',
			kind: 'ellipse',
			x: 0,
			y: 0,
			w: 30,
			h: 30,
			style: { fill: '#dcfce7', stroke: '#333', width: 3 },
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([e])))
		const data = d.objects[0].data as LineData
		expect(d.objects[0].kind).toBe('stroke')
		expect(data.ellipse).toBe(true)
		expect(data.fill).toBe('#dcfce7')
		expect(data.color).toBe('default') // '#333' = LINE_COLORS.default
		expect(data.w).toBe('bold')
	})

	it('line（対角）→ stroke + diag', () => {
		const mk = (points: { fx: number; fy: number }[]): WorldObject => ({
			id: 'l1',
			kind: 'line',
			x: 0,
			y: 0,
			w: 20,
			h: 10,
			shape: { points },
			style: { stroke: '#475569', width: 1.5, capEnd: 'arrow' },
		})
		const down = chsvfToDoc(
			chsvf(doc([mk([{ fx: 0, fy: 0 }, { fx: 1, fy: 1 }])]))
		).doc.objects[0]
		expect(down.kind).toBe('stroke')
		expect((down.data as LineData).diag).toBe('down')
		expect((down.data as LineData).capEnd).toBe('arrow')

		// 逆方向の対角は diag は同じだが端点装飾が入れ替わる
		const rev = chsvfToDoc(
			chsvf(doc([mk([{ fx: 1, fy: 0 }, { fx: 0, fy: 1 }])]))
		).doc.objects[0]
		expect((rev.data as LineData).diag).toBe('up')
		expect((rev.data as LineData).capStart).toBe('arrow')
		expect((rev.data as LineData).capEnd).toBeUndefined()
	})

	it('line（水平）→ stroke（diag なし）', () => {
		const l: WorldObject = {
			id: 'l1',
			kind: 'line',
			x: 0,
			y: 0,
			w: 20,
			h: 0.001,
			shape: { points: [{ fx: 0, fy: 0.5 }, { fx: 1, fy: 0.5 }] },
			style: { stroke: '#475569' },
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([l])))
		expect(d.objects[0].kind).toBe('stroke')
		expect((d.objects[0].data as LineData).diag).toBeUndefined()
		// 極小 bbox は最低サイズに底上げ
		expect(d.objects[0].h).toBeGreaterThanOrEqual(2)
	})

	it('line（任意角度）→ spline で幾何を保全', () => {
		const l: WorldObject = {
			id: 'l1',
			kind: 'line',
			x: 0,
			y: 0,
			w: 20,
			h: 10,
			shape: { points: [{ fx: 0.2, fy: 0.1 }, { fx: 0.8, fy: 0.9 }] },
			style: { stroke: '#475569' },
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([l])))
		expect(d.objects[0].kind).toBe('spline')
		expect((d.objects[0].data as CurveData).pts).toEqual([
			{ fx: 0.2, fy: 0.1 },
			{ fx: 0.8, fy: 0.9 },
		])
	})

	it('curve → spline（shape.points の {fx,fy} をそのまま data.pts へ）', () => {
		const c: WorldObject = {
			id: 'c1',
			kind: 'curve',
			x: 5,
			y: 6,
			w: 30,
			h: 12,
			layer: 1,
			shape: {
				points: [
					{ fx: 0, fy: 1 },
					{ fx: 0.5, fy: 0 },
					{ fx: 1, fy: 0.8 },
				],
			},
			style: { stroke: '#475569', width: 1.5, capStart: 'dot' },
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([c])))
		const s = d.objects[0]
		expect(s.kind).toBe('spline')
		expect(s.x).toBeCloseTo(5 * MM)
		const data = s.data as CurveData
		expect(data.pts).toHaveLength(3)
		expect(data.capStart).toBe('dot')
		expect(data.color).toBe('#475569')
		expect(data.w).toBe('thin')
	})

	it('world 座標の shape.points（{x,y}）も正規化して読む', () => {
		const c: WorldObject = {
			id: 'c1',
			kind: 'curve',
			x: 10,
			y: 20,
			w: 40,
			h: 20,
			shape: {
				points: [
					{ x: 10, y: 20 } as never,
					{ x: 50, y: 40 } as never,
				],
			},
		}
		const { doc: d } = chsvfToDoc(chsvf(doc([c])))
		expect((d.objects[0].data as CurveData).pts).toEqual([
			{ fx: 0, fy: 0 },
			{ fx: 1, fy: 1 },
		])
	})
})

describe('chsvfToDoc: 読み飛ばし・エッジ', () => {
	it('underlay は読み飛ばし、孤立した edge も落とす', () => {
		const u: WorldObject = {
			id: 'u1',
			kind: 'underlay',
			x: 80,
			y: -20,
			w: 310,
			h: 173,
			layer: -1,
			data: { file: 'a.jpg', fileId: 'abc' },
		}
		const p = piece()
		const { doc: d, dropped } = chsvfToDoc(
			chsvf(
				doc([p, u], {
					edges: [
						{ id: 'e1', from: { obj: 'p1' }, to: { obj: 'u1' } },
						{ id: 'e2', from: { obj: 'p1' }, to: { obj: 'p1' } },
					],
				})
			)
		)
		expect(dropped).toBe(1)
		expect(d.objects.map((o) => o.id)).toEqual(['p1'])
		expect(d.edges.map((e) => e.id)).toEqual(['e2'])
	})

	it('edge の route/style/marker はそのまま維持（smoothstep も通す）', () => {
		const a = piece({ id: 'a' })
		const b = piece({ id: 'b', kind: 'calc' })
		const { doc: d } = chsvfToDoc(
			chsvf(
				doc([a, b], {
					edges: [
						{
							id: 'e1',
							from: { obj: 'a', port: 'out' },
							to: { obj: 'b', port: 'a' },
							route: 'smoothstep',
							markerEnd: 'arrow',
							style: { color: '#a39e93', width: 1.5 },
						},
					],
				})
			)
		)
		expect(d.edges[0].route).toBe('smoothstep')
		expect(d.edges[0].markerEnd).toBe('arrow')
	})
})
