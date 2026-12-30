// Google カレンダーの予定の計算(仕様書「予定(Google カレンダー)」)。出すか出さないか、どの日に出すか、続く予定か、祝日か、行の字は、このファイルだけで決める。
// 予定はタスクではない。タスクの並び・件数・行の動きには混ぜない。表示も通信もしない。
import { addDays, dayStart, formatDateTime, logicalDate } from '../model/dates'
import type { DateStr } from '../model/types'

/** Calendar API の events.list が返す1件のうち、使う所だけ */
export type RawEvent = {
  id: string
  status?: string
  summary?: string
  description?: string
  eventType?: string
  htmlLink?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}

/**
 * 端末に持つ予定(説明や参加者は持たない)。
 * long: 2日以上の終日と24時間以上の予定(続く予定) / allday: 終日1日 / timed: 時刻のある予定(日をまたいでも始まる日だけ)
 */
export type PlanEvent = {
  id: string
  title: string
  link?: string
  kind: 'long' | 'allday' | 'timed'
  /** 出す最初の日と最後の日(朝4時の決まり)。long のほかは同じ日 */
  first: DateStr
  last: DateStr
  /** 始まりと終わりの時点。並べるのに使う(終日は無し) */
  start?: number
  end?: number
}
/** off: 祝日(日曜と同じ色)。false は行事(名前だけ) */
export type Holiday = { date: DateStr; name: string; off: boolean }

const DAY_MS = 86400_000
const HIDDEN_TYPES = ['birthday', 'workingLocation']

/** 出さない予定: 取り消されたもの、タスクから写したもの(説明に daynote:)、誕生日、勤務場所、自分が断ったもの */
const isHidden = (r: RawEvent) =>
  r.status === 'cancelled' ||
  !!r.description?.includes('daynote:') ||
  HIDDEN_TYPES.includes(r.eventType ?? '') ||
  !!r.attendees?.some((a) => a.self && a.responseStatus === 'declined')

export function toPlan(r: RawEvent): PlanEvent | null {
  if (isHidden(r)) return null
  const base = { id: r.id, title: r.summary?.trim() || '(タイトルなし)', link: r.htmlLink?.startsWith('https://') ? r.htmlLink : undefined }
  if (r.start?.date) {
    const first = r.start.date
    // 終日の終わりは次の日で入っている(1/3 までなら 1/4)
    const last = r.end?.date ? addDays(r.end.date, -1) : first
    return last > first ? { ...base, kind: 'long', first, last } : { ...base, kind: 'allday', first, last: first }
  }
  const start = Date.parse(r.start?.dateTime ?? '')
  if (Number.isNaN(start)) return null
  const end = Math.max(start, Date.parse(r.end?.dateTime ?? '') || start)
  const first = logicalDate(new Date(start))
  // 終わりがちょうど朝4時なら、その前の日まで
  const last = logicalDate(new Date(Math.max(start, end - 1)))
  return end - start >= DAY_MS && last > first ? { ...base, kind: 'long', first, last, start, end } : { ...base, kind: 'timed', first, last: first, start, end }
}

/** 祝日のカレンダーの1件。説明が「祝日」で始まれば祝日、「祭日」なら行事。銀行休業日とそのほかは出さない */
export function toHoliday(r: RawEvent): Holiday | null {
  const date = r.start?.date
  const name = r.summary?.trim()
  if (!date || !name || r.status === 'cancelled' || name.includes('銀行休業日')) return null
  if (r.description?.startsWith('祝日')) return { date, name, off: true }
  return r.description?.startsWith('祭日') ? { date, name, off: false } : null
}

// ---- どの日に何を出すか ----

const KIND_ORDER = { long: 0, allday: 1, timed: 2 } as const

/** 続く予定、終日、時刻の早い順。同じなら、続く予定は早く始まって長いもの、時刻は早く終わるものが先 */
export function comparePlans(a: PlanEvent, b: PlanEvent): number {
  return (
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
    a.first.localeCompare(b.first) ||
    (a.kind === 'long' ? b.last.localeCompare(a.last) : 0) ||
    (a.start ?? 0) - (b.start ?? 0) ||
    (a.end ?? 0) - (b.end ?? 0) ||
    a.id.localeCompare(b.id)
  )
}

/** 予定の1行。time は右の字(17:00–21:00、all day、–1/3) */
export type EventRow = { key: string; title: string; time: string; link?: string }

const clock = (ms: number) => formatDateTime(new Date(ms)).slice(11, 16)
const monthDay = (d: DateStr) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`

/** 予定の1行の字(week の時間割の札と読み上げも同じ) */
export function rowOf(e: PlanEvent): EventRow {
  const base = { key: e.id, title: e.title, link: e.link }
  if (e.kind === 'long') return { ...base, time: `–${monthDay(e.last)}` }
  if (e.kind === 'allday') return { ...base, time: 'all day' }
  // 終わりが無いか、始まりと同じなら、始まりだけ
  return { ...base, time: e.end! > e.start! ? `${clock(e.start!)}–${clock(e.end!)}` : clock(e.start!) }
}

/** 今日画面の予定の1件。short は始まりだけの字(13:00)。続く予定と終日は time と同じ */
export type TodayEvent = EventRow & { kind: PlanEvent['kind']; short: string }

const todayEventOf = (e: PlanEvent): TodayEvent => {
  const row = rowOf(e)
  return { ...row, kind: e.kind, short: e.kind === 'timed' ? clock(e.start!) : row.time }
}

/** 時刻のある予定が終わったか。終わりの時刻ちょうどから終わり。終わりが無いか始まりと同じなら、始まりを過ぎたら終わり */
const isOver = (e: PlanEvent, now: Date) => e.kind === 'timed' && (e.end ?? e.start ?? 0) <= now.getTime()

export type EventBook = {
  /** その日にかかっている予定(続く予定は期間のどの日でも)。並べ終えたもの */
  plansOn: (date: DateStr) => PlanEvent[]
  /** カレンダーの選んだ日の一覧: 期間の中のどの日でも出す */
  dayRows: (date: DateStr) => EventRow[]
  /** week の1日: 続く予定は最初の日だけ。もう始まっていれば今日 */
  weekRows: (date: DateStr, today: DateStr) => EventRow[]
  /** 今日画面: その日の予定。今日(朝4時の決まり)だけ、終わった予定を外す。続く予定と終日は時刻では外さない */
  todayEvents: (date: DateStr, today: DateStr, now: Date) => TodayEvent[]
  /** その日だけの予定がある(続く予定だけの日は、空いている日と同じ扱い) */
  busy: (date: DateStr) => boolean
  isHoliday: (date: DateStr) => boolean
  /** 祝日と行事の名前(曜日の右に出す) */
  dayName: (date: DateStr) => string | undefined
}

export function makeBook(events: readonly PlanEvent[], holidays: readonly Holiday[] = []): EventBook {
  const sorted = [...events].sort(comparePlans)
  const names = new Map<DateStr, Holiday[]>()
  for (const h of holidays) names.set(h.date, [...(names.get(h.date) ?? []), h])
  const plansOn = (date: DateStr) => sorted.filter((e) => e.first <= date && date <= e.last)
  return {
    plansOn,
    dayRows: (date) => plansOn(date).map(rowOf),
    weekRows: (date, today) =>
      plansOn(date)
        .filter((e) => e.kind !== 'long' || date === (e.first < today ? today : e.first))
        .map(rowOf),
    todayEvents: (date, today, now) =>
      plansOn(date)
        .filter((e) => date !== today || !isOver(e, now))
        .map(todayEventOf),
    busy: (date) => plansOn(date).some((e) => e.kind !== 'long'),
    isHoliday: (date) => !!names.get(date)?.some((h) => h.off),
    // 祝日を先に
    dayName: (date) => {
      const list = names.get(date)
      return list && [...new Set([...list].sort((a, b) => Number(b.off) - Number(a.off)).map((h) => h.name))].join('・')
    },
  }
}

export const EMPTY_BOOK = makeBook([])

// ---- 今日画面の、大きな日付の右 ----

/** 次の1件: 残っている時刻のある予定の先頭 */
export const nextTimed = (events: readonly TodayEvent[]) => events.find((e) => e.kind === 'timed')

/** 2段の形の1段。parts が2つ以上なら「・」でつなぐ。rest は、右に「+N」で出す数(0なら出さない) */
export type HeadLine = { parts: { title?: string; time?: string }[]; rest: number }

/** 2段の形(スマホなど)。時刻のある予定は次の1件だけを出し、残りを数える。続く予定と終日だけなら、1件1段で2件まで */
export function headLines(events: readonly TodayEvent[]): HeadLine[] {
  const next = nextTimed(events)
  const days = events.filter((e) => e.kind !== 'timed').map((e) => ({ title: e.title, time: e.kind === 'long' ? e.time : undefined }))
  if (!next) return days.slice(0, 2).map((part, i) => ({ parts: [part], rest: i === 1 ? days.length - 2 : 0 }))
  const rest = events.length - days.length - 1
  if (!days.length) return [{ parts: [{ title: next.title }], rest: 0 }, { parts: [{ time: next.time }], rest }]
  return [{ parts: days, rest: 0 }, { parts: [{ title: next.title, time: next.short }], rest }]
}

/** 1つの列の形(パソコン)で、開くまでに出す段の数 */
export const COLUMN_MAX = 4
/** 列に入りきらない数(「+N」) */
export const columnRest = (events: readonly TodayEvent[]) => Math.max(0, events.length - COLUMN_MAX)

// ---- 読む範囲 ----

/** 日付の範囲(両端を含む) */
export type Range = { from: DateStr; to: DateStr }

export const covers = (r: Range | undefined, days: Range) => !!r && r.from <= days.from && days.to <= r.to

/** API に渡す時点。timeMin は予定の終わり、timeMax は始まりで絞られる */
export const rangeTimes = (r: Range) => ({ timeMin: dayStart(r.from).toISOString(), timeMax: dayStart(addDays(r.to, 1)).toISOString() })
