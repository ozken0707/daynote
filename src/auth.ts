// Google Identity Services(トークン方式)でのログイン。
// スコープは drive.file だけ。トークンはメモリにだけ持つ。
// トークン方式は取り直すたびに小さい窓を開く。確かめたいのは「押す必要のある確認が出ないか」。

const SCOPE = 'https://www.googleapis.com/auth/drive.file'

export type RefreshPrompt = 'none' | ''

type Log = (msg: string) => void

let tokenClient: google.accounts.oauth2.TokenClient | null = null
let accessToken: string | null = null
let expiresAt = 0 // ミリ秒
let loginHint: string | undefined
let refreshPrompt: RefreshPrompt = ''
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null
let log: Log = () => {}

export function setAuthLogger(fn: Log) {
  log = fn
}

export function getExpiresAt() {
  return expiresAt
}

// どのアカウントで取り直すかを Google に伝える(アカウント選びの画面を出さないため)
export function setLoginHint(email: string) {
  loginHint = email
}

export function setRefreshPrompt(p: RefreshPrompt) {
  refreshPrompt = p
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

async function request(prompt: RefreshPrompt): Promise<string> {
  const client = await getClient()
  if (pending) throw new Error('トークンの取得中です')
  return new Promise<string>((resolve, reject) => {
    pending = { resolve, reject }
    client.requestAccessToken(loginHint ? { prompt, login_hint: loginHint } : { prompt })
  })
}

export async function login(): Promise<string> {
  log('ログイン開始(prompt: "")')
  const t = await request('')
  log(`ログイン成功。期限 ${new Date(expiresAt).toLocaleTimeString()}`)
  return t
}

export async function refresh(prompt: RefreshPrompt = refreshPrompt): Promise<string> {
  log(`トークン取り直し開始(prompt: "${prompt}"、login_hint: ${loginHint ? 'あり' : 'なし'})`)
  const t = await request(prompt)
  log(`取り直し成功(prompt: "${prompt}")。新しい期限 ${new Date(expiresAt).toLocaleTimeString()}`)
  return t
}

// 期限の1分前を過ぎていたら取り直す
export async function getToken(): Promise<string> {
  if (accessToken && Date.now() < expiresAt - 60_000) return accessToken
  log('トークンが切れています')
  return refresh()
}

// 試験用: 手元のトークンを期限切れ扱いにする(Google 側のトークンはそのまま)
export function expireForTest() {
  expiresAt = 0
  log('試験用にトークンを期限切れ扱いにしました')
}

export function isLoggedIn() {
  return accessToken !== null
}
