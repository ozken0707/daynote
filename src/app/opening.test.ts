import { describe, expect, it } from 'vitest'
import { curlShapes, isFirstOpenToday, landWait, PUNI_LAND_MS } from './opening'

const at = (s: string) => new Date(s)

describe('表紙を出す日', () => {
  it('はじめて開いた・前の日に出したきりなら出す', () => {
    expect(isFirstOpenToday(null, at('2026-12-19T12:00:00+09:00'))).toBe(true)
    expect(isFirstOpenToday('2026-12-18', at('2026-12-19T12:00:00+09:00'))).toBe(true)
  })
  it('今日もう出していれば出さない', () => {
    expect(isFirstOpenToday('2026-12-19', at('2026-12-19T12:00:00+09:00'))).toBe(false)
    expect(isFirstOpenToday('2026-12-19', at('2026-12-20T03:59:00+09:00'))).toBe(false)
  })
  it('日が変わるのは朝4時(今日画面と同じ数え方)', () => {
    // 夜中の 0:30 はまだ前の日
    expect(isFirstOpenToday('2026-12-19', at('2026-12-20T00:30:00+09:00'))).toBe(false)
    expect(isFirstOpenToday('2026-12-19', at('2026-12-20T04:00:00+09:00'))).toBe(true)
    // 前の日の夜に出して、夜中の 1時に開いても出さない。朝4時を過ぎたら出す
    expect(isFirstOpenToday('2026-12-18', at('2026-12-19T01:00:00+09:00'))).toBe(false)
  })
})

describe('読み込みが終わったときの、字の着地の待ち', () => {
  it('跳ねている途中の字は着地まで待ち、まだ跳ねていない・着地した字は待たない', () => {
    expect(landWait(0, 0)).toBe(PUNI_LAND_MS)
    expect(landWait(100, 0)).toBe(PUNI_LAND_MS - 100)
    expect(landWait(1000, 0)).toBe(0)
    // 3番目の字は 0.24秒ずれて始まる
    expect(landWait(200, 3)).toBe(0)
    expect(landWait(340, 3)).toBe(PUNI_LAND_MS - 100)
    // 2周目
    expect(landWait(1900 + 50, 0)).toBe(PUNI_LAND_MS - 50)
    expect(Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => landWait(500, i)))).toBeLessThanOrEqual(900)
  })
})

describe('表紙のめくり', () => {
  it('始めは全部残り、終わりは何も残らない', () => {
    expect(curlShapes(0, 100, 200).sheet).toBe('polygon(0 0, 100px 0, 100px 200px, 100px 200px, 0 200px)')
    const end = curlShapes(1, 100, 200)
    expect(end.sheet).toBe('polygon(0 0, 100px 0, 100px -106px, -206px 200px, 0 200px)')
  })
})
