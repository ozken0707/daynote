// たたむ・開くで動かす高さ(見えている分だけ)と、その時間
import { describe, expect, it } from 'vitest'
import { foldMs, overScreen, seenSpan } from './seen'

const screen = 800

describe('seenSpan', () => {
  it('短い中身は、全部の高さを動かす', () => {
    expect(seenSpan({ from: 0, to: 200, top: 300, screen })).toEqual([0, 200])
    expect(seenSpan({ from: 200, to: 0, top: 300, screen })).toEqual([200, 0])
    expect(seenSpan({ from: 200, to: 20, top: 300, screen })).toEqual([200, 20])
  })
  it('長い中身は、画面の下の端まで伸ばし、下の端から縮める', () => {
    expect(seenSpan({ from: 20, to: 5000, top: 300, screen })).toEqual([20, 500])
    expect(seenSpan({ from: 5000, to: 20, top: 300, screen })).toEqual([500, 20])
  })
  it('途中で押し返したら、見えている高さから', () => {
    expect(seenSpan({ from: 240, to: 20, top: 300, screen })).toEqual([240, 20])
    expect(seenSpan({ from: 240, to: 5000, top: 300, screen })).toEqual([240, 500])
  })
  it('見出しが下の端にあるときは、行きすぎも逆向きの動きもしない', () => {
    expect(seenSpan({ from: 44, to: 5000, top: 790, screen })).toEqual([44, 44])
    expect(seenSpan({ from: 5000, to: 44, top: 790, screen })).toEqual([44, 44])
    expect(seenSpan({ from: 0, to: 5000, top: 790, screen })).toEqual([0, 10])
    expect(seenSpan({ from: 5000, to: 0, top: 900, screen })).toEqual([0, 0])
  })
  it('上の端が画面より上にあれば、その分も足す', () => {
    expect(seenSpan({ from: 0, to: 5000, top: -100, screen })).toEqual([0, 900])
  })
  it('見える下の端が途中で変わる所は、画面1つ分まで', () => {
    expect(seenSpan({ from: 0, to: 5000, top: 700, screen, floats: true })).toEqual([0, 800])
    expect(seenSpan({ from: 5000, to: 0, top: 700, screen, floats: true })).toEqual([800, 0])
    expect(seenSpan({ from: 0, to: 300, top: 700, screen, floats: true })).toEqual([0, 300])
  })
})

describe('foldMs', () => {
  it('120px までは0.24秒', () => {
    expect([foldMs(0, 0), foldMs(0, 88), foldMs(0, 120)]).toEqual([240, 240, 240])
  })
  it('120px から720px までは、まっすぐ増える', () => {
    expect([foldMs(0, 300), foldMs(0, 420), foldMs(0, 500)]).toEqual([294, 330, 354])
  })
  it('720px からは0.42秒で止める', () => {
    expect([foldMs(0, 720), foldMs(0, 721), foldMs(0, 5000)]).toEqual([420, 420, 420])
  })
  it('縮むときも、動く長さで同じ時間', () => {
    expect([foldMs(120, 0), foldMs(344, 44), foldMs(5000, 0)]).toEqual([240, 294, 420])
  })
  it('途中で押し返したら、残りの長さで決まる', () => {
    expect(foldMs(...seenSpan({ from: 240, to: 5000, top: 300, screen }))).toBe(282)
    expect(foldMs(...seenSpan({ from: 240, to: 20, top: 300, screen }))).toBe(270)
  })
})

it('overScreen: 画面の下へはみ出した分だけ', () => {
  expect(overScreen(700, screen)).toBe(0)
  expect(overScreen(2300, screen)).toBe(1500)
})
