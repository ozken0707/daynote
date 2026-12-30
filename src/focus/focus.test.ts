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
import { focusSummary } from '../today/sections'
import { isCommitEnter } from '../add/form'
import { dropIndex, fromRows, isHeading, isRowEnter, move, toRows } from './rows'

const NOW = new Date('2026-12-18T10:00:00+09:00')

async function setup() {
  const drive = new FakeDrive()
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return { e, drive }
}

describe('シートの行と focus.md', () => {
  it('# の行は小見出し。行の順が並び順', () => {
    const lines = fromRows(['# 冬休み', '冬休みの終わりまでに task-hub を形にする', '#毎日', '毎日少しずつ英語に触れる'])
    expect(lines).toEqual([
      { heading: true, text: '冬休み' },
      { heading: false, text: '冬休みの終わりまでに task-hub を形にする' },
      { heading: true, text: '毎日' },
      { heading: false, text: '毎日少しずつ英語に触れる' },
    ])
    expect(toRows(lines)).toEqual(['# 冬休み', '冬休みの終わりまでに task-hub を形にする', '# 毎日', '毎日少しずつ英語に触れる'])
    expect(isHeading('# 冬休み')).toBe(true)
    expect(isHeading('冬休み #1')).toBe(false)
  })

  it('空の行と、# だけの行は落とす。貼った改行は行を分ける', () => {
    expect(fromRows(['', '  ', 'a', '#', '# ', 'b\nc'])).toEqual([
      { heading: false, text: 'a' },
      { heading: false, text: 'b' },
      { heading: false, text: 'c' },
    ])
  })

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
    expect(focusOf(e)).toEqual([])
  })

  it('focus.md が無くて行も無ければ何も書かない', async () => {
    const { e } = await setup()
    expect(await saveFocus(e, [])).toBe(false)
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

  it('たたんだときのまとめは飾りを外した字', () => {
    expect(focusSummary([{ heading: true, text: '**冬休み**' }, { heading: false, text: 'a' }])).toBe('冬休み · 1件')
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

describe('2台で直したとき(ファイル全体で後から直したほうを残す)', () => {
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

  it('こちらの focus.md が後からの直しに負けたら知らせる(行の単位では合わせない)', async () => {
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
