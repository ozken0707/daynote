import { NO_FOCUS } from '../model/focus'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseTask, serializeTask } from '../model/files'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { toggleKid, addMemo, addRepeat, addSubtask, addTask, addTheme, closeTask, deleteMemo, deleteRepeat, deleteTheme, focusOf, memosOf, reopenTask, repeatsOf, saveFocus, saveMemo, saveRepeat, saveTask, saveTaskOrder, setTaskDo, tasksOf, themesOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import type { DiffRow } from './diff'
import { FakeFolder, FakeStore, fakeLock } from './fakeFolder'
import { backupDays, openBackup, restoreRows, type Progress, type RestoreDeps } from './restore'
import { newRecord, readBytes, runBackup } from './run'
import { busyText } from './text'
import { readZip, writeZip } from './zip'

const T = (s: string) => new Date(`${s}+09:00`)
const DEC24 = 'daynote-2026-12-24.zip'
const clock = { now: T('2026-12-24T12:00:00') }
const at = (s: string) => (clock.now = T(s))
beforeEach(() => at('2026-12-24T12:00:00'))

async function device(drive: FakeDrive) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => clock.now })
  await e.init()
  await e.sync()
  return e
}
/** 中身を作り、12/24 の zip を保存し、12/25 の昼に進めた端末 */
async function saved(fill: (e: SyncEngine, drive: FakeDrive) => Promise<unknown>) {
  const drive = new FakeDrive()
  const e = await device(drive)
  await fill(e, drive)
  await e.push()
  await e.sync()
  const folder = new FakeFolder()
  await runBackup({ store: new FakeStore(newRecord(folder)), synced: () => e.isSynced(), snapshot: (k) => e.snapshot(k), now: () => clock.now, lock: fakeLock() })
  const original = files(drive)
  at('2026-12-25T21:14:00')
  const deps: RestoreDeps = { engine: e, folder, lock: fakeLock(), now: () => clock.now }
  const open = async (name = DEC24) => {
    const r = await openBackup(deps, name)
    if (!r.ok) throw new Error(r.reason)
    return r.diff
  }
  /** 題名で選んで戻す(省くと全部) */
  const restore = async (...titles: string[]) => {
    const rows = (await open()).sections.flatMap((s) => s.rows)
    const picked = titles.length ? rows.filter((r) => titles.includes(r.title)) : rows
    if (titles.length) expect(picked.map((r) => r.title).sort()).toEqual([...titles].sort())
    return restoreRows(deps, picked)
  }
  return { drive, e, folder, deps, original, open, restore }
}
const files = (drive: FakeDrive) => Object.fromEntries(drive.paths().map((p) => [p, drive.find(p)!.text]))
/** updated の行を除いた、ドライブの全部の中身 */
const plain = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).map(([p, t]) => [p, t.replace(/^updated: .*\n/m, '')]))
const ok = async (p: ReturnType<typeof restoreRows>) => {
  const r = await p
  if (!r.ok) throw new Error(r.reason)
  return r
}
const task = (e: SyncEngine, title: string) => tasksOf(e).find((t) => t.title === title)!
const done = (id: string, closed: string) => serializeTask({ id, title: id, status: 'done', priority: 'soon', created: closed, updated: closed, closed, body: '' })
const BEFORE = 'daynote-2026-12-25-before-2114.zip'

describe('戻す', () => {
  it('消えたメモ・消えた繰り返し・中身の違い・focus・themes・並び順が、もう1台にも同じ中身で戻る', async () => {
    const d = await saved(async (e) => {
      await addMemo(e, 'メモ1\n中身', clock.now)
      await addRepeat(e, { title: '英単語', section: 'weekly', days: ['mon', 'wed'] }, clock.now)
      await addTheme(e, 'study', '統計')
      await addTheme(e, 'study', '英語')
      const a = await addTask(e, { title: 'a', due: '2026-12-30', body: '手順' }, clock.now)
      const b = await addTask(e, { title: 'b', area: 'study', theme: '統計' }, clock.now)
      await saveFocus(e, { top: ['早く寝る'], topics: [] })
      await saveTaskOrder(e, [b.id, a.id])
    })
    const { e } = d
    await deleteMemo(e, memosOf(e)[0].id)
    await deleteRepeat(e, repeatsOf(e)[0].id)
    await saveTask(e, { ...task(e, 'a'), due: undefined, body: '' }, clock.now)
    await saveTask(e, { ...task(e, 'b'), area: undefined, theme: undefined }, clock.now)
    await deleteTheme(e, 'study', '英語')
    await saveFocus(e, NO_FOCUS)
    await saveTaskOrder(e, [task(e, 'a').id, task(e, 'b').id])
    await e.push()
    expect((await d.open()).sections.map((s) => [s.kind, s.rows.length])).toEqual([['gone', 2], ['changed', 2], ['files', 3]])
    at('2026-12-25T21:30:00')
    expect(await ok(d.restore())).toMatchObject({ count: 7 })
    expect(plain(files(d.drive))).toEqual(plain(d.original))
    expect((await d.open()).count).toBe(0)
    const other = await device(d.drive)
    expect(memosOf(other).map((m) => m.body)).toEqual(['メモ1\n中身'])
    expect(focusOf(other)).toEqual({ top: ['早く寝る'], topics: [] })
    expect(task(other, 'a')).toMatchObject({ due: '2026-12-30', body: '手順', updated: '2026-12-25T21:30:00+09:00' })
    // 作った日・id は変わらない
    expect(task(other, 'a').created).toBe('2026-12-24T12:00:00+09:00')
  })

  it('focus の題名の中身は、空の行と字下げも戻る', async () => {
    const focus = { top: ['上'], topics: [{ title: '一', body: '# 見出し\n\n- a\n\t- b\n\n最後' }] }
    const d = await saved((e) => saveFocus(e, focus))
    await saveFocus(d.e, { top: ['上'], topics: [{ title: '一', body: '# 見出し\n- a' }] })
    await d.e.push()
    await ok(d.restore())
    expect(focusOf(await device(d.drive))).toEqual(focus)
    expect(files(d.drive)).toEqual(d.original)
  })

  it('完了 → 未完了: done/ から tasks/ へ動き、2つにならない。親と子は一緒に', async () => {
    const d = await saved(async (e) => {
      const p = await addTask(e, '親', clock.now)
      await addSubtask(e, p, '子1', clock.now)
      await addSubtask(e, p, '子2', clock.now)
    })
    await closeTask(d.e, task(d.e, '親').id, 'done', clock.now)
    await d.e.push()
    expect(d.drive.paths().every((p) => p.startsWith('done/2026-12/'))).toBe(true)
    await ok(d.restore('親'))
    expect(plain(files(d.drive))).toEqual(plain(d.original))
    expect(tasksOf(await device(d.drive)).map((t) => t.status)).toEqual(['todo', 'todo', 'todo'])
  })
  it('未完了 → 完了: tasks/ から done/ へ動く', async () => {
    const d = await saved(async (e) => closeTask(e, (await addTask(e, 'a', clock.now)).id, 'done', clock.now))
    await reopenTask(d.e, task(d.e, 'a').id, clock.now)
    await d.e.push()
    expect(d.drive.paths()).toEqual([`tasks/${task(d.e, 'a').id}.md`])
    await ok(d.restore('a'))
    expect(plain(files(d.drive))).toEqual(plain(d.original))
  })

  it('手元に無い古い月の完了を未完了に戻しても、ドライブに2つできない。undo で元の月に戻る', async () => {
    at('2026-09-10T12:00:00')
    const d = await saved(async (e) => addTask(e, 'a', clock.now))
    const zip = 'daynote-2026-09-10.zip'
    at('2026-09-11T12:00:00')
    await d.e.sync()
    await closeTask(d.e, task(d.e, 'a').id, 'done', clock.now)
    await d.e.push()
    // 3か月たって、別の端末(入れ直した Mac)から戻す
    at('2026-12-25T12:00:00')
    const fresh = await device(d.drive)
    expect(tasksOf(fresh)).toEqual([])
    const deps = { ...d.deps, engine: fresh }
    const opened = await openBackup(deps, zip)
    if (!opened.ok) throw new Error(opened.reason)
    expect(opened.diff.sections.map((s) => s.kind)).toEqual(['closed'])
    const before = files(d.drive)
    const r = await ok(restoreRows(deps, opened.diff.sections[0].rows, opened.known))
    expect(d.drive.paths()).toEqual([expect.stringMatching(/^tasks\//)])
    await r.undo()
    expect(plain(files(d.drive))).toEqual(plain(before))
  })
  it('3か月前に完了し、手元に無いタスクは gone に出ない', async () => {
    const d = await saved(async (e, drive) => {
      drive.put('done/2026-09/old.md', done('old', '2026-09-10T10:00:00+09:00'))
      await addTask(e, 'a', clock.now)
    })
    const fresh = await device(d.drive)
    expect(fresh.getDoc('task:old')).toBeUndefined()
    expect(await openBackup({ ...d.deps, engine: fresh }, DEC24)).toMatchObject({ ok: true, diff: { count: 0, added: 0 } })
  })

  it('もう1台に送っていない直しがあっても、戻したほうが残る', async () => {
    const d = await saved(async (e) => {
      await addTask(e, { title: 'a', due: '2026-12-30' }, clock.now)
      await addMemo(e, '元の中身', clock.now)
    })
    const other = await device(d.drive)
    await saveTask(d.e, { ...task(d.e, 'a'), due: undefined }, clock.now)
    await saveMemo(d.e, memosOf(d.e)[0].id, 'こわれた', clock.now)
    await d.e.push()
    at('2026-12-25T21:20:00')
    await saveTask(other, { ...task(other, 'a'), due: '2027-01-15' }, clock.now)
    await saveMemo(other, memosOf(other)[0].id, 'もう1台の直し', clock.now)
    at('2026-12-25T21:30:00')
    await ok(d.restore())
    await other.sync()
    await d.e.sync()
    for (const e of [other, d.e]) {
      expect(task(e, 'a').due).toBe('2026-12-30')
      expect(memosOf(e)[0].body).toBe('元の中身')
    }
  })
  it('今の updated が先の時刻でも、戻したほうが後になる', async () => {
    const d = await saved(async (e) => addTask(e, { title: 'a', due: '2026-12-30' }, clock.now))
    await saveTask(d.e, { ...task(d.e, 'a'), due: undefined }, T('2026-12-26T09:00:00'))
    await d.e.push()
    await ok(d.restore())
    expect(task(d.e, 'a')).toMatchObject({ due: '2026-12-30', updated: '2026-12-26T09:00:01+09:00' })
  })

  it('バックアップのあとに足したもの・選ばなかったものは、何も変わらない', async () => {
    const d = await saved(async (e) => {
      for (const t of ['a', 'b', 'c']) await addTask(e, { title: t, due: '2026-12-30' }, clock.now)
    })
    for (const t of ['a', 'b']) await saveTask(d.e, { ...task(d.e, t), due: undefined }, clock.now)
    await addTask(d.e, '新しい', clock.now)
    await addMemo(d.e, '新しいメモ', clock.now)
    await d.e.push()
    expect((await d.open()).added).toBe(2)
    const before = files(d.drive)
    await ok(d.restore('a'))
    const after = files(d.drive)
    const a = `tasks/${task(d.e, 'a').id}.md`
    expect({ ...after, [a]: '' }).toEqual({ ...before, [a]: '' })
    expect(parseTask(after[a]).due).toBe('2026-12-30')
  })
  it('無くなったテーマは、そのエリアの最後に足す。themes を戻すときも', async () => {
    const d = await saved(async (e) => {
      await addTheme(e, 'study', '統計')
      await addTask(e, { title: 'a', area: 'study', theme: '統計' }, clock.now)
    })
    await closeTask(d.e, task(d.e, 'a').id, 'dropped', clock.now)
    await deleteTheme(d.e, 'study', '統計')
    await addTheme(d.e, 'study', '英語')
    await d.e.push()
    const r = await ok(d.restore('a'))
    expect(themesOf(await device(d.drive)).study).toEqual(['英語', '統計'])
    await r.undo()
    expect(themesOf(await device(d.drive)).study).toEqual(['英語'])
  })
  it('親と子のうち、同じ中身のファイルは書かない(updated も変えない)', async () => {
    const d = await saved(async (e) => {
      const p = await addTask(e, '親', clock.now)
      await addSubtask(e, p, '子1', clock.now)
      await addSubtask(e, p, '子2', clock.now)
    })
    const path = (t: string) => `tasks/${task(d.e, t).id}.md`
    await saveTask(d.e, { ...task(d.e, '子1'), due: '2026-12-30' }, clock.now)
    await d.e.push()
    const before = files(d.drive)
    const writes = d.drive.writes
    const r = await ok(d.restore('親'))
    expect(d.drive.writes).toBe(writes + 1)
    for (const t of ['親', '子2']) expect(d.drive.find(path(t))!.text).toBe(before[path(t)])
    expect(task(d.e, '子1').due).toBeUndefined()
    await r.undo()
    expect(d.drive.writes).toBe(writes + 2)
    for (const t of ['親', '子2']) expect(d.drive.find(path(t))!.text).toBe(before[path(t)])
    expect(task(d.e, '子1').due).toBe('2026-12-30')
  })
  it('選んだあとで同じ中身になっていたら、書かない', async () => {
    const d = await saved(async (e) => addTask(e, { title: 'a', due: '2026-12-30' }, clock.now))
    const old = task(d.e, 'a')
    await saveTask(d.e, { ...old, due: undefined }, clock.now)
    await d.e.push()
    const rows = (await d.open()).sections[0].rows
    await saveTask(d.e, { ...task(d.e, 'a'), due: '2026-12-30' }, clock.now)
    await d.e.push()
    const [before, writes] = [files(d.drive), d.drive.writes]
    const r = await ok(restoreRows(d.deps, rows))
    await r.undo()
    expect([files(d.drive), d.drive.writes]).toEqual([before, writes])
  })
  it('daynote フォルダごと消えたあと、zip は残り、全部戻せる', async () => {
    const d = await saved(async (e, drive) => {
      drive.put('done/2026-09/old.md', done('old', '2026-09-10T10:00:00+09:00'))
      await addTask(e, 'a', clock.now)
      await addMemo(e, 'm', clock.now)
      await saveFocus(e, { top: ['x'], topics: [] })
    })
    await d.drive.trash((await d.drive.findRootFolders('daynote'))[0].id)
    await d.e.sync()
    expect(d.e.liveDocs()).toEqual([])
    await ok(d.restore())
    expect(plain(files(d.drive))).toEqual(plain(d.original))
    expect(d.folder.names()).toContain(DEC24)
  })
  it('フォルダごと消えた → 前の日を選ぶ → all → 全部戻る → undo(今は0件なので、戻す直前の zip は作らない)', async () => {
    const d = await saved(async (e, drive) => {
      drive.put('done/2026-09/old.md', done('old', '2026-09-10T10:00:00+09:00'))
      const p = await addTask(e, '親', clock.now)
      await addSubtask(e, p, '子', clock.now)
      await addTheme(e, 'study', '統計')
      await addTask(e, { title: 'a', area: 'study', theme: '統計' }, clock.now)
      await closeTask(e, (await addTask(e, 'b', clock.now)).id, 'done', clock.now)
      await addRepeat(e, { title: '英単語', section: 'everyday' }, clock.now)
      await addMemo(e, 'm', clock.now)
      await saveFocus(e, { top: ['x'], topics: [] })
      await saveTaskOrder(e, [task(e, 'a').id, p.id])
    })
    await d.drive.trash((await d.drive.findRootFolders('daynote'))[0].id)
    // ふだんの保存は0件なので作らない。前の zip はそのまま
    const store = new FakeStore(newRecord(d.folder))
    await d.e.sync()
    expect(await runBackup({ store, synced: () => d.e.isSynced(), snapshot: (k) => d.e.snapshot(k), now: () => clock.now, lock: fakeLock() }, { force: true })).toMatchObject({ kind: 'skipped', why: 'empty' })
    const diff = await d.open()
    expect(diff.sections.flatMap((s) => s.rows).flatMap((r) => r.items)).toHaveLength(Object.keys(d.original).length)
    // 書き込めないフォルダでも、残すものが無いので進める
    d.folder.failWrite = { from: 0, error: new DOMException('x', 'QuotaExceededError') }
    const r = await ok(d.restore())
    expect(d.folder.names()).toEqual([DEC24])
    expect(plain(files(d.drive))).toEqual(plain(d.original))
    expect(tasksOf(await device(d.drive)).map((t) => t.title).sort()).toEqual(['a', 'b', '子', '親'])
    await r.undo()
    expect(d.drive.paths()).toEqual([])
    expect(d.e.pendingCount()).toBe(0)
    expect((await device(d.drive)).liveDocs()).toEqual([])
  })
})

describe('戻す直前の zip', () => {
  it('その時点の全部が、別名で入る', async () => {
    const d = await saved(async (e) => addTask(e, { title: 'a', due: '2026-12-30' }, clock.now))
    await saveTask(d.e, { ...task(d.e, 'a'), due: undefined }, clock.now)
    await d.e.push()
    const now = files(d.drive)
    await ok(d.restore())
    const zip = await readZip(await readBytes(d.folder, BEFORE))
    expect(Object.fromEntries(zip.map((f) => [f.path, f.text]))).toEqual(now)
    expect(await backupDays(d.folder)).toEqual([{ day: '2026-12-24', zips: [{ name: DEC24, time: '' }] }, { day: '2026-12-25', zips: [{ name: BEFORE, time: '' }] }])
  })
  it.each([
    ['空きが無い', (f: FakeFolder) => (f.failWrite = { from: 0, error: new DOMException('x', 'QuotaExceededError') }), '空き容量'],
    ['書いた中身が合わない', (f: FakeFolder) => (f.corrupt = true), '戻していません'],
  ])('作れなければ(%s)、何も書かない', async (_, breakIt, text) => {
    const d = await saved(async (e) => {
      await addMemo(e, 'm', clock.now)
      await addTask(e, 'a', clock.now)
    })
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await d.e.push()
    const rows = (await d.open()).sections[0].rows
    const [writes, zips] = [d.drive.writes, d.folder.names()]
    breakIt(d.folder)
    expect(await restoreRows(d.deps, rows)).toEqual({ ok: false, reason: expect.stringContaining(text) })
    expect(d.drive.writes).toBe(writes)
    expect(memosOf(d.e)).toEqual([])
    expect(d.e.pendingCount()).toBe(0)
    expect(d.folder.names()).toEqual(zips)
  })
})

describe('undo', () => {
  it('直したもの・無かったもの・done/ から動いたものが、戻す前と同じになる', async () => {
    const d = await saved(async (e) => {
      for (const t of ['直した', '終えた']) await addTask(e, { title: t, due: '2026-12-30' }, clock.now)
      await addMemo(e, '消した', clock.now)
      await saveFocus(e, { top: ['x'], topics: [] })
    })
    await saveTask(d.e, { ...task(d.e, '直した'), due: undefined }, clock.now)
    await closeTask(d.e, task(d.e, '終えた').id, 'done', clock.now)
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await saveFocus(d.e, { top: ['y'], topics: [] })
    await d.e.push()
    const before = files(d.drive)
    const r = await ok(d.restore())
    expect(plain(files(d.drive))).toEqual(plain(d.original))
    at('2026-12-25T21:14:04')
    await r.undo()
    expect(plain(files(d.drive))).toEqual(plain(before))
    expect(task(await device(d.drive), '直した').updated).toBe('2026-12-25T21:14:04+09:00')
  })
  it('undo の updated も、今の updated より必ずあと', async () => {
    const d = await saved(async (e) => addTask(e, { title: 'a', due: '2026-12-30' }, clock.now))
    await saveTask(d.e, { ...task(d.e, 'a'), due: undefined }, T('2026-12-26T09:00:00'))
    await d.e.push()
    const r = await ok(d.restore())
    // 時計が戻っていても
    at('2026-12-25T20:00:00')
    await r.undo()
    const a = task(await device(d.drive), 'a')
    expect([a.due, a.updated]).toEqual([undefined, '2026-12-26T09:00:02+09:00'])
  })
  it('戻している途中で電波が切れたら、次につながったとき続きを送る。送る前に undo もできる', async () => {
    const make = () =>
      saved(async (e) => {
        for (const t of ['a', 'b', 'c', 'd']) await addTask(e, { title: t, due: '2026-12-30' }, clock.now)
      })
    for (const undo of [false, true]) {
      at('2026-12-24T12:00:00')
      const d = await make()
      for (const t of tasksOf(d.e)) await saveTask(d.e, { ...t, due: undefined }, clock.now)
      await d.e.push()
      const before = files(d.drive)
      const rows = (await d.open()).sections.flatMap((s) => s.rows)
      d.drive.writesLeft = 2
      const r = await ok(restoreRows(d.deps, rows))
      expect(d.e.pendingCount()).toBe(2)
      expect(tasksOf(d.e).every((t) => t.due === '2026-12-30')).toBe(true)
      if (undo) await r.undo()
      d.drive.writesLeft = Infinity
      await d.e.sync()
      expect(d.e.pendingCount()).toBe(0)
      expect(plain(files(d.drive))).toEqual(plain(undo ? before : d.original))
    }
  })
})

describe('進み具合', () => {
  const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => `${i}/${n}`)
  /** 知らせた順(同じ数の繰り返しは1つにする) */
  const watch = (d: { deps: RestoreDeps }) => {
    let seen: string[] = []
    d.deps.progress = (p: Progress) => {
      const s = `${p.sent}/${p.total}`
      if (seen.at(-1) !== s) seen.push(s)
    }
    return () => {
      const out = seen
      seen = []
      return out
    }
  }
  it('1件送るごとに進み、親と子はファイルの数で数える。undo で消す分も数える', async () => {
    const d = await saved(async (e) => {
      const p = await addTask(e, '親', clock.now)
      await addSubtask(e, p, '子1', clock.now)
      await addSubtask(e, p, '子2', clock.now)
      for (const m of ['m1', 'm2']) await addMemo(e, m, clock.now)
    })
    await closeTask(d.e, task(d.e, '親').id, 'done', clock.now)
    for (const m of memosOf(d.e)) await deleteMemo(d.e, m.id)
    await d.e.push()
    const seen = watch(d)
    const r = await ok(d.restore())
    expect(r.count).toBe(3)
    expect(seen()).toEqual(steps(5))
    await r.undo()
    expect(seen()).toEqual(steps(5))
    // 終わったあとの、ふだんの保存では知らせない
    await addTask(d.e, 'あと', clock.now)
    await d.e.push()
    expect(seen()).toEqual([])
  })
  it('戻している間に足したものは数えない。電波が切れたら、そこで止まる', async () => {
    const d = await saved(async (e) => {
      for (const t of ['a', 'b', 'c']) await addTask(e, { title: t, due: '2026-12-30' }, clock.now)
    })
    for (const t of tasksOf(d.e)) await saveTask(d.e, { ...t, due: undefined }, clock.now)
    await d.e.push()
    const rows = (await d.open()).sections.flatMap((s) => s.rows)
    const seen = watch(d)
    const note = d.deps.progress!
    let added = false
    d.deps.progress = (p) => {
      note(p)
      if (!added) void addTask(d.e, '足した', clock.now)
      added = true
    }
    d.drive.writesLeft = 2
    await ok(restoreRows(d.deps, rows))
    expect(seen()).toEqual(['0/3', '1/3', '2/3'])
  })
  it('戻せなかったときは、1度も知らせない', async () => {
    const d = await saved(async (e) => addMemo(e, 'm', clock.now))
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await d.e.push()
    const rows = (await d.open()).sections.flatMap((s) => s.rows)
    const seen = watch(d)
    d.drive.offline = true
    expect((await restoreRows(d.deps, rows)).ok).toBe(false)
    expect(seen()).toEqual([])
  })
  it('下の段の字: 送り始めるまでは数を出さない', () => {
    expect(busyText(false)).toBe('戻しています')
    expect(busyText(false, { sent: 0, total: 0 })).toBe('戻しています')
    expect(busyText(false, { sent: 3, total: 9 })).toBe('戻しています 3/9')
    expect(busyText(true, { sent: 1, total: 9 })).toBe('元に戻しています 1/9')
  })
})

describe('戻せないとき', () => {
  const memo = () => saved(async (e) => addMemo(e, 'm', clock.now))
  it('電波なし・ログイン切れ・フォルダが2つは、理由を出す', async () => {
    const d = await memo()
    d.drive.offline = true
    expect(await openBackup(d.deps, DEC24)).toEqual({ ok: false, reason: '電波がないので、戻せません。' })
    d.drive.offline = false
    d.drive.expired = true
    expect(await openBackup(d.deps, DEC24)).toEqual({ ok: false, reason: 'ログインが切れているので、戻せません。' })
    d.drive.expired = false
    const second = await d.drive.createFolder('daynote', 'root')
    expect(await openBackup(d.deps, DEC24)).toEqual({ ok: false, reason: 'daynote フォルダが2つあるので、戻せません。' })
    await d.drive.trash(second.id)
    expect(await openBackup(d.deps, DEC24)).toMatchObject({ ok: true })
  })
  it.each([
    ['電波なし', (d: Awaited<ReturnType<typeof memo>>) => void (d.drive.offline = true)],
    ['ログイン切れ', (d: Awaited<ReturnType<typeof memo>>) => void (d.drive.expired = true)],
    ['戻す直前の読み込みの失敗', (d: Awaited<ReturnType<typeof memo>>) => void (d.e.snapshot = () => Promise.reject(new TypeError('Failed to fetch')))],
  ])('0件に見えても、確かめられなければ戻さない(%s)', async (_, breakIt) => {
    const d = await memo()
    await d.drive.trash((await d.drive.findRootFolders('daynote'))[0].id)
    const rows = (await d.open()).sections.flatMap((s) => s.rows)
    expect(rows).toHaveLength(1)
    breakIt(d)
    const writes = d.drive.writes
    expect(await restoreRows(d.deps, rows)).toMatchObject({ ok: false })
    expect(d.drive.writes).toBe(writes)
    expect([d.e.liveDocs(), d.e.pendingCount(), d.folder.names()]).toEqual([[], 0, [DEC24]])
  })
  it('0件でも読めないファイルが残っていれば、いつもどおり zip を作れたときだけ戻す', async () => {
    const d = await saved(async (e) => {
      await addMemo(e, 'm', clock.now)
      await addTask(e, 'a', clock.now)
    })
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await d.e.push()
    d.drive.touch(`tasks/${task(d.e, 'a').id}.md`, 'こわれた')
    const rows = (await d.open()).sections.flatMap((s) => s.rows).filter((r) => !r.blocked)
    expect(rows).toHaveLength(1)
    d.folder.failWrite = { from: 0, error: new DOMException('x', 'QuotaExceededError') }
    expect(await restoreRows(d.deps, rows)).toMatchObject({ ok: false, reason: expect.stringContaining('空き容量') })
    expect(memosOf(d.e)).toEqual([])
  })
  it('選んだあとで電波が切れたら、zip も作らず何も書かない', async () => {
    const d = await memo()
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await d.e.push()
    const rows = (await d.open()).sections[0].rows
    d.drive.offline = true
    expect(await restoreRows(d.deps, rows)).toMatchObject({ ok: false })
    expect(d.folder.names()).toEqual([DEC24])
    expect(d.e.pendingCount()).toBe(0)
  })
  it('読めないファイルには戻さず、理由が出る。ほかの行は戻せる', async () => {
    const d = await saved(async (e) => {
      for (const t of ['a', 'b']) await addTask(e, { title: t, due: '2026-12-30' }, clock.now)
    })
    const a = `tasks/${task(d.e, 'a').id}.md`
    d.drive.touch(a, 'こわれた')
    await setTaskDo(d.e, task(d.e, 'b').id, '2026-12-28', clock.now)
    await d.e.push()
    const rows = (await d.open()).sections.flatMap((s) => s.rows)
    expect(rows.find((r) => r.title === 'a')?.blocked).toMatch(/ドライブでこのファイルを消すと戻せます/)
    expect(await ok(restoreRows(d.deps, rows))).toMatchObject({ count: 1 })
    expect(d.drive.find(a)!.text).toBe('こわれた')
    expect(d.e.pendingCount()).toBe(0)
    // ドライブで消せば戻せる
    await d.drive.trash(d.drive.find(a)!.id)
    await ok(d.restore('a'))
    expect(plain(files(d.drive))).toEqual(plain(d.original))
  })
  it('選んでいる間に読めなくなっても書かない', async () => {
    const d = await saved(async (e) => addTask(e, { title: 'a', due: '2026-12-30' }, clock.now))
    await saveTask(d.e, { ...task(d.e, 'a'), due: undefined }, clock.now)
    await d.e.push()
    const rows: DiffRow[] = (await d.open()).sections[0].rows
    d.drive.touch(d.drive.paths()[0], 'こわれた')
    expect(await restoreRows(d.deps, rows)).toMatchObject({ ok: false })
    expect(d.e.pendingCount()).toBe(0)
  })
  it.each([
    [
      'テーマの名前の変え途中',
      async (d: Awaited<ReturnType<typeof memo>>) => {
        // 途中の印だけを付ける(実際に途中で切れる形は themes.test.ts で見ている)
        d.e.pendingRename = () => ({ area: 'study', from: '統計', to: '統計学' }) as ReturnType<SyncEngine['pendingRename']>
      },
      'テーマの名前を変えている途中なので、戻せません。',
    ],
    [
      '送っていない変更',
      async (d: Awaited<ReturnType<typeof memo>>) => {
        // 直したファイルがドライブで読めなくなると、送れずに残る
        const t = task(d.e, 'a')
        await saveTask(d.e, { ...t, title: 'b' }, clock.now)
        d.drive.touch(`tasks/${t.id}.md`, 'こわれた')
        await d.e.sync()
      },
      'ドライブに送っていない変更があるので、戻せません。',
    ],
  ])('%sは戻せない。選んだあとでも何も書かない', async (_, block, reason) => {
    const d = await saved(async (e) => {
      await addMemo(e, 'm', clock.now)
      await addTask(e, 'a', clock.now)
    })
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await d.e.push()
    const rows = (await d.open()).sections[0].rows
    await block(d)
    const writes = d.drive.writes
    expect(await openBackup(d.deps, DEC24)).toEqual({ ok: false, reason })
    expect(await restoreRows(d.deps, rows)).toEqual({ ok: false, reason })
    expect(d.drive.writes).toBe(writes)
    expect(memosOf(d.e)).toEqual([])
    expect(d.folder.names()).toEqual([DEC24])
  })
  it('読めない zip・無くなった zip', async () => {
    const d = await memo()
    d.folder.files.set('daynote-2026-12-20.zip', new Uint8Array([1, 2, 3]))
    expect(await openBackup(d.deps, 'daynote-2026-12-20.zip')).toMatchObject({ ok: false, reason: expect.stringContaining('読めません') })
    d.folder.gone = true
    expect(await openBackup(d.deps, DEC24)).toEqual({ ok: false, reason: 'フォルダが見つかりません。' })
  })
})

it('カレンダーの日: 別名の zip がある日は時刻で選べる。夜中の分は後ろ、自分のものでない名前は出さない', async () => {
  const f = new FakeFolder()
  for (const n of [DEC24, 'daynote-2026-12-24-before-2114.zip', 'daynote-2026-12-24-before-0130.zip', 'daynote-2026-12-20.zip', 'x.zip']) f.files.set(n, writeZip([]))
  const days = await backupDays(f)
  expect(days.map((d) => d.day)).toEqual(['2026-12-20', '2026-12-24'])
  expect(days[1].zips.map((z) => z.time).filter((t) => t !== 'daily')).toEqual(['21:14', '01:30'])
})

it('くらべるだけなら、ドライブに1回も書かない', async () => {
  const d = await saved(async (e) => addMemo(e, 'm', clock.now))
  await d.e.sync()
  const writes = d.drive.writes
  await d.open()
  expect(d.drive.writes).toBe(writes)
})

describe('繰り返しの途中まで', () => {
  const fill = async (e: SyncEngine) => {
    await addRepeat(e, { title: '筋トレ', section: 'everyday' }, clock.now, 'r1')
    await saveRepeat(e, { ...repeatsOf(e)[0], kids: [{ id: '0a01', title: '腕立て' }, { id: '0a02', title: '腹筋' }] }, clock.now)
  }
  it('先月より前の分も zip に入り、消えていたら同じ中身で戻る。undo で元どおり', async () => {
    const [now, old] = ['partial/2026-12/r1_2026-12-24.md', 'partial/2026-09/r1_2026-09-03.md']
    const d = await saved(async (e, drive) => {
      await fill(e)
      await toggleKid(e, 'r1', '0a01', '2026-12-24')
      await e.push()
      drive.put(old, '---\nrepeat: r1\ntitle: 筋トレ\ndate: 2026-09-03\nkids:\n  - id: 0a02\n    title: 腹筋\n---\n')
    })
    const zip = (await readZip(await readBytes(d.folder, DEC24))).map((f) => f.path)
    expect(zip).toEqual(expect.arrayContaining([now, old]))
    await toggleKid(d.e, 'r1', '0a01', '2026-12-24')
    await d.e.push()
    await d.drive.trash(d.drive.find(old)!.id)
    await d.e.sync()
    const r = await ok(d.restore())
    expect(files(d.drive)).toEqual(d.original)
    await r.undo()
    expect(d.drive.paths().filter((p) => p.startsWith('partial/'))).toEqual([])
  })
  it('partial/ の無い古い zip から戻しても、今の途中までは消えない', async () => {
    const d = await saved(async (e) => {
      await fill(e)
      await addMemo(e, 'メモ', clock.now)
    })
    await deleteMemo(d.e, memosOf(d.e)[0].id)
    await toggleKid(d.e, 'r1', '0a02', '2026-12-25')
    await d.e.push()
    const text = d.drive.find('partial/2026-12/r1_2026-12-25.md')!.text
    await ok(d.restore())
    expect(memosOf(d.e)).toHaveLength(1)
    expect(d.drive.find('partial/2026-12/r1_2026-12-25.md')!.text).toBe(text)
  })
})
