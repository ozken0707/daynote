// 先月より前の月を、記録を開いたときだけ読む(仕様書「繰り返しの記録」)
import { describe, expect, it } from 'vitest'
import { serializeRepeatDone } from '../model/files'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { checkRepeat } from './ops'
import { READ_AT_ONCE } from './pool'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-26T12:00:00+09:00')
const done = (repeat: string, date: string, ...mins: number[]) =>
  serializeRepeatDone({ repeat, title: '見本', date, body: '', log: mins.length ? mins.map((min, i) => ({ at: `${date}T1${i}:00:00+09:00`, min })) : undefined })

class CountingDrive extends FakeDrive {
  lists: string[] = []
  reading = 0
  most = 0
  async list(id: string) {
    this.lists.push(id)
    return super.list(id)
  }
  async read(id: string) {
    this.most = Math.max(this.most, ++this.reading)
    await new Promise((r) => setTimeout(r))
    this.reading--
    return super.read(id)
  }
}

async function setup(files: [string, string][], now = () => NOW) {
  const drive = new CountingDrive()
  await drive.createFolder('daynote', 'root')
  for (const [path, text] of files) drive.put(path, text)
  const store = new MemoryStore()
  const e = new SyncEngine(store, drive, { now })
  await e.init()
  await e.sync()
  drive.reads = 0
  drive.writes = 0
  drive.lists = []
  return { e, drive, store }
}
const file = (id: string, date: string, ...mins: number[]): [string, string] => [`done/${date.slice(0, 7)}/${id}_${date}.md`, done(id, date, ...mins)]
const daysOf = (e: SyncEngine, id: string, month: string, minutes = false) => Object.fromEntries(e.doneMonth(id, month, minutes).days)

describe('古い月を読む', () => {
  it('everyday は一覧だけで日が分かり、中身は読まない。ほかの繰り返しの分は入れない', async () => {
    const { e, drive } = await setup([file('r1', '2026-10-03'), file('r1', '2026-10-31'), file('r2', '2026-10-04')])
    expect(e.doneMonth('r1', '2026-10', false)).toMatchObject({ state: 'unread' })
    const job = e.readDoneMonth('r1', '2026-10', false)
    expect(e.doneMonth('r1', '2026-10', false).state).toBe('reading')
    await job
    expect(e.doneMonth('r1', '2026-10', false).state).toBe('read')
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-03': 0, '2026-10-31': 0 })
    expect(drive.reads).toBe(0)
  })

  it('hobbies はその繰り返しの中身だけを読み、日ごとに足す。同じ日のファイルが2つあれば両方足す', async () => {
    const { e, drive } = await setup([file('r1', '2026-10-03', 30, 45), file('r1', '2026-10-05', 20), file('r1', '2026-10-05', 25), file('r2', '2026-10-04', 60)])
    await e.readDoneMonth('r1', '2026-10', true)
    expect(daysOf(e, 'r1', '2026-10', true)).toEqual({ '2026-10-03': 75, '2026-10-05': 45 })
    expect(drive.reads).toBe(3)
  })

  it('同じ月を2回開いても読むのは1回(読んでいる途中でも)。あとも送る変更は0件で、docs にも端末にも足さない', async () => {
    const { e, drive, store } = await setup([file('r1', '2026-10-03', 30)])
    const before = store.docs.size
    await Promise.all([e.readDoneMonth('r1', '2026-10', true), e.readDoneMonth('r1', '2026-10', true)])
    await e.readDoneMonth('r1', '2026-10', true)
    expect(drive.lists).toHaveLength(1)
    expect(drive.reads).toBe(1)
    expect(drive.writes).toBe(0)
    expect(e.pendingCount()).toBe(0)
    expect(e.getDoc('repeatDone:r1_2026-10-03')).toBeUndefined()
    expect(store.docs.size).toBe(before)
  })

  it('いくつかの月を続けて開いても、同時に読むのは READ_AT_ONCE まで', async () => {
    const many = ['2026-09', '2026-10'].flatMap((m) => Array.from({ length: 9 }, (_, i) => file('r1', `${m}-1${i}`, 10)))
    const { e, drive } = await setup(many)
    drive.most = 0
    await Promise.all(['2026-09', '2026-10'].map((m) => e.readDoneMonth('r1', m, true)))
    expect(drive.reads).toBe(18)
    expect(drive.most).toBe(READ_AT_ONCE)
  })

  it('読めなければ理由を返し、次に開いたとき読み直す。同期の失敗にはしない', async () => {
    const { e, drive } = await setup([file('r1', '2026-10-03')])
    drive.offline = true
    await e.readDoneMonth('r1', '2026-10', false)
    expect(e.doneMonth('r1', '2026-10', false)).toMatchObject({ state: 'failed', offline: true })
    drive.offline = false
    drive.expired = true
    await e.readDoneMonth('r1', '2026-10', false)
    expect(e.doneMonth('r1', '2026-10', false)).toMatchObject({ state: 'failed', offline: false })
    expect(e.getState().failure).toBeUndefined()
    drive.expired = false
    await e.readDoneMonth('r1', '2026-10', false)
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-03': 0 })
  })

  it('手元に写しがある月は先にそれを出し、読めたら差し替える', async () => {
    let now = new Date('2026-11-10T12:00:00+09:00')
    const { e, drive } = await setup([file('r1', '2026-10-03')], () => now)
    now = NOW
    expect(e.doneMonth('r1', '2026-10', false).state).toBe('unread')
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-03': 0 })
    drive.put(...file('r1', '2026-10-04'))
    drive.offline = true
    await e.readDoneMonth('r1', '2026-10', false)
    expect(e.doneMonth('r1', '2026-10', false).state).toBe('failed')
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-03': 0 })
    drive.offline = false
    drive.find('done/2026-10/r1_2026-10-03.md')!.trashed = true
    await e.readDoneMonth('r1', '2026-10', false)
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-04': 0 })
  })

  it('まだ送っていない手元の直しは、読んだあとも残る', async () => {
    const { e } = await setup([file('r1', '2026-10-03')])
    await e.readDoneMonth('r1', '2026-10', false)
    await checkRepeat(e, { id: 'r1', title: '見本' }, '2026-10-05')
    await e.readDoneMonth('r1', '2026-10', false)
    expect(daysOf(e, 'r1', '2026-10')).toEqual({ '2026-10-03': 0, '2026-10-05': 0 })
  })

  it('今月と先月は手元の写しで分かるので読みに行かない。フォルダの無い月は0件', async () => {
    const { e, drive } = await setup([file('r1', '2026-11-03'), file('r1', '2026-12-04', 30), file('r1', '2026-08-04')])
    for (const m of ['2026-12', '2026-11', '2026-10']) await e.readDoneMonth('r1', m, true)
    expect(drive.lists).toEqual([])
    expect(e.doneMonth('r1', '2026-12', true)).toMatchObject({ state: 'read', days: new Map([['2026-12-04', 30]]) })
    expect(e.doneMonth('r1', '2026-11', true).days.size).toBe(1)
    expect(e.doneMonth('r1', '2026-10', true)).toMatchObject({ state: 'read', days: new Map() })
    expect(e.oldestDoneMonth()).toBe('2026-08')
  })

  it('読んでいる間にログアウトしたら、読んだものは残さない', async () => {
    const { e } = await setup([file('r1', '2026-10-03', 30)])
    const job = e.readDoneMonth('r1', '2026-10', true)
    await e.reset()
    await job
    expect(e.oldestDoneMonth()).toBeUndefined()
    expect(e.doneMonth('r1', '2026-10', true).days.size).toBe(0)
  })
})

describe('途中まで(partial/)の古い月', () => {
  const half = (date: string, id = 'r1'): [string, string] => [`partial/${date.slice(0, 7)}/${id}_${date}.md`, `---\nrepeat: ${id}\ntitle: 見本\ndate: ${date}\nkids:\n  - id: 0a01\n    title: 子\n---\n`]
  const of = (e: SyncEngine, month: string, minutes = false) => {
    const m = e.doneMonth('r1', month, minutes)
    return [m.state, [...m.days.keys()], [...m.partials]]
  }
  it('done/ と一緒に、ファイルの名前だけで読む。途中までしか無い月も読め、一番古い月に数える', async () => {
    const { e, drive } = await setup([file('r1', '2026-10-03'), half('2026-10-04'), half('2026-10-05', 'r2'), half('2026-08-09')])
    for (const m of ['2026-10', '2026-08', '2026-09']) await e.readDoneMonth('r1', m, false)
    expect(of(e, '2026-10')).toEqual(['read', ['2026-10-03'], ['2026-10-04']])
    expect(of(e, '2026-08')).toEqual(['read', [], ['2026-08-09']])
    expect(of(e, '2026-09')).toEqual(['read', [], []])
    expect(drive.reads).toBe(0)
    // 終えたタスクの一覧で戻れる月は、今までどおり done/ だけ
    expect([e.oldestLogMonth(), e.oldestDoneMonth()]).toEqual(['2026-08', '2026-10'])
    // hobbies の時間では partial/ を見ない
    await e.readDoneMonth('r1', '2026-10', true)
    expect(of(e, '2026-10', true)).toEqual(['read', ['2026-10-03'], []])
  })
  it('今月と先月は手元の写しから', async () => {
    const { e, drive } = await setup([file('r1', '2026-12-03'), half('2026-12-04'), half('2026-11-05')])
    expect([of(e, '2026-12'), of(e, '2026-11')]).toEqual([['read', ['2026-12-03'], ['2026-12-04']], ['read', [], ['2026-11-05']]])
    expect(drive.lists).toEqual([])
  })
  it('どちらか片方でも読めなければ、その月は読めなかったもの。開き直すと読み直す', async () => {
    for (const name of ['done', 'partial']) {
      const { e, drive } = await setup([file('r1', '2026-10-03'), half('2026-10-04')])
      const top = [...drive.items.values()].find((i) => i.name === name)!.id
      const bad = [...drive.items.values()].find((i) => i.parent === top)!.id
      const list = drive.list.bind(drive)
      drive.list = async (id) => {
        if (id === bad) throw new Error('Failed to fetch')
        return list(id)
      }
      await e.readDoneMonth('r1', '2026-10', false)
      expect(e.doneMonth('r1', '2026-10', false)).toMatchObject({ state: 'failed', offline: true })
      drive.list = list
      await e.readDoneMonth('r1', '2026-10', false)
      expect(e.doneMonth('r1', '2026-10', false).state).toBe('read')
    }
  })
})
