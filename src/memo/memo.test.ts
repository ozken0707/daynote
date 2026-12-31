import { describe, expect, it } from 'vitest'
import { memoTitle, parseMemo, typedTitle } from '../model/files'
import type { Memo } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addMemo, deleteMemo, memosOf, restoreMemo, saveMemo } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { dateLabel, editedMemoBody, entersTitle, groupMemos, memoError, packColumns, readNewMemo, splitMemo, toggledCheck } from './build'
import { InlineMarkdown, Markdown } from './Markdown'
import { inlineText, parseInline, parseMarkdown, type ListBlock } from './mdParse'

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

  it('# が無ければ題名なし。前後の空行は落とし、1行目を空にして全部を本文にする', () => {
    expect(readNewMemo('\n\n  一\n二\n\n')).toEqual({ kind: 'memo', body: '\n  一\n二' })
    expect(readNewMemo('1行だけ')).toEqual({ kind: 'memo', body: '\n1行だけ' })
    expect(readNewMemo('a\r\nb')).toEqual({ kind: 'memo', body: '\na\nb' })
    expect(readNewMemo('- 牛乳\n- 卵')).toEqual({ kind: 'memo', body: '\n- 牛乳\n- 卵' })
    expect(readNewMemo('## 見出し')).toEqual({ kind: 'memo', body: '\n## 見出し' })
    expect(splitMemo('\n- 牛乳\n- 卵')).toEqual({ title: '', rest: '- 牛乳\n- 卵' })
  })

  it('空白だけ・# だけなら送れない', () => {
    for (const s of ['', ' \n \n', '#', '# \n']) expect(readNewMemo(s)).toEqual({ kind: 'none' })
  })

  it('「# 題名」の1行だけなら本文のシートへ移る。後ろの空白は無くてもよい', () => {
    expect(readNewMemo('# 旅行')).toEqual({ kind: 'title', title: '旅行' })
    expect(readNewMemo('\n #旅行 \n')).toEqual({ kind: 'title', title: '旅行' })
  })

  it('# の1行目の下に本文もあれば、# を外してそのままメモにする', () => {
    expect(readNewMemo('# 旅行\n\n# 持ち物\n- 傘')).toEqual({ kind: 'memo', body: '旅行\n\n# 持ち物\n- 傘' })
    expect(readNewMemo('#旅行\n傘')).toEqual({ kind: 'memo', body: '旅行\n傘' })
  })

  it('Enter で移るのは「# 題名」の1行だけのとき。変換を確定する Enter・⇧Enter では移らない', () => {
    const enter = { key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }
    expect(entersTitle(enter, '# 旅行')).toBe(true)
    expect(entersTitle({ ...enter, metaKey: true }, '#旅行')).toBe(true)
    expect(entersTitle({ ...enter, isComposing: true }, '# 旅行')).toBe(false)
    expect(entersTitle({ ...enter, keyCode: 229 }, '# 旅行')).toBe(false)
    expect(entersTitle({ ...enter, shiftKey: true }, '# 旅行')).toBe(false)
    for (const s of ['旅行', '## 旅行', '# 旅行\n傘', '#', '']) expect(entersTitle(enter, s)).toBe(false)
  })

  it('移ったシートの save: 本文は空でもよい。題名を消して本文だけなら題名なし', () => {
    expect(editedMemoBody('', '旅行', '')).toBe('旅行')
    expect(editedMemoBody('', '旅行', '- 傘')).toBe('旅行\n- 傘')
    expect(editedMemoBody('', '', '- 傘')).toBe('\n- 傘')
  })

  it('題名なしを書いて読むと、1行目が空のまま。前からあるメモの1行目は題名のまま', async () => {
    const e = new SyncEngine(new MemoryStore(), new FakeDrive(), { now: () => NOW })
    await e.init()
    await e.sync()
    const old = await addMemo(e, '前の題名\n本文', NOW)
    const before = e.getDoc(`memo:${old.id}`)!.text
    const m = readNewMemo('- [ ] 一\n二')
    const made = await addMemo(e, m.kind === 'memo' ? m.body : '', new Date('2026-12-18T10:05:00+09:00'))
    await e.sync()
    const read = parseMemo(e.getDoc(`memo:${made.id}`)!.text!)
    expect(read.body).toBe('\n- [ ] 一\n二')
    expect(toggledCheck(read.body, read.body, 0, '一')).toBe('\n- [x] 一\n二')
    expect(memoTitle(read)).toBe('- [ ] 一')
    expect(e.getDoc(`memo:${old.id}`)!.text).toBe(before)
    expect(memoTitle(old)).toBe('前の題名')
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

describe('題名の # は外して出し、ファイルの1行目は書き直さない', () => {
  it('「# 」から「###### 」までを外す。空白が無い・7つ・記号だけなら、そのまま', () => {
    expect(splitMemo('# 題名\n本文')).toEqual({ title: '題名', rest: '本文' })
    expect(splitMemo('## 題名').title).toBe('題名')
    expect(splitMemo('###### 題名').title).toBe('題名')
    expect(splitMemo('#旅行').title).toBe('#旅行')
    expect(splitMemo('####### 題名').title).toBe('####### 題名')
    expect(splitMemo('# \n本文').title).toBe('# ')
    expect(splitMemo('**太字**').title).toBe('**太字**')
    expect(memoTitle(memo('a', '', '## 題名\n本文'))).toBe('題名')
  })

  it('書く欄の「# 題名」: # はちょうど1つ。後ろの空白は無くてもよい', () => {
    expect(['# 題名', '#題名', ' #　題名 ', '#', '## 題名', '題名', '- # 題名'].map(typedTitle)).toEqual(['題名', '題名', '題名', '', null, null, null])
  })

  it('開いて何もせず save したら書かない', () => {
    for (const body of ['# 題名\n本文', '## 題名', '#旅行\n本文', '**太字**\n\n本文']) {
      const { title, rest } = splitMemo(body)
      expect(editedMemoBody(body, title, rest)).toBeNull()
    }
  })

  it('本文だけ直したら1行目は元のまま。題名を変えたら # の無い字で書く', () => {
    expect(editedMemoBody('## 題名\n本文', '題名', '直した')).toBe('## 題名\n直した')
    expect(editedMemoBody('## 題名\n本文', '題名', '')).toBe('## 題名')
    expect(editedMemoBody('## 題名\n本文', '新しい題名', '本文')).toBe('新しい題名\n本文')
    expect(editedMemoBody('題名\n本文', '# 新しい題名', '本文')).toBe('新しい題名\n本文')
    expect(editedMemoBody('# 題名\n本文', '', '本文')).toBe('\n本文')
  })

  it('題名に # があるメモのチェックを押しても、違う行は変わらない', () => {
    const body = '# 題名\n\n# 見出し\n- [ ] a\n- [ ] a'
    expect(splitMemo(body).rest).toBe('# 見出し\n- [ ] a\n- [ ] a')
    expect(toggledCheck(body, body, 2, 'a')).toBe('# 題名\n\n# 見出し\n- [ ] a\n- [x] a')
  })

  it('題名の飾りは付け、リンクは押せない字にする', () => {
    const out = renderToStaticMarkup(createElement(InlineMarkdown, { text: '**太** `x` [記事](https://example.com) https://example.com', plainLinks: true }))
    expect(out).toBe('<strong>太</strong> <code>x</code> 記事 https://example.com')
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

  it('太字の中の斜体・斜体の中の太字(***)', () => {
    const t = (v: string) => ({ t: 'text', v })
    expect(parseInline('***字***')).toEqual([{ t: 'b', c: [{ t: 'i', c: [t('字')] }] }])
    expect(parseInline('**太*字***')).toEqual([{ t: 'b', c: [t('太'), { t: 'i', c: [t('字')] }] }])
    expect(parseInline('***太*字**')).toEqual([{ t: 'b', c: [{ t: 'i', c: [t('太')] }, t('字')] }])
    expect(parseInline('***太**字*')).toEqual([{ t: 'i', c: [{ t: 'b', c: [t('太')] }, t('字')] }])
    expect(parseInline('*字**太***')).toEqual([{ t: 'i', c: [t('字'), { t: 'b', c: [t('太')] }] }])
    expect(parseInline('**a***')).toEqual([{ t: 'b', c: [t('a')] }, t('*')])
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

  it('見出しは2段。# は大きく、## から下は同じ', () => {
    expect(html('# a\n## b\n###### c')).toBe('<div class="md-body"><p class="md-h big">a</p><p class="md-h">b</p><p class="md-h">c</p></div>')
  })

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

  it('チェックは四角で出す。押したときの受け手が無ければ(設定の例)、押せない四角にする', () => {
    const out = html('- [ ] まだの字\n- [x] 済みの字')
    expect(out).not.toMatch(/<input|<button|aria-pressed|\[ \]|\[x\]/)
    expect(out).toMatch(/aria-label="まだ"><span class="md-box"><svg/)
    expect(out).toMatch(/aria-label="済み"><span class="md-box on"><svg/)
  })

  it('受け手があれば、その行の字を名前にした押せるボタンにする', () => {
    const out = renderToStaticMarkup(createElement(Markdown, { text: '- [ ] **牛乳**を買う\n- [x] 卵', onCheck: () => {} }))
    expect(out).toContain('<button class="md-check" aria-pressed="false" aria-label="牛乳を買う">')
    expect(out).toContain('<button class="md-check" aria-pressed="true" aria-label="卵">')
  })

  it('字下げした項目は入れ子の ul・ol になる。番号は最初の数から', () => {
    expect(html('3. あ\n\t- い\n4. う')).toContain('<ol start="3"><li>あ<ul><li>い</li></ul></li><li>う</li></ol>')
  })
})

describe('字下げした箇条書き', () => {
  /** 段の形だけを短く書く: 字(下の段) */
  const show = (list: ListBlock): string =>
    `${list.type}[${list.items.map((i) => `${i.checked === undefined ? '' : i.checked ? 'x:' : 'o:'}${inlineText(i.inl)}${i.kids ? `(${i.kids.map(show).join(' ')})` : ''}`).join(' ')}]`
  const tree = (src: string) => parseMarkdown(src).map((b) => (b.type === 'ul' || b.type === 'ol' ? show(b) : b.type)).join(' ')

  it('2段と3段。タブ1つ、空白2・3・4個のどれでも1段', () => {
    for (const t of ['\t', '  ', '   ', '    ']) {
      expect(tree(`- a\n${t}- b\n${t}- c\n- d`)).toBe('ul[a(ul[b c]) d]')
      expect(tree(`- a\n${t}- b\n${t}${t}- c\n${t}- d\n- e`)).toBe('ul[a(ul[b(ul[c]) d]) e]')
    }
  })

  it('タブと空白が混ざっても、1段は同じ段', () => {
    expect(tree('- a\n  - b\n\t- c\n\t  - d')).toBe('ul[a(ul[b c(ul[d])])]')
    expect(tree('- a\n    - b\n\t- c')).toBe('ul[a(ul[b c])]')
  })

  it('空白1つは字下げに数えない', () => {
    expect(tree('- a\n - b')).toBe('ul[a b]')
  })

  it('番号の下の箇条書き、箇条書きの下の番号', () => {
    expect(tree('1. a\n   - b\n   - c\n2. d')).toBe('ol[a(ul[b c]) d]')
    expect(tree('- a\n\t1. b\n\t2. c')).toBe('ul[a(ol[b c])]')
  })

  it('同じ段で種類が変わったら別の並び', () => {
    expect(tree('- a\n1. b\n- c')).toBe('ul[a] ol[b] ul[c]')
    expect(tree('- a\n\t- b\n\t1. c')).toBe('ul[a(ul[b] ol[c])]')
  })

  it('何段飛ばして深く書いても1段だけ深くする', () => {
    expect(tree('- a\n\t\t\t- b\n- c')).toBe('ul[a(ul[b]) c]')
    expect(tree('- a\n\t\t- b\n\t- c\n\t\t- d')).toBe('ul[a(ul[b c(ul[d])])]')
  })

  it('最初の行から字下げしてあれば、そこを一番浅い段にする', () => {
    expect(tree('\t- a\n\t- b')).toBe('ul[a b]')
    expect(tree('\t- a\n- b\n\t- c')).toBe('ul[a b(ul[c])]')
  })

  it('字下げしたチェック。行の番号は読んだ字の中の番号', () => {
    expect(tree('- [ ] a\n\t- [x] b')).toBe('ul[o:a(ul[x:b])]')
    const list = parseMarkdown('前\n\n- [ ] a\n\t- [x] b')[1] as ListBlock
    expect(list.items[0].line).toBe(2)
    expect(list.items[0].kids![0].items[0].line).toBe(3)
  })

  it('``` の中の「- [ ]」はチェックにしない', () => {
    expect(parseMarkdown('```\n- [ ] a\n```')).toEqual([{ type: 'code', text: '- [ ] a' }])
  })
})

describe('見る画面の四角を押す', () => {
  const press = (body: string, line: number, task: string, now = body) => toggledCheck(body, now, line, task)

  it('その行の [ ] と [x] だけを入れ替え、もう一度押すと元の中身と同じになる', () => {
    const body = '題\n- [ ] a\n\t- [x] b'
    expect(press(body, 0, 'a')).toBe('題\n- [x] a\n\t- [x] b')
    expect(press(body, 1, 'b')).toBe('題\n- [ ] a\n\t- [ ] b')
    expect(press(press(body, 0, 'a')!, 0, 'a')).toBe(body)
  })

  it('本文の前に空行があるメモ・題名が空のメモでも、押した行を書き換える', () => {
    expect(press('題\n\n  \n- [ ] a\n- [ ] b', 1, 'b')).toBe('題\n\n  \n- [ ] a\n- [x] b')
    expect(press('\n- [ ] a', 0, 'a')).toBe('\n- [x] a')
    expect(press('\n\n- [ ] a', 0, 'a')).toBe('\n\n- [x] a')
  })

  it('同じ字のチェックが2つあっても、押した方だけ', () => {
    expect(press('題\n- [ ] a\n- [ ] a', 1, 'a')).toBe('題\n- [ ] a\n- [x] a')
  })

  it('行の中にもう1つ [ ] があっても、頭のものだけ', () => {
    expect(press('題\n- [ ] a [ ] b', 0, 'a [ ] b')).toBe('題\n- [x] a [ ] b')
  })

  it('押す前に中身が変わり、その行がチェックでない・字が違うときは書かない', () => {
    const seen = '題\n- [ ] a\n- [ ] b'
    expect(press(seen, 0, 'a', '題\n- a\n- [ ] b')).toBeNull()
    expect(press(seen, 0, 'a', '題\n- [ ] c\n- [ ] b')).toBeNull()
    expect(press(seen, 1, 'b', '題\n- [ ] a')).toBeNull()
    expect(press(seen, 0, 'a', '題\n```\n- [ ] a\n```')).toBeNull()
    // 上に行が足されて、番号がずれた
    expect(press(seen, 0, 'a', '題\n足した行\n- [ ] a\n- [ ] b')).toBeNull()
    // ほかの行だけが変わったときは書く
    expect(press(seen, 0, 'a', '新しい題\n- [ ] a\n- [x] b')).toBe('新しい題\n- [x] a\n- [x] b')
  })

  it('保存すると updated だけが新しくなり、created は変わらない', async () => {
    const e = new SyncEngine(new MemoryStore(), new FakeDrive(), { now: () => NOW })
    await e.init()
    await e.sync()
    const m = await addMemo(e, '題\n- [ ] a', NOW)
    await saveMemo(e, m.id, press(m.body, 0, 'a')!, new Date('2026-12-18T11:00:00+09:00'))
    expect(parseMemo(e.getDoc(`memo:${m.id}`)!.text!)).toMatchObject({ body: '題\n- [x] a', created: m.created, updated: '2026-12-18T11:00:00+09:00' })
  })
})
