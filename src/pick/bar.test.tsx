// 下の段: 閉じている間は件数が変わらず、押せない。閉じ終わると外れ、途中で選び直しても1つだけ
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { closedBar, nextBar } from './bar'
import { BarFace } from './SelectParts'

describe('まとめて選ぶときの下の段', () => {
  const three = nextBar(null, true, 3, true)
  const closing = nextBar(three, false, 0, true)
  it('終えたら、件数を閉じる前のまま止めて残し、閉じ終わると外れる', () => {
    expect(three).toEqual({ count: 3, closing: false })
    expect(closing).toEqual({ count: 3, closing: true })
    expect(nextBar(closing, false, 0, true)).toBe(closing)
    expect(closedBar(closing)).toBeNull()
  })
  it('閉じている途中にもう一度選び始めると、同じ段を出し直す。前の閉じ終わりが届いても外さない', () => {
    const again = nextBar(closing, true, 1, true)
    expect(again).toEqual({ count: 1, closing: false })
    expect(closedBar(again)).toBe(again)
  })
  it('選んでいる間は件数に合わせ、同じ件数なら作り直さない', () => {
    expect(nextBar(three, true, 0, true)).toEqual({ count: 0, closing: false })
    expect(nextBar(three, true, 3, true)).toBe(three)
  })
  it('動かさないときは、すぐ外れる', () => {
    expect(nextBar(three, false, 0, false)).toBeNull()
  })
  it('閉じている間は押せず、読み上げもしない。do と progress の濃さは変わらない', () => {
    const html = (bar: { count: number; closing: boolean }) => renderToStaticMarkup(<BarFace {...bar} onPick={() => {}} onClose={() => {}} />)
    expect(html(closing!)).toMatch(/^<div class="select-bar" inert="" aria-hidden="true"/)
    expect(html(closing!)).toContain('3件')
    expect(html(closing!)).not.toContain('disabled')
    expect(html({ count: 0, closing: false }).match(/disabled/g)).toHaveLength(2)
  })
})
