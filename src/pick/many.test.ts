// まとめた日を選ぶシート: 開いたときの黒い日、save で各タスクに入る日、数字の色、左下の文
import { describe, expect, it, vi } from 'vitest'
import type { Task } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addTask, closeTask, deleteTask, saveDays, tasksOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { commonDays, daysFor, dueMarks, lockedDays, manyNote, type ManyPick } from './many'

const NOW = new Date('2026-12-26T10:00:00+09:00')
const LATER = new Date('2026-12-26T10:01:00+09:00')
const UNDO = new Date('2026-12-26T10:02:00+09:00')
const TODAY = '2026-12-26'
const task = (title: string, p: Partial<Task> = {}): Task => ({ id: title, title, status: 'todo', priority: 'soon', created: '2026-12-01T00:00:00+09:00', updated: '2026-12-01T00:00:00+09:00', body: '', ...p })

describe('開いたときの黒い日', () => {
  it('do は全部が同じ日のときだけ', () => {
    expect(commonDays([task('a', { do: '2026-12-27' }), task('b', { do: '2026-12-27' })], 'do', TODAY)).toEqual(['2026-12-27'])
    expect(commonDays([task('a', { do: '2026-12-27' }), task('b', { do: '2026-12-28' })], 'do', TODAY)).toEqual([])
    expect(commonDays([task('a', { do: '2026-12-27' }), task('b')], 'do', TODAY)).toEqual([])
    expect(commonDays([task('a'), task('b')], 'do', TODAY)).toEqual([])
  })
  it('progress は全部が持っている、これからの日だけ', () => {
    const a = task('a', { progress: ['2026-12-20', '2026-12-28', '2026-12-30'] })
    const b = task('b', { progress: ['2026-12-20', '2026-12-28', '2026-12-29'] })
    expect(commonDays([a, b], 'progress', TODAY)).toEqual(['2026-12-28'])
  })
  it('progress で押せない日は、全部の do が同じ日のときだけ。過ぎた日は無し', () => {
    const on = (d?: string) => task('x', { do: d })
    expect(lockedDays([on('2026-12-27'), on('2026-12-27')], 'progress', TODAY)).toEqual(['2026-12-27'])
    expect(lockedDays([on('2026-12-27'), on()], 'progress', TODAY)).toEqual([])
    expect(lockedDays([on('2026-12-20')], 'progress', TODAY)).toEqual([])
    expect(lockedDays([on('2026-12-27')], 'do', TODAY)).toEqual([])
  })
})

describe('save で入る日', () => {
  const pick = (p: Partial<ManyPick>) => ({ kind: 'progress' as const, opened: [], dates: [], ...p })
  it('do: 黒い日が無ければ日付なし。do にした日は進める日から外れる', () => {
    expect(daysFor({ do: '2026-12-27', progress: ['2026-12-28'] }, pick({ kind: 'do' }))).toEqual({ do: undefined, progress: ['2026-12-28'] })
    expect(daysFor({ do: '2026-12-27', progress: ['2026-12-28', '2026-12-29'] }, pick({ kind: 'do', dates: ['2026-12-28'] }))).toEqual({ do: '2026-12-28', progress: ['2026-12-29'] })
  })
  it('progress: 開いたときの黒を外して今の黒を足す。一部だけの日と過ぎた日は残る', () => {
    const t = { do: undefined, progress: ['2026-12-20', '2026-12-28', '2026-12-30'] }
    expect(daysFor(t, pick({ opened: ['2026-12-28'], dates: ['2026-12-27'] }))).toEqual({ do: undefined, progress: ['2026-12-20', '2026-12-27', '2026-12-30'] })
    // 開いたままなら変わらない
    expect(daysFor(t, pick({ opened: ['2026-12-28'], dates: ['2026-12-28'] })).progress).toEqual(t.progress)
  })
  it('do と同じ日には進める日を入れない', () => {
    expect(daysFor({ do: '2026-12-27' }, pick({ dates: ['2026-12-27', '2026-12-28'] }))).toEqual({ do: '2026-12-27', progress: ['2026-12-28'] })
    expect(daysFor({ do: '2026-12-27' }, pick({ dates: ['2026-12-27'] }))).toEqual({ do: '2026-12-27', progress: undefined })
  })
})

describe('数字の色と左下の文', () => {
  const night = task('夜中', { due: '2026-12-27', due_time: '02:00' })
  const noon = task('昼', { due: '2026-12-27', due_time: '12:00' })
  it('同じ日に橙と青があれば橙。順番によらない', () => {
    expect(dueMarks([night, noon], TODAY)).toEqual(dueMarks([noon, night], TODAY))
    expect(dueMarks([noon, night], TODAY)).toHaveLength(1)
    expect(dueMarks([noon, night], TODAY)[0].color).toBe('warn')
  })
  it('1. 選んだ日より前に締切がある。1:00〜3:59 の締切は前の日として比べる', () => {
    const quiz = task('小テスト', { due: '2027-01-03' })
    expect(manyNote([task('a'), quiz], 'do', ['2027-01-03'], TODAY).warn).toBeUndefined()
    expect(manyNote([task('a'), quiz], 'do', ['2027-01-04'], TODAY)).toEqual({ text: '締切のあと: 小テスト 1/3', warn: true })
    expect(manyNote([quiz, task('b', { due: '2027-01-02' })], 'progress', ['2027-01-04'], TODAY)).toEqual({ text: '締切のあと: 小テスト 1/3 ほか1件', warn: true })
    expect(manyNote([night], 'do', ['2026-12-27'], TODAY).warn).toBe(true)
  })
  it('2. 選んだ日が do の日のもの。締切のあとがあれば、そちらだけ', () => {
    const a = task('発展課題3', { do: '2026-12-27' })
    const b = task('b', { do: '2026-12-27' })
    expect(manyNote([a, task('c')], 'progress', ['2026-12-27'], TODAY)).toEqual({ text: '12/27 は do の日なので、発展課題3には入りません' })
    expect(manyNote([a, b, task('c')], 'progress', ['2026-12-27'], TODAY)).toEqual({ text: '12/27 は do の日なので、発展課題3 ほか1件には入りません' })
    expect(manyNote([a, task('c', { due: '2026-12-26' })], 'progress', ['2026-12-27'], TODAY).warn).toBe(true)
    // do のシートでは出さない
    expect(manyNote([a, task('c')], 'do', ['2026-12-27'], TODAY)).toEqual({ text: '' })
  })
  it('3. 押せない日と、橙・青の締切を「、」でつなぐ。無いものは省く', () => {
    const on = (title: string, due?: string) => task(title, { do: '2026-12-27', due })
    const list = [on('a', '2026-12-26'), on('b', '2027-01-03'), on('c', '2027-01-04'), on('d', '2027-01-05')]
    expect(manyNote(list, 'progress', [], TODAY).text).toBe('12/27 は do の日、橙は deadline 12/26、青は deadline 1/3 · 1/4 +1')
    expect(manyNote(list, 'do', [], TODAY).text).toBe('橙は deadline 12/26、青は deadline 1/3 · 1/4 +1')
    expect(manyNote([list[1]], 'do', [], TODAY).text).toBe('青は deadline 1/3')
    expect(manyNote([task('a')], 'do', [], TODAY).text).toBe('')
  })
})

describe('まとめて書く', () => {
  async function setup() {
    const e = new SyncEngine(new MemoryStore(), new FakeDrive(), { now: () => NOW })
    await e.init()
    await e.sync()
    const add = (id: string, f: Partial<Task> = {}) => addTask(e, { title: id, priority: 'soon', ...f }, NOW, id)
    await add('a', { do: '2026-12-27' })
    await add('b', { do: '2026-12-28', progress: ['2026-12-27', '2026-12-30'] })
    await add('c')
    return e
  }
  const toDo = (d?: string) => (t: Task) => daysFor(t, { kind: 'do', opened: [], dates: d ? [d] : [] })
  const ids = ['a', 'b', 'c']
  const days = (e: SyncEngine) => Object.fromEntries(tasksOf(e).map((t) => [t.id, [t.do, t.progress]]))

  it('1回で書き、変わらないものは書かない。件数は本当に変わった分。undo も1回で全部戻る', async () => {
    const e = await setup()
    const before = days(e)
    const untouched = tasksOf(e).find((t) => t.id === 'a')
    const edit = vi.spyOn(e, 'edit')
    const saved = await saveDays(e, ids, toDo('2026-12-27'), LATER)
    expect(edit).toHaveBeenCalledTimes(1)
    expect(saved!.count).toBe(2)
    expect(days(e)).toEqual({ a: ['2026-12-27', undefined], b: ['2026-12-27', ['2026-12-30']], c: ['2026-12-27', undefined] })
    expect(tasksOf(e).find((t) => t.id === 'a')).toEqual(untouched)
    await saved!.undo(UNDO)
    expect(edit).toHaveBeenCalledTimes(2)
    expect(days(e)).toEqual(before)
  })
  it('黒を外して save したら、全部の do が消える', async () => {
    const e = await setup()
    const saved = await saveDays(e, ids, toDo(), LATER)
    expect(saved!.count).toBe(2)
    expect(tasksOf(e).map((t) => t.do)).toEqual([undefined, undefined, undefined])
  })
  it('1件も変わらなければ書かない', async () => {
    const e = await setup()
    const edit = vi.spyOn(e, 'edit')
    expect(await saveDays(e, ['a'], toDo('2026-12-27'), LATER)).toBeNull()
    expect(edit).not.toHaveBeenCalled()
  })
  it('開いている間に終わった・消えたものには書かない', async () => {
    const e = await setup()
    await closeTask(e, 'b', 'done')
    await deleteTask(e, 'c')
    const saved = await saveDays(e, ids, toDo('2026-12-31'), LATER)
    expect(saved!.count).toBe(1)
    expect(tasksOf(e).find((t) => t.id === 'b')!.do).toBe('2026-12-28')
  })
  it('undo の前に直した・消えたものがあっても、日だけを残りに戻す', async () => {
    const e = await setup()
    const saved = await saveDays(e, ids, toDo('2026-12-31'), LATER)
    await closeTask(e, 'a', 'done')
    await deleteTask(e, 'c')
    await saved!.undo(UNDO)
    expect(tasksOf(e).find((t) => t.id === 'a')).toMatchObject({ status: 'done', do: '2026-12-27' })
    expect(days(e).b).toEqual(['2026-12-28', ['2026-12-27', '2026-12-30']])
  })
})
