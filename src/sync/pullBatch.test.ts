// 開き直したときの読み込み: 途中の分を1件ずつ出さず、合わせ終えてから1回で入れ替える。
// 読み込み中に画面で直した・完了にした・消した分は、入れ替えで古い中身に戻さない
import { describe, expect, it } from 'vitest'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { mapPool, READ_AT_ONCE } from './pool'
import { addTask, closeTask, deleteMemo, addMemo, memosOf, saveTask, tasksOf } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-18T10:00:00+09:00')
/** 読み込み中に画面で直した時刻(もう1台の直しより後) */
const LATER = new Date('2026-12-18T10:05:00+09:00')
const make = (d: FakeDrive) => new SyncEngine(new MemoryStore(), d, { now: () => NOW })

/** 中身を読むのを、release() するまで止める。何件同時に読んでいるかも数える */
function gateReads(d: FakeDrive) {
  const read = d.read.bind(d)
  let open!: () => void
  const gate = new Promise<void>((r) => (open = r))
  const s = { started: 0, inFlight: 0, max: 0, release: () => open() }
  d.read = async (id) => {
    s.started++
    s.inFlight++
    s.max = Math.max(s.max, s.inFlight)
    await gate
    s.inFlight--
    return read(id)
  }
  return s
}

const tick = () => new Promise((r) => setTimeout(r, 0))

async function twoDevices() {
  const d = new FakeDrive()
  const other = make(d)
  await other.init()
  await other.sync()
  for (let i = 0; i < 10; i++) await addTask(other, { title: `T${i}`, area: 'life', do: '2026-12-18' }, NOW, `t${i}`)
  await addMemo(other, 'メモ\n本文', NOW)
  await other.push()
  const me = make(d)
  await me.init()
  await me.sync()
  return { d, other, me }
}

describe('読み込みは合わせ終えてから1回で入れ替える', () => {
  it('中身を取っている間は、手元の写しも画面への知らせも変わらない', async () => {
    const { d, other, me } = await twoDevices()
    for (const t of tasksOf(other)) await saveTask(other, { ...t, title: t.title + '!' }, NOW)
    await other.push()
    const before = tasksOf(me).map((t) => t.title)
    let emits = 0
    me.subscribe(() => emits++)
    const g = gateReads(d)
    const syncing = me.sync()
    while (g.started < READ_AT_ONCE) await tick()
    const emitsWhileReading = emits
    expect(tasksOf(me).map((t) => t.title)).toEqual(before)
    g.release()
    await syncing
    expect(emitsWhileReading).toBe(1) // 「合わせています」の1回だけ
    expect(tasksOf(me).map((t) => t.title).sort()).toEqual(before.map((t) => t + '!').sort())
  })

  it('中身は6件ずつ同時に取る', async () => {
    const { d, other, me } = await twoDevices()
    for (const t of tasksOf(other)) await saveTask(other, { ...t, title: t.title + '!' }, NOW)
    await other.push()
    const g = gateReads(d)
    const syncing = me.sync()
    while (g.started < READ_AT_ONCE) await tick()
    await tick()
    expect(g.started).toBe(READ_AT_ONCE)
    g.release()
    await syncing
    expect(g.max).toBe(READ_AT_ONCE)
    expect(g.started).toBe(10)
  })

  it('読み込み中に画面で直した・完了にした・消した分は、入れ替えのあとも残り、ドライブにも送られる', async () => {
    const { d, other, me } = await twoDevices()
    // もう1台が、同じタスクを先に直していた
    for (const t of tasksOf(other)) await saveTask(other, { ...t, body: 'もう1台' }, NOW)
    await other.push()
    const g = gateReads(d)
    const syncing = me.sync()
    while (g.started < READ_AT_ONCE) await tick()
    // 読み込み中に画面で直す
    const t0 = tasksOf(me).find((t) => t.id === 't0')!
    await saveTask(me, { ...t0, title: '途中で直した' }, LATER)
    await closeTask(me, 't1', 'done', LATER)
    await deleteMemo(me, memosOf(me)[0].id)
    g.release()
    await syncing
    const mine = (id: string) => tasksOf(me).find((t) => t.id === id)
    expect(mine('t0')?.title).toBe('途中で直した')
    expect(mine('t1')?.status).toBe('done')
    expect(memosOf(me)).toEqual([])
    // 直していないものは、もう1台の中身になる
    expect(mine('t2')?.body).toBe('もう1台')
    // もう1台からも見える
    await other.sync()
    expect(tasksOf(other).find((t) => t.id === 't0')?.title).toBe('途中で直した')
    expect(tasksOf(other).find((t) => t.id === 't1')?.status).toBe('done')
    expect(memosOf(other)).toEqual([])
  })
})

describe('いくつかずつ同時に進める', () => {
  it('同時に動くのは決めた数まで。返す順は元の順', async () => {
    let now = 0
    let max = 0
    const out = await mapPool([5, 1, 4, 2, 3, 6, 7, 8], 3, async (n) => {
      now++
      max = Math.max(max, now)
      await new Promise((r) => setTimeout(r, n))
      now--
      return n * 10
    })
    expect(out).toEqual([50, 10, 40, 20, 30, 60, 70, 80])
    expect(max).toBe(3)
    expect(await mapPool([], 6, async (n: number) => n)).toEqual([])
  })
})
