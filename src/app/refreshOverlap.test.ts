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

describe('先の取り直しから答えが来ないまま、また戻ってきたとき', () => {
  const closed = (n: number) => windows[n].config.error_callback!({ type: 'popup_closed' } as google.accounts.oauth2.ClientConfigError)

  it('30秒たっただけでは失敗にせず、30秒より前に戻ったら先の取り直しをそのまま待つ', async () => {
    await overlapped()
    await tick(29_000)
    comeBack()
    win.dispatchEvent(new Event('online'))
    await tick(10)
    expect(windows).toHaveLength(1)
    await tick(20_000)
    expect(windows).toHaveLength(1)
    expect(sync.readStatus()).toMatchObject({ needLogin: false, busy: true })
    allow(0)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
  })

  it('30秒を過ぎていたら、前の同期から60秒以内でも取り直しに行く。捨てた窓の失敗があとから来ても成功する', async () => {
    await overlapped()
    await tick(31_000)
    // 見えたのと focus が続けて来ても、新しい窓は1つ
    comeBack()
    win.dispatchEvent(new Event('focus'))
    await tick(10)
    expect(windows.map((w) => w.prompt)).toEqual(['none', 'none'])
    closed(0)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 1 }, needLogin: false, busy: true })
    allow(1)
    await tick(10)
    // 待っていたほうも新しい結果で終わる(くるくるが残らない)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
    expect(sync.engine.pendingCount()).toBe(0)
  })

  it('捨てた窓の成功があとから来ても使わず、新しい取り直しの結果を使う', async () => {
    await overlapped()
    await tick(31_000)
    comeBack()
    await tick(10)
    allow(0)
    await tick(10)
    expect(sync.readStatus().busy).toBe(true)
    refuse(1)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'auth', pending: 1 }, needLogin: true, busy: false })
  })

  it('30秒を過ぎて「電波が戻った」が来たときも取り直す', async () => {
    await overlapped()
    await tick(31_000)
    win.dispatchEvent(new Event('online'))
    await tick(10)
    expect(windows).toHaveLength(2)
    allow(1)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
  })

  it('取り直しが残っていなければ、60秒以内に戻っても取り直さず同期もしない', async () => {
    await overlapped()
    allow(0)
    await tick(31_000)
    const { expireForTest } = await import('../auth')
    expireForTest()
    const spy = vi.spyOn(sync.engine, 'sync')
    comeBack()
    await tick(10)
    expect(windows).toHaveLength(1)
    expect(spy).not.toHaveBeenCalled()
  })

  it('ログインの窓は、30秒を過ぎて戻ってきても捨てない。裏の窓の失敗が来ても、ログインは成功する', async () => {
    await overlapped()
    const fixing = sync.fixSaving('auth')
    await tick(31_000)
    closed(0)
    comeBack()
    win.dispatchEvent(new Event('online'))
    await tick(10)
    expect(windows.map((w) => w.prompt)).toEqual(['none', ''])
    allow(1)
    await fixing
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
  })
})

it('電波ありで開いたあとの取り直し中に「電波が戻った」が来ても、先の取り直しを待ち、ログイン切れの帯を出さない', async () => {
  const { addTask } = await import('../sync/ops')
  const { TokenExpiredError, hasToken } = await import('../auth')
  await sync.engine.init()
  await sync.engine.sync()
  await addTask(sync.engine, '写し')
  await sync.engine.push()
  sync.start()
  await tick(10)
  await addTask(sync.engine, '送っていない')
  // 本物のドライブと同じく、トークンが無ければ断る
  const list = h.drive.findRootFolders.bind(h.drive)
  h.drive.findRootFolders = async (name) => {
    if (!hasToken()) throw new TokenExpiredError()
    return list(name)
  }
  win.dispatchEvent(new Event('online'))
  await tick(10)
  expect(sync.readStatus().band?.kind).not.toBe('auth')
  expect(windows).toHaveLength(1)
  allow(0)
  await tick(10)
  expect(sync.readStatus()).toMatchObject({ band: null, needLogin: false, busy: false })
})
