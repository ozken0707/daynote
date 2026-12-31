import { NO_FOCUS, parseFocus } from '../model/focus'
import type { Focus } from '../model/types'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { InlineMarkdown } from '../memo/Markdown'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addTheme, focusOf, saveFocus, themesOf } from '../sync/ops'
import { REPLACED_TEXT } from '../sync/replaced'
import { onNotice, showNotice } from '../ui/notice'
import { MemoryStore } from '../sync/store'
import { cutOf, focusSummary, readRef, refOf, shownTopic, textLines, toggledFocus } from './view'
import { isCommitEnter } from '../add/form'
import { addTyped, dropIndex, finish, firstLine, inOrder, isDirty, isRowEnter, move, openDraft, settleRow, type Draft } from './rows'

const NOW = new Date('2026-12-18T10:00:00+09:00')

/** 1行1つの字から、読んだ形を作る */
const fromRows = (rows: string[]) => parseFocus(rows.join('\n'))

async function setup() {
  const drive = new FakeDrive()
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return { e, drive }
}

describe('行の並べ替え', () => {
  it('並べ替え: from 番目を to 番目へ', () => {
    expect(move(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(move(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('つまんだ行の真ん中が、ほかの行の真ん中を越えたら入れ替わる', () => {
    const tops = [0, 44, 88, 154]
    const heights = [44, 44, 66, 44]
    expect(dropIndex(tops, heights, 0, 10)).toBe(0)
    expect(dropIndex(tops, heights, 0, 30)).toBe(0) // 真ん中 52 は2行目の真ん中 66 を越えない
    expect(dropIndex(tops, heights, 0, 50)).toBe(1)
    expect(dropIndex(tops, heights, 0, 110)).toBe(2)
    expect(dropIndex(tops, heights, 3, -80)).toBe(2)
    expect(dropIndex(tops, heights, 3, -150)).toBe(1)
    expect(dropIndex(tops, heights, 3, -160)).toBe(0)
  })
})

describe('書く画面の書きかけ', () => {
  const FOCUS: Focus = { top: ['a', '## 小', '#旅行'], topics: [{ title: '一', body: '# 見出し\n字' }, { title: '二', body: '' }] }
  let n = 0
  const open = (focus: Focus = FOCUS): Draft => openDraft(focus, () => `k${n++}`)
  const add = (d: Draft, text: string) => addTyped({ ...d, add: text }, `k${n++}`)
  const typeTop = (d: Draft, i: number, text: string): Draft => ({ ...d, top: d.top.map((r, k) => (k === i ? { ...r, text } : r)) })
  const editTopic = (d: Draft, i: number, change: { title?: string; body?: string }): Draft => ({ ...d, topics: d.topics.map((t, k) => (k === i ? { ...t, ...change } : t)) })

  it('何もしなければ変わっていない。save しても同じ中身', () => {
    const d = open()
    expect(isDirty(d, d)).toBe(false)
    expect(finish(d).focus).toEqual(FOCUS)
  })
  it('足す: # 1つ(空白は無くてもよい)なら題名の一番上、ほかは上の行の一番上', () => {
    for (const s of ['# 三', '#三']) {
      const r = add(open(), s)!
      expect(r.topic).toBe(true)
      expect(finish(r.draft).focus.topics.map((t) => t.title)).toEqual(['三', '一', '二'])
      expect(r.draft.add).toBe('')
    }
    for (const s of ['三', '## 三', '三 #1']) {
      const r = add(open(), s)!
      expect(r.topic).toBe(false)
      expect(finish(r.draft).focus.top).toEqual([s, ...FOCUS.top])
    }
    for (const s of ['', '  ', '#', '# ']) expect(add(open(), s)).toBeNull()
  })
  it('足す欄に打ったまま save しても、どちらも一番上に残す', () => {
    expect(finish({ ...open(), add: '# 三' }).focus.topics[0]).toEqual({ title: '三', body: '' })
    expect(finish({ ...open(), add: '三' }).focus.top[0]).toBe('三')
    expect(isDirty({ ...open(), add: '三' }, open())).toBe(true)
  })
  it('上の行の頭を # 1つにして離れたら、題名の一番上へ。## から下と、変えていない「#旅行」は移さない', () => {
    const d = open()
    const moved = settleRow(typeTop(d, 0, '# a'), d.top[0].key)
    expect(moved.topics.map((t) => t.title)).toEqual(['a', '一', '二'])
    expect(moved.top.map((r) => r.text)).toEqual(['## 小', '#旅行'])
    const sub = typeTop(d, 0, '## a')
    expect(settleRow(sub, d.top[0].key).topics).toEqual(d.topics)
    expect(settleRow(d, d.top[2].key)).toBe(d)
    expect(settleRow(typeTop(d, 1, '# 小'), d.top[1].key).topics[0].title).toBe('小')
    // 離れる前に save しても同じ
    expect(finish(typeTop(d, 0, '#a')).focus.topics[0].title).toBe('a')
  })
  it('上の行に何行も貼ったら、題名より下はその中身になる', () => {
    const d = open({ top: ['x'], topics: [] })
    expect(finish(typeTop(d, 0, '前\n# 題\n本文\n# 見出し\n字')).focus).toEqual({ top: ['前'], topics: [{ title: '題', body: '本文\n# 見出し\n字' }] })
    expect(finish(typeTop(d, 0, '前\n後')).focus.top).toEqual(['前', '後'])
  })
  it('並べ替えは組の中だけ。題名は中身も一緒に動く', () => {
    const d = open()
    const keys = d.topics.map((t) => t.key).reverse()
    const r = finish({ ...d, topics: inOrder(d.topics, keys) }).focus
    expect(r).toEqual({ top: FOCUS.top, topics: [...FOCUS.topics].reverse() })
  })
  it('中身の # は見出しで、題名は増えない(長い文を貼っても同じ)', () => {
    const body = '# 大\n## 小\n\n```\n# コード\n```\n# 二\n最後'
    const { focus } = finish(editTopic(open(), 1, { body }))
    expect(focus.topics).toHaveLength(2)
    expect(focus.topics[1].body).toBe(body)
  })
  it('題名が空で中身があれば、その題名を返して書かない。両方空なら落とす', () => {
    const d = open()
    expect(finish(editTopic(d, 0, { title: ' ' })).noTitle).toBe(d.topics[0].key)
    const r = finish(editTopic(d, 1, { title: '' }))
    expect(r.noTitle).toBeNull()
    expect(r.focus.topics.map((t) => t.title)).toEqual(['一'])
    expect(r.keys).toEqual([d.topics[0].key])
  })
  it('題名の欄に「# 」を付けて直したら外す。前からある「# 二重」はそのまま', () => {
    expect(finish(editTopic(open(), 0, { title: '# 新' })).focus.topics[0].title).toBe('新')
    expect(finish(open({ top: [], topics: [{ title: '# 二重', body: 'x' }] })).focus.topics[0].title).toBe('# 二重')
  })
  it('題名の行の2段目: 中身の最初の行。記号と飾りは外す', () => {
    expect(firstLine('# **大**きい\n字')).toBe('大きい')
    expect(firstLine('\n- [ ] `やる` こと')).toBe('やる こと')
    expect(firstLine('> 引用\n続き')).toBe('引用')
    expect(firstLine('```\n\ncode\n```')).toBe('code')
    expect(firstLine('---\n[記事](https://example.com)')).toBe('記事')
    expect(firstLine('')).toBe('')
  })
})

describe('閉じたときに保存する', () => {
  it('focus.md に1行1つで書く。中身が同じなら書かない', async () => {
    const { e, drive } = await setup()
    expect(await saveFocus(e, fromRows(['# 冬休み', '形にする']))).toBe(true)
    await e.push()
    expect(drive.find('focus.md')).toBeDefined()
    expect(e.getDoc('focus')!.text).toBe('# 冬休み\n形にする\n')
    expect(await saveFocus(e, fromRows(['# 冬休み', '形にする', '']))).toBe(false)
  })

  it('全部の行を消して閉じたら、空の focus.md にする(今日画面は「focusを書く」)', async () => {
    const { e } = await setup()
    await saveFocus(e, fromRows(['a']))
    expect(await saveFocus(e, fromRows([]))).toBe(true)
    expect(e.getDoc('focus')!.text).toBe('')
    expect(focusOf(e)).toEqual(NO_FOCUS)
  })

  it('focus.md が無くて行も無ければ何も書かない', async () => {
    const { e } = await setup()
    expect(await saveFocus(e, NO_FOCUS)).toBe(false)
    expect(e.getDoc('focus')).toBeUndefined()
  })
})

describe('今日画面での見え方', () => {
  const html = (text: string) => renderToStaticMarkup(createElement(InlineMarkdown, { text }))

  it('行の中の飾りだけ出す(太字・斜体・取り消し線・コード・リンク)', () => {
    expect(html('**毎日** *少し* ~~前~~ `code` [記事](https://example.com)')).toBe(
      '<strong>毎日</strong> <em>少し</em> <s>前</s> <code>code</code> <a href="https://example.com" target="_blank" rel="noopener noreferrer">記事</a>',
    )
  })

  it('太字の中の斜体(***字***)も、メモと同じに出す', () => {
    expect(html('***字***')).toBe('<strong><em>字</em></strong>')
    expect(html('**太*字***')).toBe('<strong>太<em>字</em></strong>')
  })

  it('タグや属性は字のまま', () => {
    const out = html('<img src=x onerror="alert(1)"><script>x</script>')
    expect(out).not.toMatch(/<img|<script|<[^>]*\son\w+=/)
  })

  it('たたんだ1行: 題名を · でつなぎ、上の行の件数。飾りは外し、中身と小見出しは数えない', () => {
    const topics = [{ title: '**冬休み**', body: 'a\nb' }, { title: '毎日', body: '' }]
    expect(focusSummary({ top: [], topics })).toBe('冬休み · 毎日')
    expect(focusSummary({ top: ['x', '## 小さい', '#旅行'], topics })).toBe('冬休み · 毎日 · 2件')
    expect(focusSummary({ top: ['x'], topics: [] })).toBe('1件')
    expect(focusSummary({ top: ['## 小さい'], topics: [] })).toBe('小さい')
  })
})

describe('見ている題名', () => {
  const topics = ['a', 'b', 'a', 'c'].map((title) => ({ title, body: '' }))
  it('題名の字で見分け、同じ名前は上から何番目かで見分ける', () => {
    expect(topics.map((_, i) => shownTopic(topics, refOf(topics, i)))).toEqual([0, 1, 2, 3])
    expect(shownTopic([topics[3], ...topics.slice(0, 3)], refOf(topics, 2))).toBe(3)
  })
  it('無くなった・名前を変えたら一番上。同じ名前が減ったら、残ったその名前', () => {
    expect(shownTopic(topics, { title: '前の名前', nth: 0 })).toBe(0)
    expect(shownTopic(topics.slice(1), { title: 'a', nth: 1 })).toBe(1)
    expect(shownTopic(topics, null)).toBe(0)
  })
  it('覚えた字が壊れていたら、覚えていないのと同じ', () => {
    expect(readRef(JSON.stringify({ title: 'a', nth: 1 }))).toEqual({ title: 'a', nth: 1 })
    for (const s of [null, '', '{', '1', '{"title":1}']) expect(readRef(s)).toBeNull()
  })
})

describe('中身のチェックを押す', () => {
  const at = (title: string, nth = 0) => ({ title, nth })
  const text = '上\n# a\n\n# 見出し風\n- [ ] x\n# b\n\n## 小さい\n- [ ] x\n- [x] x\n```\n- [ ] x\n```\n'

  it('focus.md のその行だけが変わる。中身の中の番号をファイルの行に直す', () => {
    expect(toggledFocus(text, at('b'), 1, 'x')).toBe(text.replace('## 小さい\n- [ ] x', '## 小さい\n- [x] x'))
    expect(toggledFocus(text, at('見出し風'), 0, 'x')).toBe(text.replace('- [ ] x\n# b', '- [x] x\n# b'))
    // 同じ字の2つめ
    expect(toggledFocus(text, at('b'), 2, 'x')).toBe(text.replace('- [x] x', '- [ ] x'))
  })
  it('CRLF や行の終わりの空白も、ほかの行はそのまま', () => {
    expect(toggledFocus('# a  \r\n一 \r\n\t- [ ] x\r\n二\r\n', at('a'), 1, 'x')).toBe('# a  \r\n一 \r\n\t- [x] x\r\n二\r\n')
  })
  it('複数行コードの中の「- [ ]」は数えない', () => {
    expect(toggledFocus(text, at('b'), 4, 'x')).toBeNull()
  })
  it('先に直っていて、同じ題名の同じ行がそのチェックでなければ書かない', () => {
    expect(toggledFocus('# b\n足した行\n# 小さい\n- [ ] x', at('b'), 1, 'x')).toBeNull()
    expect(toggledFocus('# b2\n- [ ] x', at('b'), 0, 'x')).toBeNull()
    expect(toggledFocus('# b\n- [ ] y', at('b'), 0, 'x')).toBeNull()
    expect(toggledFocus('# b\n- [ ] x', at('b', 1), 0, 'x')).toBeNull()
  })
})

describe('10行で切る', () => {
  /** 22px の行を n 本。gap はその行の上に足すあき */
  const lines = (n: number, gap: (i: number) => number = () => 0) => {
    let y = 0
    return Array.from({ length: n }, (_, i) => {
      y += gap(i)
      const top = y + 1
      y += 22
      return { top, bottom: top + 20 }
    })
  }
  it('10行・11行は切らない。12行なら10行目の下で切り、あと2行', () => {
    expect(cutOf(lines(10))).toBeNull()
    expect(cutOf(lines(11))).toBeNull()
    expect(cutOf(lines(12))).toEqual({ height: 220, rest: 2 })
  })
  it('段落の間のあきは数えない', () => {
    expect(cutOf(textLines(lines(12, (i) => (i % 3 ? 0 : 6)), 22))).toEqual({ height: 244, rest: 2 })
    expect(textLines(lines(5, () => 10), 22)).toHaveLength(5)
  })
  it('太字・コード・見出しが混ざっても、1つの行は1行', () => {
    const mixed = lines(12).flatMap((l) => [l, { top: l.top + 4, bottom: l.bottom - 1 }, { top: l.top + 2, bottom: l.bottom - 3 }])
    expect(textLines(mixed, 22)).toHaveLength(12)
    expect(cutOf(textLines(mixed, 22))!.rest).toBe(2)
  })
})

describe('並べ替えの端', () => {
  it('一番下まで引けば一番下、一番上まで引けば一番上に入る', () => {
    const tops = [0, 44, 110, 154]
    const heights = [44, 66, 44, 44]
    // 一番下まで: 動かせるのは 154 まで
    expect(dropIndex(tops, heights, 0, 154)).toBe(3)
    expect(dropIndex(tops, heights, 3, -154)).toBe(0)
  })
})

describe('2台で直したとき(focus は題名ごと)', () => {
  // ドライブの時計は 2026-12-17 09:00(日本時間)ごろから進む
  const EARLY = new Date('2026-12-17T08:00:00+09:00')
  const LATE = new Date('2026-12-18T12:00:00+09:00')

  async function device(clock: () => Date) {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive, { now: clock })
    await e.init()
    await e.sync()
    const replaced: string[] = []
    e.onReplaced((kind) => replaced.push(kind))
    return { e, drive, replaced }
  }

  it('両方が上の行を変えて、こちらが負けたら知らせる(上の行はまとめて1つ)', async () => {
    let clock = EARLY
    const { e, drive, replaced } = await device(() => clock)
    await saveFocus(e, fromRows(['最初']))
    await e.push()
    clock = EARLY
    await saveFocus(e, fromRows(['最初', 'こちらで足した']))
    drive.touch('focus.md', 'もう1台で後から\n')
    await e.sync()
    expect(e.getDoc('focus')!.text).toBe('もう1台で後から\n')
    expect(replaced).toEqual(['focus'])
    expect(REPLACED_TEXT.focus).toBe('focus を別の端末の内容に合わせました')
  })

  it('こちらが後なら、こちらを残して知らせない', async () => {
    let clock = EARLY
    const { e, drive, replaced } = await device(() => clock)
    await saveFocus(e, fromRows(['最初']))
    await e.push()
    clock = LATE
    await saveFocus(e, fromRows(['こちらで後から']))
    drive.touch('focus.md', '先にほかで\n')
    await e.sync()
    expect(drive.find('focus.md')!.text).toBe('こちらで後から\n')
    expect(replaced).toEqual([])
  })

  it('別々の題名を直したら両方残り、知らせない。もう1台も同じ中身になる', async () => {
    const drive = new FakeDrive()
    const make = async () => {
      const e = new SyncEngine(new MemoryStore(), drive, { now: () => EARLY })
      await e.init()
      await e.sync()
      const replaced: string[] = []
      e.onReplaced((kind) => replaced.push(kind))
      return { e, replaced }
    }
    const a = await make()
    await saveFocus(a.e, parseFocus('上\n# 一\n1\n# 二\n1'))
    await a.e.push()
    const b = await make()
    await saveFocus(a.e, parseFocus('上\n# 一\nA\n\n空の行のあと\n# 二\n1'))
    await a.e.push()
    await saveFocus(b.e, parseFocus('上\n# 三\nB\n# 一\n1\n# 二\nB'))
    await b.e.sync()
    await a.e.sync()
    expect(focusOf(b.e)).toEqual(focusOf(a.e))
    expect(focusOf(a.e).topics).toEqual([{ title: '一', body: 'A\n\n空の行のあと' }, { title: '二', body: 'B' }, { title: '三', body: 'B' }])
    expect([a.replaced, b.replaced]).toEqual([[], []])
  })

  it('同じ題名を直して負けたら、ほかの題名でこちらの分が残っていても知らせる', async () => {
    const { e, drive, replaced } = await device(() => EARLY)
    await saveFocus(e, parseFocus('# 一\n1\n# 二\n1'))
    await e.push()
    await saveFocus(e, parseFocus('# 一\nこちら\n# 二\nこちら'))
    drive.touch('focus.md', '# 一\nもう1台\n# 二\n1\n')
    await e.sync()
    expect(focusOf(e).topics.map((t) => t.body)).toEqual(['もう1台', 'こちら'])
    expect(replaced).toEqual(['focus'])
  })

  it('直していないときにもう1台の直しが来ても知らせない', async () => {
    const { e, drive, replaced } = await device(() => EARLY)
    await saveFocus(e, fromRows(['最初']))
    await e.push()
    drive.touch('focus.md', 'もう1台で\n')
    await e.sync()
    expect(e.getDoc('focus')!.text).toBe('もう1台で\n')
    expect(replaced).toEqual([])
  })

  it('themes.yaml が負けたときも知らせる', async () => {
    const { e, drive, replaced } = await device(() => EARLY)
    await addTheme(e, 'hobby', 'ギター')
    await e.push()
    await addTheme(e, 'hobby', 'こちらで足した')
    drive.touch('themes.yaml', 'university: []\nhobby:\n  - もう1台で\nlife: []\n')
    await e.sync()
    expect(themesOf(e).hobby).toEqual(['もう1台で'])
    expect(replaced).toEqual(['themes'])
    expect(REPLACED_TEXT.themes).toBe('テーマを別の端末の内容に合わせました')
  })

  it('知らせは今開いている画面の帯に出る(元に戻すは付けない)', () => {
    const got: string[] = []
    const off = onNotice((t) => got.push(t))
    showNotice(REPLACED_TEXT.focus)
    off()
    showNotice('出ない')
    expect(got).toEqual(['focus を別の端末の内容に合わせました'])
  })
})

describe('変換を確定する Enter', () => {
  const ev = (n: { isComposing?: boolean; keyCode?: number }, shiftKey = false) => ({ key: 'Enter', shiftKey, nativeEvent: n })

  it('足す欄: 変換を確定する Enter では足さない(↑ の扱いにしない)', () => {
    expect(isCommitEnter(ev({ keyCode: 13 }))).toBe(true)
    expect(isCommitEnter(ev({ isComposing: true, keyCode: 229 }))).toBe(false)
    expect(isCommitEnter(ev({ keyCode: 229 }))).toBe(false) // Safari は確定の Enter で isComposing が false になる
  })

  it('行の中: 変換を確定する Enter では打ち終えない', () => {
    expect(isRowEnter(ev({ keyCode: 13 }))).toBe(true)
    expect(isRowEnter(ev({ isComposing: true, keyCode: 229 }))).toBe(false)
    expect(isRowEnter(ev({ keyCode: 229 }))).toBe(false)
  })
})
