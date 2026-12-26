import { describe, expect, it } from 'vitest'
import { emptyForm } from '../add/form'
import type { Repeat, Task, Themes } from '../model/types'
import { buildAll, filterAll, glowOf, type AllView } from './build'
import {
  countTodo,
  flipArea,
  flipDate,
  flipKind,
  flipPriority,
  flipTheme,
  followThemes,
  isFiltered,
  matchedBy,
  matches,
  NO_FILTER,
  NOTHING_LEFT,
  prefillOf,
  tagsOf,
  type Filter,
} from './filter'

const TODAY = '2026-12-26'
const NOW = new Date('2026-12-26T12:00:00+09:00')
const THEMES: Themes = { order: ['university', 'study', 'hobby', 'life'], university: ['複素解析', '英語第八'], study: ['book'], hobby: ['book', 'Web開発'], life: [] }

let n = 0
function task(p: Partial<Task>): Task {
  n++
  return {
    id: `20261201-0000-${String(n).padStart(4, '0')}`,
    title: `t${n}`,
    status: 'todo',
    priority: 'soon',
    created: '2026-12-01T00:00:00+09:00',
    updated: '2026-12-01T00:00:00+09:00',
    body: '',
    ...p,
  }
}
function repeat(p: Partial<Repeat>): Repeat {
  n++
  return { id: `r${n}`, title: `r${n}`, section: 'everyday', created: `2026-12-01T00:00:00+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const f = (p: Partial<Filter>): Filter => ({ ...NO_FILTER, ...p })
const hits = (tasks: Task[], filter: Filter) => tasks.filter((t) => matches(t, filter)).map((t) => t.title)

describe('当てはまるか', () => {
  it('何も選んでいなければ全部', () => {
    expect(isFiltered(NO_FILTER)).toBe(false)
    expect(matches(task({}), NO_FILTER)).toBe(true)
  })

  it('同じ段はどれか、違う段は全部', () => {
    const list = [
      task({ title: 'a', priority: 'essential', kind: 'exam' }),
      task({ title: 'b', priority: 'soon', kind: 'exam' }),
      task({ title: 'c', priority: 'someday', kind: 'exam' }),
      task({ title: 'd', priority: 'soon' }),
    ]
    expect(hits(list, f({ priority: ['essential', 'soon'] }))).toEqual(['a', 'b', 'd'])
    expect(hits(list, f({ priority: ['essential', 'soon'], kind: ['exam'] }))).toEqual(['a', 'b'])
  })

  it('area と theme は1組。hobby と複素解析なら、趣味の全部と複素解析', () => {
    const list = [
      task({ title: '複素', area: 'university', theme: '複素解析' }),
      task({ title: '英語', area: 'university', theme: '英語第八' }),
      task({ title: '本', area: 'hobby', theme: 'book' }),
      task({ title: '趣味', area: 'hobby' }),
      task({ title: '生活', area: 'life' }),
    ]
    const ka = { area: 'university', name: '複素解析' } as const
    expect(hits(list, f({ area: ['hobby'], theme: [ka] }))).toEqual(['複素', '本', '趣味'])
    // テーマも選んだエリアは、そのテーマだけ
    expect(hits(list, f({ area: ['university', 'hobby'], theme: [ka] }))).toEqual(['複素', '本', '趣味'])
    expect(hits(list, f({ theme: [ka] }))).toEqual(['複素'])
  })

  it('同じ名前のテーマが2つのエリアにあっても、選んだエリアのものだけ', () => {
    const list = [task({ title: 's', area: 'study', theme: 'book' }), task({ title: 'h', area: 'hobby', theme: 'book' })]
    expect(hits(list, f({ theme: [{ area: 'hobby', name: 'book' }] }))).toEqual(['h'])
  })

  it('no area は、エリアの無いものだけ', () => {
    const list = [task({ title: 'x' }), task({ title: 'l', area: 'life' })]
    expect(hits(list, f({ area: ['no area'] }))).toEqual(['x'])
    expect(hits(list, f({ area: ['no area', 'life'] }))).toEqual(['x', 'l'])
    // テーマだけを選んだら、エリアの無いものは出さない
    expect(hits(list, f({ theme: [{ area: 'hobby', name: 'book' }] }))).toEqual([])
  })

  it('進める日は、何日かあるうちの1つでも当たればよい。やる日は見ない', () => {
    const list = [task({ title: 'p', progress: ['2026-12-27', '2026-12-29'] }), task({ title: 'd', do: '2026-12-29' })]
    expect(hits(list, f({ progress: ['2026-12-29', '2026-12-31'] }))).toEqual(['p'])
    expect(hits(list, f({ do: ['2026-12-29'] }))).toEqual(['d'])
  })

  it('過ぎた日も選べる。その日と同じ日だけで、「その日まで」ではない', () => {
    const list = [task({ title: 'old', do: '2026-12-20' }), task({ title: 'older', do: '2026-12-19' })]
    expect(hits(list, f({ do: ['2026-12-20'] }))).toEqual(['old'])
  })

  it('締切は一覧に出ている日で見る(0時ちょうどは前の日の 24:00)', () => {
    const t = task({ title: 'm', due: '2027-01-04', due_time: '00:00' })
    expect(hits([t], f({ due: ['2027-01-03'] }))).toEqual(['m'])
    expect(hits([t], f({ due: ['2027-01-04'] }))).toEqual([])
  })
})

const shape = (v: AllView) =>
  Object.fromEntries(v.periods.map((p) => [p.name, p.groups.map((g) => `${g.name}: ${g.items.map((i) => [i.row.title, ...i.kids.map((k) => k.title)].join('>')).join(', ')}`)]))
function show(tasks: Task[], filter: Filter, repeats: Repeat[] = []) {
  const input = { now: NOW, tasks, repeats }
  return filterAll(buildAll(input), input, filter)
}

describe('一覧を絞る', () => {
  it('当てはまらないものと、空になった見出しを落とすだけ。何も選んでいなければ同じもの', () => {
    const tasks = [task({ title: 'a', priority: 'essential', area: 'life' }), task({ title: 'b', area: 'life' }), task({ title: 'c', area: 'hobby' })]
    const input = { now: NOW, tasks, repeats: [] }
    const v = buildAll(input)
    expect(filterAll(v, input, NO_FILTER)).toBe(v)
    expect(shape(filterAll(v, input, f({ area: ['hobby'] })))).toEqual({ soon: ['hobby: c'] })
  })

  it('親だけ・子だけが当てはまっても、親子を一緒に出す。件数はそれ自身が当てはまるものだけ', () => {
    const parent = task({ title: '親', area: 'university', kind: 'exam' })
    const kid = task({ title: '子', area: 'university', parent: parent.id, do: TODAY })
    const other = task({ title: 'ほか', area: 'university' })
    const tasks = [parent, kid, other]
    expect(shape(show(tasks, f({ kind: ['exam'] })))).toEqual({ soon: ['university: 親>子'] })
    expect(shape(show(tasks, f({ do: [TODAY] })))).toEqual({ soon: ['university: 親>子'] })
    expect(countTodo(tasks, f({ do: [TODAY] }))).toBe(1)
    expect(countTodo(tasks, NO_FILTER)).toBe(3)
  })

  it('今日終えたものも当てはまれば残し、件数には数えない', () => {
    const tasks = [task({ title: '済', area: 'life', status: 'done', closed: '2026-12-26T10:00:00+09:00' }), task({ title: '残', area: 'life' }), task({ title: '外', area: 'hobby' })]
    expect(shape(show(tasks, f({ area: ['life'] })))).toEqual({ soon: ['life: 残, 済'] })
    expect(countTodo(tasks, f({ area: ['life'] }))).toBe(1)
  })

  it('たたんだときの1行は、当てはまる名前だけ', () => {
    const v = show([task({ title: 'a', area: 'life' }), task({ title: 'b', area: 'hobby' })], f({ area: ['life'] }))
    expect(v.periods[0].summary).toBe('a')
  })

  it('並べ替えの相手が消えたら、動かす範囲も外す', () => {
    const tasks = [task({ title: 'a', area: 'life', kind: 'exam' }), task({ title: 'b', area: 'life' })]
    const rowOf = (x: Filter) => show(tasks, x).periods[0].groups[0].items[0].row
    expect(rowOf(NO_FILTER).range).toBeTruthy()
    expect(rowOf(f({ kind: ['exam'] })).range).toBeUndefined()
  })

  it('繰り返しは area と theme だけなら当てはまるものを残し、日付・priority・kind を選んだら出さない', () => {
    const repeats = [repeat({ title: 'x', area: 'hobby', theme: 'book' }), repeat({ title: 'y', area: 'life' }), repeat({ title: 'z' })]
    const left = (x: Filter) => show([], x, repeats).repeats.flatMap((g) => g.lines.map((l) => l.title))
    expect(left(f({ area: ['hobby', 'no area'] })).sort()).toEqual(['x', 'z'])
    expect(left(f({ theme: [{ area: 'hobby', name: 'book' }] }))).toEqual(['x'])
    for (const p of [{ do: [TODAY] }, { progress: [TODAY] }, { due: [TODAY] }, { priority: ['soon'] }, { kind: ['exam'] }] as Partial<Filter>[]) {
      expect(left(f({ area: ['hobby'], ...p }))).toEqual([])
    }
  })

  it('日を決めてから並び直すまでは、決める前の日で見る。並び直すと消える', () => {
    const t = task({ title: 'a', do: '2026-12-28' })
    const input = { now: NOW, tasks: [t], repeats: [] }
    const only = f({ do: [TODAY] })
    expect(shape(filterAll(buildAll(input), input, only, new Map([[t.id, { do: TODAY, progress: undefined }]])))).toEqual({ soon: ['no area: a'] })
    expect(shape(filterAll(buildAll(input), input, only))).toEqual({})
  })

  it('絞っている間に見えている最後の1件を終えても、波は絞る前の一覧で決める', () => {
    const a = task({ title: 'a', area: 'life', kind: 'exam' })
    const b = task({ title: 'b', area: 'life' })
    const c = task({ title: 'c', area: 'hobby' })
    const input = { now: NOW, tasks: [a, b, c], repeats: [] }
    const v = buildAll(input)
    const seen = filterAll(v, input, f({ kind: ['exam'] }))
    expect(seen.periods.flatMap((p) => p.groups.flatMap((g) => g.items))).toHaveLength(1)
    const groupOf = (name: string) => v.periods[0].groups.find((g) => g.name === name)!
    expect(glowOf(v, groupOf('life'), `task:${a.id}`)).toBe('check')
    // エリアの最後の1件なら波、一覧の最後の1件なら青い波(今までどおり)
    expect(glowOf(v, groupOf('hobby'), `task:${c.id}`)).toBe('section')
    const one = buildAll({ ...input, tasks: [c] })
    expect(glowOf(one, one.periods[0].groups[0], `task:${c.id}`)).toBe('day')
  })
})

describe('札', () => {
  const labels = (x: Filter, today = TODAY) => tagsOf(x, THEMES, today).map((t) => t.label)

  it('シートの段とチップの順に並べる(押した順ではない)', () => {
    let x = flipKind(NO_FILTER, 'assignment')
    x = flipTheme(x, { area: 'hobby', name: 'book' })
    x = flipTheme(x, { area: 'university', name: '複素解析' })
    x = flipArea(x, 'no area')
    x = flipArea(x, 'life')
    x = flipPriority(x, 'someday')
    x = flipPriority(x, 'essential')
    x = flipDate(x, 'due', '2026-12-31')
    x = flipDate(x, 'progress', '2026-12-28')
    x = flipDate(x, 'do', '2026-12-20')
    x = flipDate(x, 'do', '2026-12-27')
    x = flipDate(x, 'do', TODAY)
    expect(labels(x)).toEqual(['do today', 'do tomorrow', 'do 12/20', 'progress 12/28', 'deadline 12/31', 'essential', 'someday', 'life', 'no area', '複素解析', 'book', 'assignment'])
  })

  it('テーマも選んだエリアは、エリアの札を出さない。テーマを外すとエリアの札に戻る', () => {
    const x = f({ area: ['university', 'hobby'], theme: [{ area: 'university', name: '複素解析' }] })
    expect(labels(x)).toEqual(['hobby', '複素解析'])
    expect(labels(tagsOf(x, THEMES, TODAY)[1].remove)).toEqual(['university', 'hobby'])
  })

  it('× はその1つだけ外す', () => {
    const x = f({ do: [TODAY, '2026-12-27'], priority: ['soon'] })
    expect(tagsOf(x, THEMES, TODAY)[0].remove).toEqual(f({ do: ['2026-12-27'], priority: ['soon'] }))
  })

  it('日をまたぐと today の札は日付に変わり、指す日は変わらない', () => {
    const x = f({ do: [TODAY, '2026-12-27'] })
    expect(labels(x, '2026-12-27')).toEqual(['do today', 'do 12/26'])
    expect(x.do).toEqual([TODAY, '2026-12-27'])
  })

  it('当てはまるものが無いときの文', () => {
    const text = (x: Filter) => matchedBy(tagsOf(x, THEMES, TODAY)) + NOTHING_LEFT
    expect(text(f({ theme: [{ area: 'university', name: '複素解析' }] }))).toBe('複素解析に当てはまる残りはありません')
    expect(text(f({ priority: ['soon', 'someday'] }))).toBe('選んだものに当てはまる残りはありません')
  })
})

describe('テーマの名前の変更', () => {
  const x = f({ theme: [{ area: 'hobby', name: 'book' }] })
  it('名前を変えたら新しい名前にする。同じ名前の別のエリアのものは変えない', () => {
    const themes = { ...THEMES, hobby: ['本', 'Web開発'] }
    expect(followThemes(x, themes, [{ area: 'hobby', from: 'book', to: '本' }]).theme).toEqual([{ area: 'hobby', name: '本' }])
    expect(followThemes(x, THEMES, [{ area: 'study', from: 'book', to: '本' }])).toBe(x)
  })
  it('無くなったテーマは外す。変わらなければ同じものを返す', () => {
    expect(followThemes(x, { ...THEMES, hobby: [] }, []).theme).toEqual([])
    expect(followThemes(x, THEMES, [])).toBe(x)
  })
})

describe('追加シートに先に入れるもの', () => {
  it('1つだけ選んだ段を入れる', () => {
    expect(prefillOf(f({ do: ['2026-12-27'], progress: ['2026-12-29'], due: ['2026-12-31'], priority: ['essential'], area: ['life'] }), TODAY)).toEqual({
      do: '2026-12-27',
      progress: ['2026-12-29'],
      due: '2026-12-31',
      priority: 'essential',
      area: 'life',
    })
    expect({ ...emptyForm(), ...prefillOf(NO_FILTER, TODAY) }).toEqual(emptyForm())
  })
  it('2つ以上選んだ段・過ぎた日・no area は入れない', () => {
    expect(prefillOf(f({ do: [TODAY, '2026-12-27'], due: ['2026-12-20'], priority: ['soon', 'someday'], area: ['no area'] }), TODAY)).toEqual({})
    // エリアとテーマは1組なので、別のエリアも選んでいれば2つ
    expect(prefillOf(f({ area: ['hobby'], theme: [{ area: 'university', name: '複素解析' }] }), TODAY)).toEqual({})
  })
  it('テーマを入れるときはエリアも入れる', () => {
    expect(prefillOf(f({ area: ['university'], theme: [{ area: 'university', name: '複素解析' }], kind: ['exam'] }), TODAY)).toEqual({ area: 'university', theme: '複素解析', kind: 'exam' })
  })
  it('kind は、エリアが university か study になるときだけ', () => {
    expect(prefillOf(f({ kind: ['exam'] }), TODAY)).toEqual({})
    expect(prefillOf(f({ kind: ['exam'], area: ['hobby'] }), TODAY)).toEqual({ area: 'hobby' })
    expect(prefillOf(f({ kind: ['exam'], area: ['study'] }), TODAY)).toEqual({ area: 'study', kind: 'exam' })
  })
  it('do と progress が同じ日なら do だけ', () => {
    expect(prefillOf(f({ do: [TODAY], progress: [TODAY] }), TODAY)).toEqual({ do: TODAY })
  })
})
