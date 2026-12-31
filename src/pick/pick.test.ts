// 日を選ぶシート: 日付の短い書き方、決めてから並び直すまでの一覧
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { datesText } from '../add/text'
import { buildAll, rowsOfGroup, withPicked as withPickedAll, type AllView } from '../all/build'
import type { Task } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addTask, setTaskDo, tasksOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { buildDay, movedRows, withPicked, type TodayView } from '../today/sections'
import { pickedDays, pickOf, pressDay } from './days'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'
let n = 0
const task = (p: Partial<Task>): Task => {
  n++
  return { id: `t${n}`, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const input = (tasks: Task[]) => ({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS })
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
    expect(v.tasks[0].rows[0].date).toEqual({ main: 'sunday', extra: 'tomorrow', doAt: 'extra', color: 'accent' })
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

describe('シートの中で日を押す', () => {
  it('do は1日だけ: 別の日で選び直し、選んである日で外れる', () => {
    expect(pickedDays(task({ do: '2026-12-13' }), 'do', TODAY)).toEqual(['2026-12-13'])
    expect(pickedDays(task({}), 'do', TODAY)).toEqual([])
    expect(pressDay('do', [], '2026-12-16')).toEqual(['2026-12-16'])
    expect(pressDay('do', ['2026-12-16'], '2026-12-18')).toEqual(['2026-12-18'])
    expect(pressDay('do', ['2026-12-18'], '2026-12-18')).toEqual([])
  })
  it('progress は何日でも。開いたときは残っている進める日', () => {
    expect(pickedDays(task({ do: '2026-12-16', progress: ['2026-12-14', '2026-12-18'] }), 'progress', TODAY)).toEqual(['2026-12-18'])
    expect(pressDay('progress', ['2026-12-18'], '2026-12-17')).toEqual(['2026-12-17', '2026-12-18'])
    expect(pressDay('progress', ['2026-12-17', '2026-12-18'], '2026-12-18')).toEqual(['2026-12-17'])
  })
  it('save で決まる形: do で何も選んでいなければ日なし', () => {
    expect(pickOf('a', 'do', ['2026-12-16'])).toEqual({ id: 'a', kind: 'do', date: '2026-12-16' })
    expect(pickOf('a', 'do', [])).toEqual({ id: 'a', kind: 'do', date: undefined })
    expect(pickOf('a', 'progress', [])).toEqual({ id: 'a', kind: 'progress', dates: [] })
  })
})

it('do の save: 進める日を選べばそこから外れ、変えていなければ書かず、外せばやる日が無くなる', async () => {
  const e = new SyncEngine(new MemoryStore(), new FakeDrive(), { now: () => NOW })
  await e.init()
  await e.sync()
  const a = await addTask(e, { title: 'a', do: '2026-12-16', progress: ['2026-12-18', '2026-12-19'] }, NOW)
  const get = () => tasksOf(e).find((t) => t.id === a.id)!
  expect(await setTaskDo(e, a.id, '2026-12-16', NOW)).toBeNull()
  expect(await setTaskDo(e, a.id, '2026-12-18', NOW)).toBeTypeOf('function')
  expect(get()).toMatchObject({ do: '2026-12-18', progress: ['2026-12-19'] })
  expect(await setTaskDo(e, a.id, undefined, NOW)).toBeTypeOf('function')
  expect(get().do).toBeUndefined()
  expect(get().progress).toEqual(['2026-12-19'])
})
