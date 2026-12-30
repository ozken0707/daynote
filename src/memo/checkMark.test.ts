// メモの四角の印: 押した行にだけ付き、外から変わったときは付かない
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { isMarked, pressCheck } from './checkMark'
import { Markdown } from './Markdown'

describe('メモの四角の印', () => {
  it('押した行に付く。同じ場所に別の字の行が来たら付いていない', () => {
    const mark = pressCheck('牛乳', true)
    expect(isMarked(mark, '牛乳')).toBe(true)
    expect(isMarked(mark, '卵')).toBe(false)
  })
  it('動かさない設定のときと、押していないときは付かない', () => {
    expect(isMarked(pressCheck('牛乳', false), '牛乳')).toBe(false)
    expect(isMarked(null, '牛乳')).toBe(false)
  })
  it('開いたときや、本文が外から済みに変わって描き直したときは、済みの形だけで印は無い', () => {
    const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text, onCheck: () => {} }))
    expect(html('- [ ] 牛乳')).toContain('<li class="md-task">')
    expect(html('- [x] 牛乳')).toContain('<li class="md-task md-done">')
  })
})
