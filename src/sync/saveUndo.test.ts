// save の undo: その save で変えた項目だけを前に戻す(帯が出ている間に変わったものは残す)
import { describe, expect, it, vi } from 'vitest'
import type { Repeat, Task } from '../model/types'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addRepeat, addSubtask, addTask, closeTask, deleteRepeat, deleteTask, pauseRepeat, repeatsOf, saveRepeat, saveTask, setProgressed, setTaskDo, setTaskProgress, tasksOf } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-26T10:00:00+09:00')
const LATER = new Date('2026-12-26T10:01:00+09:00')
const UNDO = new Date('2026-12-26T10:02:00+09:00')
const AT = '2026-12-26T10:02:00+09:00'

async function setup() {
  const e = new SyncEngine(new MemoryStore(), new FakeDrive(), { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}
const get = (e: SyncEngine, id: string) => tasksOf(e).find((t) => t.id === id)!
const add = (e: SyncEngine, id: string, f: Partial<Task> = {}) => addTask(e, { title: id, priority: 'soon', ...f }, NOW, id)

/** updated のほかは同じか */
const rest = <T extends { updated: string }>(t: T) => ({ ...t, updated: '' })

async function family() {
  const e = await setup()
  const p = await add(e, 'p', { area: 'university', theme: '数学', kind: 'exam' })
  await addSubtask(e, p, 'c1', NOW, 'c1', { kind: 'assignment' })
  await addSubtask(e, p, 'c2', NOW, 'c2')
  return e
}

describe('saveTask の undo', () => {
  it('題名だけ直したら題名だけ戻し、updated は戻した時刻', async () => {
    const e = await setup()
    const t = await add(e, 'a', { body: 'p.3', due: '2026-12-30', due_time: '10:00' })
    const undo = await saveTask(e, { ...t, title: '直した' }, LATER)
    expect(get(e, 'a').title).toBe('直した')
    await undo!(UNDO)
    expect(get(e, 'a')).toEqual({ ...t, updated: AT })
  })

  it('何も変えない save は書かず、undo も無い', async () => {
    const e = await setup()
    const t = await add(e, 'a')
    const edit = vi.spyOn(e, 'edit')
    expect(await saveTask(e, t, LATER)).toBeNull()
    expect(edit).not.toHaveBeenCalled()
  })

  it('親のエリアを変えて一緒に変わった子と、消えた kind も戻す。書くのは1回', async () => {
    const e = await family()
    const before = tasksOf(e)
    const undo = await saveTask(e, { ...get(e, 'p'), area: 'life', theme: undefined }, LATER)
    expect(tasksOf(e).map((t) => [t.area, t.theme, t.kind])).toEqual([1, 2, 3].map(() => ['life', undefined, undefined]))
    const edit = vi.spyOn(e, 'edit')
    await undo!(UNDO)
    expect(edit).toHaveBeenCalledTimes(1)
    expect(tasksOf(e).map(rest)).toEqual(before.map(rest))
    expect(tasksOf(e).every((t) => t.updated === AT)).toBe(true)
  })

  it('時期を変えて一緒に変わった子も戻す', async () => {
    const e = await family()
    const undo = await saveTask(e, { ...get(e, 'p'), priority: 'essential' }, LATER)
    expect(tasksOf(e).map((t) => t.priority)).toEqual(['essential', 'essential', 'essential'])
    await undo!(UNDO)
    expect(tasksOf(e).map((t) => t.priority)).toEqual(['soon', 'soon', 'soon'])
  })

  it('do を選んで進める日から外れた日も戻す', async () => {
    const e = await setup()
    await add(e, 'a', { do: '2026-12-30', progress: ['2026-12-27', '2026-12-28'] })
    const undo = await setTaskDo(e, 'a', '2026-12-27', LATER)
    expect(get(e, 'a')).toMatchObject({ do: '2026-12-27', progress: ['2026-12-28'] })
    await undo!(UNDO)
    expect(get(e, 'a')).toMatchObject({ do: '2026-12-30', progress: ['2026-12-27', '2026-12-28'] })
  })

  it('空だった do・progress は、項目ごと消して戻す', async () => {
    const e = await setup()
    await add(e, 'a')
    const undoDo = await setTaskDo(e, 'a', '2026-12-27', LATER)
    const undoProgress = await setTaskProgress(e, 'a', ['2026-12-28'], LATER)
    await undoProgress!(UNDO)
    await undoDo!(UNDO)
    expect(get(e, 'a')).not.toHaveProperty('do')
    expect(get(e, 'a')).not.toHaveProperty('progress')
  })

  it('undo の前に別の項目を直した・進めた・完了にした分は残す', async () => {
    const e = await setup()
    await add(e, 'a', { progress: ['2026-12-26'] })
    const undo = await saveTask(e, { ...get(e, 'a'), title: '直した' }, LATER)
    await saveTask(e, { ...get(e, 'a'), body: 'あとから' }, LATER)
    await setProgressed(e, 'a', '2026-12-26', true, LATER)
    await closeTask(e, 'a', 'done', LATER)
    await undo!(UNDO)
    expect(get(e, 'a')).toMatchObject({ title: 'a', body: 'あとから', progressed: ['2026-12-26'], status: 'done', updated: AT })
  })

  it('消えた子は飛ばし、残りは戻す', async () => {
    const e = await family()
    const undo = await saveTask(e, { ...get(e, 'p'), area: 'study' }, LATER)
    await deleteTask(e, 'c1')
    await undo!(UNDO)
    expect(tasksOf(e).map((t) => [t.id, t.area])).toEqual([
      ['p', 'university'],
      ['c2', 'university'],
    ])
  })

  it('全部消えていたら何も書かない', async () => {
    const e = await setup()
    await add(e, 'a')
    const undo = await setTaskDo(e, 'a', '2026-12-27', LATER)
    await deleteTask(e, 'a')
    const edit = vi.spyOn(e, 'edit')
    await undo!(UNDO)
    expect(edit).not.toHaveBeenCalled()
  })

  it('その間に締切・エリアが無くなっていたら、合わない時刻・種類は戻さない', async () => {
    const e = await setup()
    await add(e, 'a', { area: 'university', kind: 'exam', due: '2026-12-30', due_time: '10:00' })
    const undo = await saveTask(e, { ...get(e, 'a'), kind: undefined, due_time: '12:00' }, LATER)
    await saveTask(e, { ...get(e, 'a'), area: 'life', due: undefined, due_time: undefined }, LATER)
    await undo!(UNDO)
    expect(get(e, 'a')).not.toHaveProperty('kind')
    expect(get(e, 'a')).not.toHaveProperty('due_time')
  })
})

describe('saveRepeat の undo', () => {
  const base = async () => {
    const e = await setup()
    await addRepeat(e, { title: '英語', section: 'weekly', days: ['mon', 'wed'], area: 'study' }, NOW, 'r')
    return { e, r: () => repeatsOf(e)[0] as Repeat }
  }

  it('見出しを変えて消えた曜日も戻す。その間の休止は残す', async () => {
    const { e, r } = await base()
    const before = r()
    const undo = await saveRepeat(e, { ...before, title: '英語(朝)', section: 'everyday', days: undefined }, LATER)
    expect(r()).not.toHaveProperty('days')
    await pauseRepeat(e, 'r', undefined, LATER)
    const { pauses } = r()
    await undo!(UNDO)
    expect(r()).toEqual({ ...before, pauses, updated: AT })
  })

  it('変えなければ null。消えていたら何も書かない', async () => {
    const { e, r } = await base()
    expect(await saveRepeat(e, r(), LATER)).toBeNull()
    const undo = await saveRepeat(e, { ...r(), title: 'x' }, LATER)
    await deleteRepeat(e, 'r')
    await undo!(UNDO)
    expect(repeatsOf(e)).toEqual([])
  })
})
