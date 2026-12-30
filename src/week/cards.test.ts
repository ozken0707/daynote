// 時刻の札: 続けて押しても、押せる札は1枚だけで、閉じ終わると残らない
import { describe, expect, it } from 'vitest'
import { closeCard, dropCard, keepCards, openCard, showCard, type Card } from './cards'

const press = (cards: readonly Card[], id: string, moves = true) => showCard(cards, { id, by: 'press' }, moves)
const names = (cards: readonly Card[]) => cards.map((c) => `${c.id}${c.closing ? '(閉)' : ''}`)

describe('時刻の札', () => {
  it('別の面を押すと、前の札は閉じる途中で残り、新しい札が開く', () => {
    expect(names(press(press([], 'a'), 'b'))).toEqual(['a(閉)', 'b'])
  })
  it('A → B → A と続けて押すと、押せる札は A の1枚だけ。A は作り直さない', () => {
    const cards = press(press(press([], 'a'), 'b'), 'a')
    expect(names(cards)).toEqual(['a', 'b(閉)'])
    expect(cards.filter((c) => !c.closing)).toHaveLength(1)
    // 前の A の閉じ終わりが後から届いても、開き直した A は外さない
    expect(names(dropCard(dropCard(cards, 'a'), 'b'))).toEqual(['a'])
  })
  it('閉じ終わると0枚', () => {
    const cards = closeCard(press(press([], 'a'), 'b'), true)
    expect(openCard(cards)).toBeUndefined()
    expect(dropCard(dropCard(cards, 'b'), 'a')).toEqual([])
  })
  it('同じ札をもう一度出しても、閉じるを2回呼んでも変わらない', () => {
    expect(names(press(press([], 'a'), 'a'))).toEqual(['a'])
    const closing = closeCard(press([], 'a'), true)
    expect(closeCard(closing, true)).toBe(closing)
  })
  it('動かさないときは、すぐ替わり、すぐ外れる', () => {
    const two = press(press([], 'a', false), 'b', false)
    expect(names(two)).toEqual(['b'])
    expect(closeCard(two, false)).toEqual([])
  })
  it('予定が消えた札は、閉じている途中でもすぐ外す', () => {
    const cards = press(press([], 'a'), 'b')
    expect(names(keepCards(cards, (id) => id === 'b'))).toEqual(['b'])
    expect(keepCards(cards, () => true)).toBe(cards)
  })
})
