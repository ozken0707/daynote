// 「戻ってきた」と「電波が戻った」が重なったときのトークンの取り直し。
// auth.ts は本物を使い、Google の窓・端末・ドライブだけを偽物にする
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FakeDrive } from '../sync/fakeRemote'

const h = vi.hoisted(() => ({ drive: null as unknown as FakeDrive, answered: () => {} }))

vi.mock('../drive', () => ({
  driveRemote: new Proxy({}, {
    get: (_, name: string) => async (...args: unknown[]) => {
      h.answered()
      return (h.drive as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args)
    },
  }),
  getUserEmail: async () => 'me',
  onDriveAnswered: (fn: () => void) => void (h.answered = fn),
}))
vi.mock('../sync/store', async (orig) => {
  const m = await orig<typeof import('../sync/store')>()
  return { ...m, IdbStore: m.MemoryStore }
})
vi.mock('./events', () => ({
  events: { init: async () => {}, read: async () => {}, missed: () => {} },
  setEventsLogger: () => {},
}))

type Config = google.accounts.oauth2.TokenClientConfig
/** 開いた Google の窓(順に) */
let windows: { prompt?: string; config: Config }[]
const nav = { onLine: true }
let win: EventTarget
let doc: EventTarget
let sync: typeof import('./sync')

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const allow = (n: number) => windows[n].config.callback({ access_token: `t${n}`, expires_in: '3600', scope: windows[n].config.scope } as google.accounts.oauth2.TokenResponse)
const refuse = (n: number) => windows[n].config.callback({ error: 'interaction_required' } as google.accounts.oauth2.TokenResponse)
const comeBack = () => doc.dispatchEvent(new Event('visibilitychange'))

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test')
  windows = []
  nav.onLine = true
  const oauth2 = {
    initTokenClient: (config: Config) => ({ requestAccessToken: (o: { prompt?: string }) => void windows.push({ prompt: o.prompt, config }) }),
    hasGrantedAllScopes: (r: { scope: string }, ...scopes: string[]) => scopes.every((s) => r.scope.split(' ').includes(s)),
  }
  win = Object.assign(new EventTarget(), { google: { accounts: { oauth2 } } })
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelectorAll: () => [] })
  vi.stubGlobal('google', { accounts: { oauth2 } })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', nav)
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'daynote.loginHint' ? 'me' : null), setItem: () => {}, removeItem: () => {} })
  const { FakeDrive } = await import('../sync/fakeRemote')
  h.drive = new FakeDrive()
  sync = await import('./sync')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** 電波なしで開き、送っていない変更が1件ある。60秒より後に戻ってきて、「戻ってきた」と「電波が戻った」が続けて来る */
async function overlapped() {
  const { addTask } = await import('../sync/ops')
  await sync.engine.init()
  await sync.engine.sync()
  await addTask(sync.engine, '写し')
  await sync.engine.push()
  nav.onLine = false
  sync.start()
  win.dispatchEvent(new Event('offline'))
  await tick(10)
  await addTask(sync.engine, '電波なしで足した')
  expect(sync.readStatus().band).toEqual({ kind: 'offline', pending: 1 })
  await tick(61_000)
  nav.onLine = true
  comeBack()
  await tick()
  win.dispatchEvent(new Event('online'))
  await tick(10)
}

describe('「戻ってきた」と「電波が戻った」が重なったとき', () => {
  it('取り直しは1回で、送っていない変更があってもログイン切れの帯は出さない', async () => {
    await overlapped()
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 1 }, needLogin: false, busy: true })
    expect(windows).toHaveLength(1)
    allow(0)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
    expect(sync.engine.pendingCount()).toBe(0)
    expect(windows).toHaveLength(1)
  })

  it('先の取り直しがログイン切れで失敗したら、両方失敗になって帯が出る。次に戻ってきたときは取り直せる', async () => {
    await overlapped()
    refuse(0)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'auth', pending: 1 }, needLogin: true, busy: false })
    expect(windows).toHaveLength(1)
    await tick(61_000)
    comeBack()
    await tick(10)
    expect(windows).toHaveLength(2)
    allow(1)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
    expect(sync.engine.pendingCount()).toBe(0)
  })
})

describe('裏の取り直しの最中に、ログインのボタンを押したとき', () => {
  it('待たずにログインの窓を開き、待っていたほうもログインの結果を使う', async () => {
    await overlapped()
    const fixing = sync.fixSaving('auth')
    await tick()
    expect(windows.map((w) => w.prompt)).toEqual(['none', ''])
    // 裏の取り直しの答えがあとから来ても、ログインを邪魔しない
    refuse(0)
    await tick(10)
    expect(sync.readStatus().needLogin).toBe(false)
    allow(1)
    await fixing
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
    expect(sync.engine.pendingCount()).toBe(0)
  })

  it('ログインの窓を閉じたら、待っていたほうも失敗で終わる', async () => {
    await overlapped()
    const fixing = sync.fixSaving('auth')
    await tick()
    windows[1].config.error_callback!({ type: 'popup_closed' } as google.accounts.oauth2.ClientConfigError)
    await fixing
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'auth', pending: 1 }, needLogin: true, busy: false })
  })
})
