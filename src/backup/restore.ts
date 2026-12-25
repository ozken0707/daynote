// バックアップから戻す(仕様書「バックアップと戻す」の「戻す」)。画面に関係のない部分。
// - ドライブには直接書かない。ふだんの保存の道(engine.edit → push)だけを使う
// - 書く前に、その時点の zip を別名で作る。できなければ何も書かない
// - updated は戻した時刻にする(昔のままだと、もう1台の送っていない直しに負けて消える)
import { formatDateTime, logicalDate, parseDateTime } from '../model/dates'
import { emptyThemes, parseMemo, parseRepeat, parseTask, parseThemes, serializeMemo, serializeRepeat, serializeTask, serializeThemes } from '../model/files'
import { tidyProgress } from '../model/progress'
import { keyFromPath, type DocKind } from '../sync/docs'
import { classifyError, type Change, type Snapshot, type SyncEngine } from '../sync/engine'
import { compare, sameContent, type Diff, type DiffRow } from './diff'
import { freeBeforeName, parseName } from './plan'
import { listNames, readBytes, toFailure, writeBackup, type BackupDeps, type BackupFolder } from './run'
import { readZip } from './zip'

export type RestoreDeps = {
  engine: SyncEngine
  folder: BackupFolder
  lock: BackupDeps['lock']
  now: () => Date
  log?: (msg: string) => void
  /** 戻す・undo で送っている間の進み具合 */
  progress?: (p: Progress) => void
}
/** 送り終えたファイルの数と、送るファイルの数(選んだ件数ではない。親と子や themes の分も数える) */
export type Progress = { sent: number; total: number }
type Failed = { ok: false; reason: string }
/** known: 読んだ中身(印 → 中身)。戻すときに、古い月をドライブから読み直さないため */
export type Opened = { ok: true; diff: Diff; known: Known } | Failed
export type Known = Map<string, string>
export type Restored = { ok: true; count: number; undo: () => Promise<void> } | Failed

/** 戻せない理由。戻せるなら null(sync() のあとに見る) */
export function restoreBlock(engine: SyncEngine): string | null {
  const f = engine.getState().failure
  if (f?.kind === 'network') return '電波がないので、戻せません。'
  if (f?.kind === 'auth') return 'ログインが切れているので、戻せません。'
  if (f?.kind === 'drive' && f.reason === 'folder') return 'daynote フォルダが2つあるので、戻せません。'
  if (engine.pendingRename()) return 'テーマの名前を変えている途中なので、戻せません。'
  if (!engine.isSynced()) return 'ドライブと合わせ終えていないので、戻せません。'
  if (engine.pendingCount()) return 'ドライブに送っていない変更があるので、戻せません。'
  return null
}

/** 選んだ zip を読み、ドライブと合わせてからくらべる。書くものは無い(送っていない変更があれば、ふだんどおり送る) */
export async function openBackup({ engine, folder, now }: Pick<RestoreDeps, 'engine' | 'folder' | 'now'>, name: string): Promise<Opened> {
  let zip
  try {
    zip = await readZip(await readBytes(folder, name))
  } catch (e) {
    const f = toFailure(e)
    return { ok: false, reason: f.reason === 'other' ? 'この zip は読めません。ほかの日を選んでください。' : `${f.message}。` }
  }
  await engine.sync()
  const blocked = restoreBlock(engine)
  if (blocked) return { ok: false, reason: blocked }
  try {
    // done/ の全部の月を見てから「今は無い」と決める。古い月は、同じ中身が zip にあれば読まない
    const snap = await engine.snapshot(async () => new Map(zip.flatMap((f) => (f.note ? [[f.note, f.text]] : []))))
    const known: Known = new Map(snap.files.flatMap((f) => (f.mark ? [[f.mark, f.text]] : [])))
    return { ok: true, diff: compare(zip, snap, now()), known }
  } catch (e) {
    return { ok: false, reason: readFailed(e) }
  }
}

const readFailed = (e: unknown) => (classifyError(e).kind === 'network' ? '電波がないので、戻せません。' : 'ドライブを読めませんでした。もう一度お試しください。')

/** 選んだ行を戻す。返す undo は、戻す前の中身を同じ道で書き直し、無かったものは消す */
export function restoreRows(deps: RestoreDeps, rows: readonly DiffRow[], known: Known = new Map()): Promise<Restored> {
  const { engine, folder, now } = deps
  return deps.lock(async (): Promise<Restored> => {
    await engine.sync()
    const blocked = restoreBlock(engine)
    if (blocked) return { ok: false, reason: blocked }
    let snap: Snapshot
    try {
      snap = await engine.snapshot(async () => known)
    } catch (e) {
      return { ok: false, reason: readFailed(e) }
    }
    // 選んでいる間に読めなくなったファイルには書かない(書いても送られず、送っていない変更として残り続ける)
    const bad = new Set(snap.unreadable.map((u) => keyFromPath(u.path)?.key))
    const items = rows.filter((r) => !r.blocked).flatMap((r) => r.items)
    if (!items.length || items.some((i) => bad.has(i.key))) return { ok: false, reason: '読めないファイルがあるので、戻せません。もう一度日を選んでください。' }

    const at = now()
    // 今が0件だと確かめられたとき(読めないファイルも無い)だけ、残すものが無いので zip は作らずに進む。
    // 電波なし・読み込みの失敗では、ここまで来ない(上で止まる)
    const nothing = !snap.files.length && !snap.unreadable.length
    if (nothing) deps.log?.('今は0件なので、戻す前のバックアップは作りません')
    else try {
      const name = freeBeforeName(at, await listNames(folder))
      await writeBackup(folder, name, snap.files, at)
      deps.log?.(`戻す前のバックアップを作りました: ${name} ${snap.files.length} 件`)
    } catch (e) {
      return { ok: false, reason: `戻す直前のバックアップを作れなかったので、戻していません。${toFailure(e).message}` }
    }

    const byKey = new Map(snap.files.map((f) => [f.key, f]))
    // 今の中身は、書く直前の手元を使う(zip を作っている間に直した分も、undo で戻せるように)
    const current = (key: string): string | null => {
      const d = engine.getDoc(key)
      return d ? d.text : (byKey.get(key)?.text ?? null)
    }
    /** 今と同じ中身なら書かない(updated も変えない) */
    const differs = (key: string, kind: DocKind, text: string | null, when: Date) => {
      const n = current(key)
      return n === null || text === null ? n !== text : !sameContent(kind, text, n, logicalDate(when))
    }
    const changes: Change[] = items.filter((i) => differs(i.key, i.kind, i.text, at)).map((i) => ({ key: i.key, kind: i.kind, text: touched(i.kind, i.text, at, current(i.key)) }))
    const themes = snap.unreadable.some((u) => u.path === 'themes.yaml') ? null : withThemes(changes, current('themes'))
    if (themes !== null) {
      const own = changes.find((c) => c.kind === 'themes')
      if (own) own.text = themes
      else changes.push({ key: 'themes', kind: 'themes', text: themes })
    }
    const before = changes.map((c) => ({ key: c.key, kind: c.kind, text: current(c.key) }))
    await engine.adopt(items.flatMap((i) => byKey.get(i.key) ?? []))
    // 途中で電波が切れても、送っていない変更として端末に残り、次につながったときに続きを送る
    await send(deps, changes)
    deps.log?.(`バックアップから戻しました: ${changes.length} 件`)

    const undo = async () => {
      const t = now()
      await send(deps, before.filter((b) => differs(b.key, b.kind, b.text, t)).map((b) => ({ ...b, text: b.text === null ? null : touched(b.kind, b.text, t, current(b.key)) })))
    }
    return { ok: true, count: rows.filter((r) => !r.blocked).length, undo }
  })
}

/** ふだんの保存の道で送る。1件送り終えるごとに進み具合を知らせる(同期の側は変えず、送っていない印が消えたかを見るだけ) */
async function send({ engine, progress }: RestoreDeps, changes: Change[]) {
  await engine.edit(changes)
  const total = changes.length
  const report = () => progress?.({ sent: changes.filter((c) => !engine.getDoc(c.key)?.dirty).length, total })
  report()
  const stop = engine.subscribe(report)
  try {
    await engine.push()
  } finally {
    stop()
  }
}

/** 書く中身。updated を今にする(今の中身のほうが新しい時刻なら、それより1秒あと)。過ぎた進める日は、ふだんどおり書くときに外す */
function touched(kind: DocKind, text: string, at: Date, nowText: string | null): string {
  if (kind !== 'task' && kind !== 'repeat' && kind !== 'memo') return text
  const read = { task: parseTask, repeat: parseRepeat, memo: parseMemo }[kind]
  const last = nowText === null ? 0 : parseDateTime(read(nowText).updated).getTime()
  const updated = formatDateTime(new Date(Math.max(at.getTime(), last + 1000)))
  if (kind === 'task') return serializeTask(tidyProgress({ ...parseTask(text), updated }, logicalDate(at)))
  if (kind === 'repeat') return serializeRepeat({ ...parseRepeat(text), updated })
  return serializeMemo({ ...parseMemo(text), updated })
}

/** 戻すタスク・繰り返しのテーマが無ければ、そのエリアの最後に足した themes.yaml。足すものが無ければ null */
function withThemes(changes: readonly Change[], nowText: string | null): string | null {
  const base = changes.find((c) => c.kind === 'themes')?.text ?? nowText
  const themes = base ? parseThemes(base) : emptyThemes()
  let added = false
  for (const c of changes) {
    if (c.text === null || (c.kind !== 'task' && c.kind !== 'repeat')) continue
    const { area, theme } = c.kind === 'task' ? parseTask(c.text) : parseRepeat(c.text)
    if (!area || !theme || themes[area].includes(theme)) continue
    themes[area].push(theme)
    added = true
  }
  return added ? serializeThemes(themes) : null
}

/** カレンダーで選べる日と、その日の zip。同じ日に別名の zip もあれば、時刻のチップで選ぶ */
export type BackupDay = { day: string; zips: { name: string; time: string }[] }

export async function backupDays(folder: BackupFolder): Promise<BackupDay[]> {
  const byDay = new Map<string, { name: string; before?: string }[]>()
  for (const name of await listNames(folder)) {
    const n = parseName(name)
    if (n) byDay.set(n.day, [...(byDay.get(n.day) ?? []), n])
  }
  const out = await Promise.all(
    [...byDay].map(async ([day, list]): Promise<BackupDay> => {
      if (list.length === 1) return { day, zips: [{ name: list[0].name, time: '' }] }
      const zips = await Promise.all(list.map(async (n) => ({ name: n.name, time: n.before ? `${n.before.slice(0, 2)}:${n.before.slice(2)}` : await savedTime(folder, n.name) })))
      // 日は朝4時から。夜中の分は後ろ
      const order = (t: string) => (t < '04:00' ? `1${t}` : `0${t}`)
      return { day, zips: zips.sort((a, b) => order(a.time).localeCompare(order(b.time))) }
    }),
  )
  return out.sort((a, b) => a.day.localeCompare(b.day))
}

/** その日の zip を最後に書いた時刻 */
async function savedTime(folder: BackupFolder, name: string): Promise<string> {
  const at = await folder.getFileHandle(name).then((h) => h.getFile()).then((f) => f.lastModified, () => undefined)
  return at ? formatDateTime(new Date(at)).slice(11, 16) : 'daily'
}
