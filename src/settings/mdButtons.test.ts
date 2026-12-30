import { afterEach, describe, expect, it, vi } from 'vitest'
import { FOUR, getFour, isFirstFour, parseFour, putInSlot, setFour } from './mdButtons'

describe('ボタンに出す4つ', () => {
  it('無い・壊れた値・知らない名前・同じものが2つ・4つでないときは、元の4つ', () => {
    for (const raw of [null, '', '{"a":1}', 'list,numbers,bold,more', 'list,list,bold,link', 'list,numbers,bold', 'list,numbers,bold,link,code', 'list, numbers,bold,link'])
      expect(parseFour(raw)).toBe(FOUR)
    expect(parseFour('check,numbers,bold,link')).toEqual(['check', 'numbers', 'bold', 'link'])
  })

  it('枠に入れる。もうほかの枠にあれば、2つの場所を入れ替える', () => {
    expect(putInSlot(FOUR, 2, 'check')).toEqual(['list', 'numbers', 'check', 'link'])
    expect(putInSlot(FOUR, 2, 'list')).toEqual(['bold', 'numbers', 'list', 'link'])
    expect(putInSlot(FOUR, 2, 'bold')).toEqual(FOUR)
  })

  describe('端末に持つ', () => {
    afterEach(() => vi.unstubAllGlobals())
    it('替えると残り、元の4つに戻すと何も残さない', () => {
      const store = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      })
      expect(getFour()).toEqual(FOUR)
      setFour(putInSlot(getFour(), 0, 'quote'))
      expect(getFour()).toEqual(['quote', 'numbers', 'bold', 'link'])
      expect(getFour()).toBe(getFour())
      expect(isFirstFour(getFour())).toBe(false)
      setFour(FOUR)
      expect(getFour()).toEqual(FOUR)
      expect(store.size).toBe(0)
    })
  })
})
