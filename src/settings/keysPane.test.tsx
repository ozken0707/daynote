// 設定の keys のページ: lists と sheets の見出しの下に、名前とキーの行
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KeysPane } from './KeysPane'

describe('keys のページ', () => {
  const html = renderToStaticMarkup(<KeysPane onBack={() => {}} onClose={() => {}} />)
  const text = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  it('lists の下に add・today・week・all・memo、sheets の下に save・close、writing の下に bold・italic・link・indent・outdent', () => {
    const lists = html.slice(html.indexOf('aria-label="lists"'), html.indexOf('aria-label="sheets"'))
    const sheets = html.slice(html.indexOf('aria-label="sheets"'), html.indexOf('aria-label="writing"'))
    const writing = html.slice(html.indexOf('aria-label="writing"'))
    expect(text(lists)).toContain('lists add ⌃N today ⌃T week ⌃W all ⌃A memo ⌃M')
    expect(text(sheets)).toContain('sheets save ⌘↩ close esc')
    expect(text(writing)).toContain('writing bold ⌘B italic ⌘I link ⌘K indent ⇥ outdent ⇧⇥')
  })
  it('戻る・閉じるがあり、題は keys', () => {
    expect(html).toContain('aria-label="back"')
    expect(html).toContain('aria-label="close"')
    expect(text(html)).toMatch(/^keys /)
  })
  it('行は themes のページと同じ形', () => {
    expect(html.match(/class="tm-item"/g)).toHaveLength(12)
    expect(html.match(/class="tm-area-head"/g)).toHaveLength(3)
  })
})
