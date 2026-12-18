import { describe, expect, it } from 'vitest'
import { parseMemo } from '../model/files'
import type { Memo } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addMemo, deleteMemo, memosOf, restoreMemo, saveMemo } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { dateLabel, editedMemoBody, groupMemos, memoBody, memoError, packColumns, splitMemo } from './build'
import { Markdown } from './Markdown'
import { parseInline, parseMarkdown } from './mdParse'

const NOW = new Date('2026-12-18T10:00:00+09:00')
const memo = (id: string, created: string, body = id): Memo => ({ id, created, updated: created, body })

describe('メモを送る', () => {
  it('memos/id.md に保存し、frontmatter は id / created / updated', async () => {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
    await e.init()
    await e.sync()
    const m = await addMemo(e, 'ゼミで聞きたいこと\nデータは自分で集めてよいか', NOW)
    await e.push()
    const file = drive.find(`memos/${m.id}.md`)
    expect(file).toBeDefined()
    const text = e.getDoc(`memo:${m.id}`)!.text!
    expect(text).toMatch(/^---\nid: .+\ncreated: 2026-12-18T10:00:00\+09:00\nupdated: 2026-12-18T10:00:00\+09:00\n---\n/)
    expect(parseMemo(text).body).toBe('ゼミで聞きたいこと\nデータは自分で集めてよいか')
    expect(memosOf(e)).toHaveLength(1)
  })

  it('前後の空白と空行は落とす。空白だけなら送れない', () => {
    expect(memoBody('\n\n  題名\n本文\n\n')).toBe('  題名\n本文')
    expect(memoBody(' \n \n')).toBeNull()
    expect(memoBody('')).toBeNull()
    expect(memoBody('a\r\nb')).toBe('a\nb')
  })

  it('1行目が題名、2行目からが本文', () => {
    expect(splitMemo('題名')).toEqual({ title: '題名', rest: '' })
    expect(splitMemo('題名\n\n本文1\n本文2')).toEqual({ title: '題名', rest: '本文1\n本文2' })
  })
})

describe('開いて直す・消す', () => {
  async function setup() {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
    await e.init()
    await e.sync()
    const m = await addMemo(e, '題名\n本文', NOW)
    return { e, drive, m }
  }

  it('題名と本文を直すと updated が新しくなる。同じなら書かない', async () => {
    const { e, m } = await setup()
    const later = new Date('2026-12-18T11:00:00+09:00')
    expect(await saveMemo(e, m.id, '題名\n本文', later)).toBe(false)
    expect(await saveMemo(e, m.id, '新しい題名\n本文', later)).toBe(true)
    const saved = parseMemo(e.getDoc(`memo:${m.id}`)!.text!)
    expect(saved).toMatchObject({ body: '新しい題名\n本文', created: '2026-12-18T10:00:00+09:00', updated: '2026-12-18T11:00:00+09:00' })
  })

  it('何も変えずに保存したら書かない', () => {
    expect(editedMemoBody('題名\n\n本文', '題名', '本文')).toBeNull()
    expect(editedMemoBody('題名\n本文', '題名', '本文')).toBeNull()
    expect(editedMemoBody('題名\n本文', '題名2', '本文')).toBe('題名2\n本文')
    expect(editedMemoBody('題名', '題名', '本文を足す')).toBe('題名\n本文を足す')
  })

  it('本文だけ空にしたときは、題名だけのメモにする', () => {
    expect(editedMemoBody('題名\n本文', '題名', '')).toBe('題名')
  })

  it('題名を空にして本文だけ残したら、1行目を空にする(本文の1行目を題名に繰り上げない)', () => {
    const body = editedMemoBody('題名\n本文', '', '新しい1行目\n2行目')!
    expect(body).toBe('\n新しい1行目\n2行目')
    expect(splitMemo(body)).toEqual({ title: '', rest: '新しい1行目\n2行目' })
  })

  it('保存の必須: 題名か本文のどちらか。両方空なら理由を出す', () => {
    expect(memoError('', '')).toBe('題名か本文を入れてください')
    expect(memoError('  ', ' \n ')).toBe('題名か本文を入れてください')
    expect(memoError('題名', '')).toBeUndefined()
    expect(memoError('', '本文')).toBeUndefined()
  })

  it('題名の無いメモもファイルに書いて読み直せる', async () => {
    const { e, m } = await setup()
    expect(await saveMemo(e, m.id, '\n本文だけ')).toBe(true)
    expect(splitMemo(parseMemo(e.getDoc(`memo:${m.id}`)!.text!).body)).toEqual({ title: '', rest: '本文だけ' })
  })

  it('消すとゴミ箱へ送り、元に戻すと同じ中身で戻る', async () => {
    const { e, drive, m } = await setup()
    await e.push()
    const before = e.getDoc(`memo:${m.id}`)!.text!
    const text = await deleteMemo(e, m.id)
    expect(memosOf(e)).toHaveLength(0)
    await e.push()
    expect(drive.find(`memos/${m.id}.md`)).toBeUndefined()
    await restoreMemo(e, m.id, text)
    expect(e.getDoc(`memo:${m.id}`)!.text).toBe(before)
  })
})

describe('一覧の並び', () => {
  it('新しい順で、日付(朝4時の決まり)で区切る', () => {
    const groups = groupMemos(
      [
        memo('a', '2026-12-12T09:00:00+09:00'),
        memo('b', '2026-12-18T09:00:00+09:00'),
        memo('c', '2026-12-18T03:30:00+09:00'), // 4時前は前の日
        memo('d', '2026-12-17T20:00:00+09:00'),
        memo('e', '2026-12-18T09:30:00+09:00'),
      ],
      '2026-12-18',
    )
    expect(groups.map((g) => [g.label, g.memos.map((m) => m.id)])).toEqual([
      ['today', ['e', 'b']],
      ['yesterday', ['c', 'd']],
      ['12/12', ['a']],
    ])
  })

  it('同じ時刻なら id の新しい方が上', () => {
    const at = '2026-12-18T09:00:00+09:00'
    expect(groupMemos([memo('20261218-0900-aaaa', at), memo('20261218-0900-bbbb', at)], '2026-12-18')[0].memos.map((m) => m.id)).toEqual([
      '20261218-0900-bbbb',
      '20261218-0900-aaaa',
    ])
  })

  it('日付の見出し: today / yesterday / 12/09、去年は年を付ける', () => {
    expect(dateLabel('2026-12-18', '2026-12-18')).toBe('today')
    expect(dateLabel('2026-12-17', '2026-12-18')).toBe('yesterday')
    expect(dateLabel('2026-12-09', '2026-12-18')).toBe('12/09')
    expect(dateLabel('2026-12-31', '2027-01-01')).toBe('yesterday')
    expect(dateLabel('2025-12-30', '2026-01-02')).toBe('2025/12/30')
  })

  it('今年以外の日付には年を付ける(先の年も)', () => {
    expect(dateLabel('2025-06-01', '2026-12-18')).toBe('2025/06/01')
    expect(dateLabel('2024-12-18', '2026-12-18')).toBe('2024/12/18')
    expect(dateLabel('2027-01-05', '2026-12-18')).toBe('2027/01/05')
    expect(dateLabel('2026-01-01', '2026-12-18')).toBe('01/01')
  })

  it('パソコンの3列: 新しい順に、いちばん短い列(同じなら左)へ足す', () => {
    const h = new Map([
      ['a', 100],
      ['b', 40],
      ['c', 40],
      ['d', 30],
      ['e', 20],
    ])
    expect(packColumns(['a', 'b', 'c', 'd', 'e'], h, 3)).toEqual([['a'], ['b', 'd'], ['c', 'e']])
    // 新しいメモはいつも1列目の一番上
    expect(packColumns(['new', 'a', 'b'], h, 3)[0][0]).toBe('new')
    expect(packColumns(['a', 'b'], h, 1)).toEqual([['a', 'b']])
  })
})

describe('本文の Markdown', () => {
  it('段落は行の改行をそのまま残す', () => {
    expect(parseMarkdown('前つづりは文末\nanrufen → Ich rufe dich an.')).toEqual([
      { type: 'p', lines: [[{ t: 'text', v: '前つづりは文末' }], [{ t: 'text', v: 'anrufen → Ich rufe dich an.' }]] },
    ])
  })

  it('見出し・箇条書き・チェック・番号・引用・コード・区切り線', () => {
    const b = parseMarkdown('# 見出し\n- いち\n- [x] 済み\n- [ ] まだ\n3. さん\n4. よん\n> 引用\n```\nconst a = 1\n```\n---')
    expect(b.map((x) => x.type)).toEqual(['h', 'ul', 'ol', 'quote', 'code', 'hr'])
    expect(b[1]).toMatchObject({ items: [{ inl: [{ v: 'いち' }] }, { checked: true }, { checked: false }] })
    expect(b[2]).toMatchObject({ start: 3 })
    expect(b[4]).toEqual({ type: 'code', text: 'const a = 1' })
  })

  it('太字・斜体・取り消し線・コード。閉じていない記号は字のまま', () => {
    expect(parseInline('**太** *斜* ~~消~~ `x`')).toEqual([
      { t: 'b', c: [{ t: 'text', v: '太' }] },
      { t: 'text', v: ' ' },
      { t: 'i', c: [{ t: 'text', v: '斜' }] },
      { t: 'text', v: ' ' },
      { t: 's', c: [{ t: 'text', v: '消' }] },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'x' },
    ])
    expect(parseInline('2 * 3 と snake_case_name')).toEqual([{ t: 'text', v: '2 * 3 と snake_case_name' }])
    expect(parseInline('\\*字\\*')).toEqual([{ t: 'text', v: '*字*' }])
  })

  it('リンクは http・https だけ。ほかは字だけ出す', () => {
    expect(parseInline('[記事](https://example.com/a)')).toEqual([{ t: 'a', href: 'https://example.com/a', c: [{ t: 'text', v: '記事' }] }])
    expect(parseInline('[悪い](javascript:alert(1))')).toEqual([{ t: 'text', v: '悪い' }, { t: 'text', v: ')' }])
    expect(parseInline('見る https://example.com/pwa。')).toEqual([
      { t: 'text', v: '見る ' },
      { t: 'a', href: 'https://example.com/pwa', c: [{ t: 'text', v: 'https://example.com/pwa' }] },
      { t: 'text', v: '。' },
    ])
  })

  it('HTML のタグは字のまま(要素として読まない)', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', v: '<img src=x onerror=alert(1)>' }])
  })
})

describe('Markdown を出す(React の要素で組み、HTML として埋め込まない)', () => {
  const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }))

  it('script タグは字のまま出て、要素にならない', () => {
    const out = html('<script>alert(1)</script>')
    expect(out).not.toContain('<script')
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('onerror などの属性は付かない', () => {
    const out = html('<img src=x onerror="alert(1)">\n[a](https://example.com" onmouseover="alert(1))')
    expect(out).not.toMatch(/<img/)
    // 字としては残るが、どのタグの中にも属性として入らない
    expect(out).not.toMatch(/<[^>]*\son\w+=/)
    expect(out).toContain('onerror=&quot;alert(1)&quot;')
  })

  it('javascript: のリンクは作らない。http・https は新しいタブ', () => {
    expect(html('[x](javascript:alert(1))')).not.toContain('href')
    expect(html('[x](https://example.com)')).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>')
  })

  it('チェックは押せる部品にせず、字の [ ] / [x] で出す', () => {
    const out = html('- [ ] まだ\n- [x] 済み')
    expect(out).not.toMatch(/<input|<button|role=/)
    expect(out).toContain('<span class="md-mark">[ ]</span>')
    expect(out).toContain('<span class="md-mark">[x]</span>')
  })
})
