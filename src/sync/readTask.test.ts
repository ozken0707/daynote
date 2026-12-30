import { describe, expect, it } from 'vitest'
import { ParseError } from '../model/frontmatter'
import { parseTask, serializeTask } from '../model/files'
import type { Task } from '../model/types'
import type { Doc } from './docs'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addTask, addTheme, closeTask, deleteTask, renameTheme, reopenTask, restoreTask, tasksOf } from './ops'
import { readTask } from './readTask'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-17T12:00:00+09:00')
const LATER = new Date('2026-12-17T13:00:00+09:00')

async function device(drive: FakeDrive) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}
/** タスクを2件入れて送り、一度読んで覚えさせておく */
async function ready() {
  const drive = new FakeDrive()
  const e = await device(drive)
  const a = await addTask(e, { title: '直す', area: 'hobby', theme: '旧', progress: ['2026-12-20', '2026-12-21'] }, NOW, '20261217-1200-aaaa')
  const b = await addTask(e, 'そのまま', NOW, '20261217-1200-bbbb')
  await e.push()
  tasksOf(e)
  e.knownTasks()
  return { drive, e, a, b }
}
const pick = (list: Task[], id: string) => list.find((t) => t.id === id)
const change = (t: Task, over: Partial<Task>) => ({ key: `task:${t.id}`, kind: 'task' as const, text: serializeTask({ ...t, ...over }) })

describe('読んだタスクの使い回し: 変わったら新しい中身を返す', () => {
  it('手元で直した', async () => {
    const { e, a } = await ready()
    await e.edit([change(a, { title: '直した' })])
    expect(pick(tasksOf(e), a.id)?.title).toBe('直した')
    expect(pick(e.knownTasks(), a.id)?.title).toBe('直した')
  })

  it('同期で、別の端末の直しが届いた', async () => {
    const { drive, e, a } = await ready()
    const other = await device(drive)
    await other.edit([change(a, { title: '別の端末で直した', updated: '2026-12-17T13:00:00+09:00' })])
    await other.push()
    await e.sync()
    expect(pick(tasksOf(e), a.id)?.title).toBe('別の端末で直した')
    expect(pick(e.knownTasks(), a.id)?.title).toBe('別の端末で直した')
  })

  it('完了にして、元に戻した', async () => {
    const { e, a } = await ready()
    await closeTask(e, a.id, 'done', LATER)
    expect(pick(tasksOf(e), a.id)).toMatchObject({ status: 'done', closed: '2026-12-17T13:00:00+09:00' })
    await reopenTask(e, a.id, LATER)
    expect(pick(tasksOf(e), a.id)?.status).toBe('todo')
    expect(pick(tasksOf(e), a.id)).not.toHaveProperty('closed')
  })

  it('消して、元に戻した', async () => {
    const { e, a, b } = await ready()
    const files = await deleteTask(e, a.id)
    expect(tasksOf(e).map((t) => t.id)).toEqual([b.id])
    await restoreTask(e, files)
    expect(pick(tasksOf(e), a.id)).toEqual(a)
  })

  it('テーマの名前を変えた', async () => {
    const { e, a } = await ready()
    await addTheme(e, 'hobby', '旧')
    tasksOf(e)
    await renameTheme(e, 'hobby', '旧', '新')
    expect(pick(tasksOf(e), a.id)?.theme).toBe('新')
  })

  it('ログアウトのあとに、前のタスクが残らない', async () => {
    const { e } = await ready()
    expect(tasksOf(e)).toHaveLength(2)
    await e.reset()
    expect(tasksOf(e)).toEqual([])
    expect(e.knownTasks()).toEqual([])
  })
})

describe('読んだタスクの使い回し: 変わらないものは読み直さない', () => {
  it('変えていないタスクは同じ物が返る(knownTasks とも同じ。ほかのタスクを直しても)', async () => {
    const { e, a, b } = await ready()
    const before = tasksOf(e)
    await e.edit([change(a, { title: '直した' })])
    const after = tasksOf(e)
    expect(pick(after, b.id)).toBe(pick(before, b.id))
    expect(pick(e.knownTasks(), b.id)).toBe(pick(before, b.id))
    expect(pick(after, a.id)).not.toBe(pick(before, a.id))
  })

  it('返った並びを並べ替えても、次に返る順は変わらない', async () => {
    const { e, a, b } = await ready()
    tasksOf(e).reverse()
    e.knownTasks().reverse()
    expect(tasksOf(e).map((t) => t.id)).toEqual([a.id, b.id])
    expect(e.knownTasks().map((t) => t.id)).toEqual([a.id, b.id])
  })
})

describe('readTask', () => {
  const doc = (text: string): Doc => ({ key: 'task:x', kind: 'task', text, base: null, remote: null, dirty: false })
  const good = '---\nid: "x"\ntitle: "題名"\nstatus: todo\npriority: soon\nprogress: ["2026-12-20"]\ncreated: "2026-12-17T12:00:00+09:00"\nupdated: "2026-12-17T12:00:00+09:00"\n---\n'

  it('読めない中身は毎回 parseTask と同じエラー。直れば読める', () => {
    const d = doc(good)
    readTask(d)
    d.text = good.replace('todo', 'なにか')
    let message = ''
    try {
      parseTask(d.text)
    } catch (e) {
      message = (e as Error).message
    }
    expect(message).not.toBe('')
    for (let i = 0; i < 2; i++) {
      expect(() => readTask(d)).toThrow(ParseError)
      expect(() => readTask(d)).toThrow(message)
    }
    d.text = good
    expect(readTask(d).title).toBe('題名')
  })

  it('テストと開発中は、直接書き換えるとエラーになる(中の並びも)', () => {
    const t = readTask(doc(good))
    expect(() => {
      t.title = '書き換え'
    }).toThrow(TypeError)
    expect(() => t.progress!.push('2026-12-21')).toThrow(TypeError)
  })
})
