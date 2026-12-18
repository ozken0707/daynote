// アプリ全体で1つの同期と、起動・戻ってきたときのつなぎ方(仕様書「形と同期」)。
import { useEffect, useReducer, useState } from 'react'
import { ensureFresh, getLoginHint, login, setAuthLogger, setLoginHint } from '../auth'
import { driveRemote, getUserEmail } from '../drive'
import { SyncEngine } from '../sync/engine'
import { IdbStore } from '../sync/store'
import { showNotice } from '../ui/notice'
import { REPLACED_TEXT } from '../sync/replaced'

/** 起動・戻ってきたときに、残りがこれより短ければ取り直す */
const REFRESH_IF_LESS_THAN_MS = 15 * 60_000

type LogFn = (msg: string) => void
const logSinks = new Set<LogFn>()
const log: LogFn = (m) => logSinks.forEach((fn) => fn(m))
setAuthLogger(log)

export const engine = new SyncEngine(new IdbStore(), driveRemote, { log })

engine.onReplaced((kind) => showNotice(REPLACED_TEXT[kind]))

let needLogin = false
/** 写しを読み終えたら 1。ログインして読み終えるたびに増える(開いたときの動きをもう一度出す) */
let introSeq = 0
const loginListeners = new Set<() => void>()
function bumpIntro() {
  introSeq++
  loginListeners.forEach((fn) => fn())
}
function setNeedLogin(v: boolean) {
  needLogin = v
  loginListeners.forEach((fn) => fn())
}

/** 起動したとき・戻ってきたときだけ、トークンを取り直して同期する */
export async function connectAndSync(reason: string) {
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

export async function loginAndSync() {
  try {
    await login()
    setLoginHint(await getUserEmail())
    setNeedLogin(false)
    await engine.sync()
    bumpIntro()
  } catch (e) {
    log(`ログインできませんでした: ${(e as Error).message}`)
  }
}

let started = false
function start() {
  if (started) return
  started = true
  engine.init().then(() => {
    bumpIntro()
    return connectAndSync('起動')
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') connectAndSync('戻ってきた')
  })
  window.addEventListener('online', () => {
    log('つながりました')
    engine.push()
  })
  window.addEventListener('offline', () => log('電波がありません'))
}

/** 同期の中身が変わるたびに描き直す */
export function useEngine() {
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    start()
    const unsub = engine.subscribe(rerender)
    loginListeners.add(rerender)
    return () => {
      unsub()
      loginListeners.delete(rerender)
    }
  }, [])
  return { engine, needLogin, introSeq }
}

export function useLog() {
  const [logs, setLogs] = useState<string[]>([])
  useEffect(() => {
    const fn: LogFn = (msg) => setLogs((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 200))
    logSinks.add(fn)
    return () => {
      logSinks.delete(fn)
    }
  }, [])
  return logs
}
