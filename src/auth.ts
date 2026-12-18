// Google Identity Services(トークン方式)でのログイン。スコープは drive.file だけ。
// 仕様書「形と同期」: 取り直しは起動したときと裏から戻ってきたときだけ。操作の途中では取り直さない。
// トークン方式は取り直すたびに小さい窓が一瞬開く。

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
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
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null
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
      accessToken = resp.access_token
      expiresAt = Date.now() + Number(resp.expires_in) * 1000
      p.resolve(resp.access_token)
    },
    error_callback: (err) => {
      const p = pending
      pending = null
      p?.reject(new Error(`窓のエラー: ${err.type}`))
    },
  })
  return tokenClient
}

async function request(prompt: 'none' | ''): Promise<string> {
  const client = await getClient()
  if (pending) throw new Error('トークンの取得中です')
  const hint = getLoginHint()
  return new Promise<string>((resolve, reject) => {
    pending = { resolve, reject }
    client.requestAccessToken(hint ? { prompt, login_hint: hint } : { prompt })
  })
}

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
