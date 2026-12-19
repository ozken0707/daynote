import { describe, expect, it } from 'vitest'
import { liftTarget } from './lift'

describe('つまんだ行の行き先(focus と今日画面の繰り返しで同じ)', () => {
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
})
