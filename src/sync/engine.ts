// 同期(仕様書「形と同期」)。
// - 開くときと裏から戻ってきたときだけ、フォルダの一覧(名前と更新日時)を取る
// - 端末の目次と比べ、増えた・変わったファイルだけ中身を読む。done/ は今月と先月だけ
// - 送れていない変更は端末に持ち、つながったら送る
import { TokenExpiredError } from '../auth'
import { doneMonthForClosed, doneMonthsToLoad } from '../model/dates'
import { parseRepeatDone, parseTask } from '../model/files'
import { mergeLogs } from '../model/merge'
import type { Area, DateStr, LogEntry, Task } from '../model/types'
import { ParseError } from '../model/frontmatter'
import { basename, check, dirname, keyFromPath, pathFor, type Doc, type DocKind, type RemoteRef } from './docs'
import type { Remote, RemoteFile } from './remote'
import { mapPool, READ_AT_ONCE } from './pool'
import { guardShared, readTask } from './readTask'
import { focusLost, partialAfterRemoved, resolve } from './resolve'
import { replaceThemeLine } from './themeLine'
import type { DocStore } from './store'

const TOP_FOLDERS = ['tasks', 'done', 'repeats', 'memos', 'inbox']

/** ファイル全体で後から直したほうを残すファイル(置き換わったら帯で知らせる) */
export type ReplacedKind = 'focus' | 'themes' | 'repeatOrder' | 'taskOrder'
const isReplacedKind = (k: DocKind): k is ReplacedKind => k === 'focus' || k === 'themes' || k === 'repeatOrder' || k === 'taskOrder'

export type Unreadable = { path: string; error: string }

/**
 * 最後の同期がうまくいかなかった理由(状態表示の帯に使う)。うまくいったら消える。
 * - network: 電波がない・届かない
 * - auth: ログイン(トークン)が切れている
 * - drive: ドライブが受け付けない。transient は少し待てば直りそうなもの(混んでいる・止まっている)
 */
export type SyncFailure =
  | { kind: 'network' }
  | { kind: 'auth' }
  | { kind: 'drive'; reason: 'quota' | 'folder' | 'other'; transient: boolean; message: string }

export function classifyError(e: unknown): SyncFailure {
  if (e instanceof TokenExpiredError) return { kind: 'auth' }
  const message = e instanceof Error ? e.message : String(e)
  if (e instanceof TypeError || /Failed to fetch|Load failed|NetworkError|network/i.test(message)) return { kind: 'network' }
  const status = Number(/Drive (\d{3})/.exec(message)?.[1] ?? 0)
  if (/storageQuotaExceeded|quotaExceeded/.test(message)) return { kind: 'drive', reason: 'quota', transient: false, message }
  if (/フォルダが \d+ つ見つかりました/.test(message)) return { kind: 'drive', reason: 'folder', transient: false, message }
  const transient = status === 429 || status >= 500 || /rateLimitExceeded|userRateLimitExceeded/.test(message)
  return { kind: 'drive', reason: 'other', transient, message }
}

export type SyncState = {
  syncing: boolean
  lastSync?: string
  /** 開いてから最後に、ドライブの一覧を取って手元と合わせ終えた時刻(ISO) */
  pulledAt?: string
  lastError?: string
  failure?: SyncFailure
  /** ドライブのフォルダが2つ以上見つかって止まった */
  rootConflict?: RemoteFile[]
  unreadable: Unreadable[]
}

/** バックアップに入れる1件 */
export type SnapshotFile = {
  key: string
  kind: DocKind
  /** ドライブの daynote/ からのパス */
  path: string
  text: string
  /** ドライブの中身と同じときの印(ファイルの id と更新日時)。送っていない変更には付かない */
  mark?: string
  modifiedTime?: string
}
export type Snapshot = { files: SnapshotFile[]; unreadable: Unreadable[] }

/** まだドライブと合わせ終えていないので、写しを取れない */
export class NotSyncedError extends Error {
  constructor() {
    super('ドライブと合わせ終えていません')
    this.name = 'NotSyncedError'
  }
}

const markOf = (f: { id: string; modifiedTime: string }) => `${f.id} ${f.modifiedTime}`
const DONE_MONTH = /^\d{4}-\d{2}$/

export type Change = { key: string; kind: DocKind; text: string | null }

/**
 * テーマの名前の変え途中(端末に持つ)。tasks/・done/・repeats/ のファイルを全部送り終えてから themes.yaml を送る。
 * 途中で切れたり失敗したりしても、次の同期で続きから進める(themes.yaml が新しい名前なら、ファイルは全部新しい名前)。
 * 書き換えるのは theme の行だけ。送る前にドライブの最新を読み、もう1台が後から直していたら、その中身の theme の行を差し替えて送る
 */
export type ThemeRename = {
  area: Area
  from: string
  to: string
  /** 書き換えた手元のファイル(これが全部送れたら終わり) */
  keys: string[]
  /** 名前を変えたときに作った中身(手元でそのあと直していなければ、送る前にドライブの最新へ差し替え直せる) */
  produced: Record<string, string>
  /** 手元に持っていない done/ の月のうち、書き換え終えた月 */
  doneMonths: string[]
}

/**
 * ある繰り返しの、done/ と partial/ の1か月分(記録の表と棒に使う)。days はやった日 → その日の分の合計、partials は子だけ途中までやった日(minutes のときは読まない)。
 * - read: 全部分かっている(今月と先月は手元の写し、それより前は読み終えたもの)
 * - unread・reading・failed: まだ読んでいない・読んでいる途中・読めなかった。days は手元に写しがあればそれ
 */
export type DoneMonth = { state: 'read' | 'unread' | 'reading' | 'failed'; days: Map<DateStr, number>; partials: Set<DateStr>; offline?: boolean }
type OldMonth = { state: 'read' | 'reading' | 'failed'; days: Map<DateStr, number>; partials: Set<DateStr>; offline?: boolean; job: Promise<void> }

/**
 * done/ の1か月分のタスク(終えたタスクの一覧に使う)。tasks は state が read のときだけ入る。
 * read・total は、読んでいる間の途中経過(読み終えた件数と全部の件数。一覧を取り終えるまで total は無い)
 */
export type DoneTasks = { state: 'read' | 'unread' | 'reading' | 'failed'; tasks: Task[]; read: number; total?: number; offline?: boolean }
type OldTask = { task: Task; text: string; remote: RemoteRef }
type OldTaskMonth = {
  state: 'read' | 'reading' | 'failed'
  /** key → 中身。docs にあるものは docs のほうを使う */
  tasks: Map<string, OldTask>
  /** 読み始めたあとに手元か同期で変わったもの。読み終えても、読んだ中身は使わない */
  touched: Set<string>
  read: number
  total?: number
  offline?: boolean
  job: Promise<void>
}
/** 読んでいる間の描き直しは、多くてもこの間隔(ms) */
const PROGRESS_MS = 100
/** 読んでいる間にログアウトした */
class StaleRead extends Error {}

const oldMonthKey = (repeatId: string, month: string, minutes: boolean) => `${repeatId} ${month} ${minutes}`
const totalOf = (log: LogEntry[] = []) => log.reduce((sum, l) => sum + l.min, 0)

type PartialFolders = { roots: string[]; months: Record<string, string[]> }

type Options = {
  now?: () => Date
  log?: (msg: string) => void
  /** マイドライブ直下のフォルダの名前(試し用に変えられる。src/app/place.ts) */
  rootName?: string
}

export class SyncEngine {
  private docs = new Map<string, Doc>()
  /** フォルダのパス('' は daynote、'tasks'、'done/2026-12' など)→ id */
  private folders: Record<string, string> = {}
  /**
   * partial/ のフォルダの id。最初に書くときに作るので、2台がそれぞれ作って同じ名前のものが2つあることがある。
   * 読むときは全部、書くときは folders にあるほう
   */
  private partialFolders: PartialFolders = { roots: [], months: {} }
  private state: SyncState = { syncing: false, unreadable: [] }
  private listeners = new Set<() => void>()
  private rename: ThemeRename | null = null
  private replacedListeners = new Set<(kind: ReplacedKind, mine: string) => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private waiting = 0
  /** 画面で開いたので読んだ、先月より前の月。アプリを開いている間だけ覚え、docs にも端末にも足さない */
  private oldMonths = new Map<string, OldMonth>()
  /** 終えたタスクの一覧で開いた、先月より前の月のタスク。覚え方は oldMonths と同じ */
  private oldTasks = new Map<string, OldTaskMonth>()
  /** 古い月の中身を読む順番待ち(いくつかの月を続けて開いても、同時に読むのは READ_AT_ONCE まで) */
  private oldReads: Promise<unknown> = Promise.resolve()
  private now: () => Date
  private log: (msg: string) => void
  private store: DocStore
  private remote: Remote
  private rootName: string

  constructor(store: DocStore, remote: Remote, opts: Options = {}) {
    this.store = store
    this.remote = remote
    this.now = opts.now ?? (() => new Date())
    this.log = opts.log ?? (() => {})
    this.rootName = opts.rootName ?? 'daynote'
  }

  // ---- 読む側 ----

  async init() {
    for (const d of await this.store.loadAll()) this.docs.set(d.key, d)
    this.folders = (await this.store.getMeta<Record<string, string>>('folders')) ?? {}
    this.partialFolders = (await this.store.getMeta<PartialFolders>('partialFolders')) ?? { roots: [], months: {} }
    this.state.lastSync = await this.store.getMeta<string>('lastSync')
    this.state.unreadable = (await this.store.getMeta<Unreadable[]>('unreadable')) ?? []
    this.rename = (await this.store.getMeta<ThemeRename>('themeRename')) ?? null
    if (this.rename) this.rename.produced ??= {}
    this.emit()
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit() {
    for (const fn of this.listeners) fn()
  }

  /**
   * こちらで直した focus.md・themes.yaml・repeat-order.yaml・task-order.yaml が、もう1台の後からの直しに負けて置き換わったときに呼ぶ。
   * mine は置き換わる前の手元の中身
   * (themes.yaml などはファイル全体で後から直したほうを残す。focus.md は題名ごとに合わせるので、
   * 両方が同じ題名か上の行を変えて、こちらの分が残らなかったときだけ)
   */
  onReplaced(fn: (kind: ReplacedKind, mine: string) => void) {
    this.replacedListeners.add(fn)
    return () => this.replacedListeners.delete(fn)
  }

  getState(): SyncState {
    return this.state
  }
  getDoc(key: string) {
    return this.docs.get(key)
  }
  /** 手元で見える中身(消したものは除く) */
  liveDocs(kind?: DocKind): Doc[] {
    return [...this.docs.values()].filter((d) => d.text !== null && (!kind || d.kind === kind))
  }
  /** 目次の件数(ドライブのどのファイルか分かっているもの) */
  indexCount() {
    return [...this.docs.values()].filter((d) => d.remote).length
  }
  /** 送れていない変更の数 */
  pendingCount() {
    return [...this.docs.values()].filter((d) => d.dirty).length
  }

  // ---- 先月より前の月(記録を開いたときだけ読む) ----

  /** done/ にある一番古い月。フォルダが1つも無ければ undefined */
  oldestDoneMonth(): string | undefined {
    return Object.keys(this.folders)
      .map((path) => (path.startsWith('done/') ? path.slice('done/'.length) : ''))
      .filter((m) => DONE_MONTH.test(m))
      .sort()[0]
  }

  /** 記録で戻れる一番古い月(done/ か partial/ にある一番古い月) */
  oldestLogMonth(): string | undefined {
    const partial = Object.keys(this.partialFolders.months).filter((m) => DONE_MONTH.test(m))
    return [this.oldestDoneMonth(), ...partial].filter((m) => m !== undefined).sort()[0]
  }

  /** その月の partial/ のフォルダ。今月と先月は手元にあるので空 */
  private oldPartials(month: string): string[] {
    return doneMonthsToLoad(this.now()).includes(month) ? [] : (this.partialFolders.months[month] ?? [])
  }

  /** 記録のために読みに行く月か */
  private needsLog(month: string, minutes: boolean): boolean {
    return !!this.oldFolder(month) || (!minutes && this.oldPartials(month).length > 0)
  }

  /** その月のフォルダの id。今月と先月(いつも手元にある)と、フォルダの無い月は読まなくてよいので undefined */
  private oldFolder(month: string): string | undefined {
    return doneMonthsToLoad(this.now()).includes(month) ? undefined : this.folders[`done/${month}`]
  }

  /** その月にやった日。minutes: 時間も要る(hobbies)。読みに行くのは readDoneMonth */
  doneMonth(repeatId: string, month: string, minutes: boolean): DoneMonth {
    const needs = this.needsLog(month, minutes)
    const old = needs ? this.oldMonths.get(oldMonthKey(repeatId, month, minutes)) : undefined
    const read = old?.state === 'read'
    const days = new Map(read ? old.days : [])
    const partials = new Set(read ? old.partials : [])
    const prefix = `repeatDone:${repeatId}_${month}-`
    const partialPrefix = `repeatPartial:${repeatId}_${month}-`
    for (const d of this.docs.values()) {
      // 読み終えた月では、まだ送っていない手元の直しだけを重ねる
      const partial = d.key.startsWith(partialPrefix)
      if (!(partial || d.key.startsWith(prefix)) || (read && !d.dirty)) continue
      const date = d.key.slice(-10)
      if (partial) {
        if (d.text === null) partials.delete(date)
        else if (!minutes) partials.add(date)
        continue
      }
      if (d.text === null) days.delete(date)
      else days.set(date, totalOf(parseRepeatDone(d.text).log))
    }
    return { state: needs ? (old?.state ?? 'unread') : 'read', days, partials, offline: old?.offline }
  }

  /**
   * 先月より前の1か月分を、ある繰り返しの分だけ読む。読み終えた月と読んでいる途中の月は読みに行かず、読めなかった月は読み直す。
   * everyday・weekly・other はファイルの名前で日が分かるので一覧だけ(partial/ も。どちらか片方でも読めなければ、読めなかった月)、minutes(hobbies)のときはその繰り返しのファイルの中身も読む。
   * 同期の順番待ちには入れない(足した時間を送るのを待たせない)。同期の失敗としても数えない
   */
  readDoneMonth(repeatId: string, month: string, minutes: boolean): Promise<void> {
    if (!this.needsLog(month, minutes)) return Promise.resolve()
    const months = this.oldMonths
    const key = oldMonthKey(repeatId, month, minutes)
    const before = months.get(key)
    if (before && before.state !== 'failed') return before.job
    const put = (m: Omit<OldMonth, 'job'>) => {
      // 読んでいる間にログアウトした・その月を手元で直したときは捨てる
      if (this.oldMonths !== months || months.get(key) !== entry) return
      Object.assign(entry, m)
      this.emit()
    }
    const job = Promise.all([this.readOldMonth(this.oldFolder(month), repeatId, month, minutes), minutes ? new Set<DateStr>() : this.readOldPartials(repeatId, month)]).then(
      ([days, partials]) => put({ state: 'read', days, partials }),
      (e) => {
        this.log(`${month} の記録を読めませんでした: ${(e as Error).message}`)
        put({ state: 'failed', days: new Map(), partials: new Set(), offline: classifyError(e).kind === 'network' })
      },
    )
    const entry: OldMonth = { state: 'reading', days: new Map(), partials: new Set(), job }
    months.set(key, entry)
    this.emit()
    return job
  }

  /** その月の途中までの日。ファイルの名前だけで決める */
  private async readOldPartials(repeatId: string, month: string): Promise<Set<DateStr>> {
    const prefix = `repeatPartial:${repeatId}_${month}-`
    const lists = await Promise.all(this.oldPartials(month).map((id) => this.remote.list(id)))
    return new Set(
      lists.flat().flatMap((f) => {
        const key = f.folder ? undefined : keyFromPath(`partial/${month}/${f.name}`)?.key
        return key?.startsWith(prefix) ? [key.slice(-10)] : []
      }),
    )
  }

  private async readOldMonth(folder: string | undefined, repeatId: string, month: string, minutes: boolean): Promise<Map<DateStr, number>> {
    if (!folder) return new Map()
    const prefix = `repeatDone:${repeatId}_${month}-`
    const files = (await this.remote.list(folder)).flatMap((f) => {
      const key = f.folder ? undefined : keyFromPath(`done/${month}/${f.name}`)?.key
      return key?.startsWith(prefix) ? [{ id: f.id, date: key.slice(-10) }] : []
    })
    if (!minutes) return new Map(files.map((f) => [f.date, 0]))
    const reads = this.oldReads.then(() => mapPool(files, READ_AT_ONCE, (f) => this.readOne(f.id, 'repeatDone')))
    this.oldReads = reads.catch(() => {})
    const texts = await reads
    // 同じ日のファイルが2つあれば(2台がオフラインで足した)、両方の回を合わせる。形の違うファイルは数えない
    const logs = new Map<DateStr, LogEntry[]>()
    files.forEach((f, i) => {
      const r = texts[i]
      if ('error' in r) this.log(`読めないファイルを飛ばしました: done/${month}/${repeatId}_${f.date}.md(${r.error})`)
      else logs.set(f.date, mergeLogs(logs.get(f.date) ?? [], parseRepeatDone(r.text).log ?? []))
    })
    return new Map([...logs].map(([date, log]) => [date, totalOf(log)]))
  }

  /** 手元で直した月は、次に開いたときに読み直す */
  private forgetOldMonth(docKey: string) {
    const [id, date] = docKey.slice(docKey.indexOf(':') + 1).split('_')
    for (const minutes of [true, false]) this.oldMonths.delete(oldMonthKey(id, date.slice(0, 7), minutes))
  }

  // ---- 先月より前の月のタスク(終えたタスクの一覧で開いたときだけ読む) ----

  /** その月に終えたタスク(done・dropped)。読みに行くのは readDoneTasks */
  doneTasks(month: string): DoneTasks {
    const old = this.oldTasks.get(month)
    const state = this.oldFolder(month) ? (old?.state ?? 'unread') : 'read'
    if (state !== 'read') return { state, tasks: [], read: old?.read ?? 0, total: old?.total, offline: old?.offline }
    const tasks = this.knownTasks().filter((t) => t.status !== 'todo' && t.closed && doneMonthForClosed(t.closed) === month)
    return { state, tasks, read: tasks.length }
  }

  /** 手元の写しと、読み終えた古い月のタスク。同じものは手元の写しのほう */
  knownTasks(): Task[] {
    const out = this.liveDocs('task').map(readTask)
    for (const m of this.oldTasks.values()) for (const [key, o] of m.tasks) if (!this.docs.has(key)) out.push(guardShared(o.task))
    return out
  }

  /**
   * 先月より前の1か月分のタスクを全部読む。順番待ち・覚え方・失敗の扱いは readDoneMonth と同じ。
   * 繰り返しの完了のファイルは名前で見分けて読まない
   */
  readDoneTasks(month: string): Promise<void> {
    const folder = this.oldFolder(month)
    if (!folder) return Promise.resolve()
    const months = this.oldTasks
    const before = months.get(month)
    if (before && before.state !== 'failed') return before.job
    // 送っていない直しは、読んでいる間に送り終えて一覧とずれることがあるので、手元のほうを使う
    const touched = new Set([...this.docs.values()].filter((d) => d.dirty).map((d) => d.key))
    const entry: OldTaskMonth = { state: 'reading', tasks: new Map(), touched, read: 0, job: Promise.resolve() }
    const live = () => this.oldTasks === months && months.get(month) === entry
    months.set(month, entry)
    entry.job = this.readOldTasks(folder, month, entry, live).then(
      () => {
        if (live()) this.emit()
      },
      (e) => {
        if (!live()) return
        this.log(`${month} の終えたタスクを読めませんでした: ${(e as Error).message}`)
        Object.assign(entry, { state: 'failed', offline: classifyError(e).kind === 'network' })
        this.emit()
      },
    )
    this.emit()
    return entry.job
  }

  private async readOldTasks(folder: string, month: string, entry: OldTaskMonth, live: () => boolean) {
    const renamesBefore = this.themeRenames.length
    const files = (await this.remote.list(folder)).flatMap((f) => {
      const path = `done/${month}/${f.name}`
      const k = f.folder ? null : keyFromPath(path)
      return k?.kind === 'task' ? [{ key: k.key, remote: refOf({ path, file: f, parentId: folder }) }] : []
    })
    if (!live()) return
    entry.total = files.length
    this.emit()
    let drawnAt = 0
    let failed = false
    const readFile = async (f: (typeof files)[number]) => {
      // 1件でも読めなければその月は読めなかったことになるので、残りは読みに行かない
      if (failed || !live()) throw new StaleRead()
      try {
        const r = await this.readOne(f.remote.fileId, 'task')
        entry.read++
        if (live() && Date.now() - drawnAt >= PROGRESS_MS) {
          drawnAt = Date.now()
          this.emit()
        }
        return r
      } catch (e) {
        failed = true
        throw e
      }
    }
    const reads = this.oldReads.then(() => mapPool(files, READ_AT_ONCE, readFile))
    this.oldReads = reads.catch(() => {})
    const texts = await reads
    if (!live()) return

    // ここから終わりまで、手元を書き換え終えるまで待ちを挟まない
    const found = new Map<string, OldTask>()
    // まだドライブに届いていない名前の変更を、読んだ中身にも当てる
    const renames = [...(this.rename ? [this.rename] : []), ...this.themeRenames.slice(renamesBefore)]
    files.forEach((f, i) => {
      const r = texts[i]
      if ('error' in r) return this.log(`読めないファイルを飛ばしました: ${f.remote.path}(${r.error})`)
      const text = renames.reduce((t, x) => replaceThemeLine(t, x.area, x.from, x.to) ?? t, r.text)
      const task = parseTask(text)
      if (task.status === 'todo' || !task.closed) return this.log(`終えた日時の無いファイルを飛ばしました: ${f.remote.path}`)
      const other = found.get(f.key)
      if (!other || other.task.updated < task.updated) found.set(f.key, { task, text, remote: f.remote })
    })
    const changed: Doc[] = []
    for (const [key, o] of found) {
      if (entry.touched.has(key)) continue
      const d = this.docs.get(key)
      if (!d) entry.tasks.set(key, o)
      else if (!d.dirty && this.isNewer(o, d)) {
        Object.assign(d, { text: o.text, base: o.text, remote: o.remote })
        changed.push(d)
      }
    }
    // 前に目次へ加えたもののうち、別の端末で消されたか、ほかの月へ動いたもの
    const listed = new Set(files.map((f) => f.key))
    const removed = [...this.docs.values()]
      .filter((d) => d.kind === 'task' && !d.dirty && d.remote?.parentId === folder && !listed.has(d.key) && !entry.touched.has(d.key))
      .map((d) => d.key)
    for (const key of removed) this.docs.delete(key)
    entry.state = 'read'
    await this.store.put(changed)
    await this.store.remove(removed)
  }

  /** ドライブから読んだもののほうが、手元の写しより新しいか */
  private isNewer(o: OldTask, d: Doc): boolean {
    if (d.remote?.fileId === o.remote.fileId) return d.remote.modifiedTime < o.remote.modifiedTime
    return d.text !== null && parseTask(d.text).updated < o.task.updated
  }

  /**
   * 古い月のタスクを直せるように、親と子もいっしょに目次へ加える(読み終えた月にある分)。
   * 加えないまま edit() すると、ドライブに同じタスクが2つできる。手元には待たずにすぐ入る
   */
  async adoptDoneTask(id: string) {
    const all = [...this.oldTasks.values()].flatMap((m) => [...m.tasks])
    const top = this.knownTasks().find((t) => t.id === id)?.parent ?? id
    const family = all.filter(([, o]) => o.task.id === top || o.task.parent === top || o.task.id === id)
    await this.adoptDocs(family.map(([key, o]) => ({ key, kind: 'task', text: o.text, base: o.text, remote: o.remote, dirty: false })))
  }

  /** 手元か同期で変わったタスクは、覚えている古い中身を捨てる(送り終えて docs から消えたあとに、また出てこないように) */
  private forgetOldTask(key: string) {
    for (const m of this.oldTasks.values()) {
      m.tasks.delete(key)
      m.touched.add(key)
    }
  }

  // ---- 手元で直す ----

  /** 手元を直して端末に残す。送るのは push() / sync() */
  async edit(changes: Change[]) {
    const at = this.now().toISOString()
    const touched: Doc[] = []
    for (const c of changes) {
      if (c.text !== null) check(c.kind, c.text)
      const d: Doc = this.docs.get(c.key) ?? { key: c.key, kind: c.kind, text: null, base: null, remote: null, dirty: false }
      if (c.kind === 'repeatDone' || c.kind === 'repeatPartial') this.forgetOldMonth(c.key)
      if (c.kind === 'task') this.forgetOldTask(c.key)
      d.text = c.text
      d.dirty = true
      d.editedAt = at
      this.docs.set(d.key, d)
      touched.push(d)
    }
    await this.store.put(touched)
    this.emit()
  }

  /**
   * 端末の写し・目次・覚え書きを全部消す(ログアウトしたとき)。送っていない変更も消えるので、呼ぶ側で先に送り終えておく。
   * 送っている途中のものがあれば、それが終わってから消す
   */
  reset(): Promise<void> {
    const run = this.queue.then(async () => {
      this.docs.clear()
      this.oldMonths = new Map()
      this.oldTasks = new Map()
      this.folders = {}
      this.partialFolders = { roots: [], months: {} }
      this.rename = null
      this.state = { syncing: false, unreadable: [] }
      await this.store.clear()
      this.emit()
    })
    this.queue = run.catch(() => {})
    return run
  }

  /** テーマの名前の変え途中なら、その中身 */
  pendingRename(): ThemeRename | null {
    return this.rename
  }

  /** この端末で、アプリを開いてから変えたテーマの名前(古い順)。絞り込みを新しい名前に付け替えるため */
  themeRenames: readonly { area: Area; from: string; to: string }[] = []

  /**
   * テーマの名前を変える。手元はすぐ全部新しい名前にし、送るのは push() / sync()。
   * themes.yaml は、ほかのファイルを全部送り終えるまで送らない
   */
  async renameTheme(area: Area, from: string, to: string, themesText: string) {
    this.rename = { area, from, to, keys: [], produced: {}, doneMonths: [] }
    const changes = this.renameChanges()
    this.rename.keys = changes.map((c) => c.key)
    for (const c of changes) this.rename.produced[c.key] = c.text!
    await this.store.setMeta('themeRename', this.rename)
    // 読んである古い月も新しい名前にする(ドライブのほうは finishRename が書き換える)
    for (const m of this.oldTasks.values()) {
      for (const o of m.tasks.values()) {
        const text = this.renamed('task', o.text)
        if (text !== null) Object.assign(o, { text, task: parseTask(text) })
      }
    }
    // 手元の themes.yaml が新しくなるのと同じ時に知らせる(edit は待つ前に手元を書き換える)
    this.themeRenames = [...this.themeRenames, { area, from, to }]
    await this.edit([...changes, { key: 'themes', kind: 'themes', text: themesText }])
  }

  /** 手元のファイルのうち、前の名前のままのものを書き換える中身 */
  private renameChanges(): Change[] {
    const out: Change[] = []
    for (const d of this.liveDocs()) {
      const text = this.renamed(d.kind, d.text!)
      if (text !== null) out.push({ key: d.key, kind: d.kind, text })
    }
    return out
  }

  /** 前の名前のテーマなら theme の行だけ新しい名前にした中身。違えば・読めなければ null */
  private renamed(kind: DocKind, text: string): string | null {
    const r = this.rename
    if (!r || (kind !== 'task' && kind !== 'repeat')) return null
    return replaceThemeLine(text, r.area, r.from, r.to)
  }

  /**
   * 名前を変えたファイルを送る前に、ドライブの最新を読む。もう1台が後から直していたら、その中身を元に theme の行だけ差し替える
   * (手元でもそのあと直していたら、ふだんの合わせ方で合わせてから差し替える)。送らなくてよくなったら false
   */
  private async refreshRenamed(doc: Doc): Promise<boolean> {
    const r = this.rename
    if (!r || !doc.remote || doc.text === null || !(doc.key in r.produced)) return true
    const latest = await this.remote.read(doc.remote.fileId)
    if (latest === doc.base) return true // 前に合わせたときから変わっていない
    const mine = doc.text === r.produced[doc.key] ? latest : (resolve(doc, latest, doc.remote.modifiedTime) ?? latest)
    const next = this.renamed(doc.kind, mine) ?? mine
    doc.text = next
    doc.base = latest
    r.produced[doc.key] = next
    await this.store.setMeta('themeRename', r)
    if (next === latest) {
      doc.dirty = false
      await this.store.put([doc])
      return false
    }
    return true
  }

  /** 名前の変え途中で、もう1台から前の名前のファイルが来たら、それも書き換える */
  private async reapplyRename() {
    const r = this.rename
    if (!r) return
    const changes = this.renameChanges()
    if (!changes.length) return
    r.keys = [...new Set([...r.keys, ...changes.map((c) => c.key)])]
    for (const c of changes) r.produced[c.key] = c.text!
    await this.store.setMeta('themeRename', r)
    await this.edit(changes)
  }

  /** 手元に持っていない done/ の月も書き換え、全部送れていたら themes.yaml を送れるようにする */
  private async finishRename(): Promise<boolean> {
    const r = this.rename
    if (!r) return false
    if (r.keys.some((k) => this.docs.get(k)?.dirty)) return false
    const loaded = new Set(doneMonthsToLoad(this.now()))
    for (const [path, id] of Object.entries(this.folders)) {
      const m = /^done\/(\d{4}-\d{2})$/.exec(path)
      if (!m || loaded.has(m[1]) || r.doneMonths.includes(m[1])) continue
      for (const f of await this.remote.list(id)) {
        if (f.folder || !f.name.endsWith('.md')) continue
        const text = this.renamed('task', await this.remote.read(f.id))
        if (text !== null) await this.remote.update(f.id, f.name, text)
      }
      r.doneMonths.push(m[1])
      await this.store.setMeta('themeRename', r)
    }
    this.rename = null
    await this.store.setMeta('themeRename', null)
    this.log(`テーマの名前を変え終えました: ${r.from} → ${r.to}`)
    return true
  }

  // ---- ドライブと合わせる ----

  /** 一覧を取り、変わったものを読み、送れていない変更を送る。トークンは呼ぶ側で用意する */
  sync(): Promise<void> {
    this.waiting++
    return this.serial(async () => {
      this.waiting--
      await this.pull()
      await this.reapplyRename()
      await this.pushInner()
    })
  }

  /** 頼まれたが、前の同期・送信が終わるのを待っていて、まだ始まっていない sync() があるか */
  syncWaiting() {
    return this.waiting > 0
  }

  /** 送れていない変更だけを送る(操作のあと・つながったとき)。トークンが切れていたら何もしない */
  push(): Promise<void> {
    return this.serial(() => this.pushInner())
  }

  /**
   * バックアップ用に、全部のファイルの中身を集める(読むだけ。ドライブにも手元の写し・目次・状態にも書かない)。
   * 今月と先月の done/ とそのほかは、送っていない変更も含めて手元で見えているまま。それより古い done/ の月は
   * ドライブから一覧だけ取り、手元にも known(前の zip の中身。印 → 中身)にも同じものが無いときだけ中身を読む。
   * 同期の途中の中身を拾わないよう、同期と同じ順番待ちに入れる
   */
  snapshot(known: () => Promise<Map<string, string>> = async () => new Map()): Promise<Snapshot> {
    const run = this.queue.then(() => this.readAll(known))
    this.queue = run.catch(() => {})
    return run
  }

  /**
   * 手元に写しの無い古い月の done/ を、目次に加える(snapshot で読んだもの。中身は変えず、送るものも増えない)。
   * これをしてから edit() すると、同じファイルを直す・動かすことになり、ドライブに同じものが2つできない
   */
  async adopt(files: readonly SnapshotFile[]) {
    const added: Doc[] = []
    for (const f of files) {
      const parentId = this.folders[dirname(f.path)]
      if (this.docs.has(f.key) || !f.mark || !f.modifiedTime || !parentId) continue
      const fileId = f.mark.slice(0, f.mark.indexOf(' '))
      added.push({ key: f.key, kind: f.kind, text: f.text, base: f.text, remote: { fileId, path: f.path, parentId, modifiedTime: f.modifiedTime }, dirty: false })
    }
    await this.adoptDocs(added)
  }

  /** 目次に無いものだけを加える */
  private async adoptDocs(docs: Doc[]) {
    const added = docs.filter((d) => !this.docs.has(d.key))
    for (const d of added) this.docs.set(d.key, d)
    if (added.length) await this.store.put(added)
  }

  /** 開いてからドライブと合わせ終えていて、最後の同期も失敗していない */
  isSynced(): boolean {
    return !!this.state.pulledAt && !this.state.failure && !!this.folders.done
  }

  private async readAll(known: () => Promise<Map<string, string>>): Promise<Snapshot> {
    if (!this.isSynced()) throw new NotSyncedError()
    const loaded = new Set(doneMonthsToLoad(this.now()))
    const isOld = (month: string) => DONE_MONTH.test(month) && !loaded.has(month)
    const tops = [{ name: 'done', id: this.folders.done }, ...this.partialFolders.roots.map((id) => ({ name: 'partial', id }))]
    const inTops = await Promise.all(tops.map((t) => this.remote.list(t.id)))
    const months = tops.flatMap((t, i) => inTops[i].filter((m) => m.folder && isOld(m.name)).map((m) => ({ id: m.id, path: `${t.name}/${m.name}` })))
    const lists = await mapPool(months, READ_AT_ONCE, (m) => this.remote.list(m.id))

    // 古い月のファイル。同じものが2つあれば、後から直されたほう
    type Old = { kind: DocKind; path: string; file: RemoteFile }
    const old = new Map<string, Old>()
    months.forEach((m, i) => {
      for (const file of lists[i]) {
        const path = `${m.path}/${file.name}`
        const k = file.folder ? null : keyFromPath(path)
        if (!k) continue
        const other = old.get(k.key)
        if (!other || other.file.modifiedTime < file.modifiedTime) old.set(k.key, { kind: k.kind, path, file })
      }
    })

    // 手元にも前の zip にも同じものが無い分だけ読む
    const texts = new Map<string, { text: string } | { error: string }>()
    let missing: [string, Old][] = []
    for (const [key, o] of old) {
      const local = this.docs.get(key)
      if (local?.text && !local.dirty && local.remote && markOf({ id: local.remote.fileId, modifiedTime: local.remote.modifiedTime }) === markOf(o.file)) texts.set(key, { text: local.text })
      else missing.push([key, o])
    }
    if (missing.length) {
      const before = await known()
      missing = missing.filter(([key, o]) => {
        const text = before.get(markOf(o.file))
        if (text !== undefined) texts.set(key, { text })
        return text === undefined
      })
      const got = await mapPool(missing, READ_AT_ONCE, ([, o]) => this.readOne(o.file.id, o.kind))
      missing.forEach(([key], i) => texts.set(key, got[i]))
    }

    // ここから終わりまで待ちを挟まない(待っている間に画面で直した分も、今の手元として入れる)
    const files: SnapshotFile[] = []
    const unreadable = [...this.state.unreadable]
    const broken = new Set(unreadable.map((u) => u.path))
    for (const d of this.docs.values()) {
      if (d.dirty) {
        old.delete(d.key) // 送っていない変更は手元が正(消したものは入れない)
        if (d.text !== null) files.push({ key: d.key, kind: d.kind, path: pathFor(d.kind, d.text), text: d.text })
        continue
      }
      if (d.text === null || !d.remote) continue
      const month = /^(?:done|partial)\/([^/]+)\//.exec(d.remote.path)?.[1]
      if (month && isOld(month)) continue // 古い月は、ドライブの一覧にあるものだけ
      old.delete(d.key)
      if (broken.has(d.remote.path)) continue
      files.push({ key: d.key, kind: d.kind, path: d.remote.path, text: d.text, mark: markOf({ id: d.remote.fileId, modifiedTime: d.remote.modifiedTime }), modifiedTime: d.remote.modifiedTime })
    }
    for (const [key, o] of old) {
      const r = texts.get(key)!
      if ('error' in r) unreadable.push({ path: o.path, error: r.error })
      else files.push({ key, kind: o.kind, path: o.path, text: r.text, mark: markOf(o.file), modifiedTime: o.file.modifiedTime })
    }
    return { files, unreadable }
  }

  /** 中身を読む。決まりと違う形なら、投げずに理由を返す */
  private async readOne(id: string, kind: DocKind): Promise<{ text: string } | { error: string }> {
    const text = await this.remote.read(id)
    try {
      check(kind, text)
      return { text }
    } catch (e) {
      if (e instanceof ParseError) return { error: e.message }
      throw e
    }
  }

  private serial(fn: () => Promise<void>): Promise<void> {
    const run = this.queue.then(async () => {
      this.state = { ...this.state, syncing: true, lastError: undefined }
      this.emit()
      try {
        await fn()
        this.state = { ...this.state, failure: undefined }
      } catch (e) {
        const failure = classifyError(e)
        this.state = { ...this.state, failure }
        if (failure.kind === 'auth') {
          this.log('トークンが切れているので、次に戻ってきたときに送ります')
        } else {
          this.state = { ...this.state, lastError: (e as Error).message }
          this.log(`同期のエラー: ${(e as Error).message}`)
        }
      } finally {
        this.state = { ...this.state, syncing: false }
        this.emit()
      }
    })
    this.queue = run.catch(() => {})
    return run
  }

  /**
   * ドライブを読んで手元と合わせる。3段に分ける:
   * 1) 一覧(フォルダごとの一覧は同時に聞く) 2) 変わったファイルの中身(6件ずつ同時に取る)
   * 3) 取り終えてから、手元の写しへまとめて入れて1回だけ描き直す。
   * 1)〜2) の間は手元の写しに触らないので、途中で描き直されても前の分のまま。
   * 3) は待ちを挟まず、その時点の手元(読み込み中に画面で直した・完了にした・消した分を含む)と比べて合わせる
   */
  private async pull() {
    // 1) daynote フォルダ
    const roots = await this.remote.findRootFolders(this.rootName)
    if (roots.length > 1) {
      this.state = { ...this.state, rootConflict: roots }
      throw new Error(`${this.rootName} フォルダが ${roots.length} つ見つかりました`)
    }
    const root = roots[0] ?? (await this.remote.createFolder(this.rootName, 'root'))
    if (!roots[0]) this.log(`${this.rootName} フォルダを作りました`)
    this.state = { ...this.state, rootConflict: undefined }
    const folders: Record<string, string> = { '': root.id }

    // 中のフォルダ(なければ作る)
    const files: { path: string; file: RemoteFile; parentId: string }[] = []
    const rootItems = await this.remote.list(root.id)
    for (const name of TOP_FOLDERS) {
      const f = rootItems.find((x) => x.folder && x.name === name)
      folders[name] = f ? f.id : (await this.remote.createFolder(name, root.id)).id
    }
    for (const f of rootItems) if (!f.folder) files.push({ path: f.name, file: f, parentId: root.id })

    const listed = new Set<string>(['', 'tasks', 'repeats', 'memos'])
    const [tasksL, repeatsL, memosL, doneL] = await Promise.all(['tasks', 'repeats', 'memos', 'done'].map((n) => this.remote.list(folders[n])))
    for (const [name, list] of [['tasks', tasksL], ['repeats', repeatsL], ['memos', memosL]] as const) {
      for (const f of list) if (!f.folder) files.push({ path: `${name}/${f.name}`, file: f, parentId: folders[name] })
    }
    // done/ は月のフォルダの id だけ全部覚え、中身は今月と先月だけ見る
    const months = new Set(doneMonthsToLoad(this.now()))
    const monthFolders = doneL.filter((m) => m.folder)
    for (const m of monthFolders) folders[`done/${m.name}`] = m.id
    const loadMonths = monthFolders.filter((m) => months.has(m.name))
    const monthLists = await Promise.all(loadMonths.map((m) => this.remote.list(m.id)))
    loadMonths.forEach((m, i) => {
      listed.add(`done/${m.name}`)
      for (const f of monthLists[i]) if (!f.folder) files.push({ path: `done/${m.name}/${f.name}`, file: f, parentId: m.id })
    })
    for (const m of months) listed.add(`done/${m}`)
    // partial/ は最初に書くときに作るので、無ければ作らない。同じ名前のものが2つあれば両方見る(書くのは id の小さいほう)
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)
    const partial: PartialFolders = { roots: rootItems.filter((x) => x.folder && x.name === 'partial').sort(byId).map((x) => x.id), months: {} }
    if (partial.roots.length) folders.partial = partial.roots[0]
    const partialMonths = (await Promise.all(partial.roots.map((id) => this.remote.list(id)))).flat().filter((m) => m.folder).sort(byId)
    for (const m of partialMonths) {
      ;(partial.months[m.name] ??= []).push(m.id)
      folders[`partial/${m.name}`] ??= m.id
    }
    const loadPartials = partialMonths.filter((m) => months.has(m.name))
    const partialLists = await Promise.all(loadPartials.map((m) => this.remote.list(m.id)))
    loadPartials.forEach((m, i) => {
      for (const f of partialLists[i]) if (!f.folder) files.push({ path: `partial/${m.name}/${f.name}`, file: f, parentId: m.id })
    })
    for (const m of months) listed.add(`partial/${m}`)
    this.folders = folders
    this.partialFolders = partial
    await this.store.setMeta('folders', folders)
    await this.store.setMeta('partialFolders', partial)

    // 2) 目次と比べ、変わったものだけ中身を取る(6件ずつ同時に)
    const byKey = new Map<string, { kind: DocKind; entries: typeof files }>()
    for (const e of files) {
      const k = keyFromPath(e.path)
      if (!k) continue
      const g = byKey.get(k.key) ?? { kind: k.kind, entries: [] }
      g.entries.push(e)
      byKey.set(k.key, g)
    }
    type Read = { text: string } | { error: string }
    type Plan = { key: string; kind: DocKind; main: (typeof files)[number]; extra: typeof files; same: boolean }
    const plans: Plan[] = []
    const pathOnly: { key: string; ref: RemoteRef }[] = []
    for (const [key, { kind, entries }] of byKey) {
      const local = this.docs.get(key)
      // 同じものが2つあるとき(2台がオフラインで同じ日の完了を作ったなど)は、目次にあるほうを残し、残りは中身を合わせてゴミ箱へ
      entries.sort((a, b) => (a.file.id === local?.remote?.fileId ? -1 : b.file.id === local?.remote?.fileId ? 1 : 0))
      const [main, ...extra] = entries
      const same = !!local?.remote && local.remote.fileId === main.file.id && local.remote.modifiedTime === main.file.modifiedTime
      if (same && !extra.length) {
        if (local!.remote!.path !== main.path) pathOnly.push({ key, ref: refOf(main) })
        continue
      }
      plans.push({ key, kind, main, extra, same })
    }
    const jobs = plans.flatMap((p) => [p.main, ...p.extra].map((f) => ({ id: f.file.id, kind: p.kind })))
    const got = new Map<string, Read>()
    const results = await mapPool(jobs, READ_AT_ONCE, (j) => this.readOne(j.id, j.kind))
    jobs.forEach((j, i) => got.set(j.id, results[i]))

    // 3) まとめて入れる(ここから終わりまで待ちを挟まない。読み込み中に画面で直した分は、今の手元として合わせる)
    const unreadable: Unreadable[] = []
    const changed: Doc[] = []
    const removed: string[] = []
    const toTrash: { id: string; path: string }[] = []
    const replaced: { kind: ReplacedKind; mine: string }[] = []
    let reads = 0
    for (const { key, ref } of pathOnly) {
      const local = this.docs.get(key)
      if (!local) continue
      local.remote = ref
      changed.push(local)
    }
    for (const { key, kind, main, extra, same } of plans) {
      const r = got.get(main.file.id)!
      if ('error' in r) {
        unreadable.push({ path: main.path, error: r.error })
        continue
      }
      reads++
      const remoteText = r.text
      const ref = refOf(main)
      const local = this.docs.get(key)
      const doc: Doc = local ?? { key, kind, text: null, base: null, remote: null, dirty: false }
      if (same) {
        // 中身は目次どおり。重複だけ片づける
      } else if (!local || !local.dirty) {
        doc.text = remoteText
        doc.base = remoteText
      } else {
        // doc は local と同じものなので、書き換える前の手元の中身を取っておく
        const mine = local.text
        const lost = kind === 'focus' ? focusLost(local, remoteText, ref.modifiedTime) : undefined
        const merged = resolve(local, remoteText, ref.modifiedTime)
        doc.text = merged
        doc.base = remoteText
        doc.dirty = merged !== remoteText
        this.log(`ぶつかったので合わせました: ${ref.path}`)
        if (isReplacedKind(kind) && mine !== null && (lost ?? (mine !== remoteText && merged === remoteText))) replaced.push({ kind, mine })
      }
      doc.remote = ref
      for (const x of extra) {
        const t = got.get(x.file.id)!
        if ('error' in t) {
          unreadable.push({ path: x.path, error: t.error })
          continue
        }
        if (doc.text !== null) {
          // focus は同じ題名をくらべるので、残すほうの直した時刻も渡す
          const editedAt = kind !== 'focus' ? undefined : doc.dirty && doc.editedAt ? doc.editedAt : main.file.modifiedTime
          const merged = resolve({ ...doc, base: null, editedAt }, t.text, x.file.modifiedTime)
          if (merged !== doc.text) {
            doc.text = merged
            doc.dirty = true
          }
        }
        toTrash.push({ id: x.file.id, path: x.path })
      }
      this.docs.set(key, doc)
      this.forgetOldTask(key)
      changed.push(doc)
    }

    // 目次にあるのにドライブで見つからないもの
    for (const doc of this.docs.values()) {
      if (byKey.has(doc.key) || !doc.remote) continue
      if (!listed.has(dirname(doc.remote.path))) continue // 見ていないフォルダ(先々月より前の done/ など)
      if (unreadable.some((u) => u.path === doc.remote!.path)) continue
      // 途中までは、別の端末で全部外したもの。手元で足した子だけを残す
      const left = doc.kind === 'repeatPartial' ? partialAfterRemoved(doc) : doc.text
      if (doc.dirty && left !== null) {
        doc.text = left
        // ドライブで消されたが、手元で直していた → 直したほうを残す(作り直す)
        doc.remote = null
        doc.base = null
        changed.push(doc)
        this.log(`ドライブで消されたものを、手元で直していたので残します: ${doc.key}`)
      } else {
        removed.push(doc.key)
      }
    }
    for (const k of removed) {
      this.docs.delete(k)
      this.forgetOldTask(k)
    }
    this.state = { ...this.state, unreadable }
    this.emit()
    for (const r of replaced) for (const fn of this.replacedListeners) fn(r.kind, r.mine)

    // 端末に残す・重複をゴミ箱へ(画面はもう入れ替え済み)
    await this.store.put(changed)
    await this.store.remove(removed)
    await this.store.setMeta('unreadable', unreadable)
    for (const x of toTrash) {
      try {
        await this.remote.trash(x.id)
        this.log(`同じファイルが2つあったので合わせました: ${x.path}`)
      } catch (e) {
        if (e instanceof TokenExpiredError) throw e
        this.log(`重複をゴミ箱へ送れませんでした: ${x.path}`)
      }
    }
    this.state = { ...this.state, pulledAt: this.now().toISOString() }
    this.log(`一覧を取りました: ${files.length} 件、読んだのは ${reads} 件`)
    this.emit()
  }

  private async folderFor(path: string): Promise<string> {
    if (path in this.folders) return this.folders[path]
    const m = /^(done|partial)\/(\d{4}-\d{2})$/.exec(path)
    // partial/ だけは、最初に書くときに作る
    const parent = path === 'partial' ? this.folders[''] : m?.[1] === 'partial' ? await this.folderFor('partial') : m && this.folders.done
    if (!parent) throw new Error(`フォルダが分かりません: ${path}`)
    const f = await this.remote.createFolder(basename(path), parent)
    this.folders[path] = f.id
    if (path === 'partial') this.partialFolders.roots.push(f.id)
    else if (m![1] === 'partial') (this.partialFolders.months[m![2]] ??= []).push(f.id)
    await this.store.setMeta('folders', this.folders)
    await this.store.setMeta('partialFolders', this.partialFolders)
    return f.id
  }

  private async pushInner(): Promise<void> {
    if (!('' in this.folders)) return // まだ一度も一覧を取っていない
    const blocked = new Set(this.state.unreadable.map((u) => u.path))
    let sent = 0
    for (const doc of [...this.docs.values()]) {
      if (!doc.dirty) continue
      if (doc.key === 'themes' && this.rename) continue // 名前の変え途中は、ほかを送り終えてから
      if (doc.remote && blocked.has(doc.remote.path)) continue // 読めないファイルは上書きしない
      if (!(await this.refreshRenamed(doc))) continue
      if (doc.text === null) {
        if (doc.remote) await this.remote.trash(doc.remote.fileId)
        // ゴミ箱へ送っている間に「元に戻す」で書き直されていたら、消さずにドライブへ作り直す
        if (stillDeleted(doc)) {
          this.docs.delete(doc.key)
          await this.store.remove([doc.key])
          sent++
          this.emit()
          continue
        }
        doc.remote = null
        doc.base = null
      }
      const text = doc.text
      if (text === null) continue
      const path = pathFor(doc.kind, text)
      const parentPath = dirname(path)
      const parentId = await this.folderFor(parentPath)
      let file: RemoteFile
      if (doc.remote) {
        const move = doc.remote.parentId !== parentId ? { from: doc.remote.parentId, to: parentId } : undefined
        try {
          file = await this.remote.update(doc.remote.fileId, basename(path), text, move)
        } catch (e) {
          if (!(e instanceof Error) || !/Drive 404/.test(e.message)) throw e
          file = await this.remote.create(parentId, basename(path), text)
        }
      } else {
        file = await this.remote.create(parentId, basename(path), text)
      }
      doc.remote = { fileId: file.id, path, parentId, modifiedTime: file.modifiedTime }
      doc.base = text
      // 送っている間に手元でまた直されていなければ、送り済みにする
      if (doc.text === text) doc.dirty = false
      await this.store.put([doc])
      sent++
      this.emit()
    }
    if (await this.finishRename()) return this.pushInner()
    const at = this.now().toISOString()
    this.state = { ...this.state, lastSync: at }
    await this.store.setMeta('lastSync', at)
    if (sent) this.log(`送りました: ${sent} 件`)
  }
}

/** 送っている途中で書き直されたかを、await のあとに読み直す(型の絞り込みを持ち越さない) */
function stillDeleted(doc: { text: string | null }) {
  return doc.text === null
}

function refOf(e: { path: string; file: RemoteFile; parentId: string }): RemoteRef {
  return { fileId: e.file.id, path: e.path, parentId: e.parentId, modifiedTime: e.file.modifiedTime }
}
