import { describe, expect, it } from 'vitest'
import { ParseError, splitFrontmatter } from './frontmatter'
import {
  emptyThemes,
  fullAreaOrder,
  memoTitle,
  parseFocus,
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseTask,
  parseThemes,
  repeatDoneFileName,
  serializeFocus,
  serializeMemo,
  serializeRepeat,
  serializeRepeatDone,
  serializeTask,
  serializeThemes,
} from './files'
import type { Memo, Repeat, RepeatDone, Task, Themes } from './types'

const fullTask: Task = {
  id: '20261216-2108-a3f9',
  title: 'レポート: 線形代数 #3',
  status: 'done',
  priority: 'essential',
  do: '2026-12-17',
  due: '2026-12-18',
  due_time: '09:30',
  area: 'university',
  theme: '線形代数',
  kind: 'assignment',
  parent: '20261215-0900-0001',
  created: '2026-12-16T21:08:15+09:00',
  updated: '2026-12-17T10:30:15+09:00',
  closed: '2026-12-17T10:30:15+09:00',
  body: '- [ ] 問1\n- [x] 問2\n\n## メモ\n本文',
}

describe('タスク', () => {
  it('全部の項目が書き出し→読み戻しで同じになる', () => {
    expect(parseTask(serializeTask(fullTask))).toEqual(fullTask)
  })

  it('仕様書の順で書き、空の項目は書かない', () => {
    const t: Task = {
      id: '20261217-1030-00ff',
      title: '接続テスト',
      status: 'todo',
      priority: 'soon',
      created: '2026-12-17T10:30:15+09:00',
      updated: '2026-12-17T10:30:15+09:00',
      body: '',
    }
    expect(serializeTask(t)).toBe(
      [
        '---',
        'id: 20261217-1030-00ff',
        'title: 接続テスト',
        'status: todo',
        'priority: soon',
        'created: 2026-12-17T10:30:15+09:00',
        'updated: 2026-12-17T10:30:15+09:00',
        '---',
        '',
      ].join('\n'),
    )
    expect(parseTask(serializeTask(t))).toEqual(t)
  })

  it('書いた文字を読んでもう一度書くと同じ文字になる', () => {
    const text = serializeTask(fullTask)
    expect(serializeTask(parseTask(text))).toBe(text)
  })

  it('日付・時刻・日時は引用符なしの文字で書き、文字のまま読む', () => {
    const text = serializeTask(fullTask)
    expect(text).toContain('\ndo: 2026-12-17\n')
    expect(text).toContain('\ndue_time: 09:30\n')
    expect(text).toContain('\ncreated: 2026-12-16T21:08:15+09:00\n')
    expect(typeof parseTask(text).due_time).toBe('string')
  })

  it('数や true に見える題名は引用符で守る', () => {
    for (const title of ['123', 'true', 'null', '2026-12-17', '- 箇条', '#3']) {
      const t = { ...fullTask, title }
      expect(parseTask(serializeTask(t)).title).toBe(title)
    }
  })

  it('知らない項目は消さずに後ろに残す', () => {
    const text = serializeTask(fullTask).replace('closed:', 'source: muse\nclosed:')
    const t = parseTask(text)
    expect(t.extra).toEqual({ source: 'muse' })
    expect(serializeTask(t)).toContain('\nsource: muse\n---\n')
    expect(parseTask(serializeTask(t))).toEqual(t)
  })

  it('CRLF や BOM のファイルも読める', () => {
    const text = '﻿' + serializeTask(fullTask).replace(/\n/g, '\r\n')
    expect(parseTask(text)).toEqual(fullTask)
  })

  it('決まりと違う値は ParseError', () => {
    const base = serializeTask(fullTask)
    expect(() => parseTask(base.replace('status: done', 'status: doing'))).toThrow(ParseError)
    expect(() => parseTask(base.replace('do: 2026-12-17', 'do: 2026-1-7'))).toThrow(/do/)
    expect(() => parseTask(base.replace('updated: 2026-12-17T10:30:15+09:00', 'updated: 2026-12-17T10:30+09:00'))).toThrow(/updated/)
    expect(() => parseTask(base.replace(/^title: .*\n/m, ''))).toThrow(/title/)
    expect(() => parseTask('id: x\n')).toThrow(ParseError)
  })

  it('本文の --- は frontmatter の終わりと間違えない', () => {
    const t = { ...fullTask, body: '上\n\n---\n\n下' }
    expect(parseTask(serializeTask(t))).toEqual(t)
  })
})

describe('繰り返し', () => {
  const hobby: Repeat = {
    id: '20261216-2200-beef',
    title: 'ギター',
    section: 'hobbies',
    target_min: 180,
    goal: '1曲通して弾く',
    tier: 'main',
    pauses: [{ from: '2026-10-01', to: '2026-10-10' }, { from: '2026-12-15' }],
    area: 'hobby',
    theme: '音楽',
    created: '2026-12-16T22:00:00+09:00',
    updated: '2026-12-17T08:00:00+09:00',
    body: 'メニュー',
  }
  const weekly: Repeat = {
    id: '20261216-2201-cafe',
    title: '筋トレ',
    section: 'weekly',
    days: ['mon', 'thu'],
    created: '2026-12-16T22:01:00+09:00',
    updated: '2026-12-16T22:01:00+09:00',
    body: '',
  }

  it('書き出し→読み戻しで同じになる', () => {
    expect(parseRepeat(serializeRepeat(hobby))).toEqual(hobby)
    expect(parseRepeat(serializeRepeat(weekly))).toEqual(weekly)
  })

  it('pauses は from の順に、to は決まっているときだけ書く。空なら書かない', () => {
    const text = serializeRepeat({ ...hobby, pauses: [...hobby.pauses!].reverse() })
    expect(text).toMatch(/\npauses:\n  - from: "?2026-10-01"?\n    to: "?2026-10-10"?\n  - from: "?2026-12-15"?\narea:/)
    expect(serializeRepeat({ ...hobby, pauses: [] })).not.toContain('pauses')
    expect(serializeRepeat({ ...hobby, pauses: [{ from: '2026-12-15', to: '2026-12-15' }] })).not.toContain('pauses')
  })

  it('日付が決まりと違う期間・from の無い期間は ParseError', () => {
    const text = serializeRepeat(hobby)
    expect(() => parseRepeat(text.replace(/2026-10-10/, '2026/10/10'))).toThrow(ParseError)
    expect(() => parseRepeat(text.replace(/2026-12-15/, 'きのう'))).toThrow(/pauses 2件目/)
    expect(() => parseRepeat(text.replace(/  - from: "?2026-12-15"?/, '  - to: 2026-12-20'))).toThrow(/from/)
  })

  it('前の paused: true は updated の日(朝4時の決まり)から休んでいるとして読む。false は無いのと同じ', () => {
    const old = (paused: boolean, updated = '2026-12-16T22:01:00+09:00') =>
      parseRepeat(serializeRepeat({ ...weekly, updated }).replace('\ncreated:', `\npaused: ${paused}\nmood: 5\ncreated:`))
    expect(old(true).pauses).toEqual([{ from: '2026-12-16' }])
    expect(old(true, '2026-12-17T03:59:00+09:00').pauses).toEqual([{ from: '2026-12-16' }])
    expect('pauses' in old(false)).toBe(false)
    // 次に書くときは pauses になり、paused は残らない。知らない項目は残る
    const text = serializeRepeat(old(true))
    expect(text).not.toContain('paused')
    expect(text).toContain('mood: 5')
    expect(parseRepeat(text)).toEqual(old(true))
  })

  it('days は並びで書き、mon〜sun 以外は ParseError', () => {
    const text = serializeRepeat(weekly)
    expect(text).toContain('days:\n  - mon\n  - thu\n')
    expect(() => parseRepeat(text.replace('  - thu', '  - thursday'))).toThrow(/days/)
  })
})

describe('繰り返しの完了', () => {
  const done: RepeatDone = {
    repeat: '20261216-2200-beef',
    title: 'ギター',
    date: '2026-12-17',
    log: [
      { at: '2026-12-17T08:00:00+09:00', min: 30 },
      { at: '2026-12-18T01:30:00+09:00', min: 45 },
    ],
    body: '',
  }

  it('ファイル名は「繰り返しのid_日付.md」', () => {
    expect(repeatDoneFileName(done.repeat, done.date)).toBe('20261216-2200-beef_2026-12-17.md')
  })

  it('書き出し→読み戻しで同じになる', () => {
    expect(parseRepeatDone(serializeRepeatDone(done))).toEqual(done)
    const noLog: RepeatDone = { repeat: 'r', title: '筋トレ', date: '2026-12-17', body: '' }
    expect(parseRepeatDone(serializeRepeatDone(noLog))).toEqual(noLog)
  })

  it('log は at と min の並び', () => {
    expect(serializeRepeatDone(done)).toContain(
      'log:\n  - at: 2026-12-17T08:00:00+09:00\n    min: 30\n',
    )
  })
})

describe('メモ', () => {
  const memo: Memo = { id: '20261217-1100-1234', created: '2026-12-17T11:00:05+09:00', updated: '2026-12-17T11:05:00+09:00', body: '題名\n本文1\n本文2' }
  it('書き出し→読み戻しで同じになり、1行目が題名', () => {
    expect(parseMemo(serializeMemo(memo))).toEqual(memo)
    expect(memoTitle(memo)).toBe('題名')
    expect(serializeMemo(memo)).toBe('---\nid: 20261217-1100-1234\ncreated: 2026-12-17T11:00:05+09:00\nupdated: 2026-12-17T11:05:00+09:00\n---\n題名\n本文1\n本文2\n')
  })
})

describe('focus', () => {
  it('1行1つ、# で始まる行は小見出し、順を保つ', () => {
    const text = '# 大学\n単位を落とさない\n# 趣味\n毎日ギター\n'
    const lines = parseFocus(text)
    expect(lines).toEqual([
      { heading: true, text: '大学' },
      { heading: false, text: '単位を落とさない' },
      { heading: true, text: '趣味' },
      { heading: false, text: '毎日ギター' },
    ])
    expect(serializeFocus(lines)).toBe(text)
    expect(parseFocus(serializeFocus(lines))).toEqual(lines)
  })
  it('空の行は捨てる。0件なら空のファイル', () => {
    expect(parseFocus('a\n\n  \nb')).toEqual([
      { heading: false, text: 'a' },
      { heading: false, text: 'b' },
    ])
    expect(serializeFocus([])).toBe('')
  })
})

describe('テーマ', () => {
  const themes: Themes = { university: ['線形代数', '英語'], study: [], hobby: ['Web開発'], life: [], order: ['university', 'study', 'hobby', 'life'] }
  it('エリアごとの並びで書き、空のエリアは書かない', () => {
    expect(serializeThemes(themes)).toBe('university:\n  - 線形代数\n  - 英語\nhobby:\n  - Web開発\n')
    expect(parseThemes(serializeThemes(themes))).toEqual(themes)
    expect(parseThemes('')).toEqual({ university: [], study: [], hobby: [], life: [], order: ['university', 'study', 'hobby', 'life'] })
  })
  it('知らないエリアは ParseError', () => {
    expect(() => parseThemes('work:\n  - x\n')).toThrow(ParseError)
  })
  it('study も読み書きできる', () => {
    const t = parseThemes('study:\n  - TOEIC\n')
    expect(t.study).toEqual(['TOEIC'])
    expect(serializeThemes(t)).toBe('study:\n  - TOEIC\n')
  })
})

describe('エリアの順(themes.yaml のエリアの順)', () => {
  it('最初の順は university → study → hobby → life。study の無い今までのファイルも同じ', () => {
    expect(parseThemes('').order).toEqual(['university', 'study', 'hobby', 'life'])
    expect(parseThemes('university:\n  - 英語\nhobby:\n  - ギター\nlife: []\n').order).toEqual(['university', 'study', 'hobby', 'life'])
  })
  it('書いていないエリアは、最初の順ですぐ前のエリアのあとに入る', () => {
    expect(fullAreaOrder(['life', 'university'])).toEqual(['life', 'university', 'study', 'hobby'])
    expect(fullAreaOrder(['hobby'])).toEqual(['university', 'study', 'hobby', 'life'])
    expect(fullAreaOrder([])).toEqual(['university', 'study', 'hobby', 'life'])
  })
  it('並べ替えた順で書き、読み直すと同じ順。順が変わるときだけ空のエリアを [] で書く', () => {
    const t = { ...emptyThemes(), hobby: ['ギター'], university: ['英語'], order: ['life', 'hobby', 'university', 'study'] as Themes['order'] }
    const text = serializeThemes(t)
    expect(text).toBe('life: []\nhobby:\n  - ギター\nuniversity:\n  - 英語\n')
    expect(parseThemes(text)).toEqual(t)
    // 最初の順で空のエリアは書かない(今までと同じ中身)
    expect(serializeThemes({ ...emptyThemes(), hobby: ['ギター'] })).toBe('hobby:\n  - ギター\n')
    expect(serializeThemes(emptyThemes())).toBe('')
    // テーマが無くても順を変えたら書く
    const moved = serializeThemes({ ...emptyThemes(), order: ['study', 'university', 'hobby', 'life'] })
    expect(parseThemes(moved).order).toEqual(['study', 'university', 'hobby', 'life'])
  })
  it('タスクのエリアに study を書ける', () => {
    const task = parseTask(serializeTask({ ...fullTask, area: 'study' }))
    expect(task.area).toBe('study')
  })
})

describe('frontmatter', () => {
  it('本文がないとき', () => {
    expect(splitFrontmatter('---\nid: a\n---\n')).toEqual({ fields: { id: 'a' }, body: '' })
    expect(splitFrontmatter('---\nid: a\n---')).toEqual({ fields: { id: 'a' }, body: '' })
  })
})
