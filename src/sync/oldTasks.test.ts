// 先月より前の月のタスクを、終えたタスクの一覧で開いたときだけ読む・直す(仕様書「終えたタスクの一覧」)
import { describe, expect, it, vi } from 'vitest'
import { parseTask, serializeRepeatDone, serializeTask } from '../model/files'
import type { Task } from '../model/types'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { alignKids, closeTask, deleteTask, renameTheme, reopenTask, restoreTask, saveTask, setTaskStatus, switchClosed, tasksOf } from './ops'
import { READ_AT_ONCE } from './pool'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-26T12:00:00+09:00')
const OCT = '2026-10-10T10:00:00+09:00'
const task = (id: string, p: Partial<Task> = {}): Task => ({ id, title: id, status: 'done', priority: 'soon', closed: OCT, created: OCT, updated: OCT, body: '', ...p })
const file = (id: string, p: Partial<Task> = {}): [string, string] => {
  const t = task(id, p)
  return [`done/${t.closed!.slice(0, 7)}/${id}.md`, serializeTask(t)]
}
const repeatFile: [string, string] = ['done/2026-10/r1_2026-10-03.md', serializeRepeatDone({ repeat: 'r1', title: 'r', date: '2026-10-03', body: '' })]

/** hold を入れると、読むのを release まで止める */
class SlowDrive extends FakeDrive {
  readIds: string[] = []
  lists = 0
  reading = 0
  most = 0
  held: (() => void)[] | null = null
  async list(id: string) {
    this.lists++
    return super.list(id)
  }
  async read(id: string) {
    this.readIds.push(this.items.get(id)!.name)
    this.most = Math.max(this.most, ++this.reading)
    try {
      if (this.held) await new Promise<void>((r) => this.held!.push(r))
      else await new Promise((r) => setTimeout(r))
      return await super.read(id)
    } finally {
      this.reading--
    }
  }
  release() {
    const h = this.held ?? []
    this.held = null
    h.forEach((r) => r())
  }
}

async function open(drive: SlowDrive, store = new MemoryStore(), log?: (m: string) => void) {
  const e = new SyncEngine(store, drive, { now: () => NOW, log })
  await e.init()
  await e.sync()
  return e
}
async function setup(files: [string, string][], log?: (m: string) => void) {
  const drive = new SlowDrive()
  await drive.createFolder('daynote', 'root')
  for (const [path, text] of files) drive.put(path, text)
  const store = new MemoryStore()
  const e = await open(drive, store, log)
  Object.assign(drive, { readIds: [], lists: 0, writes: 0, most: 0 })
  return { e, drive, store }
}
const ids = (e: SyncEngine, month = '2026-10') => e.doneTasks(month).tasks.map((t) => t.id).sort()
const at = (drive: FakeDrive, path: string) => parseTask(drive.find(path)!.text)
const settle = () => new Promise((r) => setTimeout(r, 5))

describe('読む', () => {
  it('繰り返しのファイルは読まず、2回開いても読むのは1回。端末と docs には足さず、送るものも無い', async () => {
    const { e, drive, store } = await setup([file('a'), file('b'), repeatFile])
    const size = store.docs.size
    expect(e.doneTasks('2026-10').state).toBe('unread')
    await Promise.all([e.readDoneTasks('2026-10'), e.readDoneTasks('2026-10')])
    await e.readDoneTasks('2026-10')
    expect(ids(e)).toEqual(['a', 'b'])
    expect(drive.readIds.sort()).toEqual(['a.md', 'b.md'])
    expect(drive.lists).toBe(1)
    expect(store.docs.size).toBe(size)
    expect([drive.writes, e.pendingCount()]).toEqual([0, 0])
    expect(tasksOf(e)).toEqual([])
  })

  it('今月と先月は手元の写しから出し、読みに行かない', async () => {
    const { e, drive } = await setup([file('a', { closed: '2026-11-30T10:00:00+09:00' }), file('b', { closed: '2026-12-01T03:00:00+09:00' })].map(([p, t]) => [p.replace('2026-12', '2026-11'), t]))
    await e.readDoneTasks('2026-11')
    expect(ids(e, '2026-11')).toEqual(['a', 'b'])
    expect([drive.lists, drive.readIds]).toEqual([0, []])
  })

  it('途中経過: 全部そろうまで中身は出さない', async () => {
    const { e, drive } = await setup(Array.from({ length: 8 }, (_, i) => file(`t${i}`)))
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'reading', read: 0, total: undefined })
    await settle()
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'reading', read: 0, total: 8, tasks: [] })
    const [first] = drive.held.splice(0, 1)
    first()
    await settle()
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'reading', read: 1, total: 8, tasks: [] })
    drive.release()
    await job
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'read', read: 8 })
  })

  it('読んでいる間の描き直しは間引く', async () => {
    const { e } = await setup(Array.from({ length: 60 }, (_, i) => file(`t${i}`)))
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    let drawn = 0
    e.subscribe(() => drawn++)
    await e.readDoneTasks('2026-10')
    vi.restoreAllMocks()
    // 読み始め・件数が分かった・最初の1件・読み終わり
    expect(drawn).toBe(4)
  })

  it('電波が無ければ理由を返し、同期の失敗にはしない。つながったら読み直す', async () => {
    const { e, drive } = await setup([file('a')])
    drive.offline = true
    await e.readDoneTasks('2026-10')
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'failed', offline: true, tasks: [] })
    expect(e.getState().failure).toBeUndefined()
    drive.offline = false
    await e.readDoneTasks('2026-10')
    expect(ids(e)).toEqual(['a'])
  })

  it('電波のほかの理由(ログイン切れ)なら offline ではない', async () => {
    const { e, drive } = await setup([file('a')])
    drive.expired = true
    await e.readDoneTasks('2026-10')
    expect(e.doneTasks('2026-10')).toMatchObject({ state: 'failed', offline: false })
  })

  it('途中で電波が切れたら残りは読みに行かず、その月は読めなかったことにする', async () => {
    const { e, drive } = await setup(Array.from({ length: 30 }, (_, i) => file(`t${i}`)))
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    await settle()
    drive.offline = true
    drive.release()
    await job
    await settle()
    expect(e.doneTasks('2026-10').state).toBe('failed')
    expect(drive.readIds.length).toBeLessThan(15)
  })

  it('形の違うファイルは飛ばして log に残す。同じタスクが2つあれば updated があとのほう', async () => {
    const log = vi.fn()
    const { e } = await setup(
      [['done/2026-10/bad.md', 'こわれたファイル'], file('todo', { status: 'todo', closed: OCT }), file('a', { title: '新', updated: '2026-10-12T10:00:00+09:00' }), file('a', { title: '古' })],
      log,
    )
    await e.readDoneTasks('2026-10')
    expect(e.doneTasks('2026-10').tasks.map((t) => t.title)).toEqual(['新'])
    expect(log.mock.calls.flat().filter((m) => m.includes('飛ばしました'))).toHaveLength(2)
  })

  it('続けて2つの月を開いても、両方読めて、同時に読むのは READ_AT_ONCE まで', async () => {
    const { e, drive } = await setup(['2026-09', '2026-10'].flatMap((m) => Array.from({ length: 9 }, (_, i) => file(`${m}-${i}`, { closed: `${m}-10T10:00:00+09:00` }))))
    await Promise.all([e.readDoneTasks('2026-10'), e.readDoneTasks('2026-09')])
    expect([ids(e).length, ids(e, '2026-09').length]).toEqual([9, 9])
    expect(drive.most).toBe(READ_AT_ONCE)
  })

  it('読んでいる間も、同期は待たされない', async () => {
    const { e, drive } = await setup([file('a')])
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    await settle()
    await e.sync()
    expect(e.getState().failure).toBeUndefined()
    drive.release()
    await job
  })

  it('読んでいる間にログアウトしたら捨てる。読み終えた月もログアウトで消える', async () => {
    const { e, drive } = await setup([file('a')])
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    await settle()
    await e.reset()
    drive.release()
    await job
    expect(e.knownTasks()).toEqual([])
    await e.sync()
    expect(e.doneTasks('2026-10').state).toBe('unread')
    await e.readDoneTasks('2026-10')
    await e.reset()
    expect(e.knownTasks()).toEqual([])
  })

  it('テーマの名前を変えたら、読んである月も、読んでいる途中の月も新しい名前になる', async () => {
    const { e, drive } = await setup([
      ['themes.yaml', 'hobby:\n  - 旧\n'],
      file('a', { area: 'hobby', theme: '旧' }),
      file('b', { area: 'hobby', theme: '旧', closed: '2026-09-10T10:00:00+09:00' }),
    ])
    await e.readDoneTasks('2026-10')
    drive.held = []
    const job = e.readDoneTasks('2026-09')
    await settle()
    await renameTheme(e, 'hobby', '旧', '新')
    drive.release()
    await job
    expect([e.doneTasks('2026-10').tasks[0].theme, e.doneTasks('2026-09').tasks[0].theme]).toEqual(['新', '新'])
  })
})

describe('直す・戻す・消す', () => {
  const family = () => [file('p', { area: 'life' }), file('k', { parent: 'p', area: 'life' }), file('other')] as [string, string][]
  async function opened(files = family()) {
    const s = await setup(files)
    await s.e.readDoneTasks('2026-10')
    await s.e.adoptDoneTask('p')
    return s
  }

  it('開く前に親と子を目次に加える。加えただけでは何も送らない', async () => {
    const { e, drive } = await opened()
    expect(tasksOf(e).map((t) => t.id).sort()).toEqual(['k', 'p'])
    expect(ids(e)).toEqual(['k', 'other', 'p'])
    expect(await alignKids(e, NOW)).toBe(false)
    await e.sync()
    expect(drive.writes).toBe(0)
  })

  it('子から開いても、親ときょうだいが入る', async () => {
    const { e } = await setup([...family(), file('k2', { parent: 'p' })])
    await e.readDoneTasks('2026-10')
    await e.adoptDoneTask('k')
    expect(tasksOf(e).map((t) => t.id).sort()).toEqual(['k', 'k2', 'p'])
  })

  it('親とエリアの違う古い子は、開いただけでは書き換えない', async () => {
    const { e } = await opened([file('p', { area: 'life' }), file('k', { parent: 'p', area: 'hobby' })])
    expect(await alignKids(e, NOW)).toBe(false)
  })

  it('直す: ファイルは1つのまま、置き場所と closed も同じ。月は読み直さない', async () => {
    const { e, drive } = await opened()
    drive.readIds = []
    await saveTask(e, { ...tasksOf(e).find((t) => t.id === 'p')!, title: '直した' }, NOW)
    expect(e.doneTasks('2026-10').tasks.find((t) => t.id === 'p')!.title).toBe('直した')
    await e.push()
    await e.readDoneTasks('2026-10')
    expect(drive.paths()).toEqual(['done/2026-10/k.md', 'done/2026-10/other.md', 'done/2026-10/p.md'])
    expect(at(drive, 'done/2026-10/p.md')).toMatchObject({ title: '直した', closed: OCT })
    expect(drive.readIds).toEqual([])
  })

  it.each([true, false])('戻す → undo(送り終えてから: %s): 親子とも元の日時と置き場所に戻る', async (sent) => {
    const { e, drive } = await opened()
    const before = drive.find('done/2026-10/p.md')!.text
    const files = await reopenTask(e, 'p', NOW)
    expect(ids(e)).toEqual(['other'])
    if (sent) {
      await e.push()
      expect(drive.paths()).toEqual(['done/2026-10/other.md', 'tasks/k.md', 'tasks/p.md'])
      await e.readDoneTasks('2026-10')
      expect(ids(e)).toEqual(['other'])
    }
    await restoreTask(e, files)
    expect(ids(e)).toEqual(['k', 'other', 'p'])
    await e.push()
    expect(drive.paths()).toEqual(['done/2026-10/k.md', 'done/2026-10/other.md', 'done/2026-10/p.md'])
    expect(drive.find('done/2026-10/p.md')!.text).toBe(before)
    expect(at(drive, 'done/2026-10/k.md').closed).toBe(OCT)
  })

  it.each([true, false])('消す → undo(送り終えてから: %s): 子も一緒。古い写しから出てこない', async (sent) => {
    const { e, drive } = await opened()
    const files = await deleteTask(e, 'p')
    expect(ids(e)).toEqual(['other'])
    if (sent) {
      await e.push()
      expect(drive.paths()).toEqual(['done/2026-10/other.md'])
      expect(e.getDoc('task:p')).toBeUndefined()
      await e.sync()
      expect(ids(e)).toEqual(['other'])
    }
    await restoreTask(e, files)
    await e.push()
    expect(ids(e)).toEqual(['k', 'other', 'p'])
    expect(drive.paths()).toEqual(['done/2026-10/k.md', 'done/2026-10/other.md', 'done/2026-10/p.md'])
    expect(at(drive, 'done/2026-10/p.md').closed).toBe(OCT)
  })

  it('読み直している間に消して送り終えても、読み終えたときに戻ってこない', async () => {
    const { drive, store } = await opened()
    // 開き直した端末: 前に目次へ加えた p・k が手元にあり、月はまだ読んでいない
    const e = await open(drive, store)
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    await settle()
    await deleteTask(e, 'p')
    await e.push()
    drive.release()
    await job
    expect(ids(e)).toEqual(['other'])
  })

  it('別の端末で戻してから消したタスクも、古い写しから出てこない', async () => {
    const { e, drive } = await setup(family())
    await e.readDoneTasks('2026-10')
    const mac = await open(drive)
    await mac.readDoneTasks('2026-10')
    await mac.adoptDoneTask('p')
    await reopenTask(mac, 'p', NOW)
    await mac.push()
    await e.sync()
    expect(ids(e)).toEqual(['other'])
    await deleteTask(mac, 'p')
    await mac.push()
    await e.sync()
    expect(ids(e)).toEqual(['other'])
  })
})

describe('前に目次へ加えたものが、別の端末で変わっていた', () => {
  async function reopened() {
    const s = await setup([file('p'), file('q')])
    await s.e.readDoneTasks('2026-10')
    await s.e.adoptDoneTask('p')
    return { ...s, again: () => open(s.drive, s.store) }
  }
  it('手元に直しが無ければ、ドライブの中身に替える', async () => {
    const { drive, store, again } = await reopened()
    drive.touch('done/2026-10/p.md', serializeTask(task('p', { title: '別の端末', updated: '2026-12-01T10:00:00+09:00' })))
    const e = await again()
    await e.readDoneTasks('2026-10')
    expect(tasksOf(e).map((t) => t.title)).toEqual(['別の端末'])
    expect(store.docs.get('task:p')!.text).toContain('別の端末')
    expect(e.pendingCount()).toBe(0)
  })
  it('送っていない直しがあれば、手元のまま', async () => {
    const { drive, again } = await reopened()
    const e = await again()
    await saveTask(e, { ...tasksOf(e)[0], title: '手元' }, NOW)
    drive.touch('done/2026-10/p.md', serializeTask(task('p', { title: '別の端末' })))
    await e.readDoneTasks('2026-10')
    expect(tasksOf(e).map((t) => t.title)).toEqual(['手元'])
  })
  it('ドライブから消えていたら、手元からも外す', async () => {
    const { drive, store, again } = await reopened()
    await drive.trash(drive.find('done/2026-10/p.md')!.id)
    const e = await again()
    await e.readDoneTasks('2026-10')
    expect(ids(e)).toEqual(['q'])
    expect(store.docs.has('task:p')).toBe(false)
  })
  it('読んでいる間に直して送り終えたものを、前の中身に戻さない', async () => {
    const { drive, again } = await reopened()
    const e = await again()
    drive.held = []
    const job = e.readDoneTasks('2026-10')
    await settle()
    await saveTask(e, { ...tasksOf(e)[0], title: '手元' }, NOW)
    await e.push()
    drive.release()
    await job
    expect(tasksOf(e).map((t) => t.title)).toEqual(['手元'])
    expect(at(drive, 'done/2026-10/p.md').title).toBe('手元')
  })
})

describe('done と dropped の入れ替え', () => {
  it('closed は変わらない。同時に閉じた子も入れ替え、別の時に閉じた子はそのまま。undo で元どおり', async () => {
    const early = '2026-10-09T10:00:00+09:00'
    const { e, drive } = await setup([file('p'), file('k', { parent: 'p' }), file('k2', { parent: 'p', closed: early })])
    await e.readDoneTasks('2026-10')
    await e.adoptDoneTask('p')
    const texts = () => ['p', 'k', 'k2'].map((id) => e.getDoc(`task:${id}`)!.text)
    const before = texts()
    const files = await switchClosed(e, 'p', 'dropped', NOW)
    const state = () => Object.fromEntries(tasksOf(e).map((t) => [t.id, `${t.status} ${t.closed}`]))
    expect(state()).toEqual({ p: `dropped ${OCT}`, k: `dropped ${OCT}`, k2: `done ${early}` })
    await e.push()
    expect(drive.paths()).toEqual(['done/2026-10/k.md', 'done/2026-10/k2.md', 'done/2026-10/p.md'])
    await restoreTask(e, files)
    expect(texts()).toEqual(before)
  })
  it('setTaskStatus も同じ。未完了から終えたときは今の時刻', async () => {
    const { e } = await setup([['tasks/a.md', serializeTask({ ...task('a', { status: 'todo' }), closed: undefined })]])
    await closeTask(e, 'a', 'done', new Date('2026-12-20T10:00:00+09:00'))
    await setTaskStatus(e, 'a', 'dropped', NOW)
    expect(tasksOf(e)[0]).toMatchObject({ status: 'dropped', closed: '2026-12-20T10:00:00+09:00' })
  })
})
