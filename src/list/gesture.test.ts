import { describe, expect, it } from 'vitest'
import { clearOfEdge, gestureOf, pullDot, pullRight, pullTo, settleOf, staysOpen } from './gesture'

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
  it('右へは、選び始められる行だけ引ける。始まる所は左スライドと同じ(10px、縦の1.3倍)', () => {
    const pull = { ...closed, pull: true }
    expect([8, 9, 10].map((x) => gestureOf(x, 0, pull))).toEqual(['hold', 'wait', 'pull'])
    expect([gestureOf(13, 9, pull), gestureOf(13, 10, pull), gestureOf(2, 12, pull)]).toEqual(['pull', 'none', 'none'])
    // 左は今までどおり
    expect(gestureOf(-10, 0, pull)).toBe('slide')
  })
  it('カレンダーの一覧などは、右へは何も起きない。マウスも引けない', () => {
    expect(gestureOf(20, 0, closed)).toBe('none')
    expect(gestureOf(20, 0, { slide: false, opened: false, pull: true })).toBe('none')
  })
  it('開いている行を右へ戻すのは、閉じるだけ', () => {
    expect(gestureOf(20, 0, { slide: true, opened: true })).toBe('slide')
    expect(gestureOf(20, 0, { slide: true, opened: true, pull: true })).toBe('slide')
  })
  it('画面の左右28pxから始めた指には反応しない', () => {
    expect([27, 28, 347, 348].map((x) => clearOfEdge(x, 375))).toEqual([false, true, true, false])
  })
})

describe('離したとき', () => {
  const at = (pulled: number, speed = 0, opened = false) => staysOpen({ pulled, width: 160, speed, opened })
  it('22%を越えていれば開いたまま、届かなければ戻る', () => {
    expect([at(35), at(36)]).toEqual([false, true])
  })
  it('0.2px/ms より速く払ったら、その向き。閉じるときも同じ', () => {
    expect([at(12, -0.2), at(12, -0.21)]).toEqual([false, true])
    expect([at(150, 0.2, true), at(150, 0.21, true)]).toEqual([true, false])
  })
  it('開いているものは、右へ22%を越えて戻したら閉じる', () => {
    expect([at(125, 0, true), at(124, 0, true)]).toEqual([true, false])
  })
})

describe('引きすぎ', () => {
  it('開ききるまでは指のとおり。その先は4分の1、最大24px', () => {
    expect([-5, 0, 80, 160].map((x) => pullTo(x, 160, true))).toEqual([0, 0, 80, 160])
    expect([200, 256, 400].map((x) => pullTo(x, 160, true))).toEqual([170, 184, 184])
  })
  it('動きを減らす設定では、開ききった所で止まる', () => {
    expect([80, 200].map((x) => pullTo(x, 160, false))).toEqual([80, 160])
  })
})

describe('離したあとの動き', () => {
  it('全部の幅なら0.2秒、短いほど短く、0.1秒より短くはしない。動かないなら0', () => {
    expect([settleOf(0, 160, 160), settleOf(80, 160, 160), settleOf(80, 0, 160)].map((s) => s.ms)).toEqual([200, 150, 150])
    expect(settleOf(159, 160, 160).ms).toBe(101)
    expect(settleOf(184, 160, 160).ms).toBe(115)
    expect(settleOf(160, 160, 160).ms).toBe(0)
  })
  it('出だしの速さは離した瞬間の指に合わせる。遅い・逆向きなら一番ゆるい形、速すぎれば頭打ち', () => {
    const ease = (from: number, to: number, speed: number) => settleOf(from, to, 160, speed).ease
    // 残り80px を150ms: 1.6px/ms なら、ならした速さ(80/150)の3倍
    expect(ease(80, 160, -1.6)).toBe('cubic-bezier(.2,0.6,.3,1)')
    expect(ease(80, 0, 1.6)).toBe('cubic-bezier(.2,0.6,.3,1)')
    expect(ease(80, 160, 0)).toBe('cubic-bezier(.2,0.4,.3,1)')
    expect(ease(80, 160, 1.6)).toBe('cubic-bezier(.2,0.4,.3,1)')
    expect(ease(80, 160, -9)).toBe('cubic-bezier(.2,1,.3,1)')
  })
})

describe('右へ引く', () => {
  it('56px までは指のとおり。その先は4分の1、最大20px', () => {
    expect([-5, 0, 44, 56].map((x) => pullRight(x, true))).toEqual([0, 0, 44, 56])
    expect([76, 136, 300].map((x) => pullRight(x, true))).toEqual([61, 76, 76])
    expect(pullRight(300, false)).toBe(56)
  })
  it('丸は60%から100%へ育ち、44px で黒くなる', () => {
    expect(pullDot(0)).toEqual({ share: 0, scale: 0.6, on: false })
    expect(pullDot(22)).toMatchObject({ share: 0.5, scale: 0.8, on: false })
    expect([pullDot(43.9).on, pullDot(44).on]).toEqual([false, true])
    expect(pullDot(76)).toEqual({ share: 1, scale: 1, on: true })
  })
})
