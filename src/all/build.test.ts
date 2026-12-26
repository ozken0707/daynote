import { describe, expect, it } from 'vitest'
import type { Repeat, Task } from '../model/types'
import { reorderSection } from '../model/repeatOrder'
import { allSortKey, dueText } from '../today/sections'
import { allRowDate, buildAll, repeatGroups, repeatSub, rowsOfGroup, type AllView } from './build'

const TODAY = '2026-12-15'
const titles = (gs: ReturnType<typeof repeatGroups>) => Object.fromEntries(gs.map((g) => [g.name, g.lines.map((l) => l.title)]))

const at = (s: string) => new Date(s)
const NOW = at('2026-12-15T12:00:00+09:00') // tue

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: '2026-12-01T00:00:00+09:00', updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
function repeat(p: Partial<Repeat>): Repeat {
  n++
  return { id: `r${String(n).padStart(4, '0')}`, title: `r${n}`, section: 'everyday', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const all = (tasks: Task[], now = NOW) => buildAll({ now, tasks, repeats: [] })
/** 時期 → エリア → 行の名前(子は > を付ける) */
const shape = (v: AllView) =>
  Object.fromEntries(
    v.periods.map((p) => [p.name, Object.fromEntries(p.groups.map((g) => [g.name, g.items.flatMap((i) => [i.row.title, ...i.kids.map((k) => `>${k.title}`)])]))]),
  )

describe('時期とエリアで分ける', () => {
  it('時期ごとにエリアでまとめ、エリアなしは no area。空の時期・エリアは出さない', () => {
    const v = all([
      task({ title: 'a', priority: 'essential', area: 'university' }),
      task({ title: 'b', priority: 'soon', area: 'life' }),
      task({ title: 'c', priority: 'soon' }),
      task({ title: 'd', priority: 'soon', area: 'university' }),
    ])
    expect(shape(v)).toEqual({ essential: { university: ['a'] }, soon: { university: ['d'], life: ['b'], 'no area': ['c'] } })
    expect(v.periods.map((p) => p.name)).toEqual(['essential', 'soon'])
  })

  it('エリアのまとまりは themes.yaml のエリアの順(study も)。no area はいつも最後', () => {
    const tasks = [
      task({ title: 'u', area: 'university' }),
      task({ title: 's', area: 'study' }),
      task({ title: 'n' }),
      task({ title: 'h', area: 'hobby' }),
      task({ title: 'l', area: 'life' }),
    ]
    const names = (v: AllView) => v.periods[0].groups.map((g) => g.name)
    expect(names(all(tasks))).toEqual(['university', 'study', 'hobby', 'life', 'no area'])
    const moved = buildAll({ now: NOW, tasks, repeats: [], areaOrder: ['life', 'study', 'hobby', 'university'] })
    expect(names(moved)).toEqual(['life', 'study', 'hobby', 'university', 'no area'])
  })

  it('エリアの中は締切 → やる日 → 作った順。締切のあるものが先', () => {
    const v = all([
      task({ title: 'none' }),
      task({ title: 'due19', due: '2026-12-19', do: '2026-12-18' }),
      task({ title: 'do17', do: '2026-12-17' }),
      task({ title: 'over', due: '2026-12-13' }),
    ])
    expect(shape(v).soon['no area']).toEqual(['over', 'due19', 'do17', 'none'])
  })

  it('子は親の下に出す。子の時期・エリアが違っても親と同じ所', () => {
    const p = task({ title: 'parent', priority: 'someday', area: 'life' })
    const v = all([p, task({ title: 'kid2', parent: p.id, priority: 'essential', do: '2026-12-18' }), task({ title: 'kid1', parent: p.id, do: '2026-12-16' })])
    expect(shape(v)).toEqual({ someday: { life: ['parent', '>kid1', '>kid2'] } })
    // 子の補足は出さない
    expect(v.periods[0].groups[0].items[0].kids.every((k) => k.sub === undefined)).toBe(true)
  })

  it('親が出ていない子は、自分の時期・エリアに親の名前を補足にして出す', () => {
    const p = task({ title: 'old', status: 'done', closed: '2026-12-10T10:00:00+09:00' })
    const v = all([p, task({ title: 'kid', parent: p.id, area: 'hobby' })])
    expect(shape(v)).toEqual({ soon: { hobby: ['kid'] } })
    expect(v.periods[0].groups[0].items[0].row.sub).toBe('old')
  })

  it('補足はテーマと種類だけ(エリアは見出しにあるので書かない)', () => {
    const v = all([task({ area: 'university', theme: '論理回路', kind: 'exam' }), task({ area: 'life' })])
    const subs = v.periods[0].groups.map((g) => g.items[0].row.sub)
    expect(subs).toEqual(['論理回路 · exam', undefined])
  })
})

describe('完了・やめたにしたもの', () => {
  const doneToday = task({ title: 'done', status: 'done', closed: '2026-12-15T09:00:00+09:00' })
  const droppedToday = task({ title: 'dropped', status: 'dropped', closed: '2026-12-15T11:00:00+09:00' })
  const doneYesterday = task({ title: 'old', status: 'done', closed: '2026-12-14T20:00:00+09:00' })
  const todo = task({ title: 'todo' })

  it('その日のうちは線を引いて残し(下へ)、翌日には出さない', () => {
    const v = all([doneToday, droppedToday, doneYesterday, todo])
    const rows = v.periods[0].groups[0].items.map((i) => i.row)
    expect(rows.map((r) => [r.title, r.done])).toEqual([
      ['todo', false],
      ['done', true],
      ['dropped', true],
    ])
    expect(shape(all([doneToday, droppedToday], at('2026-12-16T05:00:00+09:00')))).toEqual({})
  })

  it('夜中の0〜4時に終えたものは前の日として数える', () => {
    const late = task({ title: 'late', status: 'done', closed: '2026-12-16T02:00:00+09:00' })
    expect(shape(all([late], at('2026-12-16T03:00:00+09:00')))).toEqual({ soon: { 'no area': ['late'] } })
    expect(shape(all([late], at('2026-12-16T04:30:00+09:00')))).toEqual({})
  })

  it('たたんだときの1行は未完了の親だけを · でつなぐ', () => {
    const p = task({ title: 'p', priority: 'someday' })
    const v = all([p, task({ title: 'k', parent: p.id }), task({ title: 'q', priority: 'someday', area: 'life' }), { ...doneToday, priority: 'someday' }])
    // エリアの順(life → no area)
    expect(v.periods[0].summary).toBe('q · p')
  })

  it('rowsOfGroup は子もふくめて並べる', () => {
    const p = task({ title: 'p' })
    const v = all([p, task({ title: 'k', parent: p.id })])
    expect(rowsOfGroup(v.periods[0].groups[0]).map((r) => r.title)).toEqual(['p', 'k'])
  })
})

describe('行の右の2段(期限とやる日)', () => {
  it('期限だけ・やる日だけ・両方', () => {
    expect(allRowDate(task({ due: '2026-12-22' }), NOW)).toEqual({ main: '12/22', extra: undefined, doAt: undefined, color: 'accent' })
    expect(allRowDate(task({ do: '2026-12-16' }), NOW)).toEqual({ main: ' ', extra: 'tomorrow', doAt: 'extra' })
    expect(allRowDate(task({ due: '2026-12-19', do: '2026-12-18' }), NOW)).toEqual({ main: 'saturday', extra: 'friday', doAt: 'extra', color: 'accent' })
    expect(allRowDate(task({}), NOW)).toBeUndefined()
  })
  it('期限を過ぎたら上の期限を橙にするだけで、下はやる日のまま(過ぎた日数は出さない)', () => {
    expect(allRowDate(task({ due: '2026-12-12', do: '2026-12-11' }), NOW)).toEqual({ main: '12/12', extra: '12/11', doAt: 'extra', color: 'warn' })
    expect(allRowDate(task({ due: '2026-12-12' }), NOW)).toEqual({ main: '12/12', extra: undefined, doAt: undefined, color: 'warn' })
  })
  it('今日までなら橙。時刻つきなら期限の横に時刻、下はやる日', () => {
    expect(allRowDate(task({ due: '2026-12-15', due_time: '23:59', do: '2026-12-14' }), NOW)).toEqual({ main: 'today 23:59', extra: '12/14', doAt: 'extra', color: 'warn' })
    expect(allRowDate(task({ due: '2026-12-15', do: '2026-12-14' }), NOW)).toEqual({ main: 'today', extra: '12/14', doAt: 'extra', color: 'warn' })
    // 時刻を過ぎても同じ日のうちは同じ形
    expect(allRowDate(task({ due: '2026-12-15', due_time: '09:00' }), NOW)).toEqual({ main: 'today 09:00', extra: undefined, doAt: undefined, color: 'warn' })
    // 先の日の時刻は出さない
    expect(allRowDate(task({ due: '2026-12-20', due_time: '10:00' }), NOW)).toEqual({ main: 'sunday 10:00', extra: undefined, doAt: undefined, color: 'accent' })
  })
})

describe('repeats', () => {
  it('everyday → weekly → hobbies → other の小見出しに分け、空の小見出しは出さない。その中は作った順', () => {
    const gs = repeatGroups([
      repeat({ title: 'o', section: 'other' }),
      repeat({ title: 'h', section: 'hobbies', target_min: 120 }),
      repeat({ title: 'e2' }),
      repeat({ title: 'e3' }),
    ], undefined, TODAY)
    expect(titles(gs)).toEqual({ everyday: ['e2', 'e3'], hobbies: ['h'], other: ['o'] })
    expect(gs.map((g) => g.name)).toEqual(['everyday', 'hobbies', 'other'])
  })
  it('2行目: テーマ(無ければエリア) · 補足。区分の名前は書かない。何も無ければ1行', () => {
    expect(repeatSub(repeat({}))).toBeUndefined()
    expect(repeatSub(repeat({ area: 'life' }))).toBe('life')
    expect(repeatSub(repeat({ area: 'life', theme: '朝' }))).toBe('朝')
    expect(repeatSub(repeat({ section: 'weekly', days: ['mon', 'thu'], area: 'university' }))).toBe('university · mon · thu')
    expect(repeatSub(repeat({ section: 'weekly', days: ['mon'] }))).toBe('mon')
    // hobbies はエリアを書かず、週の目標は 2.5h/week
    expect(repeatSub(repeat({ section: 'hobbies', target_min: 180, tier: 'sub', area: 'hobby', theme: 'ギター' }))).toBe('ギター · 3.0h/week · sub')
    expect(repeatSub(repeat({ section: 'hobbies', target_min: 150, tier: 'main', area: 'hobby' }))).toBe('2.5h/week · main')
    expect(repeatSub(repeat({ section: 'other', theme: '余裕があれば' }))).toBe('余裕があれば')
    expect(repeatSub(repeat({ section: 'other' }))).toBeUndefined()
  })
  it('休止中は小見出しの一番下。hobbies は区分をまたぐ。休止中どうしは repeat-order.yaml の順で、動かせない', () => {
    const main = repeat({ title: 'main', section: 'hobbies', tier: 'main', pauses: [{ from: '2026-12-15' }] })
    const main2 = repeat({ title: 'main2', section: 'hobbies', tier: 'main' })
    const sub = repeat({ title: 'sub', section: 'hobbies', tier: 'sub', pauses: [{ from: '2026-12-10', to: '2027-02-08' }] })
    const tr = repeat({ title: 'tr', section: 'hobbies', tier: 'training' })
    const e1 = repeat({ title: 'e1', pauses: [{ from: '2026-12-01' }] })
    const e2 = repeat({ title: 'e2', pauses: [{ from: '2026-12-01' }] })
    const e3 = repeat({ title: 'e3' })
    const e4 = repeat({ title: 'e4' })
    const list = [main, main2, sub, tr, e1, e2, e3, e4]
    const order = { everyday: [e2.id, e4.id, e1.id, e3.id], weekly: [], hobbies: [], other: [] }
    const gs = repeatGroups(list, order, TODAY)
    expect(titles(gs)).toEqual({ everyday: ['e4', 'e3', 'e2', 'e1'], hobbies: ['main2', 'tr', 'main', 'sub'] })
    expect(gs[1].lines.map((l) => l.paused)).toEqual([undefined, undefined, 'since 12/15', 'resume 2/8'])
    // 動かせる相手は休止していないものだけ
    expect(gs[0].lines.map((l) => l.range)).toEqual(['everyday', 'everyday', undefined, undefined])
    expect(gs[1].lines.map((l) => l.range)).toEqual([undefined, undefined, undefined, undefined])
    // 再開した(再開の日になった)ら元の順
    expect(titles(repeatGroups([e1, e2, e3, e4].map((r) => ({ ...r, pauses: undefined })), order, TODAY))).toEqual({ everyday: ['e2', 'e4', 'e1', 'e3'] })
    expect(titles(repeatGroups([main2, sub, tr], order, '2027-02-08'))).toEqual({ hobbies: ['main2', 'sub', 'tr'] })
    // ほかの行を入れ替えても、休止中の位置はそのまま
    expect(reorderSection(order, list, 'everyday', [e3.id, e4.id]).everyday).toEqual([e2.id, e3.id, e1.id, e4.id])
  })
})

describe('repeats の並び', () => {
  it('ファイルが無ければ今日画面と同じ: hobbies は main → sub → training、その中は作った順', () => {
    const gs = repeatGroups([
      repeat({ title: 'tr', section: 'hobbies', tier: 'training' }),
      repeat({ title: 'o', section: 'other' }),
      repeat({ title: 'sub', section: 'hobbies', tier: 'sub' }),
      repeat({ title: 'main', section: 'hobbies' }),
      repeat({ title: 'e', section: 'everyday' }),
    ], undefined, TODAY)
    expect(titles(gs)).toEqual({ everyday: ['e'], hobbies: ['main', 'sub', 'tr'], other: ['o'] })
  })
  it('repeat-order.yaml の順。ファイルに無いものは後ろに作った順', () => {
    const a = repeat({ title: 'a' })
    const b = repeat({ title: 'b' })
    const c = repeat({ title: 'c' })
    const d = repeat({ title: 'd' })
    const gs = repeatGroups([a, b, c, d], { everyday: [c.id, a.id], weekly: [], hobbies: [], other: [] }, TODAY)
    expect(titles(gs)).toEqual({ everyday: ['c', 'a', 'b', 'd'] })
  })
})

describe('夜中0時ちょうどの締切(すべて画面の行の右)', () => {
  it('前の日の 24:00 と出す。00:01 と日付だけは時計どおり', () => {
    expect(allRowDate(task({ due: '2026-12-16', due_time: '00:00' }), NOW)).toEqual({ main: 'today 24:00', extra: undefined, doAt: undefined, color: 'warn' })
    expect(allRowDate(task({ due: '2026-12-20', due_time: '00:00' }), NOW)).toEqual({ main: 'saturday 24:00', extra: undefined, doAt: undefined, color: 'accent' })
    expect(allRowDate(task({ due: '2026-12-16', due_time: '00:01' }), NOW)).toEqual({ main: 'today 00:01', extra: undefined, doAt: undefined, color: 'warn' })
    expect(allRowDate(task({ due: '2026-12-16' }), NOW)).toEqual({ main: 'tomorrow', extra: undefined, doAt: undefined, color: 'accent' })
  })
  it('並びは、同じ日の時刻つきの最後。時刻なしはその後', () => {
    const list = [task({ title: 'なし', due: '2026-12-17' }), task({ title: '3:00', due: '2026-12-18', due_time: '03:00' }), task({ title: '24:00', due: '2026-12-18', due_time: '00:00' }), task({ title: '23:59', due: '2026-12-17', due_time: '23:59' }), task({ title: '締切なし' })]
    const sorted = list.map((t) => ({ t, k: allSortKey(t, false) })).sort((a, b) => a.k.localeCompare(b.k))
    expect(sorted.map((x) => x.t.title)).toEqual(['23:59', '24:00', '3:00', 'なし', '締切なし'])
  })
})

describe('先の締切の時刻(すべて画面だけ)', () => {
  const main = (due: string, due_time?: string) => allRowDate(task({ due, due_time }), NOW)?.main
  it('7日以上先にも時刻を出す。時刻が無ければ日付だけ', () => {
    expect(main('2027-01-04', '09:00')).toBe('1/4 09:00')
    expect(main('2027-01-04')).toBe('1/4')
    expect(main('2026-12-22', '04:00')).toBe('12/22 04:00')
    expect(main('2026-12-22', '03:59')).toBe('monday 03:59')
  })
  it('0時ちょうどは前の日の 24:00', () => {
    expect(main('2027-01-04', '00:00')).toBe('1/3 24:00')
    expect(main('2027-01-01', '00:00')).toBe('12/31 24:00')
  })
  it('過ぎた締切は日付だけ', () => {
    expect(main('2026-12-14', '09:00')).toBe('12/14')
    expect(main('2026-12-15', '00:00')).toBe('12/14')
  })
  it('今日画面と week の書き方は変えない(dueText はそのまま)', () => {
    expect(dueText({ due: '2027-01-04', due_time: '09:00' }, '2026-12-15')).toBe('1/4')
    expect(dueText({ due: '2027-01-04', due_time: '00:00' }, '2026-12-15')).toBe('1/3')
  })
})
