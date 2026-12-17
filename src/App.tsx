// 最初の一歩: ログイン → daynote/tasks を探す・作る → 1件書く → 読み戻す。
// 確かめるための仮の画面。見た目は作らない。
import { useEffect, useState } from 'react'
import {
  expireForTest,
  getExpiresAt,
  isLoggedIn,
  login,
  refresh,
  setAuthLogger,
  setLoginHint,
  setRefreshPrompt,
  type RefreshPrompt,
} from './auth'
import { createTextFile, ensureFolder, getUserEmail, readTextFile, type EnsureResult } from './drive'
import { newTaskMarkdown } from './task'

type Result = {
  daynote: EnsureResult
  tasks?: EnsureResult
  file?: { id: string; name: string }
  content?: string
}

function describe(label: string, r: EnsureResult) {
  if (r.status === 'multiple') {
    return `${label}: ${r.folders.length}つ見つかりました(止めました)\n` +
      r.folders.map((f) => `  - ${f.id}(作成 ${f.createdTime})`).join('\n')
  }
  return `${label}: ${r.status === 'found' ? '見つけた' : '作った'} / id ${r.folder.id}`
}

export default function App() {
  const [logs, setLogs] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [expires, setExpires] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [email, setEmail] = useState('')
  const [mode, setMode] = useState<RefreshPrompt>('')

  const log = (msg: string) =>
    setLogs((l) => [...l, `${new Date().toLocaleTimeString()}  ${msg}`])

  useEffect(() => {
    setAuthLogger(log)
    const t = setInterval(() => {
      setNow(Date.now())
      setExpires(getExpiresAt())
    }, 1000)
    return () => clearInterval(t)
  }, [])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      log(`エラー: ${(e as Error).message}`)
    } finally {
      setBusy(false)
      setExpires(getExpiresAt())
    }
  }

  const loginAndWrite = () =>
    run(async () => {
      if (!isLoggedIn()) {
        await login()
        const e = await getUserEmail()
        setLoginHint(e)
        setEmail(e)
        log('ログインしたアカウントを login_hint に入れました')
      }
      log('マイドライブ/daynote を探します')
      const daynote = await ensureFolder('daynote', 'root')
      log(describe('daynote', daynote))
      if (daynote.status === 'multiple') {
        setResult({ daynote })
        return
      }
      const tasks = await ensureFolder('tasks', daynote.folder.id)
      log(describe('tasks', tasks))
      if (tasks.status === 'multiple') {
        setResult({ daynote, tasks })
        return
      }
      const { id, md } = newTaskMarkdown('接続テスト')
      const file = await createTextFile(`${id}.md`, tasks.folder.id, md)
      log(`書きました: ${file.name}(file id ${file.id})`)
      const content = await readTextFile(file.id)
      log('読み戻しました')
      setResult({ daynote, tasks, file, content })
    })

  const reread = () =>
    run(async () => {
      if (!result?.file) return
      const content = await readTextFile(result.file.id)
      log('もう一度読み戻しました')
      setResult({ ...result, content })
    })

  const left = expires ? Math.round((expires - now) / 1000) : null

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16, maxWidth: 720 }}>
      <h1 style={{ fontSize: 20 }}>daynote 接続テスト</h1>

      <p>
        <button disabled={busy} onClick={loginAndWrite}>
          {isLoggedIn() ? 'もう1件書いて読み戻す' : 'ログインして 1件書く'}
        </button>
      </p>

      <section>
        <h2 style={{ fontSize: 16 }}>トークン</h2>
        <p>
          {left === null
            ? 'まだありません'
            : `期限 ${new Date(expires).toLocaleTimeString()}(残り ${
                left > 0 ? `${Math.floor(left / 60)}分${left % 60}秒` : '切れています'
              })`}
        </p>
        {email && <p>アカウント: {email}</p>}
        <p>
          切れたときの取り直し方:{' '}
          {(['', 'none'] as const).map((p) => (
            <label key={p} style={{ marginRight: 12 }}>
              <input
                type="radio"
                checked={mode === p}
                onChange={() => {
                  setMode(p)
                  setRefreshPrompt(p)
                }}
              />{' '}
              {p === '' ? '空' : 'none'}
            </label>
          ))}
        </p>
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button disabled={busy || !result?.file} onClick={reread}>
            同じファイルを読み戻す
          </button>
          <button disabled={busy || !isLoggedIn()} onClick={() => run(async () => { await refresh('none') })}>
            今すぐ取り直す(none)
          </button>
          <button disabled={busy || !isLoggedIn()} onClick={() => run(async () => { await refresh('') })}>
            今すぐ取り直す(空)
          </button>
          <button disabled={busy || !isLoggedIn()} onClick={() => { expireForTest(); setExpires(0) }}>
            期限切れにする(試験用)
          </button>
        </p>
      </section>

      {result && (
        <section>
          <h2 style={{ fontSize: 16 }}>結果</h2>
          <pre style={{ whiteSpace: 'pre-wrap' }}>
            {describe('daynote', result.daynote)}
            {result.tasks ? '\n' + describe('tasks', result.tasks) : ''}
            {result.file ? `\nファイル: ${result.file.name}(id ${result.file.id})` : ''}
          </pre>
          {result.content !== undefined && (
            <>
              <h3 style={{ fontSize: 14 }}>読み戻した中身</h3>
              <pre style={{ background: '#f4f4f4', padding: 8 }}>{result.content}</pre>
            </>
          )}
        </section>
      )}

      <section>
        <h2 style={{ fontSize: 16 }}>記録</h2>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{logs.join('\n')}</pre>
      </section>
    </main>
  )
}
