// カレンダーの許可: どうなっても、手元のドライブのトークンは残る(Google の窓は作り物)
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const DRIVE = 'https://www.googleapis.com/auth/drive.file'
const CAL = 'https://www.googleapis.com/auth/calendar.events.owned.readonly https://www.googleapis.com/auth/calendar.events.public.readonly'
type Config = google.accounts.oauth2.TokenClientConfig
type Asked = google.accounts.oauth2.OverridableTokenClientConfig

let config: Config
let asked: Asked[]
let auth: typeof import('./auth')
const answer = (scope: string, token: string) => config.callback({ access_token: token, expires_in: '3600', scope } as google.accounts.oauth2.TokenResponse)
const opened = (n: number) => vi.waitFor(() => expect(asked).toHaveLength(n))

beforeEach(async () => {
  asked = []
  vi.resetModules()
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test')
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  const oauth2 = {
    initTokenClient: (c: Config) => ((config = c), { requestAccessToken: (o: Asked) => void asked.push(o) }),
    hasGrantedAllScopes: (r: { scope: string }, ...scopes: string[]) => scopes.every((s) => r.scope.split(' ').includes(s)),
  }
  vi.stubGlobal('google', { accounts: { oauth2 } })
  vi.stubGlobal('window', { google: { accounts: { oauth2 } } })
  auth = await import('./auth')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function login(scope: string) {
  const p = auth.login()
  await opened(1)
  answer(scope, 'drive')
  await p
}

it('ログインでは今までどおり drive.file だけを聞き、カレンダーが付いてきたかを覚える', async () => {
  expect(auth.calendarGranted()).toBeUndefined()
  await login(DRIVE)
  expect(asked).toEqual([{ prompt: '' }])
  expect(config.scope).toBe(DRIVE)
  expect([auth.currentToken(), auth.calendarGranted()]).toEqual(['drive', false])
})

it('前に許可した分が取り直しで返ってきたら、許可ありになる', async () => {
  await login(`${DRIVE} ${CAL}`)
  expect(auth.calendarGranted()).toBe(true)
})

it('設定の行からは3つを合わせて聞く。もらえたら使える', async () => {
  await login(DRIVE)
  const p = auth.askCalendar()
  await opened(2)
  expect(asked[1].scope).toBe(`${DRIVE} ${CAL}`)
  answer(`${DRIVE} ${CAL}`, 'both')
  const got = await p
  expect(auth.currentToken()).toBe('drive')
  auth.adoptToken(got!)
  expect([auth.currentToken(), auth.calendarGranted()]).toEqual(['both', true])
})

it('窓を閉じても、カレンダーやドライブを外しても、手元のドライブのトークンは残る', async () => {
  await login(DRIVE)
  const close = auth.askCalendar()
  await opened(2)
  config.error_callback!({ type: 'popup_closed' } as google.accounts.oauth2.ClientConfigError)
  await expect(close).rejects.toThrow()

  const only = auth.askCalendar()
  await opened(3)
  answer(DRIVE, 'other')
  await expect(only).resolves.toBeNull()

  const without = auth.askCalendar()
  await opened(4)
  answer(CAL, 'other')
  await expect(without).rejects.toThrow()
  expect([auth.currentToken(), auth.hasToken(), auth.calendarGranted()]).toEqual(['drive', true, false])
})

it('許可の窓が開いたまま戻ってきても、窓を2つ開かない', async () => {
  await login(DRIVE)
  const p = auth.askCalendar()
  await opened(2)
  await auth.ensureFresh(2 * 3600_000)
  expect(asked).toHaveLength(2)
  answer(`${DRIVE} ${CAL}`, 'both')
  await expect(p).resolves.toMatchObject({ token: 'both' })
})

it('取り直しが重なったら1回にまとめ、失敗も同じ結果にする。終わったら次は新しく取り直す', async () => {
  const both = [auth.ensureFresh(0), auth.ensureFresh(0)]
  const failed = Promise.allSettled(both)
  await opened(1)
  config.error_callback!({ type: 'popup_closed' } as google.accounts.oauth2.ClientConfigError)
  expect((await failed).map((r) => r.status)).toEqual(['rejected', 'rejected'])
  expect(asked).toHaveLength(1)

  const again = [auth.ensureFresh(0), auth.ensureFresh(0)]
  await opened(2)
  answer(DRIVE, 'new')
  await Promise.all(again)
  expect(asked).toHaveLength(2)
  expect(auth.currentToken()).toBe('new')
})

it('カレンダーの許可の窓が開いたままドライブのトークンが切れていたら、許可をやめて取り直す', async () => {
  const ask = auth.askCalendar()
  const stopped = expect(ask).rejects.toThrow('先に取り直します')
  await opened(1)
  const fresh = auth.ensureFresh(0)
  await stopped
  await opened(2)
  answer(DRIVE, 'drive')
  await fresh
  expect(auth.currentToken()).toBe('drive')
})

it('やめたカレンダーの許可の窓から、あとで失敗や成功が来ても、取り直しに混ざらない', async () => {
  for (const late of ['closed', 'allowed'] as const) {
    asked = []
    auth.expireForTest()
    const ask = auth.askCalendar().catch(() => 'stopped')
    await opened(1)
    const old = config
    const fresh = auth.ensureFresh(0)
    await opened(2)
    if (late === 'closed') old.error_callback!({ type: 'popup_closed' } as google.accounts.oauth2.ClientConfigError)
    else old.callback({ access_token: 'old', expires_in: '3600', scope: `${DRIVE} ${CAL}` } as google.accounts.oauth2.TokenResponse)
    answer(DRIVE, `new-${late}`)
    await fresh
    expect(await ask).toBe('stopped')
    expect(auth.currentToken()).toBe(`new-${late}`)
  }
})
