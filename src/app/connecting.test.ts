// つなぎ直している間の帯とくるくる(仕様書「端末に電波があり、送っていない変更が無ければ、つなぎ直している間は…」)。
// sync.ts を、偽の端末(window・navigator)・偽のドライブ・偽のログインにつないで動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FakeDrive } from '../sync/fakeRemote'

const h = vi.hoisted(() => ({
  drive: null as unknown as FakeDrive,
  /** ドライブが返事をするまで待たせる */
  gate: null as Promise<void> | null,
  answered: () => {},
  /** トークンの取り直し */
  fresh: async () => {},
}))

vi.mock('../auth', async (orig) => ({ ...(await orig<object>()), ensureFresh: () => h.fresh(), getLoginHint: () => 'me' }))
vi.mock('../drive', () => ({
  driveRemote: new Proxy({}, {
    get: (_, name: string) => async (...args: unknown[]) => {
      await h.gate
      // 電波がないときは返事が来ない
      if (!h.drive.offline) h.answered()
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

/** 手で開ける門 */
function hold() {
  let open!: () => void
  let fail!: (e: Error) => void
  const wait = new Promise<void>((res, rej) => {
    open = res
    fail = rej
  })
  return { wait, open, fail }
}

const nav = { onLine: true }
let win: EventTarget
let doc: EventTarget & { visibilityState: string; querySelectorAll: () => never[] }
let sync: typeof import('./sync')
let addTask: typeof import('../sync/ops').addTask

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const band = () => sync.readStatus().band?.kind ?? null
const comeBack = () => doc.dispatchEvent(new Event('visibilitychange'))
function setRadio(on: boolean) {
  nav.onLine = on
  win.dispatchEvent(new Event(on ? 'online' : 'offline'))
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  nav.onLine = true
  win = new EventTarget()
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelectorAll: () => [] as never[] })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', nav)
  const { FakeDrive } = await import('../sync/fakeRemote')
  h.drive = new FakeDrive()
  h.gate = null
  h.fresh = async () => {}
  sync = await import('./sync')
  addTask = (await import('../sync/ops')).addTask
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 開いて合わせ終え、端末に写しがある */
async function opened() {
  // 合わせ終わりは続きの await が多いので、少し進める
  sync.start()
  await tick(10)
  expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
}

/** 写しがある端末で開き直す(ドライブの返事は h.gate まで来ない) */
async function reopened(edit = false, gate: Promise<void> | null = h.gate) {
  h.gate = null
  await sync.engine.init()
  await sync.engine.sync()
  await addTask(sync.engine, '写し')
  await sync.engine.push()
  if (edit) await addTask(sync.engine, '送っていない')
  // 写しを持ったまま、起動からやり直す
  h.gate = gate
  sync.start()
}

/** 途切れなく見た、読み込み中の画面と帯の組(描き直しのたび) */
function watch() {
  const seen: string[] = []
  const look = () => {
    const s = sync.readStatus()
    const now = `${s.loading ? '読み込み' : '一覧'}/${s.band?.kind ?? '帯なし'}`
    if (seen.at(-1) !== now) seen.push(now)
  }
  // 画面と同じ知らせを受けて見る(finishLoading・notify のどちらからも来る)
  const off = sync.onStatus(look)
  look()
  return { seen, off }
}

describe('端末に電波があり、送っていない変更が無ければ、つなぎ直している間は帯を出さない', () => {
  it('1. 起動してつながるのを待っている間(10秒まで)は、読み込み中の画面のままで、出さない', async () => {
    const g = hold()
    h.fresh = () => g.wait
    await reopened()
    await tick(9900)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: true, busy: false })
    g.open()
    await tick(10)
    expect(band()).toBeNull()
  })

  it('2. 電波が戻ったとき、送るものが無ければ、同期が終わるまでも出さない', async () => {
    await opened()
    setRadio(false)
    expect(band()).toBe('offline')
    const g = hold()
    h.gate = g.wait
    setRadio(true)
    await tick(500)
    expect(sync.engine.getState().syncing).toBe(true)
    expect(band()).toBeNull()
    g.open()
    await tick(10)
    expect(band()).toBeNull()
  })

  it('3. 前の同期が電波の理由で失敗していても、戻ってきてつなぎ直している間は出さない', async () => {
    await opened()
    h.drive.offline = true
    await sync.engine.sync()
    expect(band()).toBe('offline')
    h.drive.offline = false
    const g = hold()
    h.gate = g.wait
    await tick(61_000)
    comeBack()
    await tick(500)
    expect(sync.engine.getState().syncing).toBe(true)
    expect(band()).toBeNull()
    g.open()
    await tick(10)
    expect(band()).toBeNull()
  })
})

describe('つなぎ直している間でも、帯を出すとき', () => {
  it('送っていない変更が1件あれば、今までどおり出す(開いて10秒返事が無いとき)。返事が来ても、合わせ終わるまで残す', async () => {
    const g = hold()
    await reopened(true, g.wait)
    await tick(9900)
    expect(sync.readStatus().loading).toBe(true)
    await tick(200)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 1 }, loading: false })
    h.answered()
    expect(sync.readStatus().band).toEqual({ kind: 'offline', pending: 1 })
    g.open()
    await tick(10)
    expect(band()).toBeNull()
    expect(sync.engine.pendingCount()).toBe(0)
  })

  it('送っていない変更が1件あれば、電波が戻っても送り終わるまで出す', async () => {
    await opened()
    setRadio(false)
    await addTask(sync.engine, '電波なしで足した')
    const g = hold()
    h.gate = g.wait
    setRadio(true)
    await tick(500)
    expect(sync.readStatus().band).toEqual({ kind: 'offline', pending: 1 })
    g.open()
    await tick(10)
    expect(band()).toBeNull()
  })

  it('端末に電波が無ければ、すぐ出す(開いたときも、つなぎ直している途中で切れたときも)', async () => {
    nav.onLine = false
    await reopened()
    setRadio(false)
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false, busy: false })
    const g = hold()
    h.fresh = () => g.wait
    setRadio(true)
    await tick(10)
    expect(band()).toBeNull()
    setRadio(false)
    expect(band()).toBe('offline')
  })

  it('同期が電波の理由で失敗したら出す', async () => {
    await opened()
    h.drive.offline = true
    await tick(61_000)
    comeBack()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, busy: false })
  })

  it('Google のログインの部品を読めなかったときも出す。次につながったら消える', async () => {
    await opened()
    const g = hold()
    h.fresh = () => g.wait
    await tick(61_000)
    comeBack()
    await tick(5000)
    expect(band()).toBeNull()
    g.fail(new Error('Google Identity Services を読み込めませんでした'))
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, busy: false, needLogin: false })
    h.fresh = async () => {}
    await tick(61_000)
    comeBack()
    await tick(10)
    expect(band()).toBeNull()
  })

  it('10秒たっても返事が無ければ出し、返事が来たら(まだ合わせている途中でも)消す', async () => {
    await opened()
    const g = hold()
    h.gate = g.wait
    await tick(61_000)
    comeBack()
    await tick(9900)
    expect(band()).toBeNull()
    await tick(200)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, busy: true })
    h.answered()
    expect(sync.readStatus()).toMatchObject({ band: null, busy: true })
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: false })
  })

  it('返事が来ていれば、合わせるのに10秒より長くかかっても出さない', async () => {
    await opened()
    const g = hold()
    h.gate = g.wait
    await tick(61_000)
    comeBack()
    await tick(1000)
    h.answered()
    await tick(20_000)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: true })
    g.open()
    await tick(10)
  })
})

describe('開いたとき、読み込み中の画面をやめるとき', () => {
  it('4秒で返事が来て同期が終わるなら、終わるまで読み込み中の画面のまま。帯も前の分も出さない', async () => {
    const g = hold()
    await reopened(false, g.wait)
    await tick(10)
    const w = watch()
    await tick(3990)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: true })
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
    await tick(20_000)
    expect(w.seen).toEqual(['読み込み/帯なし', '一覧/帯なし'])
  })

  it('返事は4秒で来たが同期が終わるのが12秒なら、12秒まで読み込み中の画面のまま', async () => {
    const g = hold()
    await reopened(false, g.wait)
    await tick(4000)
    h.answered()
    await tick(7900)
    expect(sync.engine.getState().syncing).toBe(true)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: true })
    await tick(100)
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
  })

  it('10秒返事が無ければ、前の分と電波なしの帯を同時に出す。そのあと同期が終われば、帯が消えて新しい分になる', async () => {
    const g = hold()
    await reopened(false, g.wait)
    // もう1台で足した分
    const { SyncEngine } = await import('../sync/engine')
    const { MemoryStore } = await import('../sync/store')
    const { tasksOf } = await import('../sync/ops')
    const other = new SyncEngine(new MemoryStore(), h.drive)
    await other.init()
    await other.sync()
    await addTask(other, '新しい分')
    await other.push()
    const titles = () => tasksOf(sync.engine).map((t) => t.title).sort()
    await tick(10)
    const w = watch()
    await tick(9890)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: true })
    await tick(200)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false })
    expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
    expect(titles()).toEqual(['写し'])
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
    expect(titles()).toEqual(['写し', '新しい分'].sort())
    expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline', '一覧/帯なし'])
  })

  it('写しが無ければ、10秒返事が無くても読み込み中の画面のまま', async () => {
    const g = hold()
    h.gate = g.wait
    sync.start()
    await tick(30_000)
    expect(sync.readStatus().loading).toBe(true)
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: false })
  })

  it('電波なしで開いたら、待たずに前の分と帯を出す', async () => {
    nav.onLine = false
    vi.resetModules()
    sync = await import('./sync')
    addTask = (await import('../sync/ops')).addTask
    await reopened()
    await tick()
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false })
  })

  it('開いている途中で電波が切れたら、10秒を待たずに前の分と帯を同時に出す', async () => {
    const g = hold()
    h.fresh = () => g.wait
    await reopened()
    await tick(2000)
    const w = watch()
    setRadio(false)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false })
    expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
  })

  it('10秒の前につなぎに行って失敗したら、すぐ前の分と帯を出す', async () => {
    const g = hold()
    h.fresh = () => g.wait
    await reopened()
    await tick(2000)
    g.fail(new Error('Failed to fetch'))
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false })
  })

  it('10秒の前にログインが要ると分かったら、すぐやめる', async () => {
    const g = hold()
    h.fresh = () => g.wait
    await reopened()
    await tick(2000)
    g.fail(new Error('interaction_required: '))
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, loading: false, needLogin: true })
  })
})

describe('つなぎ直している最中の始まりと終わり', () => {
  it('トークンの取り直し中もくるくるの対象にする', async () => {
    await opened()
    const g = hold()
    h.fresh = () => g.wait
    await tick(61_000)
    comeBack()
    await tick(100)
    expect(sync.engine.getState().syncing).toBe(false)
    expect(sync.readStatus().busy).toBe(true)
    g.open()
    await tick(10)
    expect(sync.readStatus().busy).toBe(false)
  })

  it('ログインを取り直せずに抜けたときも下ろす。前の電波の失敗の帯も残さない', async () => {
    await opened()
    h.drive.offline = true
    await sync.engine.sync()
    expect(band()).toBe('offline')
    h.fresh = async () => {
      throw new Error('interaction_required: ')
    }
    await tick(61_000)
    comeBack()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: false, needLogin: true })
    await tick(20_000)
    expect(band()).toBeNull()
  })

  it('つなぎ直しが重なったら、両方終わるまでを最中とし、10秒はあとのほうから数える', async () => {
    await opened()
    const g = hold()
    h.fresh = () => g.wait
    await tick(61_000)
    comeBack()
    await tick(8000)
    h.gate = g.wait
    setRadio(true)
    await tick(9000)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: true })
    await tick(1100)
    expect(band()).toBe('offline')
    g.open()
    await tick(10)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: false })
  })
})

describe('戻ってきたとき', () => {
  it('裏にいた間に online が届かなくても、電波を取り直して帯を消す(60秒以内で同期しないときも)', async () => {
    await opened()
    setRadio(false)
    expect(band()).toBe('offline')
    nav.onLine = true
    const spy = vi.spyOn(sync.engine, 'sync')
    comeBack()
    expect(band()).toBeNull()
    await tick(10)
    expect(spy).not.toHaveBeenCalled()
  })

  it('裏にいた間に切れていたら、帯を出す', async () => {
    await opened()
    nav.onLine = false
    comeBack()
    expect(band()).toBe('offline')
  })

  /** 戻ってきたときの同期が電波の理由で失敗し、そのあと電波は使える */
  async function failedOnReturn() {
    h.drive.offline = true
    await tick(61_000)
    comeBack()
    await tick(10)
    expect(band()).toBe('offline')
    h.drive.offline = false
  }

  it('前の同期が電波の理由で失敗したままなら、60秒以内(40秒後)でも同期して帯を消す。続けて来ても1回', async () => {
    await opened()
    await failedOnReturn()
    await tick(40_000)
    const spy = vi.spyOn(sync.engine, 'sync')
    comeBack()
    win.dispatchEvent(new Event('focus'))
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(band()).toBeNull()
    // うまくいったあとは、60秒の決まりは今までどおり
    await tick(40_000)
    comeBack()
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('送っていない変更が1件あるときも、40秒後に戻ると送って帯を消す', async () => {
    await opened()
    await addTask(sync.engine, '送っていない')
    await failedOnReturn()
    expect(sync.readStatus().band).toEqual({ kind: 'offline', pending: 1 })
    await tick(40_000)
    comeBack()
    await tick(10)
    expect(sync.engine.pendingCount()).toBe(0)
    expect(band()).toBeNull()
  })
})

describe('つなぎ直し・送信の途中で戻ってきて、それが電波の理由で失敗したとき', () => {
  const lost = () => new Error('Failed to fetch')
  function goAway() {
    win.dispatchEvent(new Event('blur'))
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  /** 裏から前に出る。見えたのと focus が続けて来る */
  function comeFront() {
    doc.visibilityState = 'visible'
    comeBack()
    win.dispatchEvent(new Event('focus'))
  }
  /** 途切れなく見た帯(描き直しのたび・続きの await のたび) */
  async function bandsWhile(run: () => void) {
    const seen = new Set<string | null>()
    const unsub = sync.engine.subscribe(() => seen.add(band()))
    run()
    for (let i = 0; i < 300; i++) {
      await Promise.resolve()
      seen.add(band())
    }
    await tick(10)
    seen.add(band())
    unsub()
    return [...seen]
  }
  /** 戻ってきたときの同期が、ドライブの返事を待ったまま止まっている */
  async function syncHeld() {
    await opened()
    await tick(61_000)
    const g = hold()
    h.gate = g.wait
    comeBack()
    await tick(2000)
    expect(sync.engine.getState().syncing).toBe(true)
    return g
  }
  /** 1件直して、送信が止まっている */
  async function pushHeld() {
    await opened()
    const g = hold()
    h.gate = g.wait
    await addTask(sync.engine, '直した')
    void sync.engine.push()
    await tick(500)
    expect(sync.engine.getState().syncing).toBe(true)
    return g
  }

  it('同期の途中で裏に行き、60秒以内に戻った直後に失敗が届いたら、1回やり直す。帯は一瞬も出さない', async () => {
    const g = await syncHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    await tick(3000)
    comeFront()
    await tick(100)
    expect(spy).not.toHaveBeenCalled()
    h.gate = null
    expect(await bandsWhile(() => g.fail(lost()))).toEqual([null])
    expect(spy).toHaveBeenCalledTimes(1)
    expect(sync.engine.getState().failure).toBeUndefined()
    expect(sync.readStatus()).toMatchObject({ band: null, busy: false })
  })

  it('1件直した直後に裏に行き、送信が止まり、戻った直後に失敗が届いたら、トークンの確かめから1回やり直して送る', async () => {
    const g = await pushHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    let checks = 0
    h.fresh = async () => void checks++
    goAway()
    await tick(3000)
    comeFront()
    await tick(100)
    h.gate = null
    g.fail(lost())
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(checks).toBe(1)
    expect(sync.engine.pendingCount()).toBe(0)
    expect(sync.readStatus()).toMatchObject({ band: null, busy: false })
  })

  it('トークンの取り直しが電波の理由で失敗したときも、1回やり直す。帯は一瞬も出さない', async () => {
    await opened()
    await tick(61_000)
    const g = hold()
    h.fresh = () => g.wait
    comeBack()
    await tick(2000)
    goAway()
    await tick(3000)
    comeFront()
    h.fresh = async () => {}
    const spy = vi.spyOn(sync.engine, 'sync')
    expect(await bandsWhile(() => g.fail(new Error('Google Identity Services を読み込めませんでした')))).toEqual([null])
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('やり直しも失敗したら帯を出し、それ以上やり直さない(やり直しの途中でまた戻ってきても)', async () => {
    const g = await syncHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    await tick(3000)
    comeFront()
    const again = hold()
    h.gate = again.wait
    g.fail(lost())
    await tick(100)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(band()).toBeNull()
    goAway()
    await tick(1000)
    comeFront()
    again.fail(lost())
    await tick(30_000)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, busy: false })
  })

  it('端末に電波が無ければ、やり直さずに帯を出す', async () => {
    const g = await syncHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    await tick(3000)
    nav.onLine = false
    comeFront()
    h.gate = null
    g.fail(lost())
    await tick(10)
    expect(spy).not.toHaveBeenCalled()
    expect(band()).toBe('offline')
  })

  it('途中で戻ってきていない失敗は、やり直さない(始めたときの「見えた」と focus は数えない)', async () => {
    await opened()
    await tick(61_000)
    const g = hold()
    h.gate = g.wait
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    comeFront()
    await tick(100)
    h.gate = null
    g.fail(lost())
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(band()).toBe('offline')
  })

  it('戻ってきたことで次の同期が待っていれば、やり直しは足さない', async () => {
    const g = await pushHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    await tick(61_000)
    comeFront()
    await tick(100)
    h.gate = null
    g.fail(lost())
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(sync.engine.pendingCount()).toBe(0)
    expect(band()).toBeNull()
  })

  it.each(['先', 'あと'])('「電波が戻った」が「戻ってきた」の%sに来て、その同期が待っているときも足さない', async (order) => {
    const g = await pushHeld()
    const spy = vi.spyOn(sync.engine, 'sync')
    goAway()
    await tick(3000)
    if (order === '先') setRadio(true)
    comeFront()
    if (order === 'あと') setRadio(true)
    await tick(10)
    h.gate = null
    g.fail(lost())
    await tick(10)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(band()).toBeNull()
  })

  it('途中で戻ってきた同期がうまくいったら印は消え、次の失敗ではやり直さない', async () => {
    const g = await syncHeld()
    goAway()
    await tick(3000)
    comeFront()
    h.gate = null
    g.open()
    await tick(10)
    const spy = vi.spyOn(sync.engine, 'sync')
    h.drive.offline = true
    await addTask(sync.engine, '送れない')
    await sync.engine.push()
    await tick(10)
    expect(spy).not.toHaveBeenCalled()
    expect(sync.readStatus().band).toEqual({ kind: 'offline', pending: 1 })
  })

  describe('開いて読み込み中の画面が出ている間なら、やり直しの結果で読み込み中の画面をやめる', () => {
    /** 開いた直後の同期(token なら取り直し)が止まっている間に裏へ行って戻り、電波の理由の失敗が届く。やり直しは again まで止まる */
    async function backWhileOpening(at: 'sync' | 'token', edit = false) {
      const g = hold()
      if (at === 'token') h.fresh = () => g.wait
      await reopened(edit, at === 'sync' ? g.wait : null)
      await tick(2000)
      const w = watch()
      goAway()
      await tick(1000)
      comeFront()
      await tick(100)
      const again = hold()
      if (at === 'token') h.fresh = () => again.wait
      else h.gate = again.wait
      const spy = vi.spyOn(sync.engine, 'sync')
      g.fail(lost())
      await tick(5000)
      return { w, again, spy }
    }

    it.each([['同期', 'sync', false], ['トークンの取り直し', 'token', false], ['送っていない変更があるときの同期', 'sync', true], ['送っていない変更があるときの取り直し', 'token', true]] as const)(
      '%sの失敗が届いても、やり直しが終わるまで読み込み中の画面のまま。帯も前の分も出さない',
      async (_, at, edit) => {
        const { w, again, spy } = await backWhileOpening(at, edit)
        expect(w.seen).toEqual(['読み込み/帯なし'])
        again.open()
        await tick(10)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(w.seen).toEqual(['読み込み/帯なし', '一覧/帯なし'])
        expect(sync.engine.pendingCount()).toBe(0)
        expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
      },
    )

    it.each(['sync', 'token'] as const)('やり直しも失敗したら、前の分と電波なしの帯を出す(%s)', async (at) => {
      const { again } = await backWhileOpening(at)
      expect(sync.readStatus()).toMatchObject({ band: null, loading: true })
      again.fail(lost())
      await tick(10)
      expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false, busy: false })
    })

    it.each([false, true])('やり直しから10秒返事が無ければ、前の分と帯を同時に出す(送っていない変更: %s)', async (edit) => {
      const { w, again } = await backWhileOpening('sync', edit)
      await tick(4900)
      expect(w.seen).toEqual(['読み込み/帯なし'])
      await tick(200)
      expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
      again.open()
      await tick(10)
      expect(sync.readStatus()).toMatchObject({ band: null, loading: false })
    })

    it('写しが無く、やり直しも失敗したら、読み込み中の画面のまま', async () => {
      const g = hold()
      h.gate = g.wait
      sync.start()
      await tick(2000)
      goAway()
      await tick(1000)
      comeFront()
      const again = hold()
      h.gate = again.wait
      const spy = vi.spyOn(sync.engine, 'sync')
      g.fail(lost())
      await tick(100)
      expect(spy).toHaveBeenCalledTimes(1)
      again.fail(lost())
      await tick(30_000)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(sync.readStatus().loading).toBe(true)
    })
  })

  describe('開いている途中で最初の同期が失敗したとき、次のつなぎ直しがもうあれば、その結果で読み込み中の画面をやめる', () => {
    type How = '60秒以上あと' | '電波が戻った' | 'トークンを確かめている途中'
    const ways: How[] = ['60秒以上あと', '電波が戻った', 'トークンを確かめている途中']

    /** 開いた直後の同期が止まっている間に裏へ行って戻り、次のつなぎ直しが始まる(first を開けるか落とすまで、最初の同期は止まったまま) */
    async function nextWaiting(how: How, { edit = false, copy = true } = {}) {
      const first = hold()
      const token = hold()
      if (copy) await reopened(edit, first.wait)
      else {
        h.gate = first.wait
        sync.start()
      }
      await tick(2000)
      // 最初の同期には一度返事が来ている(続きが止まっている)
      h.answered()
      const w = watch()
      goAway()
      await tick(how === '電波が戻った' ? 1000 : 61_000)
      if (how === 'トークンを確かめている途中') h.fresh = () => token.wait
      if (how === '電波が戻った') setRadio(true)
      comeFront()
      await tick(100)
      const next = hold()
      /** 最初の失敗が届く。次の同期は next まで止まる */
      const failFirst = async () => {
        h.gate = next.wait
        first.fail(lost())
        await tick(1000)
        token.open()
        await tick(1000)
      }
      return { w, next, failFirst }
    }

    it.each(ways.flatMap((how) => [[how, false], [how, true]] as const))('%s: 次の同期が終わるまで読み込み中の画面のまま。帯も前の分も出さない(送っていない変更: %s)', async (how, edit) => {
      const { w, next, failFirst } = await nextWaiting(how, { edit })
      await failFirst()
      expect(w.seen).toEqual(['読み込み/帯なし'])
      next.open()
      await tick(10)
      expect(w.seen).toEqual(['読み込み/帯なし', '一覧/帯なし'])
      expect(sync.engine.pendingCount()).toBe(0)
      expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
    })

    it.each(ways)('%s: 次の同期も失敗したら、前の分と電波なしの帯を出す', async (how) => {
      const { next, failFirst } = await nextWaiting(how)
      await failFirst()
      expect(sync.readStatus()).toMatchObject({ band: null, loading: true })
      next.fail(lost())
      await tick(10)
      expect(sync.readStatus()).toMatchObject({ band: { kind: 'offline', pending: 0 }, loading: false, busy: false })
    })

    it.each(ways)('%s: 写しが無く、次の同期も失敗したら、読み込み中の画面のまま', async (how) => {
      const { next, failFirst } = await nextWaiting(how, { copy: false })
      await failFirst()
      next.fail(lost())
      await tick(10)
      expect(sync.readStatus().loading).toBe(true)
    })

    it.each(ways)('%s: 最初の同期で返事が来ていても、次の同期が10秒返事をしなければ、前の分と帯を同時に出す', async (how) => {
      const { w, next, failFirst } = await nextWaiting(how)
      await failFirst()
      expect(w.seen).toEqual(['読み込み/帯なし'])
      await tick(8100)
      expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
      next.open()
      await tick(10)
      expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
    })

    it.each(ways)('%s: 次のつなぎ直しが始まってから最初の同期に返事が来て、そのあと失敗したときも、10秒で前の分と帯を同時に出す', async (how) => {
      const { w, next, failFirst } = await nextWaiting(how)
      h.answered()
      await failFirst()
      await tick(7900)
      expect(w.seen).toEqual(['読み込み/帯なし'])
      await tick(200)
      expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
      next.open()
      await tick(10)
      expect(sync.readStatus()).toMatchObject({ band: null, loading: false, busy: false })
    })

    it('次のつなぎ直しでログインが要ると分かったら、最初の同期を待たずにすぐやめる', async () => {
      await nextWaiting('トークンを確かめている途中')
      h.fresh = async () => {
        throw new Error('interaction_required: ')
      }
      await sync.connectAndSync('つながった')
      expect(sync.readStatus()).toMatchObject({ band: null, loading: false, needLogin: true })
    })

    it('次のつなぎ直しを待っている間に端末の電波が切れたら、すぐ前の分と帯を出す', async () => {
      const { w, failFirst } = await nextWaiting('60秒以上あと')
      await failFirst()
      setRadio(false)
      expect(w.seen).toEqual(['読み込み/帯なし', '一覧/offline'])
    })
  })
})
