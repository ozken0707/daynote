// まとめて日を変えるときの選び方
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { buildAll, filterAll, rowsOfGroup } from '../all/build'
import { NO_FILTER } from '../all/filter'
import type { Task } from '../model/types'
import { buildDay } from '../today/sections'
import { withPicked as buildWeek } from '../week/build'
import { allSelected, idsOf, keepVisible, pressAll, pressOne, visibleOf, type Selected } from './select'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'
const task = (id: string, p: Partial<Task> = {}): Task => ({ id, title: id, status: 'todo', priority: 'soon', created: '2026-12-01T00:00:00+09:00', updated: '2026-12-01T00:00:00+09:00', body: '', ...p })
const none: Selected = new Set()
const list = (s: Selected) => [...s].sort()

const family = [task('p'), task('c1', { parent: 'p' }), task('c2', { parent: 'p' }), task('c3', { parent: 'p', status: 'done', closed: '2026-12-15T09:00:00+09:00' }), task('x')]
const allRows = (tasks: Task[]) => buildAll({ now: NOW, tasks, repeats: [] }).periods.flatMap((p) => p.groups.flatMap(rowsOfGroup))
const seen = visibleOf(allRows(family), family)

describe('1件を押す', () => {
  it('親なら、見えている未完了の子も。完了した子は選ばない', () => {
    expect(list(pressOne(none, seen, 'p'))).toEqual(['c1', 'c2', 'p'])
  })
  it('子だけ外しても親はそのまま。親をもう一度押すと、子も外れる', () => {
    const one = pressOne(pressOne(none, seen, 'p'), seen, 'c1')
    expect(list(one)).toEqual(['c2', 'p'])
    expect(list(pressOne(one, seen, 'p'))).toEqual([])
  })
  it('子を押したら子だけ', () => {
    expect(list(pressOne(none, seen, 'c1'))).toEqual(['c1'])
  })
})

describe('見出し', () => {
  const ids = idsOf(allRows(family))
  it('子も数えて、全部選ばれているときだけ黒い', () => {
    expect(allSelected(new Set(['p', 'x']), ids)).toBe(false)
    expect(allSelected(new Set(['p', 'c1', 'c2', 'x']), ids)).toBe(true)
    expect(allSelected(none, [])).toBe(false)
  })
  it('一部だけなら押すと全部選び、もう一度で全部外す。よその見出しで選んだものは残る', () => {
    const v = { ...seen, ids: [...seen.ids, 'other'] }
    const all = pressAll(new Set(['c1', 'other']), v, ids)
    expect(list(all)).toEqual(['c1', 'c2', 'other', 'p', 'x'])
    expect(list(pressAll(all, v, ids))).toEqual(['other'])
  })
})

describe('見えているもの', () => {
  it('今日画面で2か所に出ているタスクは1件', () => {
    const tasks = [task('a', { priority: 'essential', do: TODAY, due: '2026-12-17' })]
    const rows = buildDay({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS }, TODAY).tasks.flatMap((s) => s.rows)
    expect(rows).toHaveLength(2)
    expect(visibleOf(rows, tasks).ids).toEqual(['a'])
    expect(pressOne(none, visibleOf(rows, tasks), 'a').size).toBe(1)
  })
  it('week では、7日の中に出ていない子は選ばない', () => {
    const tasks = [task('p', { do: '2026-12-16' }), task('c1', { parent: 'p', do: '2026-12-17' }), task('c2', { parent: 'p', do: '2027-01-20' })]
    const v = buildWeek({ now: NOW, tasks }, new Map())
    const rows = v.days.flatMap((d) => d.groups.flatMap((g) => g.rows))
    expect(list(pressOne(none, visibleOf(rows, tasks), 'p'))).toEqual(['c1', 'p'])
  })
  it('繰り返しと完了した行は選べない', () => {
    const repeats = [{ id: 'r', title: 'r', section: 'everyday' as const, created: '', updated: '', body: '' }]
    const tasks = [task('d', { do: TODAY, status: 'done', closed: '2026-12-15T09:00:00+09:00' }), task('t', { do: TODAY })]
    const v = buildDay({ now: NOW, tasks, repeats, repeatDones: [], focus: NO_FOCUS }, TODAY)
    expect(v.everyday).toHaveLength(1)
    expect(idsOf([...v.tasks.flatMap((s) => s.rows), ...v.everyday])).toEqual(['t'])
  })
  it('絞って出ていないものは見えていない', () => {
    const tasks = [task('a', { area: 'life' }), task('b', { area: 'university' })]
    const input = { now: NOW, tasks, repeats: [] }
    const shown = filterAll(buildAll(input), input, { ...NO_FILTER, area: ['life'] })
    expect(idsOf(shown.periods.flatMap((p) => p.groups.flatMap(rowsOfGroup)))).toEqual(['a'])
  })
  it('たたんだ・同期で消えたものは外れる。残っていれば同じものを返す', () => {
    const sel: Selected = new Set(['p', 'c1', 'x'])
    expect(keepVisible(sel, seen)).toBe(sel)
    const folded = visibleOf(allRows(family.filter((t) => t.id === 'x')), family)
    expect(list(keepVisible(sel, folded))).toEqual(['x'])
    expect(keepVisible(sel, visibleOf([], [])).size).toBe(0)
  })
})
