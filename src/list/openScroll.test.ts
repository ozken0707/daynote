import { describe, expect, it } from 'vitest'
import { openScroll } from './openScroll'

const at = (headTop: number, bodyBottom: number) => openScroll({ headTop, bodyBottom, limit: 700, height: 900 })

describe('たたんだ見出しを開いたときに送る量', () => {
  it('全部見えるなら動かさない(+ の上の端ちょうどまで)', () => {
    expect(at(500, 700)).toBe(0)
  })
  it('隠れるなら、見出しが上から3分の1に来るまで送る', () => {
    expect(at(650, 701)).toBe(350)
    expect(at(301, 2000)).toBe(1)
  })
  it('見出しがもう3分の1より上なら動かさない', () => {
    expect(at(300, 2000)).toBe(0)
    expect(at(0, 2000)).toBe(0)
  })
  it('見出しが画面の上へ出てしまったら(2列)、見える所まで戻す', () => {
    expect(at(-150, 652)).toBe(-450)
  })
})
