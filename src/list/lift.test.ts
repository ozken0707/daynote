import { describe, expect, it } from 'vitest'
import { edgeStep, liftTarget } from './lift'

describe('つまんだ行の行き先(focus・今日画面・すべて画面・詳細シートの子で同じ)', () => {
  it('並びの外へは出さない', () => {
    const tops = [0, 36, 72]
    const heights = [36, 36, 36]
    expect(liftTarget(tops, heights, 0, 500)).toEqual({ dy: 72, to: 2 })
    expect(liftTarget(tops, heights, 2, -500)).toEqual({ dy: -72, to: 0 })
    expect(liftTarget(tops, heights, 1, 5)).toEqual({ dy: 5, to: 1 })
  })
  it('つまんだ行が端の行より高くても、端まで引けば端へ入る', () => {
    // 1行目が 44px(2行目つき)、ほかは 36px
    const tops = [0, 44, 80]
    const heights = [44, 36, 36]
    expect(liftTarget(tops, heights, 0, 500)).toEqual({ dy: 72, to: 2 })
    const up = [0, 36, 72]
    expect(liftTarget(up, [36, 36, 44], 2, -500)).toEqual({ dy: -72, to: 0 })
  })
  it('端よりずっと先まで引いても端へ入る(途中に高さのちがう行があっても)', () => {
    // 見出し(28px)・2行の行(66px)・ふつうの行(45px)がまざった focus
    const heights = [45, 28, 66, 45, 45]
    const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, 0))
    for (let from = 0; from < heights.length; from++) {
      expect(liftTarget(tops, heights, from, -5000).to).toBe(0)
      expect(liftTarget(tops, heights, from, 5000).to).toBe(heights.length - 1)
    }
  })
  it('端にちょうど届いたときも、少し越えたときも同じ端', () => {
    const tops = [0, 45, 90, 135]
    const heights = [45, 45, 45, 45]
    expect(liftTarget(tops, heights, 3, -135).to).toBe(0)
    expect(liftTarget(tops, heights, 3, -136)).toEqual({ dy: -135, to: 0 })
    expect(liftTarget(tops, heights, 0, 135).to).toBe(3)
    expect(liftTarget(tops, heights, 0, 136)).toEqual({ dy: 135, to: 3 })
  })
})

describe('持ち上げている間の自動スクロール', () => {
  it('真ん中では動かない', () => {
    expect(edgeStep(300, 0, 800)).toBe(0)
    expect(edgeStep(64, 0, 800)).toBe(0)
    expect(edgeStep(736, 0, 800)).toBe(0)
  })
  it('上下の端に近いほど速く、外へ出ても上限のまま', () => {
    expect(edgeStep(60, 0, 800)).toBe(-1)
    expect(edgeStep(0, 0, 800)).toBe(-14)
    expect(edgeStep(-200, 0, 800)).toBe(-14)
    expect(edgeStep(740, 0, 800)).toBe(1)
    expect(edgeStep(1200, 0, 800)).toBe(14)
  })
  it('シートの中なら、シートの見えている上下で決める', () => {
    // シートが画面の 100〜600 に見えている
    expect(edgeStep(120, 100, 600)).toBe(-11)
    expect(edgeStep(300, 100, 600)).toBe(0)
    expect(edgeStep(590, 100, 600)).toBe(13.5)
  })
})
