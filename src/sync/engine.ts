// 同期(仕様書「形と同期」)。
// - 開くときと裏から戻ってきたときだけ、フォルダの一覧(名前と更新日時)を取る
// - 端末の目次と比べ、増えた・変わったファイルだけ中身を読む。done/ は今月と先月だけ
// - 送れていない変更は端末に持ち、つながったら送る
import { TokenExpiredError } from '../auth'
import { doneMonthsToLoad } from '../model/dates'
import { ParseError } from '../model/frontmatter'
import { basename, check, dirname, keyFromPath, pathFor, type Doc, type DocKind, type RemoteRef } from './docs'
import type { Remote, RemoteFile } from './remote'
import { resolve } from './resolve'
import type { DocStore } from './store'

const ROOT_NAME = 'daynote'
const TOP_FOLDERS = ['tasks', 'done', 'repeats', 'memos', 'inbox']

export type Unreadable = { path: string; error: string }

export type SyncState = {
  syncing: boolean
  lastSync?: string
  lastError?: string
  /** ドライブのフォルダが2つ以上見つかって止まった */
  rootConflict?: RemoteFile[]
  unreadable: Unreadable[]
}

export type Change = { key: string; kind: DocKind; text: string | null }

type Options = {
  now?: () => Date
  log?: (msg: string) => void
}

export class SyncEngine {
  private docs = new Map<string, Doc>()
  /** フォルダのパス('' は daynote、'tasks'、'done/2026-12' など)→ id */
  private folders: Record<string, string> = {}
  private state: SyncState = { syncing: false, unreadable: [] }
  private listeners = new Set<() => void>()
  private replacedListeners = new Set<(kind: 'focus' | 'themes') => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private now: () => Date
  private log: (msg: string) => void
  private store: DocStore
  private remote: Remote

  constructor(store: DocStore, remote: Remote, opts: Options = {}) {
    this.store = store
    this.remote = remote
    this.now = opts.now ?? (() => new Date())
    this.log = opts.log ?? (() => {})
  }

  // ---- 読む側 ----

  async init() {
    for (const d of await this.store.loadAll()) this.docs.set(d.key, d)
    this.folders = (await this.store.getMeta<Record<string, string>>('folders')) ?? {}
    this.state.lastSync = await this.store.getMeta<string>('lastSync')
    this.state.unreadable = (await this.store.getMeta<Unreadable[]>('unreadable')) ?? []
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
   * こちらで直した focus.md・themes.yaml が、もう1台の後からの直しに負けて置き換わったときに呼ぶ
   * (仕様書「ファイル全体で後から直したほうを残す」。行の単位では合わせない)
   */
  onReplaced(fn: (kind: 'focus' | 'themes') => void) {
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

  // ---- 手元で直す ----

  /** 手元を直して端末に残す。送るのは push() / sync() */
  async edit(changes: Change[]) {
    const at = this.now().toISOString()
    const touched: Doc[] = []
    for (const c of changes) {
      if (c.text !== null) check(c.kind, c.text)
      const d: Doc = this.docs.get(c.key) ?? { key: c.key, kind: c.kind, text: null, base: null, remote: null, dirty: false }
      d.text = c.text
      d.dirty = true
      d.editedAt = at
      this.docs.set(d.key, d)
      touched.push(d)
    }
    await this.store.put(touched)
    this.emit()
  }

  // ---- ドライブと合わせる ----

  /** 一覧を取り、変わったものを読み、送れていない変更を送る。トークンは呼ぶ側で用意する */
  sync(): Promise<void> {
    return this.serial(async () => {
      await this.pull()
      await this.pushInner()
    })
  }

  /** 送れていない変更だけを送る(操作のあと・つながったとき)。トークンが切れていたら何もしない */
  push(): Promise<void> {
    return this.serial(() => this.pushInner())
  }

  private serial(fn: () => Promise<void>): Promise<void> {
    const run = this.queue.then(async () => {
      this.state = { ...this.state, syncing: true, lastError: undefined }
      this.emit()
      try {
        await fn()
      } catch (e) {
        if (e instanceof TokenExpiredError) {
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

  private async pull() {
    // 1) daynote フォルダ
    const roots = await this.remote.findRootFolders(ROOT_NAME)
    if (roots.length > 1) {
      this.state = { ...this.state, rootConflict: roots }
      throw new Error(`${ROOT_NAME} フォルダが ${roots.length} つ見つかりました`)
    }
    const root = roots[0] ?? (await this.remote.createFolder(ROOT_NAME, 'root'))
    if (!roots[0]) this.log(`${ROOT_NAME} フォルダを作りました`)
    this.state = { ...this.state, rootConflict: undefined }
    const folders: Record<string, string> = { '': root.id }

    // 2) 中のフォルダ(なければ作る)
    const files: { path: string; file: RemoteFile; parentId: string }[] = []
    const rootItems = await this.remote.list(root.id)
    for (const name of TOP_FOLDERS) {
      const f = rootItems.find((x) => x.folder && x.name === name)
      folders[name] = f ? f.id : (await this.remote.createFolder(name, root.id)).id
    }
    for (const f of rootItems) if (!f.folder) files.push({ path: f.name, file: f, parentId: root.id })

    const listed = new Set<string>(['', 'tasks', 'repeats', 'memos'])
    for (const name of ['tasks', 'repeats', 'memos']) {
      for (const f of await this.remote.list(folders[name])) {
        if (!f.folder) files.push({ path: `${name}/${f.name}`, file: f, parentId: folders[name] })
      }
    }
    // done/ は月のフォルダの id だけ全部覚え、中身は今月と先月だけ見る
    const months = new Set(doneMonthsToLoad(this.now()))
    for (const m of await this.remote.list(folders.done)) {
      if (!m.folder) continue
      folders[`done/${m.name}`] = m.id
      if (!months.has(m.name)) continue
      listed.add(`done/${m.name}`)
      for (const f of await this.remote.list(m.id)) {
        if (!f.folder) files.push({ path: `done/${m.name}/${f.name}`, file: f, parentId: m.id })
      }
    }
    for (const m of months) listed.add(`done/${m}`)
    this.folders = folders
    await this.store.setMeta('folders', folders)

    // 3) 目次と比べる
    const byKey = new Map<string, { kind: DocKind; entries: typeof files }>()
    for (const e of files) {
      const k = keyFromPath(e.path)
      if (!k) continue
      const g = byKey.get(k.key) ?? { kind: k.kind, entries: [] }
      g.entries.push(e)
      byKey.set(k.key, g)
    }

    const unreadable: Unreadable[] = []
    const changed: Doc[] = []
    const removed: string[] = []
    let reads = 0

    for (const [key, { kind, entries }] of byKey) {
      const local = this.docs.get(key)
      // 同じものが2つあるとき(2台がオフラインで同じ日の完了を作ったなど)は、目次にあるほうを残し、残りは中身を合わせてゴミ箱へ
      entries.sort((a, b) => (a.file.id === local?.remote?.fileId ? -1 : b.file.id === local?.remote?.fileId ? 1 : 0))
      const [main, ...extra] = entries
      const ref: RemoteRef = { fileId: main.file.id, path: main.path, parentId: main.parentId, modifiedTime: main.file.modifiedTime }
      const same = local?.remote && local.remote.fileId === ref.fileId && local.remote.modifiedTime === ref.modifiedTime
      if (same && !extra.length) {
        if (local.remote!.path !== ref.path) {
          local.remote = ref
          changed.push(local)
        }
        continue
      }
      let remoteText: string
      try {
        remoteText = await this.remote.read(main.file.id)
        reads++
        check(kind, remoteText)
      } catch (e) {
        if (e instanceof TokenExpiredError) throw e
        if (!(e instanceof ParseError)) throw e
        unreadable.push({ path: main.path, error: e.message })
        continue
      }
      const doc: Doc = local ?? { key, kind, text: null, base: null, remote: null, dirty: false }
      if (same) {
        // 中身は目次どおり。重複だけ片づける
      } else if (!local || !local.dirty) {
        doc.text = remoteText
        doc.base = remoteText
      } else {
        // doc は local と同じものなので、書き換える前の手元の中身を取っておく
        const mine = local.text
        const merged = resolve(local, remoteText, ref.modifiedTime)
        doc.text = merged
        doc.base = remoteText
        doc.dirty = merged !== remoteText
        this.log(`ぶつかったので合わせました: ${ref.path}`)
        if ((kind === 'focus' || kind === 'themes') && mine !== null && mine !== remoteText && merged === remoteText) {
          const k = kind
          for (const fn of this.replacedListeners) fn(k)
        }
      }
      doc.remote = ref
      for (const x of extra) {
        try {
          const t = await this.remote.read(x.file.id)
          check(kind, t)
          if (doc.text !== null) {
            const merged = resolve({ ...doc, base: null, editedAt: undefined }, t, x.file.modifiedTime)
            if (merged !== doc.text) {
              doc.text = merged
              doc.dirty = true
            }
          }
          await this.remote.trash(x.file.id)
          this.log(`同じファイルが2つあったので合わせました: ${x.path}`)
        } catch (e) {
          if (e instanceof TokenExpiredError) throw e
          unreadable.push({ path: x.path, error: (e as Error).message })
        }
      }
      this.docs.set(key, doc)
      changed.push(doc)
    }

    // 4) 目次にあるのにドライブで見つからないもの
    for (const doc of this.docs.values()) {
      if (byKey.has(doc.key) || !doc.remote) continue
      if (!listed.has(dirname(doc.remote.path))) continue // 見ていないフォルダ(先々月より前の done/ など)
      if (unreadable.some((u) => u.path === doc.remote!.path)) continue
      if (doc.dirty && doc.text !== null) {
        // ドライブで消されたが、手元で直していた → 直したほうを残す(作り直す)
        doc.remote = null
        doc.base = null
        changed.push(doc)
        this.log(`ドライブで消されたものを、手元で直していたので残します: ${doc.key}`)
      } else {
        removed.push(doc.key)
      }
    }
    for (const k of removed) this.docs.delete(k)

    await this.store.put(changed)
    await this.store.remove(removed)
    this.state = { ...this.state, unreadable }
    await this.store.setMeta('unreadable', unreadable)
    this.log(`一覧を取りました: ${files.length} 件、読んだのは ${reads} 件`)
    this.emit()
  }

  private async folderFor(path: string): Promise<string> {
    if (path in this.folders) return this.folders[path]
    const m = /^done\/(\d{4}-\d{2})$/.exec(path)
    if (!m || !this.folders.done) throw new Error(`フォルダが分かりません: ${path}`)
    const f = await this.remote.createFolder(m[1], this.folders.done)
    this.folders[path] = f.id
    await this.store.setMeta('folders', this.folders)
    return f.id
  }

  private async pushInner() {
    if (!('' in this.folders)) return // まだ一度も一覧を取っていない
    const blocked = new Set(this.state.unreadable.map((u) => u.path))
    let sent = 0
    for (const doc of [...this.docs.values()]) {
      if (!doc.dirty) continue
      if (doc.remote && blocked.has(doc.remote.path)) continue // 読めないファイルは上書きしない
      if (doc.text === null) {
        if (doc.remote) await this.remote.trash(doc.remote.fileId)
        this.docs.delete(doc.key)
        await this.store.remove([doc.key])
        sent++
        continue
      }
      const text = doc.text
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
    const at = this.now().toISOString()
    this.state = { ...this.state, lastSync: at }
    await this.store.setMeta('lastSync', at)
    if (sent) this.log(`送りました: ${sent} 件`)
  }
}
