import { describe, expect, it } from 'vitest'
import { lockScroll, scrollLocks } from './scrollLock'

const root = () => ({ style: { overflow: '' } })

describe('シートの間スクロールを止める', () => {
  it('1つ開いて閉じれば戻る', () => {
    const r = root()
    const off = lockScroll(r)
    expect(r.style.overflow).toBe('hidden')
    off()
    expect(r.style.overflow).toBe('')
    expect(scrollLocks()).toBe(0)
  })
  it('重ねて開いたら、最後の1つが閉じたときに戻る(閉じる順はどちらでも)', () => {
    const r = root()
    const a = lockScroll(r)
    const b = lockScroll(r)
    a()
    expect(r.style.overflow).toBe('hidden')
    b()
    expect(r.style.overflow).toBe('')
    const c = lockScroll(r)
    const d = lockScroll(r)
    d()
    expect(r.style.overflow).toBe('hidden')
    c()
    expect(r.style.overflow).toBe('')
  })
  it('閉じる動きの途中で別のシートを開いても、全部閉じれば戻る(hidden を覚えて残らない)', () => {
    const r = root()
    const first = lockScroll(r)
    // 1つ目が閉じる動きの間に2つ目が開く
    const second = lockScroll(r)
    first()
    second()
    expect(r.style.overflow).toBe('')
    expect(scrollLocks()).toBe(0)
  })
  it('外す関数を2回呼んでも1つしか減らない', () => {
    const r = root()
    const a = lockScroll(r)
    const b = lockScroll(r)
    a()
    a()
    expect(r.style.overflow).toBe('hidden')
    expect(scrollLocks()).toBe(1)
    b()
    expect(r.style.overflow).toBe('')
  })
  it('止める・外すを何度も繰り返しても数がずれない', () => {
    const r = root()
    for (let i = 0; i < 50; i++) {
      const a = lockScroll(r)
      const b = lockScroll(r)
      if (i % 2) a()
      b()
      if (!(i % 2)) a()
    }
    expect(scrollLocks()).toBe(0)
    expect(r.style.overflow).toBe('')
  })
})
