import { describe, expect, it } from 'vitest'
import { parseTask, serializeTask } from '../model/files'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addMemo, addTask, closeTask, deleteMemo, renameTheme, addTheme, reopenTask } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { FakeFolder, FakeStore, fakeLock } from './fakeFolder'
import { shouldTell } from './plan'
import { newRecord, readBytes, resumeBackup, runBackup, stopBackup, type BackupDeps } from './run'
import { readZip } from './zip'

const T = (s: string) => new Date(`${s}+09:00`)

const doneTask = (id: string, closed: string, title = id, extra = {}) =>
  serializeTask({ id, title, status: 'done', priority: 'soon', created: closed, updated: closed, closed, body: '', ...extra })

/** 1台の端末。時計は進められる */
async function device(drive: FakeDrive, at = '2026-12-24T12:00:00', folder = new FakeFolder()) {
  const clock = { now: T(at) }
  const store = new MemoryStore()
  const e = new SyncEngine(store, drive, { now: () => clock.now })
  await e.init()
  await e.sync()
  const records = new FakeStore(newRecord(folder))
  const deps: BackupDeps = { store: records, synced: () => e.isSynced(), snapshot: (k) => e.snapshot(k), now: () => clock.now, lock: fakeLock() }
  const to = (s: string) => (clock.now = T(s))
  return { e, store, folder, records, deps, to, clock }
}
const contents = async (folder: FakeFolder, name: string) => Object.fromEntries((await readZip(await readBytes(folder, name))).map((f) => [f.path, f.text]))
/** ドライブの daynote/ の全部のファイル */
const onDrive = (drive: FakeDrive) => Object.fromEntries(drive.paths().map((p) => [p, drive.find(p)!.text]))
const DEC24 = 'daynote-2026-12-24.zip'

describe('保存', () => {
  it('zip の中身はドライブと同じ(古い月の done/ も)。ドライブには1回も書かない', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    const t = await addTask(d.e, 'やること', T('2026-12-24T10:00:00'))
    await addMemo(d.e, '控え', T('2026-12-24T10:00:00'))
    await d.e.push()
    drive.put('done/2026-09/old.md', doneTask('old', '2026-09-10T10:00:00+09:00'))
    drive.put('done/2026-10/r_2026-10-03.md', '---\nrepeat: r\ntitle: 英単語\ndate: 2026-10-03\n---\n')
    drive.put('done/2026-11/last.md', doneTask('last', '2026-11-10T10:00:00+09:00'))
    await d.e.sync()
    const [docs, meta] = [structuredClone(d.store.docs), structuredClone(d.store.meta)]
    const [writes, state] = [drive.writes, d.e.getState()]

    const r = await runBackup(d.deps)
    expect(r.kind).toBe('saved')
    expect(await contents(d.folder, DEC24)).toEqual(onDrive(drive))
    expect(Object.keys(onDrive(drive))).toContain('done/2026-09/old.md')
    expect(Object.keys(onDrive(drive))).toContain(`tasks/${t.id}.md`)
    // 読むだけ: ドライブへの書き込み 0 回。手元の写し・目次・状態も変わらない
    expect(drive.writes - writes).toBe(0)
    expect(d.store.docs).toEqual(docs)
    expect(d.store.meta).toEqual(meta)
    expect(d.e.getState()).toBe(state)
  })

  it('その日にもう保存していれば作らない。save now は書き直す。3:59 と 4:00 で日が変わる', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    await addTask(d.e, 'a', d.clock.now)
    expect((await runBackup(d.deps)).kind).toBe('saved')
    d.to('2026-12-25T03:59:00')
    expect(await runBackup(d.deps)).toMatchObject({ kind: 'skipped', why: 'alreadySaved' })
    await addTask(d.e, 'b', d.clock.now)
    expect((await runBackup(d.deps, { force: true })).kind).toBe('saved')
    expect(Object.keys(await contents(d.folder, DEC24))).toHaveLength(2)
    d.to('2026-12-25T04:00:00')
    expect((await runBackup(d.deps)).kind).toBe('saved')
    expect(d.folder.names()).toEqual([DEC24, 'daynote-2026-12-25.zip'])
  })

  it('窓を2つ開いていても1回だけ', async () => {
    const d = await device(new FakeDrive())
    await addTask(d.e, 'a', d.clock.now)
    const r = await Promise.all([runBackup(d.deps), runBackup(d.deps)])
    expect(r.map((x) => x.kind)).toEqual(['saved', 'skipped'])
    expect(d.folder.writes).toHaveLength(1)
  })

  it('同期とぶつかっても、同期が終わってからの中身を入れる', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    drive.put('memos/m1.md', '---\nid: m1\ncreated: 2026-12-24T10:00:00+09:00\nupdated: 2026-12-24T10:00:00+09:00\n---\nスマホで書いた\n')
    const syncing = d.e.sync()
    expect((await runBackup(d.deps)).kind).toBe('saved')
    await syncing
    expect(await contents(d.folder, DEC24)).toEqual(onDrive(drive))
  })
})

describe('古い月の done/', () => {
  it('2回目からは一覧だけ取り、前の zip に無いか変わったものだけ読む', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    for (let i = 0; i < 8; i++) drive.put(`done/2026-0${(i % 4) + 5}/o${i}.md`, doneTask(`o${i}`, `2026-0${(i % 4) + 5}-10T10:00:00+09:00`))
    await d.e.sync()
    let reads = drive.reads
    await runBackup(d.deps)
    expect(drive.reads - reads).toBe(8)
    drive.touch('done/2026-05/o0.md', doneTask('o0', '2026-05-10T10:00:00+09:00', '直した'))
    drive.put('done/2026-05/new.md', doneTask('new', '2026-05-11T10:00:00+09:00'))
    d.to('2026-12-25T12:00:00')
    reads = drive.reads
    await runBackup(d.deps)
    expect(drive.reads - reads).toBe(2)
    expect(await contents(d.folder, 'daynote-2026-12-25.zip')).toEqual(onDrive(drive))
  })

  it('入れ直した端末でも、2か月開かなかった端末でも、全部の月が入る', async () => {
    const drive = new FakeDrive()
    const mac = await device(drive, '2026-10-20T12:00:00')
    const phone = await device(drive, '2026-10-20T12:00:00')
    await runBackup(mac.deps)
    // Mac を開かない間に、スマホで毎日完了にする
    for (const day of ['2026-10-25', '2026-11-05', '2026-11-28', '2026-12-10', '2027-01-08']) {
      phone.to(`${day}T10:00:00`)
      await phone.e.sync()
      const t = await addTask(phone.e, day, phone.clock.now)
      await closeTask(phone.e, t.id, 'done', phone.clock.now)
      await phone.e.push()
    }
    mac.to('2027-01-10T12:00:00')
    await mac.e.sync()
    await runBackup(mac.deps)
    expect(await contents(mac.folder, 'daynote-2027-01-10.zip')).toEqual(onDrive(drive))
    expect(Object.keys(onDrive(drive))).toHaveLength(5)
    const fresh = await device(drive, '2027-01-10T12:00:00')
    await runBackup(fresh.deps)
    expect(await contents(fresh.folder, 'daynote-2027-01-10.zip')).toEqual(onDrive(drive))
  })

  it('古い月のタスクを未完了に戻しても、zip に2つ入らない(もう1台で戻したときも)', async () => {
    const drive = new FakeDrive()
    const phone = await device(drive, '2026-09-10T12:00:00')
    const a = await addTask(phone.e, 'a', phone.clock.now)
    const b = await addTask(phone.e, 'b', phone.clock.now)
    for (const t of [a, b]) await closeTask(phone.e, t.id, 'done', phone.clock.now)
    await phone.e.sync()
    const mac = await device(drive, '2026-09-10T12:00:00')
    for (const x of [phone, mac]) {
      x.to('2026-12-24T12:00:00')
      await x.e.sync()
    }
    await runBackup(mac.deps)
    await reopenTask(phone.e, a.id, phone.clock.now)
    await phone.e.push()
    await mac.e.sync()
    await reopenTask(mac.e, b.id, mac.clock.now) // まだ送っていない
    await runBackup(mac.deps, { force: true })
    expect(Object.keys(await contents(mac.folder, DEC24)).sort()).toEqual([`tasks/${a.id}.md`, `tasks/${b.id}.md`].sort())
  })

  it('テーマの名前を変えて古い月も書き換わったら、読み直す', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    await addTheme(d.e, 'university', '線形')
    drive.put('done/2026-08/o.md', doneTask('o', '2026-08-10T10:00:00+09:00', 'o', { area: 'university', theme: '線形' }))
    await d.e.sync()
    await runBackup(d.deps)
    await renameTheme(d.e, 'university', '線形', '線形代数')
    await d.e.sync()
    await runBackup(d.deps, { force: true })
    const z = await contents(d.folder, DEC24)
    expect(z).toEqual(onDrive(drive))
    expect(parseTask(z['done/2026-08/o.md']).theme).toBe('線形代数')
  })

  it('ドライブで消された古い月のファイルは、手元に残っていても入れない', async () => {
    const drive = new FakeDrive()
    const d = await device(drive, '2026-09-10T12:00:00')
    const t = await addTask(d.e, 'a', d.clock.now)
    await addTask(d.e, 'b', d.clock.now)
    await closeTask(d.e, t.id, 'done', d.clock.now)
    await d.e.sync()
    d.to('2026-12-24T12:00:00')
    await drive.trash(drive.find(`done/2026-09/${t.id}.md`)!.id)
    await d.e.sync()
    await runBackup(d.deps)
    expect(await contents(d.folder, DEC24)).toEqual(onDrive(drive))
  })
})

describe('送っていない変更・読めないファイル', () => {
  it('送っていない変更は見えているまま入れる(消したものは入れない)', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    const t = await addTask(d.e, '送った', d.clock.now)
    const m = await addMemo(d.e, '消す', d.clock.now)
    await d.e.push()
    const n = await addTask(d.e, '送っていない', d.clock.now)
    await closeTask(d.e, t.id, 'done', d.clock.now)
    await deleteMemo(d.e, m.id)
    await runBackup(d.deps)
    const z = await contents(d.folder, DEC24)
    expect(Object.keys(z).sort()).toEqual([`done/2026-12/${t.id}.md`, `tasks/${n.id}.md`].sort())
  })
  it('読めないファイルは抜いて保存し、件数を残す(古い月も)', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    const t = await addTask(d.e, 'a', d.clock.now)
    const u = await addTask(d.e, 'b', d.clock.now)
    await d.e.push()
    drive.touch(`tasks/${u.id}.md`, 'こわれた')
    drive.put('done/2026-08/bad.md', 'こわれた')
    await d.e.sync()
    const r = await runBackup(d.deps)
    expect(r.record?.last?.unreadable).toBe(2)
    expect(Object.keys(await contents(d.folder, DEC24))).toEqual([`tasks/${t.id}.md`])
  })
})

describe('作らない場合(保存できなかった日に数えない)', () => {
  const setups: [string, (drive: FakeDrive, e: SyncEngine) => Promise<unknown>][] = [
    ['電波なし', async (drive, e) => ((drive.offline = true), await e.sync())],
    ['合わせたあと、一覧を取る途中で電波が切れた', async (drive) => (drive.offline = true)],
    ['ログイン切れ', async (drive, e) => ((drive.expired = true), await e.sync())],
    ['フォルダが2つ', async (drive, e) => (await drive.createFolder('daynote', 'root'), await e.sync())],
  ]
  for (const [name, setup] of setups) {
    it(name, async () => {
      const drive = new FakeDrive()
      const d = await device(drive)
      await addTask(d.e, 'a', d.clock.now)
      await setup(drive, d.e)
      expect(await runBackup(d.deps, { force: true })).toMatchObject({ kind: 'skipped', why: 'notSynced' })
      expect(d.folder.names()).toEqual([])
      expect(d.records.record).toMatchObject({ failure: null, failedDays: [] })
    })
  }
  it('一度も合わせていない端末・0件', async () => {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive)
    await e.init()
    await expect(e.snapshot()).rejects.toThrow('合わせ終えていません')
    const d = await device(drive)
    expect(await runBackup(d.deps)).toMatchObject({ kind: 'skipped', why: 'empty' })
    expect(d.folder.names()).toEqual([])
  })
})

describe('急に減った日', () => {
  async function many(n: number) {
    const drive = new FakeDrive()
    const d = await device(drive)
    for (let i = 0; i < n; i++) drive.put(`memos/m${i}.md`, `---\nid: m${i}\ncreated: 2026-12-24T10:00:00+09:00\nupdated: 2026-12-24T10:00:00+09:00\n---\n${i}\n`)
    await d.e.sync()
    // 10月の31個。消してよい古い zip がある
    for (let i = 1; i <= 31; i++) d.folder.files.set(`daynote-2026-10-${String(i).padStart(2, '0')}.zip`, new Uint8Array())
    return { drive, ...d }
  }
  const lose = async (drive: FakeDrive, n: number) => {
    for (let i = 0; i < n; i++) await drive.trash(drive.find(`memos/m${i}.md`)!.id)
  }

  it('保存はするが、古い分は消さず、件数を残す', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    expect(d.folder.names()).toHaveLength(30) // 32個のうち、10/1 と 10/2 を消した
    d.folder.files.set('daynote-2026-10-01.zip', new Uint8Array())
    await lose(d.drive, 10)
    d.to('2026-12-25T12:00:00')
    await d.e.sync()
    const r = await runBackup(d.deps)
    expect(r).toMatchObject({ kind: 'saved', record: { last: { fewer: 10 } } })
    expect(d.folder.names()).toContain('daynote-2026-10-01.zip')
    // 件数が戻れば、また消す
    for (let i = 0; i < 10; i++) d.drive.put(`memos/n${i}.md`, `---\nid: n${i}\ncreated: 2026-12-24T10:00:00+09:00\nupdated: 2026-12-24T10:00:00+09:00\n---\n${i}\n`)
    d.to('2026-12-26T12:00:00')
    await d.e.sync()
    expect(await runBackup(d.deps)).toMatchObject({ kind: 'saved', record: { last: { fewer: 0 } } })
    expect(d.folder.names()).not.toContain('daynote-2026-10-01.zip')
  })
  it('同じ日の zip を書き直すときは、減る前の zip を別名で残す', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    await lose(d.drive, 40)
    await d.e.sync()
    d.to('2026-12-24T21:14:00')
    await runBackup(d.deps, { force: true })
    await runBackup(d.deps, { force: true })
    expect(Object.keys(await contents(d.folder, DEC24))).toHaveLength(10)
    expect(Object.keys(await contents(d.folder, 'daynote-2026-12-24-before-2114.zip'))).toHaveLength(50)
    expect(d.folder.names().filter((n) => n.includes('before'))).toHaveLength(1)
  })
  const befores = (d: { folder: FakeFolder }) => d.folder.names().filter((n) => n.includes('before'))
  it('before は、書き直す同じ日の zip が今より1割以上かつ10件以上多いときだけ作る', async () => {
    // 9件だけ・1割に届かない・前の日の zip のほうが多いだけ、では作らない
    for (const [n, lost] of [[50, 9], [120, 11]]) {
      const d = await many(n)
      await runBackup(d.deps)
      await lose(d.drive, lost)
      await d.e.sync()
      await runBackup(d.deps, { force: true })
      expect(befores(d)).toEqual([])
    }
    const d = await many(50)
    await runBackup(d.deps)
    await lose(d.drive, 40)
    d.to('2026-12-25T12:00:00')
    await d.e.sync()
    for (let i = 0; i < 3; i++) expect(await runBackup(d.deps, { force: true })).toMatchObject({ record: { last: { fewer: 40 } } })
    expect(befores(d)).toEqual([])
    // 過去の件数の記録が無くても、同じ日の zip そのものとくらべて残す
    const e = await many(50)
    await runBackup(e.deps)
    e.records.record = { ...newRecord(e.folder), counts: [10] }
    await lose(e.drive, 40)
    await e.e.sync()
    await runBackup(e.deps, { force: true })
    expect(befores(e)).toHaveLength(1)
  })
  it('書き直しに失敗したまま何度押しても、before は増えない', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    await lose(d.drive, 40)
    await d.e.sync()
    // before は書けて、そのあとの書き直しだけが失敗する
    for (let i = 0; i < 3; i++) {
      d.to(`2026-12-24T21:1${i}:00`)
      d.folder.failWrite = { from: d.folder.writes.length + 2, error: new DOMException('full', 'QuotaExceededError') }
      expect((await runBackup(d.deps, { force: true })).kind).toBe('failed')
      expect(befores(d)).toEqual([])
    }
    d.folder.failWrite = null
    await runBackup(d.deps, { force: true })
    expect(befores(d)).toHaveLength(1)
    expect(Object.keys(await contents(d.folder, befores(d)[0]))).toHaveLength(50)
  })
  it('件数の守りの間は before を30日で消さず、外れたら30日たった分を消す。個数にも数えない', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    await lose(d.drive, 40)
    d.to('2026-12-24T21:14:00')
    await d.e.sync()
    // 毎日の zip は30個(10月の29個と今日)。before は足さない
    expect(await runBackup(d.deps, { force: true })).toMatchObject({ record: { last: { zips: 30, fewer: 40 } } })
    const [old] = befores(d)
    expect(old).toBe('daynote-2026-12-24-before-2114.zip')
    d.to('2027-02-10T12:00:00')
    await d.e.sync()
    expect(await runBackup(d.deps)).toMatchObject({ record: { last: { zips: 31, fewer: 40 } } })
    expect(befores(d)).toEqual([old])
    // 守りが外れた(減ったままの保存が続き、多かった回が過去30回から出た)
    d.folder.files.set('daynote-2027-02-01-before-0900.zip', new Uint8Array())
    d.records.record = { ...d.records.record!, counts: Array(30).fill(10) }
    d.to('2027-02-11T12:00:00')
    await d.e.sync()
    expect(await runBackup(d.deps)).toMatchObject({ record: { last: { zips: 30, fewer: 0 } } })
    expect(befores(d)).toEqual(['daynote-2027-02-01-before-0900.zip'])
  })
  it('止めて選び直して記録が無くなっていても、前の zip とくらべる', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    await lose(d.drive, 40)
    d.records.record = newRecord(d.folder)
    d.to('2026-12-25T12:00:00')
    await d.e.sync()
    expect(await runBackup(d.deps)).toMatchObject({ record: { last: { fewer: 40 } } })
  })
  it('daynote フォルダごと消えたら 0件なので作らず、zip も消さない', async () => {
    const d = await many(50)
    await runBackup(d.deps)
    const names = d.folder.names()
    await d.drive.trash((await d.drive.findRootFolders('daynote'))[0].id)
    d.to('2026-12-25T12:00:00')
    await d.e.sync()
    expect(await runBackup(d.deps)).toMatchObject({ kind: 'skipped', why: 'empty' })
    expect(d.folder.names()).toEqual(names)
    expect(Object.keys(await contents(d.folder, DEC24))).toHaveLength(50)
  })
})

describe('保存できなかったとき', () => {
  const quota = () => new DOMException('full', 'QuotaExceededError')

  it('途中で失敗したら、書きかけは消し、前からあった同じ日の zip は元のまま', async () => {
    const d = await device(new FakeDrive())
    await addTask(d.e, 'a', d.clock.now)
    d.folder.failWrite = { from: 1, error: quota() }
    expect(await runBackup(d.deps)).toMatchObject({ kind: 'failed', record: { failure: { reason: 'other', message: 'Mac の空き容量が足りません' } } })
    expect(d.folder.names()).toEqual([])

    d.folder.failWrite = null
    await runBackup(d.deps)
    const before = d.folder.files.get(DEC24)
    await addTask(d.e, 'b', d.clock.now)
    d.folder.failWrite = { from: 0, error: quota() }
    expect((await runBackup(d.deps, { force: true })).kind).toBe('failed')
    expect(d.folder.files.get(DEC24)).toEqual(before)
  })
  it('読み直して中身が合わなければ失敗にし、古い分は消さない', async () => {
    const d = await device(new FakeDrive())
    await addTask(d.e, 'a', d.clock.now)
    for (let i = 1; i <= 31; i++) d.folder.files.set(`daynote-2026-10-${String(i).padStart(2, '0')}.zip`, new Uint8Array())
    const names = d.folder.names()
    d.folder.corrupt = true
    expect((await runBackup(d.deps)).kind).toBe('failed')
    expect(d.folder.names()).toEqual(names)
  })
  it('許可切れはその日に知らせる。ほかは3日目。間に保存できたら数え直す。電波なしの日は数えない', async () => {
    const drive = new FakeDrive()
    const d = await device(drive)
    await addTask(d.e, 'a', d.clock.now)
    const day = async (date: string) => {
      d.to(`${date}T12:00:00`)
      await d.e.sync()
      return runBackup(d.deps)
    }
    const tell = () => shouldTell(d.records.record)
    d.folder.permission = 'prompt'
    await day('2026-12-24')
    expect(tell()).toBe(true)
    d.folder.permission = 'granted'
    await day('2026-12-24')
    expect(tell()).toBe(false)

    d.folder.gone = true
    await day('2026-12-25')
    await day('2026-12-25') // 同じ日は1回に数える
    await day('2026-12-26')
    expect(d.records.record?.failure?.reason).toBe('notFound')
    expect(tell()).toBe(false)
    d.folder.gone = false
    await day('2026-12-27')
    d.folder.gone = true
    await day('2026-12-28')
    await day('2026-12-29')
    drive.offline = true
    await day('2026-12-30')
    drive.offline = false
    expect(d.records.record?.failedDays).toEqual(['2026-12-28', '2026-12-29'])
    expect(tell()).toBe(false)
    await day('2026-12-31')
    expect(tell()).toBe(true)
  })
})

describe('止める', () => {
  it('記録だけを消し、zip は残す。元に戻せる。選び直していたらそちらを残す', async () => {
    const d = await device(new FakeDrive())
    await addTask(d.e, 'a', d.clock.now)
    await runBackup(d.deps)
    const r = (await stopBackup(d.deps))!
    expect(d.records.record).toBeNull()
    expect(d.folder.names()).toEqual([DEC24])
    expect(await runBackup(d.deps)).toMatchObject({ why: 'notConfigured' })
    await resumeBackup(d.deps, r)
    expect(d.records.record).toEqual(r)
    const other = newRecord(new FakeFolder('ほか'))
    d.records.record = other
    await resumeBackup(d.deps, r)
    expect(d.records.record?.folder.name).toBe('ほか')
  })
})
