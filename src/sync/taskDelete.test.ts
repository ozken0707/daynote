// タスクを消す・元に戻す(仕様書「消す(delete)」)
import { describe, expect, it } from 'vitest'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addSubtask, addTask, closeTask, deleteTask, restoreTask, saveTask, saveTaskOrder, taskOrderOf, tasksOf } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-18T10:00:00+09:00')
const LATER = new Date('2026-12-18T11:00:00+09:00')

async function device(drive: FakeDrive) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}

async function setup() {
  const drive = new FakeDrive()
  const e = await device(drive)
  const p = await addTask(e, { title: '親', progress: ['2026-12-20'], body: 'メモ' }, NOW, 'p')
  await addSubtask(e, p, '残りの子', NOW, 'k1')
  await addSubtask(e, p, '終わった子', NOW, 'k2')
  await closeTask(e, 'k2', 'done', NOW)
  await addTask(e, 'ほか', NOW, 'x')
  await e.push()
  return { drive, e }
}
const files = (drive: FakeDrive) => Object.fromEntries(drive.paths().filter((p) => /^(tasks|done)\//.test(p)).map((p) => [p, drive.find(p)!.text]))
const ids = (e: SyncEngine) => tasksOf(e).map((t) => t.id).sort()

describe('タスクを消す・元に戻す', () => {
  it('親を消すと、終わった子も1回の書き込みでまとめて消え、戻すと中身も場所も元どおり', async () => {
    const { drive, e } = await setup()
    const before = files(drive)
    expect(Object.keys(before)).toEqual(['done/2026-12/k2.md', 'tasks/k1.md', 'tasks/p.md', 'tasks/x.md'])
    const edits: number[] = []
    const edit = e.edit.bind(e)
    e.edit = (c) => (edits.push(c.length), edit(c))
    const gone = await deleteTask(e, 'p')
    expect(gone.map((g) => g.id).sort()).toEqual(['k1', 'k2', 'p'])
    expect(ids(e)).toEqual(['x'])
    await e.push()
    expect(Object.keys(files(drive))).toEqual(['tasks/x.md'])
    await restoreTask(e, gone)
    expect(edits).toEqual([3, 3])
    await e.push()
    expect(files(drive)).toEqual(before)
    expect(ids(await device(drive))).toEqual(['k1', 'k2', 'p', 'x'])
  })

  it('子だけを消すと、親とほかの子は残る。done のタスクも消して戻せる', async () => {
    const { drive, e } = await setup()
    const before = files(drive)
    const gone = await deleteTask(e, 'k2')
    await e.push()
    expect(ids(e)).toEqual(['k1', 'p', 'x'])
    await restoreTask(e, gone)
    await e.push()
    expect(files(drive)).toEqual(before)
  })

  it('子の無いタスクを消しても、並び(task-order.yaml)は書き直さない', async () => {
    const { drive, e } = await setup()
    await saveTaskOrder(e, ['x', 'p'])
    await e.push()
    const order = drive.find('task-order.yaml')!.text
    await deleteTask(e, 'x')
    await e.push()
    expect(drive.find('task-order.yaml')!.text).toBe(order)
    expect(taskOrderOf(e)).toContain('x')
  })

  it('電波なしで消して戻すと、つながったあともそのまま残る', async () => {
    const { drive, e } = await setup()
    const before = files(drive)
    drive.offline = true
    const gone = await deleteTask(e, 'p')
    await e.push().catch(() => {})
    expect(ids(e)).toEqual(['x'])
    await restoreTask(e, gone)
    await e.push().catch(() => {})
    drive.offline = false
    await e.sync()
    expect(files(drive)).toEqual(before)
    expect(ids(e)).toEqual(['k1', 'k2', 'p', 'x'])
  })

  it('電波なしで消したものは、つながったら消える', async () => {
    const { drive, e } = await setup()
    drive.offline = true
    await deleteTask(e, 'p')
    drive.offline = false
    await e.sync()
    expect(Object.keys(files(drive))).toEqual(['tasks/x.md'])
  })

  it('もう1台で直したものと消したものがぶつかったら、直したほうが残る', async () => {
    const { drive, e } = await setup()
    const e2 = await device(drive)
    await saveTask(e2, { ...tasksOf(e2).find((t) => t.id === 'x')!, title: '直した' }, LATER)
    await e2.push()
    await deleteTask(e, 'x')
    await e.sync()
    expect(tasksOf(e).find((t) => t.id === 'x')?.title).toBe('直した')
    expect(drive.find('tasks/x.md')?.text).toContain('直した')
  })
})
