import { describe, expect, it, vi } from 'vitest'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addTask } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { backupBandOf, createBackupControl, frontBand } from './control'
import { FakeFolder, FakeStore, fakeLock } from './fakeFolder'
import { bandText } from './plan'
import { newRecord } from './run'
import { notSyncedText, savedAt, savedDay, savedNotes } from './text'

async function setup(o: { folder?: FakeFolder; supported?: boolean } = {}) {
  const drive = new FakeDrive()
  const clock = { now: new Date('2026-12-24T12:00:00+09:00') }
  const engine = new SyncEngine(new MemoryStore(), drive, { now: () => clock.now })
  await engine.init()
  const env = { account: 'a@example.com' as string | null, picked: new FakeFolder('選んだ') as FakeFolder | null }
  const stores = new Map<string, FakeStore>()
  const storeFor = (a: string) => stores.get(a) ?? stores.set(a, new FakeStore()).get(a)!
  if (o.folder) await storeFor('a@example.com').set(newRecord(o.folder))
  const idles: (() => void)[] = []
  const calls: string[] = []
  const c = createBackupControl({
    engine,
    account: () => env.account,
    supported: () => o.supported ?? true,
    storeFor,
    usedByOther: async (account, f) => [...stores].some(([a, s]) => a !== account && s.record?.folder === f),
    pick: async () => (calls.push('pick'), env.picked),
    lock: fakeLock(),
    idle: (fn) => {
      idles.push(fn)
      return () => void idles.splice(idles.indexOf(fn), 1)
    },
    now: () => clock.now,
  })
  c.start()
  const settle = () => vi.waitFor(() => expect(c.getState().saving).toBe(false))
  /** 手が空いた */
  const idle = async () => {
    for (const fn of idles.splice(0)) fn()
    await settle()
  }
  return { drive, engine, c, clock, env, stores, storeFor, idles, idle, calls }
}

describe('自動の保存', () => {
  it('ドライブと合わせ終わったあと、手が空いてから1回だけ。次の日はまた1回', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    expect(s.idles).toHaveLength(0) // 合わせる前は動かさない
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    expect(folder.names()).toEqual([]) // 合わせ終わってもすぐには書かない
    expect(s.idles).toHaveLength(1)
    await s.idle()
    expect(folder.names()).toEqual(['daynote-2026-12-24.zip'])
    await addTask(s.engine, 'b', s.clock.now)
    await s.engine.push()
    expect(s.idles).toHaveLength(0) // 送っただけでは動かさない
    await s.engine.sync()
    await s.idle()
    expect(folder.writes).toHaveLength(1)
    s.clock.now = new Date('2026-12-25T04:00:00+09:00')
    await s.engine.sync()
    await s.idle()
    expect(folder.names()).toHaveLength(2)
  })
  it('合わせられなかったら動かさず、次に合わせ終わったときに作る', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    await addTask(s.engine, 'a', s.clock.now)
    s.drive.offline = true
    await s.engine.sync()
    expect(s.idles).toHaveLength(0)
    s.drive.offline = false
    await s.engine.sync()
    await s.idle()
    expect(folder.names()).toHaveLength(1)
  })
  it('使えない端末では何もしない', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder, supported: false })
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    expect(s.idles).toHaveLength(0)
    expect(s.c.getState().account).toBeNull()
  })
})

describe('アカウント', () => {
  it('別のアカウントで入り直すと、前の保存先には書かない。戻ると前の保存先のまま', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    await s.idle()
    s.env.account = null
    await s.engine.reset()
    await vi.waitFor(() => expect(s.c.getState()).toMatchObject({ account: null, record: null }))
    s.env.account = 'b@example.com'
    s.clock.now = new Date('2026-12-25T12:00:00+09:00')
    await addTask(s.engine, 'b', s.clock.now)
    await s.engine.sync()
    await s.idle()
    expect(folder.names()).toEqual(['daynote-2026-12-24.zip'])
    // 前のアカウントと同じフォルダは選べない
    s.env.picked = folder
    await s.c.choose()
    expect(s.c.getState()).toMatchObject({ record: null, note: expect.stringContaining('別のアカウント') })
    s.env.account = 'a@example.com'
    await s.c.refresh()
    expect(s.c.getState().record?.folder).toBe(folder)
  })
  it('集めている途中でログアウトしたら書かない', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    const list = s.drive.list.bind(s.drive)
    s.drive.list = async (id) => ((s.env.account = 'b@example.com'), list(id))
    await s.c.saveNow()
    expect(folder.names()).toEqual([])
  })
})

describe('ボタン', () => {
  it('選んだらすぐ1回保存する。選ばずに閉じたら何も変えない', async () => {
    const s = await setup()
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    const { picked } = s.env
    s.env.picked = null
    await s.c.choose()
    expect(s.c.getState().record).toBeNull()
    s.env.picked = picked
    await s.c.choose()
    expect(picked!.names()).toEqual(['daynote-2026-12-24.zip'])
    expect(s.c.getState()).toMatchObject({ saving: false, record: { failure: null, last: { zips: 1 } } })
  })
  it('allow は、何も待たずにその場で許可を求める', async () => {
    const folder = new FakeFolder()
    folder.permission = 'prompt'
    const s = await setup({ folder })
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    await s.idle()
    expect(backupBandOf(s.c.getState())).toMatchObject({ reason: 'permission' })
    const ask = vi.spyOn(folder, 'requestPermission').mockImplementation(async () => (folder.permission = 'granted'))
    const done = s.c.allow()
    expect(ask).toHaveBeenCalledTimes(1) // await より前
    await done
    expect(folder.names()).toHaveLength(1)
    expect(backupBandOf(s.c.getState())).toBeNull()
  })
  it('choose も、何も待たずに窓を開く', async () => {
    const s = await setup()
    const done = s.c.choose()
    expect(s.calls).toEqual(['pick'])
    await done
  })
  it('save now で作れなかったら理由を出す', async () => {
    const s = await setup({ folder: new FakeFolder() })
    await s.engine.sync()
    await s.c.saveNow()
    expect(s.c.getState().note).toMatch(/0件/)
    await addTask(s.engine, 'a', s.clock.now)
    s.drive.offline = true
    await s.c.saveNow()
    expect(s.c.getState().note).toMatch(/^電波がないので/)
  })
  it('止めて、元に戻す', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    await s.c.refresh()
    const undo = await s.c.stop()
    expect(s.c.getState().record).toBeNull()
    await undo()
    expect(s.c.getState().record?.folder).toBe(folder)
  })
})

it('前の日に失敗していても、開いてすぐには帯を出さない(試してから)', () => {
  const record = { ...newRecord(new FakeFolder()), failure: { reason: 'permission' as const, message: '' }, failedDays: ['2026-12-23'] }
  expect(backupBandOf({ account: 'a', record, saving: false, tried: false })).toBeNull()
  expect(backupBandOf({ account: 'a', record, saving: false, tried: true })).not.toBeNull()
})

it('帯は3日目から出て、4日目からは続いた日数になる', () => {
  const text = (n: number) => {
    const failedDays = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].slice(0, n)
    const record = { ...newRecord(new FakeFolder()), failure: { reason: 'other' as const, message: 'Mac の空き容量が足りません' }, failedDays }
    const b = backupBandOf({ account: 'a', record, saving: false, tried: true })
    return b && bandText(b)
  }
  expect([1, 2].map(text)).toEqual([null, null])
  expect([3, 4, 5].map(text)).toEqual([3, 4, 5].map((n) => `${n}日続けてバックアップできていません。Mac の空き容量が足りません`))
})

it('ほかの帯が出るときは、そちらだけを出す', () => {
  const record = { ...newRecord(new FakeFolder()), failure: { reason: 'permission' as const, message: '' }, failedDays: ['2026-12-24'] }
  const state = { account: 'a', record, saving: false, tried: true }
  const others = [
    { kind: 'offline', pending: 0 },
    { kind: 'drive', pending: 1, reason: 'quota' },
    { kind: 'auth', pending: 1 },
  ] as const
  for (const b of others) expect(frontBand(b, state)).toBe(b)
  expect(frontBand(null, state)).toMatchObject({ kind: 'backup', reason: 'permission' })
  expect(frontBand(null, { ...state, record: null })).toBeNull()
})

it('文', () => {
  expect(savedDay('2026-12-25T03:00:00+09:00')).toBe('12.24')
  expect(savedAt('2026-12-25T03:00:00+09:00')).toBe('12.25 03:00')
  expect(savedAt(null)).toBe('—')
  expect(savedNotes({ zips: 34, unreadable: 2, fewer: 12 })).toEqual([
    '34個あります。新しい30個と、古い月は1つずつ残します。',
    '前より12件少ないので、古い分は消していません。',
    '読めないファイル2件は入っていません。',
  ])
  expect(notSyncedText({ kind: 'auth' })).toMatch(/^ログインが切れているので/)
})

describe('カレンダーの日', () => {
  it('隠すのは、フォルダを読めないときだけ。書けない・0件のときは出す', async () => {
    const folder = new FakeFolder()
    const s = await setup({ folder })
    await addTask(s.engine, 'a', s.clock.now)
    await s.engine.sync()
    await s.c.saveNow()
    const days = async () => (await s.c.days())?.map((d) => d.day)
    expect(await days()).toEqual(['2026-12-24'])
    // 書き込みの失敗
    folder.failWrite = { from: 0, error: new DOMException('x', 'QuotaExceededError') }
    await s.c.saveNow()
    expect(s.c.getState().record?.failure?.reason).toBe('other')
    expect(await days()).toEqual(['2026-12-24'])
    folder.failWrite = null
    // 0件
    await s.drive.trash((await s.drive.findRootFolders('daynote'))[0].id)
    await s.engine.sync()
    await s.c.saveNow()
    expect(s.c.getState().note).toBe('0件なので、保存していません。')
    expect(await days()).toEqual(['2026-12-24'])
    // 許可が切れた・フォルダが無い・選んでいない
    folder.permission = 'prompt'
    expect(await days()).toBeUndefined()
    folder.permission = 'granted'
    folder.gone = true
    expect(await days()).toBeUndefined()
    folder.gone = false
    await s.c.stop()
    expect(await days()).toBeUndefined()
  })
})
