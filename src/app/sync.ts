// アプリ全体で1つの同期と、起動・戻ってきたときのつなぎ方(仕様書「形と同期」)。
import { useEffect, useReducer, useState } from 'react'
import { dropToken, ensureFresh, forgetLoginHint, getLoginHint, gettingToken, login, refreshStuck, setAuthLogger, setLoginHint } from '../auth'
import { driveRemote, getUserEmail, onDriveAnswered } from '../drive'
import { classifyError, SyncEngine } from '../sync/engine'
import { events, setEventsLogger } from './events'
import { place } from './place'
import { ANSWER_WAIT_MS, bandOf, busyNow, DRIVE_RETRIES, FIX_FAILED, giveUpLoading, loadingEndsAfterSync, nextDriveFails, showLoading } from './status'
import { IdbStore } from '../sync/store'
import { showNotice } from '../ui/notice'
import { REPLACED_TEXT, shownOrderChanged, shownTaskOrderChanged, type ShownRepeat } from '../sync/replaced'
import { alignKids, repeatsOf, tasksOf } from '../sync/ops'
import { taskIdOfKey } from '../list/rowKey'
import { allowCoverAfterLogin, coverDue } from './opening'
import { makeReturnGate } from './returnGate'

/** 起動・戻ってきたときに、残りがこれより短ければ取り直す */
const REFRESH_IF_LESS_THAN_MS = 15 * 60_000

type LogFn = (msg: string) => void
const logSinks = new Set<LogFn>()
export const log: LogFn = (m) => logSinks.forEach((fn) => fn(m))
setAuthLogger(log)
setEventsLogger(log)

export const engine = new SyncEngine(new IdbStore(place.db), driveRemote, { log, rootName: place.root })

engine.onReplaced((kind, mine) => {
  // 並び順は、今見ている画面(今日・すべて)の繰り返しの並びが実際に変わったときだけ知らせる
  if (kind === 'repeatOrder' && !shownOrderChanged(shownRepeats(), repeatsOf(engine), mine, engine.getDoc('repeatOrder')?.text ?? '')) return
  if (kind === 'taskOrder' && !shownTaskOrderChanged(shownTaskRanges(), tasksOf(engine), mine, engine.getDoc('taskOrder')?.text ?? '')) return
  showNotice(REPLACED_TEXT[kind])
})

// 子のエリア・テーマは親と同じ。前に作った子や、別の端末で親を直したときに違っていたら、親に合わせて直す
// (読み込み・同期の途中では書かないよう、中身が変わったあとに少し置いてから確かめる)
let alignTimer: ReturnType<typeof setTimeout> | undefined
engine.subscribe(() => {
  clearTimeout(alignTimer)
  alignTimer = setTimeout(() => {
    alignKids(engine)
      .then((wrote) => (wrote ? engine.push() : undefined))
      .catch((e) => console.error(e))
  }, 300)
})

/** 今の画面に出ている繰り返しの行(出ている画面だけが .page の中にある) */
function shownRepeats(): ShownRepeat[] {
  return [...document.querySelectorAll<HTMLElement>('.page [data-key^="repeat:"]')].map((el) => ({
    id: el.dataset.key!.slice('repeat:'.length),
    group: el.dataset.group,
  }))
}

/** 今の画面(今日・すべて・詳細シート)に出ている、並べ替えられるタスクの範囲ごとの行 */
function shownTaskRanges(): string[][] {
  const ranges = new Map<Element, Map<string, string[]>>()
  for (const el of document.querySelectorAll<HTMLElement>('[data-group][data-key^="task:"], [data-group][data-move^="task:"]')) {
    const box = el.parentElement
    if (!box) continue
    const byGroup = ranges.get(box) ?? new Map<string, string[]>()
    ranges.set(box, byGroup)
    const id = taskIdOfKey((el.dataset.move ?? el.dataset.key)!)
    byGroup.set(el.dataset.group!, [...(byGroup.get(el.dataset.group!) ?? []), id])
  }
  return [...ranges.values()].flatMap((m) => [...m.values()])
}

let needLogin = false
/** 端末の写しを読み終えた */
let initDone = false
/** 開いたときの読み込み中の画面を終えた(ドライブと合わせ終えた、または電波がなく写しを出した) */
let loadingDone = false
/** 開いたときに、ドライブから返事が来た */
let connected = false
/** 開いたとき10秒待っても返事が無く、前の分を出した(送っていない変更があれば、合わせ終えるまで電波なしの帯を出す) */
let slowConnect = false
/** つなぎ直している数(重なることがあるので数える)。0 でなければ、つなぎ直している最中 */
let connects = 0
/** つなぎ直し始めて10秒たっても、ドライブから返事が無い */
let noAnswer = false
let answerTimer: ReturnType<typeof setTimeout> | undefined
/** 最後につなぎに行ったとき、電波の理由で失敗した */
let unreachable = false
/** 裏に行った・ほかのウィンドウに移ったまま、まだ戻ってきていない(「見えた」と focus が続けて来ても、戻ってきたのは1回と数える) */
let away = false
/** つなぎ直し・送信の途中で戻ってきた印。それが終わったら、成功でも失敗でも消す */
let backMidway = false
/** トークンを確かめている途中のつなぎ直しの数(このあと同期が続く) */
let checkingToken = 0
/** 途中で戻ってきた失敗のやり直しをしている最中(この間に戻ってきても印を付けない。やり直しは1回だけ) */
let retryingBack = false
onDriveAnswered(() => {
  connected = true
  stopWaiting()
})

/** 返事を待つのをやめる(返事が来た・つなぎ終えた)。出していた帯も消す */
function stopWaiting() {
  clearTimeout(answerTimer)
  answerTimer = undefined
  if (!noAnswer) return
  noAnswer = false
  notify()
}

/** 返事を待ち始める。来ないまま10秒たったら電波なしの帯を出し、開いたときなら同時に前の分も出す */
function startWaiting() {
  // 開いたときは、ここから返事が来たかを見る(前の同期に来た返事は数えない)
  if (!loadingDone) connected = false
  answerTimer = setTimeout(() => {
    answerTimer = undefined
    log(`${ANSWER_WAIT_MS / 1000}秒待っても、ドライブから返事がありません`)
    noAnswer = true
    // 開いたときなら、読み込み中の画面もここでやめて前の分を出す(帯と同時。帯の無い前の分を挟まないよう、noAnswer のあとに呼ぶ)
    if (!loadingDone && giveUpLoading({ connected, hasCopy: hasCopy() })) {
      log('写しを出します')
      slowConnect = true
      finishLoading()
    }
    notify()
  }, ANSWER_WAIT_MS)
}

/** つなぎ直す。終わるまで(失敗して抜けたときも)を「つなぎ直している最中」にする */
async function connecting(run: () => Promise<void>) {
  connects++
  // 新しくつなぎに行くなら、前の失敗のやり直しは要らない
  backMidway = false
  // 重なったら、あとから始めたほうから数え直す(裏にいた間に過ぎた時間で帯を出さない)
  stopWaiting()
  startWaiting()
  notify()
  try {
    await run()
  } finally {
    connects--
    if (!connects) stopWaiting()
    notify()
  }
}

/** 起動したときに電波がなく、トークンを取りに行けなかった(つながったら取りに行く) */
let deferredConnect = false
let online = typeof navigator === 'undefined' ? true : navigator.onLine
/** 電波が戻ったあと、送り終えるまで電波なしの帯を残す(送っていない変更があるときだけ) */
let reconnecting = false
/** 電波が戻った。開いている途中(読み込み中の画面)なら、まだ残す帯が無いので印を付けない */
function markReconnecting() {
  if (loadingDone) reconnecting = true
}
/** 端末に電波があるかを取り直す(裏にいた間の online・offline は届かないことがある) */
function readOnline() {
  if (online === navigator.onLine) return
  online = navigator.onLine
  if (online) markReconnecting()
  notify()
}
/** 待てば直りそうなドライブの失敗が続いた回数 */
let driveFails = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined
let fixing = false
/** 写しを読み終えたら 1。ログインして読み終えるたびに増える(開いたときの動きをもう一度出す) */
let introSeq = 0
const loginListeners = new Set<() => void>()
function bumpIntro() {
  introSeq++
  loginListeners.forEach((fn) => fn())
}
function notify() {
  loginListeners.forEach((fn) => fn())
}
function setNeedLogin(v: boolean) {
  needLogin = v
  if (v) slowConnect = false
  // ログインが要るとわかったら、写しがあれば読み込み中の画面をやめて写しを出す(前と同じ)
  if (v && initDone && hasCopy()) finishLoading()
  notify()
}

/** 電波がないときの失敗か(トークンを取りに行けなかったときなど) */
function looksOffline(e: unknown) {
  return !navigator.onLine || classifyError(e).kind === 'network' || /Google Identity Services を読み込めません/.test((e as Error)?.message ?? '')
}

/**
 * つなぎ直し・送信を1つ終えた。途中で戻ってきていて、それが電波の理由で失敗し、端末に電波があれば、1回だけすぐやり直す
 * (裏にいた間に止められた通信の失敗は、戻った直後に届く)。帯を挟まないよう、描き直しを知らせる前に呼ぶ。
 * やり直しを始めたら true(読み込み中の画面をやめるかは、呼んだ側で決めずに、やり直しの結果に任せる)
 */
function endOfWork(): boolean {
  // 戻ってきたときにトークンを確かめていたつなぎ直しが残っていれば、それが終わるまで決めない
  if (!backMidway || checkingToken) return false
  backMidway = false
  // 次の同期がもう待っていれば、それがやり直しになる
  if (!unreachable || !navigator.onLine || engine.syncWaiting()) return false
  // 読み込み中の画面のままやり直すので、送っていない変更があっても、最初の失敗で帯を出さない
  if (!loadingDone) unreachable = false
  retryingBack = true
  void connectAndSync('途中で戻ってきたので、やり直し').finally(() => {
    retryingBack = false
  })
  return true
}

/**
 * 開いている途中(読み込み中の画面)で電波の理由で失敗したとき、次のつなぎ直しがもう始まっている・待っているか。
 * true なら読み込み中の画面をやめず、帯も出さず、最後のつなぎ直しの結果で決める(backMidway は connecting() が消すので見ない)
 */
function leaveToNext(): boolean {
  if (loadingDone || !navigator.onLine) return false
  // トークンを確かめている途中のものは、このあと同期が続く
  if (!checkingToken && !engine.syncWaiting()) return false
  unreachable = false
  // 失敗した同期に返事が来て、待つのをやめていたら、次の返事を待ち直す(数えている途中なら、そのまま続ける)
  if (connects && !answerTimer && !noAnswer) startWaiting()
  return true
}

/** 同期を1回終えたあとに、帯のための覚え書きを進める。待てば直りそうな失敗は、少し待って黙ってやり直す */
function afterSync() {
  const f = engine.getState().failure
  clearTimeout(retryTimer)
  unreachable = f?.kind === 'network'
  if (!unreachable) reconnecting = false
  slowConnect = false
  const next = nextDriveFails(driveFails, f)
  driveFails = next.fails
  if (next.delay) {
    log(`ドライブが受け付けないので、${next.delay / 1000}秒後にやり直します`)
    retryTimer = setTimeout(() => engine.sync(), next.delay)
  }
  const goesOn = endOfWork() || (f?.kind === 'network' && leaveToNext())
  if (!goesOn && getLoginHint() && !needLogin) markFirstSync()
  notify()
}

// どの画面から送ったときも(engine.push())、1回終えるたびに覚え書きを進める
let wasSyncing = false
engine.subscribe(() => {
  const now = engine.getState().syncing
  if (wasSyncing && !now) afterSync()
  wasSyncing = now
})

/** 読み込み中の画面をやめて一覧を出す(開いたときの動きもここから) */
function finishLoading() {
  if (loadingDone) return
  loadingDone = true
  bumpIntro()
}

/** 同期を1回終えたら、読み込み中の画面をやめるか決める(電波がなく写しも無ければ、つながるまで出したまま) */
function markFirstSync() {
  if (loadingDone || !initDone) return
  if (loadingEndsAfterSync({ failure: engine.getState().failure, hasCopy: hasCopy() })) finishLoading()
}

function hasCopy() {
  return engine.indexCount() > 0 || engine.liveDocs().length > 0
}

/** 戻ってきたときの同期を、前の同期から60秒たつまで飛ばす */
const returnGate = makeReturnGate()
const BACK = '戻ってきた'

/**
 * 起動したとき・戻ってきたとき(つながったときも)だけ、トークンを取り直して同期する。
 * 戻ってきたは、前の同期(起動・戻ってきた・つながった・ログイン)から60秒たっていなければ飛ばす。
 * ただし、止まったままの取り直しが残っているとき・前のつなぎ直しが電波の理由で失敗したままのときは、60秒以内でも行う
 */
export async function connectAndSync(reason: string) {
  const returned = reason === BACK && away
  if (reason === BACK) {
    away = false
    readOnline()
  }
  // もうつなぎ直している最中なら、重ねない(見えたのと focus は続けて来る。unreachable は合わせ終わるまで残る)
  const retry = refreshStuck() || (unreachable && !connects)
  if (reason === BACK && !retry) {
    if (!returnGate.allow(Date.now())) {
      if (returned && !retryingBack && (connects || engine.getState().syncing)) backMidway = true
      return
    }
  } else returnGate.mark(Date.now())
  if (!getLoginHint()) {
    setNeedLogin(true)
    return
  }
  // 電波がなければトークンを取りに行かない(写しのまま使い、つながったら取りに行く)
  if (!navigator.onLine) {
    log(`${reason}: 電波がないので、写しのまま使います`)
    deferredConnect = true
    // 写しがあれば読み込み中の画面をやめて前の分を出す(電波なしの帯が出る)
    if (hasCopy()) finishLoading()
    events.missed()
    notify()
    return
  }
  log(`${reason}: 同期します`)
  await connecting(refreshAndSync)
}

async function refreshAndSync() {
  checkingToken++
  try {
    await ensureFresh(REFRESH_IF_LESS_THAN_MS)
    checkingToken--
    setNeedLogin(false)
  } catch (e) {
    checkingToken--
    log(`取り直せませんでした: ${(e as Error).message}`)
    events.missed()
    const cut = looksOffline(e)
    unreachable = cut
    const goesOn = endOfWork() || (cut && leaveToNext())
    if (cut) {
      deferredConnect = true
      if (!goesOn && hasCopy()) finishLoading()
      notify()
      return
    }
    setNeedLogin(true)
    return
  }
  deferredConnect = false
  // 予定はタスクの同期を待たせない
  void events.read()
  // 読み込み中の画面をやめるかは afterSync で決める
  await engine.sync()
}

export async function loginAndSync() {
  try {
    // ログインの窓が閉じて focus が戻っても、戻ってきたの同期を重ねない
    returnGate.mark(Date.now())
    await login()
    setLoginHint(await getUserEmail())
    // その日まだ表紙を出していなければ、ログインのあとの読み込みで表紙を出してめくる
    allowCoverAfterLogin()
    if (coverDue()) loadingDone = false
    setNeedLogin(false)
    void events.read()
    await engine.sync()
    // ログインして読み終えるたびに、開いたときの動きをもう一度出す
    loadingDone = true
    bumpIntro()
  } catch (e) {
    log(`ログインできませんでした: ${(e as Error).message}`)
  }
}

/** 設定の calendar の行。off なら許可の窓を開き、on ならこの端末で出すのをやめる */
export async function toggleEvents() {
  if (events.getState().on) return events.turnOff()
  // 窓が閉じて focus が戻っても、戻ってきたの同期を重ねない
  returnGate.mark(Date.now())
  await events.turnOn()
  returnGate.mark(Date.now())
}

/**
 * log out。送っていない変更があれば先に送ってみて、送れなければログアウトしない(変更が消えないように)。
 * 返すのは送れずに残った数(0 ならログアウトした)。ログアウトすると端末の写しも消し、ログイン画面に戻る
 */
export async function logout(): Promise<number> {
  if (engine.pendingCount()) await engine.push()
  const left = engine.pendingCount()
  if (left) return left
  dropToken()
  forgetLoginHint()
  await events.clear()
  await engine.reset()
  unreachable = false
  backMidway = false
  loadingDone = false
  log('ログアウトしました')
  setNeedLogin(true)
  return 0
}

let started = false
export function start() {
  if (started) return
  started = true
  void events.init()
  engine.init().then(() => {
    initDone = true
    // 写しがあっても、ドライブと合わせ終わるまで読み込み中の画面(電波がなければ connectAndSync ですぐ写しを出す)
    notify()
    return connectAndSync('起動')
  })
  // 戻ってきた: スマホは裏から前に出たとき、パソコンはほかのウィンドウから戻ったとき(見えたままでも)。続けて来ても1回
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') connectAndSync(BACK)
    else away = true
  })
  window.addEventListener('focus', () => {
    if (document.visibilityState === 'visible') connectAndSync(BACK)
  })
  window.addEventListener('blur', () => {
    away = true
  })
  window.addEventListener('online', () => {
    log('つながりました')
    online = true
    markReconnecting()
    notify()
    // 起動したときに取りに行けなかったトークンは、ここで取りに行く。取り直しの最中なら、それを待ってから同期する(止まっていれば取り直す)。あとは送れていない変更を送り、新しいものを読む
    if (deferredConnect || gettingToken()) connectAndSync('つながった')
    else {
      void events.read()
      void connecting(() => engine.sync())
    }
  })
  window.addEventListener('offline', () => {
    log('電波がありません')
    online = false
    // 開いている途中で切れたときも、写しがあれば待たずに前の分を出す(帯と同時)
    if (initDone && getLoginHint() && hasCopy()) finishLoading()
    notify()
  })
}

/** 状態表示: 出す帯と読み込み中の画面 */
export function useStatus() {
  useEngine()
  return readStatus()
}

/** 今の状態表示(描かずに確かめるテストからも読む) */
export function readStatus() {
  const st = engine.getState()
  const band = bandOf({
    online,
    reconnecting,
    connecting: connects > 0,
    slowConnect,
    noAnswer,
    unreachable,
    loggedIn: !!getLoginHint(),
    needLogin,
    pending: engine.pendingCount(),
    failure: st.failure,
    driveFails,
  })
  const loading = showLoading({ initDone, loggedIn: !!getLoginHint(), needLogin, loadingDone })
  // 裏でつなぎ直している・合わせている・書き込んでいる間。出すのは1秒続いてから(BusySpinner)
  const busy = busyNow({ syncing: st.syncing, connecting: connects > 0, loading })
  // initDone: 端末の写しを読み終えた(ここまではログインが要るかがまだ分からない)
  return { band, loading, fixing, busy, needLogin, initDone }
}

/**
 * 保存できない帯の直すボタン。ログインが切れていたらログインし直し、ドライブが受け付けないときはもう一度送る。
 * 直らなかったら帯はそのまま残し、下の帯に理由を5秒出す
 */
export async function fixSaving(kind: 'auth' | 'drive') {
  if (fixing) return
  fixing = true
  notify()
  try {
    if (kind === 'auth') {
      try {
        await login()
        setNeedLogin(false)
      } catch (e) {
        log(`ログインできませんでした: ${(e as Error).message}`)
        showNotice(FIX_FAILED.auth)
        return
      }
      deferredConnect = false
      void events.read()
      await engine.sync()
      if (engine.getState().failure?.kind === 'auth') showNotice(FIX_FAILED.auth)
      return
    }
    driveFails = 0
    await engine.sync()
    const f = engine.getState().failure
    if (f?.kind === 'drive') {
      // 押しても直らなければ、帯は出したままにする(黙ってやり直すのも止める)
      clearTimeout(retryTimer)
      driveFails = DRIVE_RETRIES
      showNotice(FIX_FAILED.drive)
    }
  } finally {
    fixing = false
    notify()
  }
}

/** 描き直すきっかけ(同期の中身・状態表示が変わるたび)。描かずに確かめるテストからも使う */
export function onStatus(fn: () => void) {
  const unsub = engine.subscribe(fn)
  loginListeners.add(fn)
  return () => {
    unsub()
    loginListeners.delete(fn)
  }
}

/** 同期の中身が変わるたびに描き直す */
export function useEngine() {
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    start()
    return onStatus(rerender)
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
