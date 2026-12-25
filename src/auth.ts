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

let tokenClient: google.accounts.oauth2.TokenClient | null = null
let accessToken: string | null = null
let expiresAt = 0 // ミリ秒
/** 今のトークンにカレンダーの許可も付いているか(トークンを取るまでは undefined) */
let calendar: boolean | undefined
type Got = { token: string; expiresAt: number }
/** calendar: 許可の窓の答えを待っている。答えは手元のトークンに入れずに返す */
let pending: { calendar?: boolean; resolve: (r: google.accounts.oauth2.TokenResponse) => void; reject: (e: Error) => void } | null = null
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

async function getClient() {
  if (tokenClient) return tokenClient
  await waitForGis()
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) throw new Error('.env.local に VITE_GOOGLE_CLIENT_ID がありません')
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPE,
    callback: (resp) => {
      const p = pending
      pending = null
      if (!p) return
      if (resp.error) {
        p.reject(new Error(`${resp.error}: ${resp.error_description ?? ''}`))
        return
      }
      if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) {
        p.reject(new Error('drive.file の許可がありません'))
        return
      }
      p.resolve(resp)
    },
    error_callback: (err) => {
      const p = pending
      pending = null
      p?.reject(new Error(`窓のエラー: ${err.type}`))
    },
  })
  return tokenClient
}

const gotOf = (resp: google.accounts.oauth2.TokenResponse): Got => ({ token: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 })
const hasCalendar = (resp: google.accounts.oauth2.TokenResponse) => google.accounts.oauth2.hasGrantedAllScopes(resp, ...CALENDAR_SCOPES)

async function request(prompt: 'none' | ''): Promise<string> {
  const client = await getClient()
  if (pending) throw new Error('トークンの取得中です')
  const hint = getLoginHint()
  const resp = await new Promise<google.accounts.oauth2.TokenResponse>((resolve, reject) => {
    pending = { resolve, reject }
    client.requestAccessToken(hint ? { prompt, login_hint: hint } : { prompt })
  })
  const got = gotOf(resp)
  accessToken = got.token
  expiresAt = got.expiresAt
  // 前に許可した分もいっしょに返ってくる(include_granted_scopes は初めから true)
  calendar = hasCalendar(resp)
  log(`カレンダーの許可: ${calendar ? 'あり' : 'なし'}`)
  return got.token
}

/**
 * カレンダーを読む許可の窓を開く(設定の行を押したときだけ)。両方もらえたらトークンを返し、カレンダーを外していたら null。
 * 窓を閉じたときなどは投げる。どの場合も手元のドライブのトークンには触らない(使うときは adoptToken)
 */
export async function askCalendar(): Promise<Got | null> {
  const client = await getClient()
  if (pending) throw new Error('トークンの取得中です')
  const hint = getLoginHint()
  const resp = await new Promise<google.accounts.oauth2.TokenResponse>((resolve, reject) => {
    pending = { calendar: true, resolve, reject }
    client.requestAccessToken({ prompt: '', scope: [SCOPE, ...CALENDAR_SCOPES].join(' '), ...(hint ? { login_hint: hint } : {}) })
  })
  return hasCalendar(resp) ? gotOf(resp) : null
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

/** 残りが minRemainingMs を切っていたら取り直す */
export async function ensureFresh(minRemainingMs: number): Promise<void> {
  if (accessToken && Date.now() < expiresAt - minRemainingMs) return
  if (pending?.calendar) {
    // カレンダーの許可の窓が開いたまま戻ってきた: まだ使えるなら取り直さない(窓を2つ開かない)。切れていたらドライブを先にする
    if (hasToken()) return
    const p = pending
    pending = null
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
