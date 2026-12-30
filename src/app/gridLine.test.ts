// 表を方眼の線に合わせるために、ずらす量
import { describe, expect, it } from 'vitest'
import { lineShift } from './gridLine'

describe('線に合わせる計算', () => {
  /** カレンダーの表は -5〜18px、時間割は小さい見出しの下から8〜31px、右の列は0〜23px */
  const CALENDAR = -5
  it('元の位置がもう線の上なら動かさない。1px 上・下なら1pxだけ', () => {
    expect([lineShift(144, CALENDAR), lineShift(143, CALENDAR), lineShift(145, CALENDAR)]).toEqual([0, 1, -1])
  })
  it('範囲の端: 5px までは戻し、それより多ければ次の線へ下げる', () => {
    expect([lineShift(149, CALENDAR), lineShift(150, CALENDAR)]).toEqual([-5, 18])
  })
  it('どの位置からでも、線に乗り、範囲の中に収まる', () => {
    for (const min of [CALENDAR, 8, 0])
      for (let at = 0; at < 72; at++) {
        const by = lineShift(at, min)
        expect((at + by) % 24).toBe(0)
        expect(by).toBeGreaterThanOrEqual(min)
        expect(by).toBeLessThan(min + 24)
      }
  })
  it('時間割: スマホは画面の上から72px、600px 以上と右の列は96px', () => {
    expect([46 + lineShift(46, 8), 80 + lineShift(80, 8), 84 + lineShift(84, 0)]).toEqual([72, 96, 96])
  })
  it('帯(34px)が出ても線に乗る', () => {
    expect([46, 80].map((top) => top + 34 + lineShift(top + 34, 8))).toEqual([96, 144])
    expect(84 + 34 + lineShift(84 + 34, 0)).toBe(120)
    expect([112, 144].map((top) => top + 34 + lineShift(top + 34, CALENDAR))).toEqual([144, 192])
  })
})
