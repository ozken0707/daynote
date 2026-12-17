// 同期を確かめるための仮の画面(#sync で開く)。見た目は作らない。
import { useEffect, useState } from 'react'
import { expireForTest, getExpiresAt, getLoginHint, hasToken } from '../auth'
import { connectAndSync, loginAndSync, useEngine, useLog } from '../app/sync'
import { memoTitle } from '../model/files'
import { addMemo, addTask, closeTask, deleteMemo, memosOf, reopenTask, tasksOf } from '../sync/ops'

export default function SyncTest() {
  const { engine, needLogin } = useEngine()
  const logs = useLog()
  const [online, setOnline] = useState(navigator.onLine)
  const [title, setTitle] = useState('')
  const [memo, setMemo] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const log = (msg: string) => console.log(msg)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      clearInterval(timer)
    }
  }, [])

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
          {(needLogin || !getLoginHint()) && <button onClick={loginAndSync}>ログイン / つなぐ</button>}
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
