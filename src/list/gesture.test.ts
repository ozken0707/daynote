import { describe, expect, it } from 'vitest'
import { clearOfEdge, gestureOf, staysOpen } from './gesture'

const closed = { slide: true, opened: false }

describe('長押し・スライド・スクロールのどれになるか', () => {
  it('8px までは長押しになれる。越えたら長押しはもう無い', () => {
    expect(gestureOf(-8, 0, closed)).toBe('hold')
    expect(gestureOf(-9, 0, closed)).toBe('wait')
    expect(gestureOf(-9, 0, { slide: false, opened: false })).toBe('none')
  })
  it('横に10px、縦の1.3倍より大きいときだけスライド', () => {
    expect(gestureOf(-10, 0, closed)).toBe('slide')
    expect(gestureOf(-13, 9, closed)).toBe('slide')
    expect(gestureOf(-13, 10, closed)).toBe('none')
    expect(gestureOf(-2, 12, closed)).toBe('none')
    // 斜めに動き出しても、まだ10px動いていなければ待つ
    expect(gestureOf(-7, 7, closed)).toBe('wait')
  })
  it('右へは何も起きない。開いているときだけ右へ戻せる', () => {
    expect(gestureOf(20, 0, closed)).toBe('none')
    expect(gestureOf(20, 0, { slide: true, opened: true })).toBe('slide')
  })
  it('画面の左右28pxから始めた指には反応しない', () => {
    expect([27, 28, 347, 348].map((x) => clearOfEdge(x, 375))).toEqual([false, true, true, false])
  })
})

describe('離したとき', () => {
  const at = (pulled: number, speed = 0, opened = false) => staysOpen({ pulled, width: 160, speed, opened })
  it('35%を越えていれば開いたまま、届かなければ戻る', () => {
    expect([at(56), at(57)]).toEqual([false, true])
  })
  it('速く払ったら、その向き', () => {
    expect([at(20, -0.5), at(150, 0.5)]).toEqual([true, false])
  })
  it('開いているものは、右へ35%を越えて戻したら閉じる', () => {
    expect([at(110, 0, true), at(100, 0, true)]).toEqual([true, false])
  })
})
