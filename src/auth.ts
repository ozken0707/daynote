// Google Identity Services(トークン方式)でのログイン。必ず要るスコープは drive.file だけ。
// カレンダーを読む2つは、設定の行を押したときだけ足して聞く(askCalendar)。もらえなくてもドライブはそのまま使える。
// 仕様書「形と同期」: 取り直しは起動したときと裏から戻ってきたときだけ。操作の途中では取り直さない。
// トークン方式は取り直すたびに小さい窓が一瞬開く。

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
/** 自分のカレンダーの予定と、公開カレンダー(日本の祝日)の予定を読むだけの許可 */
const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.events.owned.readonly', 'https://www.googleapis.com/auth/calendar.events.public.readonly'] as const
const HINT_KEY = 'daynote.loginHint'

export class TokenExpiredError extends Error {
  constructor() {
    super('トークンが切れています')
    this.name = 'TokenExpiredError'
  }
}

type Log = (msg: string) => void

let accessToken: string | null = null
let expiresAt = 0 // ミリ秒
/** 今のトークンにカレンダーの許可も付いているか(トークンを取るまでは undefined) */
let calendar: boolean | undefined
type Got = { token: string; expiresAt: number }
/** 取っている最中のドライブのトークン。裏の取り直しは1つにまとめ、あとから来た取り直しも同じ結果を使う */
type Getting = { silent: boolean; startedAt: number; result: Promise<string>; resolve: (token: string) => void; reject: (e: unknown) => void }
let getting: Getting | null = null
/** 裏の取り直しがこれを過ぎても終わっていなければ、次に戻ってきたとき・電波が戻ったときに捨てて取り直す(過ぎただけでは失敗にしない) */
const STUCK_MS = 30_000

/** ドライブのトークンを取っている最中か */
export const gettingToken = () => getting !== null
/** 裏の取り直しが STUCK_MS を過ぎても残っているか(本人が見ているログインの窓は数えない) */
export const refreshStuck = () => !!getting?.silent && Date.now() - getting.startedAt > STUCK_MS
/** カレンダーの許可の窓の答えを待っている。答えは手元のトークンに入れずに返す */
let asking: { reject: (e: Error) => void } | null = null
let log: Log = () => {}

export function setAuthLogger(fn: Log) {
  log = fn
}

export function getExpiresAt() {
  return expiresAt
}

/** どのアカウントで取り直すか。次に開いたときも使えるよう端末に覚える */
export function getLoginHint(): string | null {
  return localStorage.getItem(HINT_KEY)
}
export function setLoginHint(email: string) {
  localStorage.setItem(HINT_KEY, email)
}
export function forgetLoginHint() {
  localStorage.removeItem(HINT_KEY)
}

async function waitForGis(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (window.google?.accounts?.oauth2) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Google Identity Services を読み込めませんでした')
}

/** Google の窓を開いて答えを待つ。答えが別の窓のものと混ざらないよう、開くたびに受け取り口を作る。答えが来なければ終わらない */
function openWindow(options: google.accounts.oauth2.OverridableTokenClientConfig): Promise<google.accounts.oauth2.TokenResponse> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) throw new Error('.env.local に VITE_GOOGLE_CLIENT_ID がありません')
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) reject(new Error(`${resp.error}: ${resp.error_description ?? ''}`))
        else if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) reject(new Error('drive.file の許可がありません'))
        else resolve(resp)
      },
      error_callback: (err) => reject(new Error(`窓のエラー: ${err.type}`)),
    })
    const hint = getLoginHint()
    client.requestAccessToken({ ...options, ...(hint ? { login_hint: hint } : {}) })
  })
}

const gotOf = (resp: google.accounts.oauth2.TokenResponse): Got => ({ token: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 })
const hasCalendar = (resp: google.accounts.oauth2.TokenResponse) => google.accounts.oauth2.hasGrantedAllScopes(resp, ...CALENDAR_SCOPES)

/**
 * ドライブのトークンを取る。裏の取り直しが残っていたら捨てて新しい窓を開き(ログインのボタンが押された・取り直しが止まっている)、
 * 待っていたほうには新しい窓の結果を渡す(捨てた窓の答えがあとから来ても使わない)
 */
function request(prompt: 'none' | ''): Promise<string> {
  const before = getting
  if (asking || (before && !before.silent)) return Promise.reject(new Error('トークンの取得中です'))
  let resolve!: Getting['resolve']
  let reject!: Getting['reject']
  const result = new Promise<string>((res, rej) => {
    resolve = res
    reject = rej
  })
  const me: Getting = { silent: prompt === 'none', startedAt: Date.now(), result, resolve, reject }
  getting = me
  if (before) result.then(before.resolve, before.reject)
  void obtain(prompt, me)
  return result
}

async function obtain(prompt: 'none' | '', me: Getting) {
  try {
    await waitForGis()
    if (getting !== me) return
    const resp = await openWindow({ prompt })
    if (getting !== me) return
    const got = gotOf(resp)
    accessToken = got.token
    expiresAt = got.expiresAt
    // 前に許可した分もいっしょに返ってくる(include_granted_scopes は初めから true)
    calendar = hasCalendar(resp)
    log(`カレンダーの許可: ${calendar ? 'あり' : 'なし'}`)
    getting = null
    me.resolve(got.token)
  } catch (e) {
    if (getting !== me) return
    getting = null
    me.reject(e)
  }
}

/**
 * カレンダーを読む許可の窓を開く(設定の行を押したときだけ)。両方もらえたらトークンを返し、カレンダーを外していたら null。
 * 窓を閉じたときなどは投げる。どの場合も手元のドライブのトークンには触らない(使うときは adoptToken)
 */
export async function askCalendar(): Promise<Got | null> {
  await waitForGis()
  if (getting || asking) throw new Error('トークンの取得中です')
  let me!: { reject: (e: Error) => void }
  const cancelled = new Promise<never>((_, reject) => {
    me = { reject }
  })
  asking = me
  try {
    const resp = await Promise.race([openWindow({ prompt: '', scope: [SCOPE, ...CALENDAR_SCOPES].join(' ') }), cancelled])
    return hasCalendar(resp) ? gotOf(resp) : null
  } finally {
    if (asking === me) asking = null
  }
}

/** askCalendar でもらったトークンに替える(ドライブとカレンダーの両方に使える) */
export function adoptToken(got: Got) {
  accessToken = got.token
  expiresAt = got.expiresAt
  calendar = true
}

export const calendarGranted = () => calendar

/** ボタンから呼ぶ最初のログイン */
export async function login(): Promise<string> {
  log('ログイン開始(prompt: "")')
  const t = await request('')
  log(`ログイン成功。期限 ${new Date(expiresAt).toLocaleTimeString()}`)
  return t
}

/** 窓を出さずに取り直す(起動したとき・戻ってきたときだけ呼ぶ) */
export async function refresh(): Promise<string> {
  log('トークン取り直し開始(prompt: "none")')
  const t = await request('none')
  log(`取り直し成功。新しい期限 ${new Date(expiresAt).toLocaleTimeString()}`)
  return t
}

/** 残りが minRemainingMs を切っていたら取り直す。もう取っている最中なら、止まっていない限り、窓を2つ開かずに同じ結果を使う(失敗も同じ) */
export async function ensureFresh(minRemainingMs: number): Promise<void> {
  if (accessToken && Date.now() < expiresAt - minRemainingMs) return
  if (getting && !refreshStuck()) {
    await getting.result
    return
  }
  if (asking) {
    // カレンダーの許可の窓が開いたまま戻ってきた: まだ使えるなら取り直さない(窓を2つ開かない)。切れていたらドライブを先にする
    if (hasToken()) return
    const p = asking
    asking = null
    p.reject(new Error('ドライブのトークンを先に取り直します'))
  }
  await refresh()
}

/** 操作の途中で使う。切れていても取り直さない */
export function currentToken(): string {
  if (accessToken && Date.now() < expiresAt - 60_000) return accessToken
  throw new TokenExpiredError()
}

/** ログアウト: 手元のトークンを捨てる(Google 側の許可は取り消さないので、次のログインで許可をもう一度聞かれない) */
export function dropToken() {
  accessToken = null
  expiresAt = 0
  calendar = undefined
}

export function markExpired() {
  expiresAt = 0
}

// 試験用: 手元のトークンを期限切れ扱いにする(Google 側のトークンはそのまま)
export function expireForTest() {
  expiresAt = 0
  log('試験用にトークンを期限切れ扱いにしました')
}

export function hasToken() {
  return accessToken !== null && Date.now() < expiresAt - 60_000
}
