// バックアップを画面と同期につなぐ所。いつ保存するか・画面に出す状態を持つ(ブラウザの機能は渡してもらう)。
import { logicalDate } from '../model/dates'
import type { Band } from '../app/status'
import { classifyError, NotSyncedError, type SyncEngine } from '../sync/engine'
import { bandFor, shouldTell, type BackupBand } from './plan'
import { backupDays, openBackup, restoreRows, type BackupDay, type Known, type Opened, type Progress, type Restored } from './restore'
import type { DiffRow } from './diff'
import { newRecord, resumeBackup, runBackup, stopBackup, toFailure, type BackupDeps, type BackupFolder, type BackupRecord, type BackupResult, type BackupStore } from './run'
import { EMPTY_TEXT, NO_PERMISSION_TEXT, notSyncedText, SHARED_FOLDER_TEXT } from './text'

export type BackupState = {
  account: string | null
  record: BackupRecord | null
  saving: boolean
  /** 押したのに作らなかった理由(backup のページに出す) */
  note?: string
  /** 開いてから一度でも保存を試したか(前の日の失敗だけで帯を出さない) */
  tried: boolean
}

type Env = {
  engine: SyncEngine
  /** 今ログインしているアカウント */
  account: () => string | null
  supported: () => boolean
  storeFor: (account: string) => BackupStore
  usedByOther: (account: string, folder: BackupFolder) => Promise<boolean>
  pick: () => Promise<BackupFolder | null>
  lock: BackupDeps['lock']
  /** 手が空いたときに動かす。返り値は取り消し */
  idle: (run: () => void) => () => void
  now?: () => Date
  log?: (msg: string) => void
}

export function createBackupControl(env: Env) {
  const { engine } = env
  const now = env.now ?? (() => new Date())
  let state: BackupState = { account: null, record: null, saving: false, tried: false }
  const listeners = new Set<() => void>()
  const set = (next: Partial<BackupState>) => {
    state = { ...state, ...next }
    listeners.forEach((fn) => fn())
  }
  let running = 0
  let started = false
  /** もう保存を試すことにした同期(1回合わせ終わるごとに1度だけ) */
  let seen: string | undefined
  let cancelIdle: (() => void) | undefined

  /** 記録を読み直す(ログインし直したとき・別の窓で保存したとき) */
  const refresh = async () => {
    const account = env.supported() ? env.account() : null
    if (account !== state.account) {
      cancelIdle?.()
      seen = undefined
      set({ account, record: null, note: undefined, tried: false })
    }
    if (!account) return
    const record = await env.storeFor(account).get().catch(() => null)
    if (state.account === account && !running) set({ record })
  }

  const run = async (force: boolean): Promise<BackupResult | null> => {
    const account = env.supported() ? env.account() : null
    if (!account) return null
    const same = () => env.account() === account
    running++
    set({ saving: true, note: undefined })
    try {
      const result = await runBackup(
        {
          store: env.storeFor(account),
          synced: () => same() && engine.isSynced(),
          // 途中でログアウト・ほかのアカウントに変わったら、その中身を前のアカウントの保存先に書かない
          snapshot: async (known) => {
            const s = await engine.snapshot(known)
            if (!same()) throw new NotSyncedError()
            return s
          },
          now,
          lock: env.lock,
          log: env.log,
        },
        { force },
      )
      if (state.account === account) set({ record: result.record, tried: state.tried || result.kind !== 'skipped' })
      return result
    } catch (e) {
      // 記録(IndexedDB)が読めないなど。画面はふつうに使える
      env.log?.(`バックアップを動かせませんでした: ${toFailure(e).message}`)
      return null
    } finally {
      running--
      set({ saving: running > 0 })
    }
  }

  /** 押して動かしたとき: 作らなかったら理由を出す */
  const runByHand = async (force: boolean) => {
    const r = await run(force)
    if (r?.kind !== 'skipped') return r
    if (r.why === 'empty') set({ note: EMPTY_TEXT })
    if (r.why === 'notSynced') set({ note: notSyncedText(r.error instanceof NotSyncedError ? engine.getState().failure : classifyError(r.error)) })
    return r
  }

  const askFolder = async () => {
    const folder = state.record?.folder
    const got = await folder?.requestPermission({ mode: 'readwrite' }).catch(() => 'denied' as const)
    return got === 'granted' ? folder! : null
  }

  const onEngine = () => {
    if ((env.supported() ? env.account() : null) !== state.account) void refresh()
    const st = engine.getState()
    if (st.syncing || !engine.isSynced() || st.pulledAt === seen || !env.account() || !env.supported()) return
    seen = st.pulledAt
    cancelIdle?.()
    cancelIdle = env.idle(() => {
      const r = state.record
      if (r?.lastSavedAt && !r.failure && logicalDate(new Date(r.lastSavedAt)) === logicalDate(now())) return
      void run(false)
    })
  }

  return {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    /** アプリを開いたときに1回 */
    start() {
      if (started) return
      started = true
      engine.subscribe(onEngine)
      onEngine()
    },
    refresh,

    /** フォルダを選び、すぐ1回保存する。窓は押した直後にしか開けないので、最初に開く */
    async choose() {
      const picking = env.pick()
      const account = env.account()
      set({ note: undefined })
      const folder = await picking.catch((e) => {
        set({ note: `フォルダを選べませんでした。${toFailure(e).message}` })
        return null
      })
      if (!folder || !account || env.account() !== account) return
      if (await env.usedByOther(account, folder)) return set({ note: SHARED_FOLDER_TEXT })
      const store = env.storeFor(account)
      await env.lock(async () => store.set(newRecord(folder, (await store.get())?.counts)))
      await runByHand(true)
    },
    saveNow: () => runByHand(true),
    retry: () => runByHand(false),
    /** 許可を求めてから保存する。ほかの処理を待つと Chrome が聞いてくれないので、最初に求める */
    async allow() {
      const asked = state.record?.folder.requestPermission({ mode: 'readwrite' })
      await asked?.catch(() => undefined)
      return runByHand(false)
    },
    /** バックアップのある日。フォルダを読めないとき(選んでいない・許可が切れた・見つからない)だけ null(カレンダーを出さない) */
    async days(): Promise<BackupDay[] | null> {
      const folder = state.record?.folder
      if (!folder) return null
      try {
        return (await folder.queryPermission({ mode: 'readwrite' })) === 'granted' ? await backupDays(folder) : null
      } catch {
        return null
      }
    },
    /** 選んだ日の zip を今とくらべる。許可を求めるのは押した直後だけなので、最初に求める */
    async open(name: string): Promise<Opened> {
      const folder = await askFolder()
      if (!folder) return { ok: false, reason: NO_PERMISSION_TEXT }
      return openBackup({ engine, folder, now }, name).catch((e) => ({ ok: false, reason: `くらべられませんでした。${toFailure(e).message}` }))
    },
    /** 選んだ行を戻す。progress は、返した undo の間も呼ぶ */
    async restore(rows: readonly DiffRow[], known?: Known, progress?: (p: Progress) => void): Promise<Restored> {
      const folder = await askFolder()
      if (!folder) return { ok: false, reason: NO_PERMISSION_TEXT }
      return restoreRows({ engine, folder, lock: env.lock, now, log: env.log, progress }, rows, known).catch((e) => ({ ok: false, reason: `戻せませんでした。${toFailure(e).message}` }))
    },
    /** 止める(記録だけを消す)。返すのは元に戻す関数 */
    async stop(): Promise<() => Promise<void>> {
      const { account } = state
      if (!account) return async () => {}
      const store = env.storeFor(account)
      const before = await stopBackup({ store, lock: env.lock })
      set({ record: null, note: undefined })
      return async () => {
        if (before) await resumeBackup({ store, lock: env.lock }, before)
        await refresh()
      }
    },
  }
}

export type BackupControl = ReturnType<typeof createBackupControl>

export function backupBandOf(s: BackupState): BackupBand | null {
  return s.tried && s.record?.failure && shouldTell(s.record) ? bandFor(s.record.failure, s.record.failedDays.length) : null
}

/** 上に出す帯。ほかの帯(電波なし・保存できない・ログイン)が出るときは、そちらだけ */
export const frontBand = (main: Band | null, s: BackupState): Band | BackupBand | null => main ?? backupBandOf(s)
