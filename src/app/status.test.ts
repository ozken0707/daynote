import { describe, expect, it } from 'vitest'
import { TokenExpiredError } from '../auth'
import { classifyError, SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addTask } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { ANSWER_WAIT_MS, bandOf, BUSY_AFTER_MS, busyNow, giveUpLoading, DRIVE_RETRIES, failText, fixLabel, loadingEndsAfterSync, nextDriveFails, offlineText, showLoading, type StatusInput } from './status'

const base: StatusInput = { online: true, reconnecting: false, connecting: false, slowConnect: false, noAnswer: false, unreachable: false, loggedIn: true, needLogin: false, pending: 0, driveFails: 0 }

describe('出す帯', () => {
  it('ふだんは出さない', () => {
    expect(bandOf(base)).toBeNull()
  })
  it('電波がないときは送っていない変更の数を出す', () => {
    expect(bandOf({ ...base, online: false, pending: 3 })).toEqual({ kind: 'offline', pending: 3 })
    expect(bandOf({ ...base, unreachable: true })).toEqual({ kind: 'offline', pending: 0 })
    expect(offlineText(3)).toBe('offline · 3 changes waiting')
    expect(offlineText(1)).toBe('offline · 1 change waiting')
    expect(offlineText(0)).toBe('offline')
  })
  it('電波が戻っても、送り終えるまで電波なしの帯を残す', () => {
    expect(bandOf({ ...base, reconnecting: true, pending: 2 })?.kind).toBe('offline')
    expect(bandOf({ ...base, reconnecting: true, pending: 0 })).toBeNull()
  })
  it('ログインが切れて送っていない変更があれば保存できない帯。変更がなければ出さない', () => {
    expect(bandOf({ ...base, pending: 2, failure: { kind: 'auth' } })).toEqual({ kind: 'auth', pending: 2 })
    expect(bandOf({ ...base, pending: 2, needLogin: true })).toEqual({ kind: 'auth', pending: 2 })
    expect(bandOf({ ...base, pending: 0, failure: { kind: 'auth' } })).toBeNull()
    expect(bandOf({ ...base, loggedIn: false, pending: 2, needLogin: true })).toBeNull()
  })
  it('2本になるときは保存できないほうだけ', () => {
    expect(bandOf({ ...base, online: false, pending: 2, needLogin: true })?.kind).toBe('auth')
    const quota = { kind: 'drive', reason: 'quota', transient: false, message: '' } as const
    expect(bandOf({ ...base, online: false, failure: quota })?.kind).toBe('drive')
  })
  it('待てば直りそうなドライブの失敗は、続けて3回までは黙ってやり直す', () => {
    const busy = { kind: 'drive', reason: 'other', transient: true, message: 'Drive 503' } as const
    expect(bandOf({ ...base, failure: busy, driveFails: DRIVE_RETRIES - 1 })).toBeNull()
    expect(bandOf({ ...base, failure: busy, driveFails: DRIVE_RETRIES })?.kind).toBe('drive')
  })
  it('帯の字: パソコンは残っている変更の数を足す', () => {
    const auth = { kind: 'auth', pending: 2 } as const
    expect(failText(auth, false)).toBe('ログインが切れて、保存できていません')
    expect(failText(auth, true)).toBe('ログインが切れて、保存できていません。変更 2 件はこの端末に残っています。')
    expect(fixLabel(auth)).toBe('log in')
    expect(failText({ kind: 'drive', pending: 0, reason: 'quota' }, true)).toBe('ドライブの容量がいっぱいで、保存できていません')
    expect(fixLabel({ kind: 'drive', pending: 0, reason: 'other' })).toBe('retry')
  })
})

describe('失敗の見分け', () => {
  it('電波・ログイン・ドライブを見分ける', () => {
    expect(classifyError(new TypeError('Failed to fetch')).kind).toBe('network')
    expect(classifyError(new TokenExpiredError()).kind).toBe('auth')
    expect(classifyError(new Error('Drive 403: {"reason":"storageQuotaExceeded"}'))).toMatchObject({ kind: 'drive', reason: 'quota', transient: false })
    expect(classifyError(new Error('Drive 503: backend'))).toMatchObject({ kind: 'drive', reason: 'other', transient: true })
    expect(classifyError(new Error('Drive 404: not found'))).toMatchObject({ kind: 'drive', transient: false })
    expect(classifyError(new Error('daynote フォルダが 2 つ見つかりました'))).toMatchObject({ kind: 'drive', reason: 'folder' })
  })
  it('同期の状態に理由が残り、うまくいったら消える', async () => {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive)
    await e.init()
    await e.sync()
    await addTask(e, '送る')
    drive.offline = true
    await e.push()
    expect(e.getState().failure?.kind).toBe('network')
    drive.offline = false
    drive.expired = true
    await e.push()
    expect(e.getState().failure?.kind).toBe('auth')
    expect(e.pendingCount()).toBe(1)
    drive.expired = false
    await e.push()
    expect(e.getState().failure).toBeUndefined()
    expect(e.pendingCount()).toBe(0)
  })
})

describe('読み込み中の画面', () => {
  const s = { initDone: true, loggedIn: true, needLogin: false, loadingDone: false }
  it('開いたとき(開き直したときも)は、合わせ終わるまで出す', () => {
    expect(showLoading(s)).toBe(true)
    expect(showLoading({ ...s, loadingDone: true })).toBe(false)
  })
  it('端末の写しを読み終えるまで・ログインしていないときは出さない', () => {
    expect(showLoading({ ...s, initDone: false })).toBe(false)
    expect(showLoading({ ...s, loggedIn: false })).toBe(false)
    expect(showLoading({ ...s, needLogin: true })).toBe(false)
  })
  it('合わせ終えたらやめる。つながらなかったときは、写しがあればやめて前の分を出し、写しが無ければ出したまま', () => {
    expect(loadingEndsAfterSync({ hasCopy: true })).toBe(true)
    expect(loadingEndsAfterSync({ hasCopy: false })).toBe(true)
    expect(loadingEndsAfterSync({ failure: { kind: 'network' }, hasCopy: true })).toBe(true)
    expect(loadingEndsAfterSync({ failure: { kind: 'network' }, hasCopy: false })).toBe(false)
    // 保存できない・ログイン切れは、読み込みをやめて帯に任せる
    expect(loadingEndsAfterSync({ failure: { kind: 'auth' }, hasCopy: false })).toBe(true)
    expect(loadingEndsAfterSync({ failure: { kind: 'drive', reason: 'other', transient: true, message: 'x' }, hasCopy: false })).toBe(true)
  })
})

describe('開いたときに、つながらないとき', () => {
  it('10秒待ってもドライブから返事がなければ、写しがあるときだけ読み込み中の画面をやめる', () => {
    expect(ANSWER_WAIT_MS).toBe(10_000)
    expect(giveUpLoading({ connected: false, hasCopy: true })).toBe(true)
    // つながっていれば(読み込みに時間がかかっているだけなら)合わせ終わるまで待つ
    expect(giveUpLoading({ connected: true, hasCopy: true })).toBe(false)
    // 写しが無ければ出すものがないので、つながるまで出したまま
    expect(giveUpLoading({ connected: false, hasCopy: false })).toBe(false)
  })
  it('前の分を出したあとは、送っていない変更があるときだけ、合わせ終えるまで電波なしの帯', () => {
    const slow = { ...base, connecting: true, slowConnect: true }
    expect(bandOf(slow)).toBeNull()
    expect(bandOf({ ...slow, pending: 1 })).toEqual({ kind: 'offline', pending: 1 })
  })
})

describe('右上のくるくる', () => {
  it('裏で合わせている・書き込んでいる間だけ。読み込み中の画面のときは出さない。1秒続いてから', () => {
    expect(busyNow({ syncing: true, connecting: false, loading: false })).toBe(true)
    expect(busyNow({ syncing: false, connecting: true, loading: false })).toBe(true)
    expect(busyNow({ syncing: false, connecting: false, loading: false })).toBe(false)
    expect(busyNow({ syncing: true, connecting: true, loading: true })).toBe(false)
    expect(BUSY_AFTER_MS).toBe(1000)
  })
})

describe('ドライブが受け付けないときのやり直し', () => {
  const busy = { kind: 'drive', reason: 'other', transient: true, message: 'Drive 503' } as const
  it('5秒・15秒と待って黙ってやり直し、3回目で帯を出して止める', () => {
    expect(nextDriveFails(0, busy)).toEqual({ fails: 1, delay: 5_000 })
    expect(nextDriveFails(1, busy)).toEqual({ fails: 2, delay: 15_000 })
    expect(nextDriveFails(2, busy)).toEqual({ fails: 3 })
  })
  it('retry を押して直らなかったあとも、戻ってきたとき・電波が戻ったときの同期で1回ずつやり直す。黙ってはやり直さない', () => {
    // retry を押して直らなかったら DRIVE_RETRIES にする(sync.ts の fixSaving)
    const after = nextDriveFails(DRIVE_RETRIES, busy)
    expect(after.delay).toBeUndefined()
    expect(bandOf({ ...base, failure: busy, driveFails: after.fails })?.kind).toBe('drive')
    // 戻ってきたときの同期がうまくいったら 0 に戻り、帯が消える
    const ok = nextDriveFails(after.fails, undefined)
    expect(ok).toEqual({ fails: 0 })
    expect(bandOf({ ...base, driveFails: ok.fails })).toBeNull()
  })
  it('フォルダが2つのときの帯の字', () => {
    const band = { kind: 'drive', pending: 2, reason: 'folder' } as const
    expect(failText(band, false)).toBe('daynote フォルダが2つあり、保存できていません。ドライブで片方を消してから retry を押してください')
    expect(failText(band, true)).toBe(failText(band, false))
  })
})

describe('ログインが切れたあとに直したとき', () => {
  it('切れた時点で送っていない変更がなくても、そのあと1件直したらすぐ保存できない帯を出す', async () => {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive)
    await e.init()
    await e.sync()
    drive.expired = true
    await e.push() // 送るものがない
    const status = () => bandOf({ ...base, pending: e.pendingCount(), failure: e.getState().failure })
    expect(status()).toBeNull()
    // 画面は直したらすぐ送る(engine.push())。そこでログイン切れが分かる
    await addTask(e, '切れたあとに足した')
    await e.push()
    expect(status()).toEqual({ kind: 'auth', pending: 1 })
  })
  it('戻ってきたときに取り直せなかった(needLogin)あとに直したときも、送る前からすぐ出す', () => {
    expect(bandOf({ ...base, needLogin: true, pending: 0 })).toBeNull()
    expect(bandOf({ ...base, needLogin: true, pending: 1 })?.kind).toBe('auth')
  })
})
