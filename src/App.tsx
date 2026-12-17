// データの読み書きを確かめるための仮の画面。見た目は作らない。
import { useEffect, useReducer, useState } from 'react'
import {
  ensureFresh,
  expireForTest,
  getExpiresAt,
  getLoginHint,
  hasToken,
  login,
  setAuthLogger,
  setLoginHint,
} from './auth'
import { driveRemote, getUserEmail } from './drive'
import { memoTitle } from './model/files'
import { SyncEngine } from './sync/engine'
import { addMemo, addTask, closeTask, deleteMemo, memosOf, reopenTask, tasksOf } from './sync/ops'
import { IdbStore } from './sync/store'

/** 起動・戻ってきたときに、残りがこれより短ければ取り直す */
const REFRESH_IF_LESS_THAN_MS = 15 * 60_000

let logSink: (msg: string) => void = () => {}
const engine = new SyncEngine(new IdbStore(), driveRemote, { log: (m) => logSink(m) })
let started = false

export default function App() {
  const [logs, setLogs] = useState<string[]>([])
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [online, setOnline] = useState(navigator.onLine)
  const [needLogin, setNeedLogin] = useState(false)
  const [title, setTitle] = useState('')
  const [memo, setMemo] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const log = (msg: string) => setLogs((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 200))

  // 起動したとき・戻ってきたときだけ、トークンを取り直して同期する
  async function connectAndSync(reason: string) {
    if (!getLoginHint()) {
      setNeedLogin(true)
      return
    }
    log(`${reason}: 同期します`)
    try {
      await ensureFresh(REFRESH_IF_LESS_THAN_MS)
      setNeedLogin(false)
    } catch (e) {
      log(`取り直せませんでした: ${(e as Error).message}`)
      setNeedLogin(true)
      return
    }
    await engine.sync()
  }

  useEffect(() => {
    setAuthLogger(log)
    logSink = log
    const unsub = engine.subscribe(rerender)
    if (!started) {
      started = true
      engine.init().then(() => connectAndSync('起動'))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') connectAndSync('戻ってきた')
    }
    const onOnline = () => {
      setOnline(true)
      log('つながりました')
      engine.push()
    }
    const onOffline = () => {
      setOnline(false)
      log('電波がありません')
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function doLogin() {
    try {
      await login()
      setLoginHint(await getUserEmail())
      setNeedLogin(false)
      await engine.sync()
    } catch (e) {
      log(`ログインできませんでした: ${(e as Error).message}`)
    }
  }

  /** 操作: 端末に残してから、トークンが生きていれば送る(取り直さない) */
  async function act(fn: () => Promise<unknown>) {
    try {
      await fn()
    } catch (e) {
      log(`エラー: ${(e as Error).message}`)
      return
    }
    await engine.push()
  }

  const st = engine.getState()
  const tasks = tasksOf(engine).sort((a, b) => a.id.localeCompare(b.id))
  const open = tasks.filter((t) => t.status === 'todo')
  const closed = tasks.filter((t) => t.status !== 'todo')
  const memos = memosOf(engine).sort((a, b) => b.id.localeCompare(a.id))
  const expires = getExpiresAt()
  const left = expires ? Math.round((expires - now) / 1000) : null

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16, maxWidth: 720, lineHeight: 1.6 }}>
      <h1 style={{ fontSize: 20 }}>daynote 同期テスト</h1>

      <section>
        <div>アカウント: {getLoginHint() ?? '未ログイン'}</div>
        <div>電波: {online ? 'あり' : 'なし'}</div>
        <div>
          トークン:{' '}
          {left === null ? 'なし' : left > 0 ? `残り ${Math.floor(left / 60)}分${left % 60}秒` : '切れています'}
        </div>
        <div>目次: {engine.indexCount()} 件 / 送れていない変更: {engine.pendingCount()} 件</div>
        <div>
          last sync: {st.lastSync ? new Date(st.lastSync).toLocaleString() : 'まだ'} {st.syncing && '(同期中…)'}
        </div>
        {st.lastError && <div style={{ color: '#b05a00' }}>エラー: {st.lastError}</div>}
        {st.rootConflict && (
          <div style={{ color: '#b05a00' }}>
            daynote フォルダが {st.rootConflict.length} つあります: {st.rootConflict.map((f) => f.id).join(', ')}
          </div>
        )}
        {st.unreadable.length > 0 && (
          <div>
            読めないファイル {st.unreadable.length} 件:
            <ul>
              {st.unreadable.map((u) => (
                <li key={u.path}>
                  {u.path}({u.error})
                </li>
              ))}
            </ul>
          </div>
        )}
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(needLogin || !getLoginHint()) && <button onClick={doLogin}>ログイン / つなぐ</button>}
          <button onClick={() => connectAndSync('手で(試験用)')}>戻ってきたときと同じ同期(試験用)</button>
          <button disabled={!hasToken()} onClick={() => expireForTest()}>
            期限切れにする(試験用)
          </button>
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: 16 }}>タスク</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!title.trim()) return
            const t = title.trim()
            setTitle('')
            act(() => addTask(engine, t))
          }}
        >
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="タイトル" />{' '}
          <button type="submit">add</button>
        </form>
        <ul>
          {open.map((t) => (
            <li key={t.id}>
              {t.title} <small>{t.id}</small>{' '}
              <button onClick={() => act(() => closeTask(engine, t.id, 'done'))}>done</button>{' '}
              <button onClick={() => act(() => closeTask(engine, t.id, 'dropped'))}>dropped</button>
            </li>
          ))}
        </ul>
        {closed.length > 0 && <h3 style={{ fontSize: 14 }}>done/(今月と先月)</h3>}
        <ul>
          {closed.map((t) => (
            <li key={t.id}>
              <s>{t.title}</s> <small>{t.status}</small>{' '}
              <button onClick={() => act(() => reopenTask(engine, t.id))}>取り消す</button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: 16 }}>メモ</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!memo.trim()) return
            const m = memo.trim()
            setMemo('')
            act(() => addMemo(engine, m))
          }}
        >
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="メモ" />{' '}
          <button type="submit">add</button>
        </form>
        <ul>
          {memos.map((m) => (
            <li key={m.id}>
              {memoTitle(m)} <button onClick={() => act(() => deleteMemo(engine, m.id))}>消す</button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: 16 }}>記録(新しい順)</h2>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{logs.join('\n')}</pre>
      </section>
    </main>
  )
}
