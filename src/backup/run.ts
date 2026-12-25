// Mac のフォルダへ zip を1つ書く(仕様書「バックアップと戻す」の「保存」)。画面に関係のない部分。
// - ドライブは読むだけ。受け取るのは「全部の中身を集める関数」(engine.snapshot)だけで、書く・動かす・消すものは渡されない
// - 書いてから読み直して確かめ、古い分を消すのはそのあと。途中で失敗したら、前からあった zip は元のまま残す
// - 窓を2つ開いていても1回だけ(lock の中で記録を読み直す)
import { logicalDate } from '../model/dates'
import type { DateStr } from '../model/types'
import { NotSyncedError, type Snapshot, type SnapshotFile } from '../sync/engine'
import { backupName, COUNT_HISTORY, dailyBackups, freeBeforeName, removable, suddenDrop, type BackupFailure } from './plan'
import { readZip, writeZip, type ZipFile } from './zip'

type Bytes = Uint8Array<ArrayBuffer>
type PermissionResult = 'granted' | 'denied' | 'prompt'

/** 使う分だけの FileSystemDirectoryHandle(許可の関数は TypeScript の DOM の型に無い) */
export interface BackupFolder {
  readonly name: string
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionResult>
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionResult>
  getFileHandle(name: string, o?: { create?: boolean }): Promise<BackupFile>
  removeEntry(name: string): Promise<void>
  values(): AsyncIterable<{ readonly kind: 'file' | 'directory'; readonly name: string }>
  isSameEntry(other: BackupFolder): Promise<boolean>
}
interface BackupFile {
  getFile(): Promise<{ readonly lastModified?: number; arrayBuffer(): Promise<ArrayBuffer> }>
  createWritable(): Promise<{ write(data: Bytes): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>
}

/** 端末に覚えるもの。アカウントごとに1つで、ログアウトしても消さない */
export type BackupRecord = {
  folder: BackupFolder
  /** このフォルダに最後に保存できた時刻(ISO) */
  lastSavedAt: string | null
  /** 最後の保存が失敗していれば、その理由 */
  failure: BackupFailure | null
  /** 保存できた日を挟まずに、保存できなかった日 */
  failedDays: DateStr[]
  /** 過去30回の件数(古い順) */
  counts: number[]
  /** 最後の保存について backup のページに出すこと */
  last: { zips: number; unreadable: number; fewer: number } | null
}

export const newRecord = (folder: BackupFolder, counts: number[] = []): BackupRecord => ({ folder, lastSavedAt: null, failure: null, failedDays: [], counts, last: null })

export interface BackupStore {
  get(): Promise<BackupRecord | null>
  set(r: BackupRecord): Promise<void>
  /** 記録だけを消す(zip には触らない) */
  clear(): Promise<void>
}

export type BackupDeps = {
  store: BackupStore
  /** ドライブと合わせ終えているか(engine.isSynced)。合わせられない日は、フォルダの失敗も数えない */
  synced: () => boolean
  snapshot: (known: () => Promise<Map<string, string>>) => Promise<Snapshot>
  now: () => Date
  /** 同じ端末のほかの窓と重ならないよう、1つずつ動かす */
  lock: <T>(task: () => Promise<T>) => Promise<T>
  log?: (msg: string) => void
}

export type BackupResult =
  | { kind: 'saved'; record: BackupRecord }
  | { kind: 'failed'; record: BackupRecord }
  /** 作らなかった。notSynced は電波がない・ログインが切れているなど(保存できなかった日に数えない) */
  | { kind: 'skipped'; why: 'notConfigured' | 'alreadySaved' | 'empty'; record: BackupRecord | null }
  | { kind: 'skipped'; why: 'notSynced'; record: BackupRecord; error: unknown }

const errorName = (e: unknown) => (e instanceof Error || e instanceof DOMException ? e.name : '')

export function toFailure(e: unknown): BackupFailure {
  switch (errorName(e)) {
    case 'NotAllowedError':
    case 'SecurityError':
      return { reason: 'permission', message: 'Chrome の許可が切れています' }
    case 'NotFoundError':
      return { reason: 'notFound', message: 'フォルダが見つかりません' }
    case 'QuotaExceededError':
      return { reason: 'other', message: 'Mac の空き容量が足りません' }
  }
  if (e instanceof DOMException) return { reason: 'other', message: 'フォルダに書き込めません' }
  return { reason: 'other', message: e instanceof Error && e.message ? e.message : String(e) }
}

export async function listNames(folder: BackupFolder): Promise<string[]> {
  const names: string[] = []
  for await (const f of folder.values()) if (f.kind === 'file') names.push(f.name)
  return names
}

export async function readBytes(folder: BackupFolder, name: string): Promise<Bytes> {
  return new Uint8Array(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer())
}

async function writeBytes(folder: BackupFolder, name: string, bytes: Bytes) {
  const out = await (await folder.getFileHandle(name, { create: true })).createWritable()
  try {
    await out.write(bytes)
    await out.close()
  } catch (e) {
    await out.abort().catch(() => undefined)
    throw e
  }
}

const zipFile = (f: SnapshotFile): ZipFile => ({ path: f.path, text: f.text, note: f.mark, at: f.modifiedTime ? new Date(f.modifiedTime) : undefined })

/** zip を書き、読み直して件数と中身を確かめる。だめなら、書きかけは消し、前からあった同じ名前の zip は元の中身に戻す */
export async function writeBackup(folder: BackupFolder, name: string, files: readonly SnapshotFile[], now: Date): Promise<void> {
  if (new Set(files.map((f) => f.path)).size !== files.length) throw new Error('同じ名前のファイルが2つあります')
  const bytes = writeZip(files.map(zipFile), now)
  const names = await listNames(folder)
  const before = names.includes(name) ? await readBytes(folder, name) : null
  let replaced = false
  try {
    await writeBytes(folder, name, bytes)
    replaced = true
    const back = new Map((await readZip(await readBytes(folder, name))).map((f) => [f.path, f.text]))
    if (back.size !== files.length || files.some((f) => back.get(f.path) !== f.text)) throw new Error('書いた zip の中身が合いません')
  } catch (e) {
    if (!before) await folder.removeEntry(name).catch(() => undefined)
    else if (replaced) await writeBytes(folder, name, before).catch(() => undefined)
    throw e
  }
}

/** 記録したフォルダへ保存する。force でなければ、その日にもう保存していれば何もしない。許可は求めず、確かめるだけ */
export function runBackup(deps: BackupDeps, options: { force?: boolean } = {}): Promise<BackupResult> {
  return deps.lock(async () => {
    const record = await deps.store.get()
    if (!record) return { kind: 'skipped', why: 'notConfigured', record }
    const now = deps.now()
    const today = logicalDate(now)
    const savedToday = !!record.lastSavedAt && logicalDate(new Date(record.lastSavedAt)) === today
    if (!options.force && savedToday && !record.failure) return { kind: 'skipped', why: 'alreadySaved', record }
    if (!deps.synced()) return { kind: 'skipped', why: 'notSynced', record, error: new NotSyncedError() }

    const { folder } = record
    const name = backupName(today)
    /** 前の zip(読めるうちでいちばん新しいもの)。無ければ全部ドライブから読み直すだけ */
    let prev: Promise<ZipFile[]> | undefined
    const loadPrev = (names: string[]) =>
      (prev ??= (async () => {
        // 書いている途中で窓が閉じて壊れたものがあれば、その前のを使う
        for (const n of dailyBackups(names).slice(0, 3)) {
          const files = await readBytes(folder, n.name).then(readZip).catch(() => null)
          if (files?.length) return files
        }
        return []
      })())

    try {
      if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') throw new DOMException('no permission', 'NotAllowedError')
      const names = await listNames(folder)

      let snap: Snapshot
      try {
        snap = await deps.snapshot(async () => new Map((await loadPrev(names)).flatMap((f) => (f.note ? [[f.note, f.text]] : []))))
      } catch (error) {
        // ドライブと合わせられない間は作らない。次に合わせ終わったときに作る
        return { kind: 'skipped', why: 'notSynced', record, error }
      }
      const count = snap.files.length
      if (!count) return { kind: 'skipped', why: 'empty', record }

      const fewer = suddenDrop(count, record.counts.length ? record.counts : [(await loadPrev(names)).length])
      // これから書き直す同じ日の zip のほうが急に多ければ、減る前の中身が消えるので、先に別名で残す。
      // 書き直したあとは今と同じ件数になるので、何度 save now を押しても増えない
      const sameDay = names.includes(name) ? await readBytes(folder, name).then(readZip).catch(() => []) : []
      const copy = suddenDrop(count, [sameDay.length]) ? freeBeforeName(now, names) : null
      if (copy) await writeCopy(folder, name, copy)
      try {
        await writeBackup(folder, name, snap.files, now)
      } catch (e) {
        // 元の zip が無事なら別名は要らない(失敗したまま押すたびに増やさない)
        if (copy && (await sameBytes(folder, name, copy))) await folder.removeEntry(copy).catch(() => undefined)
        throw e
      }

      const after = await listNames(folder)
      const old = fewer ? [] : removable(after, today)
      for (const n of old) await folder.removeEntry(n).catch((e) => deps.log?.(`古いバックアップを消せませんでした: ${n} ${String(e)}`))
      const saved: BackupRecord = {
        folder,
        lastSavedAt: now.toISOString(),
        failure: null,
        failedDays: [],
        counts: [...record.counts, count].slice(-COUNT_HISTORY),
        last: { zips: dailyBackups(after.filter((n) => !old.includes(n))).length, unreadable: snap.unreadable.length, fewer },
      }
      // 記録に失敗しても zip はできている(次に開いたとき、同じ日の zip をもう一度書くだけ)
      await deps.store.set(saved).catch(() => undefined)
      deps.log?.(`バックアップを保存しました: ${name} ${count} 件`)
      return { kind: 'saved', record: saved }
    } catch (e) {
      const failure = toFailure(e)
      deps.log?.(`バックアップを保存できませんでした: ${failure.message}`)
      const failedDays = savedToday || record.failedDays.includes(today) ? record.failedDays : [...record.failedDays, today]
      const failed: BackupRecord = { ...record, failure, failedDays }
      await deps.store.set(failed).catch(() => undefined)
      return { kind: 'failed', record: failed }
    }
  })
}

async function sameBytes(folder: BackupFolder, a: string, b: string): Promise<boolean> {
  try {
    const [x, y] = [await readBytes(folder, a), await readBytes(folder, b)]
    return x.length === y.length && x.every((v, i) => v === y[i])
  } catch {
    return false
  }
}

async function writeCopy(folder: BackupFolder, from: string, to: string) {
  const bytes = await readBytes(folder, from)
  await writeBytes(folder, to, bytes).catch(async (e) => {
    await folder.removeEntry(to).catch(() => undefined)
    throw e
  })
}

/** 止める: 記録だけを消し、元に戻すために返す。zip には触らない */
export function stopBackup({ store, lock }: Pick<BackupDeps, 'store' | 'lock'>): Promise<BackupRecord | null> {
  return lock(async () => {
    const r = await store.get()
    await store.clear()
    return r
  })
}

/** 止める前の記録を書き戻す。その間に選び直していたら、そちらを残す */
export function resumeBackup({ store, lock }: Pick<BackupDeps, 'store' | 'lock'>, record: BackupRecord): Promise<void> {
  return lock(async () => {
    if (!(await store.get())) await store.set(record)
  })
}
