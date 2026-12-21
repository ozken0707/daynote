// 戻ってきたときの同期: 前の同期から60秒たっていなければ飛ばす
import { describe, expect, it } from 'vitest'
import { makeReturnGate, RETURN_GAP_MS } from './returnGate'

describe('戻ってきたときの同期', () => {
  it('起動のあと60秒たつまでは、戻ってきても同期しない', () => {
    const g = makeReturnGate()
    g.mark(0)
    expect(g.allow(10_000)).toBe(false)
    expect(g.allow(RETURN_GAP_MS - 1)).toBe(false)
    expect(g.allow(RETURN_GAP_MS)).toBe(true)
  })
  it('visibilitychange と focus が続けて来ても1回', () => {
    const g = makeReturnGate()
    g.mark(0)
    const at = 5 * 60_000
    expect([g.allow(at), g.allow(at + 5), g.allow(at + 300)]).toEqual([true, false, false])
  })
  it('飛ばした分は数えない(前に同期した時刻から数える)', () => {
    const g = makeReturnGate()
    g.mark(0)
    expect(g.allow(50_000)).toBe(false)
    expect(g.allow(60_000)).toBe(true)
    expect(g.allow(100_000)).toBe(false)
    expect(g.allow(120_000)).toBe(true)
  })
  it('つながった・ログインで同期したあとも60秒は飛ばす。取り直しの窓が閉じて戻った focus も飛ぶ', () => {
    const g = makeReturnGate()
    g.mark(0)
    g.mark(200_000) // つながった
    expect(g.allow(230_000)).toBe(false)
    expect(g.allow(260_000)).toBe(true)
    expect(g.allow(262_000)).toBe(false) // 取り直しの窓が閉じて focus が戻った
  })
  it('起動前(何もしていない)なら戻ってきたら同期する', () => {
    expect(makeReturnGate().allow(0)).toBe(true)
  })
})
