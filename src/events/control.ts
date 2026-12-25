// 予定を読むとき・端末の写し・on / off(仕様書「読む許可と、読めないとき」)。
// 何が起きても投げない。タスクの同期・ログイン・帯・くるくるには触らない。
import type { DateStr } from '../model/types'
import { covers, EMPTY_BOOK, makeBook, type EventBook, type Range } from './build'
import type { Plans } from './google'
import { baseRange, monthRange } from './range'

type Chunk = Plans & { range: Range }
/** 端末の写し。base はいつも読む範囲、months はその外でカレンダーに開いた月 */
export type Copy = { account: string | null; base?: Chunk; months: Record<string, Chunk> }
export type CopyStore = { get: () => Promise<Copy | undefined>; set: (c: Copy) => Promise<void>; clear: () => Promise<void> }

/** この端末で出すか。まだ決めていなければ null(ほかの端末で許可していれば on になる) */
export type Setting = 'on' | 'off' | null

export type Deps = {
  store: CopyStore
  setting: { get: () => Setting; set: (s: Setting) => void }
  account: () => string | null
  /** 今のトークンにカレンダーの許可が付いているか。まだトークンを取っていなければ undefined */
  granted: () => boolean | undefined
  /** 許可の窓を開く。両方の許可がもらえたら true(手元のドライブのトークンは、もらえなかったときは変えない) */
  ask: () => Promise<boolean>
  fetchPlans: (range: Range) => Promise<Plans>
  today: () => DateStr
  log: (msg: string) => void
}

export type EventsState = {
  /** 設定の行の on / off */
  on: boolean
  book: EventBook
  /** 写しも無く、読めてもいない(「予定を読めていません」を出す)。month を渡すと、その月の分 */
  missing: (month?: string) => boolean
}

const emptyCopy = (account: string | null): Copy => ({ account, months: {} })

export function createEventsControl(d: Deps) {
  let copy = emptyCopy(null)
  /** 読もうとして、読めなかった(電波なし・許可なし・401・403 など) */
  let failed = false
  /** 途中で off・ログアウトしたら、前の読み込みの答えを捨てる */
  let turn = 0
  let reading: Promise<void> | null = null
  const readingMonths = new Set<string>()
  /** カレンダーで見ている月(読む範囲の外のときだけ、読み直しのあとも残す) */
  let viewing: string | null = null
  const listeners = new Set<() => void>()
  let state = snapshot()

  function snapshot(): EventsState {
    const on = d.setting.get() === 'on'
    const chunks = on ? [...(copy.base ? [copy.base] : []), ...Object.values(copy.months)] : []
    // 同じ予定が2つの範囲にあるときは1つに
    const events = new Map(chunks.flatMap((c) => c.events.map((e) => [e.id, e] as const)))
    const holidays = new Map(chunks.flatMap((c) => c.holidays.map((h) => [`${h.date} ${h.name}`, h] as const)))
    const has = (month?: string) => (month ? covers(copy.base?.range, monthRange(month)) || !!copy.months[month] : !!copy.base)
    const isFailed = failed
    return {
      on: on && d.granted() !== false,
      book: events.size || holidays.size ? makeBook([...events.values()], [...holidays.values()]) : EMPTY_BOOK,
      missing: (month) => on && isFailed && !has(month),
    }
  }
  function changed() {
    state = snapshot()
    listeners.forEach((fn) => fn())
  }
  const save = () => d.store.set(copy).catch(() => d.log('予定の写しを端末に置けませんでした'))

  function fail(e: unknown) {
    failed = true
    // 理由の種類だけ(予定の中身は入れない)
    const why = e instanceof Error ? (/^Calendar \d+$/.test(e.message) ? e.message : e.name) : 'unknown'
    d.log(`予定を読めませんでした(${why})`)
  }

  /** 読んでよいか。許可があって、まだ決めていない端末なら on にする */
  function ready(): boolean {
    const setting = d.setting.get()
    if (setting === 'off') return false
    if (d.granted()) {
      if (!setting) d.setting.set('on')
      return true
    }
    if (setting === 'on') failed = true
    return false
  }

  async function readBase() {
    const mine = turn
    const account = d.account()
    try {
      const range = baseRange(d.today())
      const plans = await d.fetchPlans(range)
      if (mine !== turn) return
      const keep = viewing && !covers(range, monthRange(viewing)) ? copy.months[viewing] : undefined
      copy = { account, base: { ...plans, range }, months: keep ? { [viewing!]: keep } : {} }
      failed = false
      d.log(`予定を読みました(予定 ${plans.events.length} 件、祝日と行事 ${plans.holidays.length} 件)`)
      await save()
    } catch (e) {
      if (mine === turn) fail(e)
    }
  }

  /** 読む範囲の外の月を、その月の分だけ読む */
  async function readMonth(month: string, again = false) {
    if (covers(copy.base?.range, monthRange(month)) || readingMonths.has(month) || (copy.months[month] && !again)) return
    if (!ready()) return changed()
    readingMonths.add(month)
    const mine = turn
    try {
      const range = monthRange(month)
      const plans = await d.fetchPlans(range)
      if (mine !== turn) return
      copy = { ...copy, account: d.account(), months: { ...copy.months, [month]: { ...plans, range } } }
      failed = false
      await save()
    } catch (e) {
      if (mine === turn) fail(e)
    } finally {
      readingMonths.delete(month)
      changed()
    }
  }

  const control = {
    getState: () => state,
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    /** 端末の写しを出す(起動したとき) */
    async init() {
      const mine = turn
      const saved = await d.store.get().catch(() => undefined)
      // 先に読み終えていたら、新しい方を残す
      if (!saved || mine !== turn || copy.base || saved.account !== d.account()) return
      copy = saved
      changed()
    },
    /** ドライブと合わせるのと同じときに読む。待たずに呼んでよい */
    read(): Promise<void> {
      if (!ready()) {
        changed()
        return Promise.resolve()
      }
      changed()
      return (reading ??= readBase().finally(() => {
        reading = null
        changed()
        if (viewing) void readMonth(viewing, true)
      }))
    },
    /** 電波が無い・ログインが切れているなどで、読みに行けなかった */
    missed() {
      if (d.setting.get() !== 'on') return
      failed = true
      changed()
    },
    /** カレンダーで月を開いた(見るのをやめたら null)。まだ読んでいない月なら読む */
    view(month: string | null) {
      viewing = month
      if (month && copy.base && d.setting.get() === 'on') void readMonth(month)
    },
    /** 設定の行(off のとき): 許可の窓を開き、もらえたら on にして読む。断られたら何も変えない */
    async turnOn() {
      const ok = await d.ask().catch((e) => {
        d.log(`カレンダーの許可の窓: ${(e as Error).message}`)
        return false
      })
      if (!ok) return
      d.setting.set('on')
      await control.read()
    },
    /** 設定の行(on のとき): この端末では出さず、写しも消す(Google 側の許可は残る) */
    async turnOff() {
      await forget('off')
    },
    /** ログアウト */
    async clear() {
      await forget(null)
    },
  }
  async function forget(setting: Setting) {
    turn++
    reading = null
    failed = false
    viewing = null
    copy = emptyCopy(null)
    d.setting.set(setting)
    changed()
    await d.store.clear().catch(() => d.log('予定の写しを消せませんでした'))
  }
  return control
}

