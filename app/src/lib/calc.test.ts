// formatDisplay / parseValueInput / numFmtOf のテスト（v3.1.0: pct 昇格＋単位＋入力リテラル）

import { describe, expect, it } from 'vitest'
import type { WorldObject } from '@kimetron/core'
import { formatDisplay, numFmtOf, parseValueInput } from './calc'
import type { VObjectData } from '../types'

describe('formatDisplay', () => {
	it('素の数値はそのまま', () => {
		expect(formatDisplay(10, {})).toBe('10')
		expect(formatDisplay(1.5, {})).toBe('1.5')
	})

	it('pct: 実数を×100して % を付ける', () => {
		expect(formatDisplay(0.1, { pct: true })).toBe('10%')
		expect(formatDisplay(0.83, { pct: true })).toBe('83%')
		expect(formatDisplay(-0.1, { pct: true })).toBe('-10%')
	})

	it('unit 後置（既定）', () => {
		expect(formatDisplay(1500, { unit: '円' })).toBe('1500円')
		expect(formatDisplay(3, { unit: '人' })).toBe('3人')
	})

	it('unit 前置', () => {
		expect(formatDisplay(10, { unit: '$', unitPos: 'pre' })).toBe('$10')
		expect(formatDisplay(10, { unit: 'CHF', unitPos: 'pre' })).toBe('CHF10')
	})

	it('pct と unit は独立して併用できる', () => {
		expect(formatDisplay(0.1, { pct: true, unit: '円' })).toBe('10%円')
		expect(formatDisplay(0.1, { pct: true, unit: '$', unitPos: 'pre' })).toBe(
			'$10%'
		)
	})

	it('comma/digits/neg/dispRound と併用', () => {
		expect(formatDisplay(1500, { comma: true, unit: '円' })).toBe('1,500円')
		expect(formatDisplay(0.12345, { digits: 2, pct: true })).toBe('12.35%')
		expect(
			formatDisplay(1.005, { digits: 2, dispRound: 'ceil', unit: '円' })
		).toBe('1.01円')
		expect(formatDisplay(-5, { neg: 'paren', unit: '円' })).toBe('(5)円')
		expect(
			formatDisplay(-10, { neg: 'redminus', unit: '$', unitPos: 'pre' })
		).toBe('$-10')
	})

	it('unit が空文字なら何も付かない', () => {
		expect(formatDisplay(5, { unit: '' })).toBe('5')
	})
})

describe('parseValueInput', () => {
	it('素の数値リテラルは変換しない（pct モードでも）', () => {
		expect(parseValueInput('10')).toBe(10)
		expect(parseValueInput('10', { pct: true })).toBe(10)
		expect(parseValueInput('-3.5')).toBe(-3.5)
		expect(parseValueInput('10', { unit: '円' })).toBe(10)
	})

	it('% 終わりは ×1/100', () => {
		expect(parseValueInput('10%')).toBe(0.1)
		expect(parseValueInput('83%')).toBe(0.83)
		expect(parseValueInput('-5%')).toBe(-0.05)
		expect(parseValueInput('10 %')).toBe(0.1)
		expect(parseValueInput('10%', { unit: '円' })).toBe(0.1)
	})

	it('設定 unit と端が一致すれば剥がす（後置）', () => {
		expect(parseValueInput('1500円', { unit: '円' })).toBe(1500)
		expect(parseValueInput('2.5kg', { unit: 'kg' })).toBe(2.5)
	})

	it('設定 unit と端が一致すれば剥がす（前置）', () => {
		expect(parseValueInput('$10', { unit: '$', unitPos: 'pre' })).toBe(10)
		expect(parseValueInput('CHF10', { unit: 'CHF', unitPos: 'pre' })).toBe(10)
		// 設定側と反対の端に付けても剥がす（liberal）
		expect(parseValueInput('10$', { unit: '$', unitPos: 'pre' })).toBe(10)
		expect(parseValueInput('円1500', { unit: '円' })).toBe(1500)
	})

	it('未設定・中間一致の単位文字列は剥がさない', () => {
		// fmt 未指定 → 剥がさず素のパース（parseFloat 寛容: 先頭の数値部のみ）
		expect(parseValueInput('1500円')).toBe(1500)
		// 中間一致のみ → 剥がさない
		expect(parseValueInput('10円50', { unit: '円' })).toBe(10)
		// 単位だけ → 数値なし
		expect(parseValueInput('円', { unit: '円' })).toBe(null)
	})

	it('解釈不能は null', () => {
		expect(parseValueInput('')).toBe(null)
		expect(parseValueInput('  ')).toBe(null)
		expect(parseValueInput('abc')).toBe(null)
		expect(parseValueInput('abc%')).toBe(null)
		expect(parseValueInput('%')).toBe(null)
	})
})

describe('numFmtOf', () => {
	const piece = (data: Partial<VObjectData>): WorldObject => ({
		id: 'p1',
		kind: 'piece',
		x: 0,
		y: 0,
		w: 45,
		h: 20,
		layer: 1,
		ports: [],
		data: { kind: 'number', color: 'yellow', label: '', value: 0, ...data },
	})

	it('pct/unit/unitPos を NumFmt として取り出す', () => {
		const fmt = numFmtOf(
			piece({ pct: true, unit: '$', unitPos: 'pre', digits: 1 })
		)
		expect(fmt).toEqual({
			digits: 1,
			comma: undefined,
			hideZero: undefined,
			numWeight: undefined,
			neg: undefined,
			dispRound: undefined,
			pct: true,
			unit: '$',
			unitPos: 'pre',
		})
	})
})
