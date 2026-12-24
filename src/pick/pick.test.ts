// 日を選ぶシート: 日付の短い書き方、決めてから並び直すまでの一覧
import { describe, expect, it } from 'vitest'
import { datesText } from '../add/text'
import { buildAll, rowsOfGroup, withPicked as withPickedAll, type AllView } from '../all/build'
import type { Task } from '../model/types'
import { buildDay, movedRows, withPicked, type TodayView } from '../today/sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'
let n = 0
const task = (p: Partial<Task>): Task => {
  n++
  return { id: `t${n}`, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const input = (tasks: Task[]) => ({ now: NOW, tasks, repeats: [], repeatDones: [], focus: [] })
const shape = (v: TodayView) => v.tasks.map((s) => [s.name, ...s.rows.map((r) => r.title)])

it('日付は2つまで出し、残りは +1', () => {
  expect(datesText([])).toBe('')
  expect(datesText(['2026-12-26'])).toBe('12/26')
  expect(datesText(['2026-12-26', '2026-12-30'])).toBe('12/26 · 12/30')
  expect(datesText(['2026-12-26', '2026-12-30', '2027-01-06'])).toBe('12/26 · 12/30 +1')
})

describe('今日画面: 並びは決める前のまま、日付だけ先に変わる', () => {
  it('今日のやる日を明日にする: do tomorrow と出して残り、並び直すと外れる', () => {
    const a = task({ title: 'a', do: '2026-12-16', due: '2026-12-20' })
    const b = task({ title: 'b', do: TODAY })
    const held = new Map([[a.id, { do: TODAY, progress: undefined }]])
    const v = withPicked(input([a, b]), TODAY, held)
    expect(shape(v)).toEqual([['do today', 'a', 'b']])
    expect(v.tasks[0].rows[0].date).toEqual({ main: 'sunday', extra: 'tomorrow', doAt: 'extra', warn: false })
    expect(movedRows(v, buildDay(input([a, b]), TODAY))).toEqual({ gone: [{ section: 'do today', key: `task:${a.id}` }], added: [] })
  })
  it('carried over のものを今日の進める日にする: 先に progress today と今日の分の四角になり、do today へ移る', () => {
    const a = task({ title: 'a', do: '2026-12-13', progress: [TODAY] })
    const v = withPicked(input([a]), TODAY, new Map([[a.id, { do: '2026-12-13', progress: undefined }]]))
    expect(shape(v)).toEqual([['carried over', 'a']])
    expect(v.tasks[0].rows[0]).toMatchObject({ progress: 'todo', date: { main: 'today', progressAt: 'main' } })
    expect(movedRows(v, buildDay(input([a]), TODAY)).added).toEqual([{ section: 'do today', key: `task:${a.id}` }])
  })
  it('止めていなければ、いつもの一覧と同じ', () => {
    const list = [task({ do: TODAY })]
    expect(withPicked(input(list), TODAY, new Map())).toEqual(buildDay(input(list), TODAY))
  })
})

it('すべて画面: 並びは前のまま、日付と四角の意味だけ新しい', () => {
  const a = task({ title: 'a', do: '2026-12-25' })
  const b = task({ title: 'b', do: '2026-12-20', progress: [TODAY] })
  const rows = (v: AllView) => v.periods.flatMap((p) => p.groups.flatMap(rowsOfGroup))
  const inp = { now: NOW, tasks: [a, b], repeats: [] }
  expect(rows(buildAll(inp)).map((r) => r.title)).toEqual(['b', 'a'])
  const v = withPickedAll(inp, new Map([[b.id, { do: undefined, progress: undefined }]]))
  expect(rows(v).map((r) => r.title)).toEqual(['a', 'b'])
  expect(rows(v)[1]).toMatchObject({ progress: 'todo', date: { extra: 'today', progressAt: 'extra' } })
})
