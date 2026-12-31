// 繰り返しの記録の計算(仕様書「繰り返しの記録」)。月の表の1日に何を出すか、週ごとの合計、棒の高さは、このファイルだけで決める。
// 表示はしない。ドライブから読むのは sync/engine.ts。
import { monthWeeks, shiftMonth, type Month } from '../calendar/build'
import { addDays, monthOf, weekdayOf, weekStart } from '../model/dates'
import { pauseOn } from '../model/pause'
import type { DateStr, Repeat } from '../model/types'
import { hours, md } from '../today/sections'

/** やった日 → その日の分の合計(hobbies 以外は 0) */
export type DoneDays = ReadonlyMap<DateStr, number>

// ---- 月の表 ----

/** done: やった / partial: 子だけ途中までやった / missed: チェックが無い / none: 何も出さない / today: 今日でまだ / future: 先の日 / rest: 休んだ日 */
export type DayState = 'done' | 'partial' | 'missed' | 'none' | 'today' | 'future' | 'rest'
export type LogDay = { date: DateStr; day: number; state: DayState; isToday: boolean; min: number; line?: RestLine }
/** 休んだ日の線。隣の日も休みなら、その側のマスの端まで引く(週や月をまたいでも) */
export type RestLine = { left: boolean; right: boolean }

export type MonthInput = {
  repeat: Pick<Repeat, 'section' | 'days' | 'pauses'>
  month: Month
  today: DateStr
  /** この月にやった日。まだ分からなければ null(日付だけを出す) */
  done: DoneDays | null
  /** この月に、子だけ途中までやった日(完了の日が入っていてもよい。完了を先に出す) */
  partials?: ReadonlySet<DateStr>
  /** 前の月に1回でもやっている(途中までも数える)。まだ読めていなければ false */
  doneBefore: boolean
  /** この月の外の日にやったか(途中までも数える。月をまたぐ線の端を決める。手元で分かる分だけ) */
  doneOutside?: (date: DateStr) => boolean
}

/** チェックが無い日に枠を出す見出しか。hobbies と other はやった日だけ */
export const hasFrames = (repeat: Pick<Repeat, 'section'>) => repeat.section === 'everyday' || repeat.section === 'weekly'

/** 枠を出し始める日: 前の月にやっていれば1日から、いなければその月で最初にやった日(途中までも)から。どちらも無ければ出さない */
function framesFrom({ month, done, partials = new Set(), doneBefore }: MonthInput): DateStr | undefined {
  if (!done) return undefined
  if (doneBefore) return `${month}-01`
  return [...done.keys(), ...partials].filter((d) => monthOf(d) === month).sort()[0]
}

/** 1日から月末までの週(日曜始まり)。前後の月の日は空のマス(null) */
export function monthLog(input: MonthInput): (LogDay | null)[][] {
  const { repeat, month, today, done, partials } = input
  const from = framesFrom(input)
  const expected = (d: DateStr) => repeat.section === 'everyday' || (repeat.section === 'weekly' && !!repeat.days?.includes(weekdayOf(d)))
  /** 休んでいて、やってもいない日(先の日は入れない)。まだ読めていない月には出さない */
  const rests = (d: DateStr) =>
    !!done && d <= today && !!pauseOn(repeat, d) && !(monthOf(d) === month ? done.has(d) || !!partials?.has(d) : input.doneOutside?.(d))
  const lineOf = (d: DateStr): RestLine => ({ left: rests(addDays(d, -1)), right: rests(addDays(d, 1)) })
  const stateOf = (d: DateStr): DayState => {
    if (done?.has(d)) return 'done'
    if (done && partials?.has(d)) return 'partial'
    if (d > today) return 'future'
    if (rests(d)) return 'rest'
    if (d === today) return 'today'
    return from !== undefined && d >= from && expected(d) ? 'missed' : 'none'
  }
  return monthWeeks(month).map((week) =>
    week.map((date) => {
      if (monthOf(date) !== month) return null
      const cell: LogDay = { date, day: Number(date.slice(8)), state: stateOf(date), isToday: date === today, min: done?.get(date) ?? 0 }
      return cell.state === 'rest' ? { ...cell, line: lineOf(date) } : cell
    }),
  )
}

/** 表の下に印の説明を出すか: 今子があるか、その月に途中までの日がある繰り返しだけ(hobbies は子を出さない) */
export const hasLegend = (repeat: Pick<Repeat, 'section' | 'kids'>, partials: ReadonlySet<DateStr>) => repeat.section !== 'hobbies' && (!!repeat.kids?.length || partials.size > 0)

/** 読み上げ: 12/24 チェック無し */
export function dayLabel(c: LogDay, hobby: boolean): string {
  const state = c.state === 'done' ? (hobby ? `${hours(c.min)}h` : 'やった') : c.state === 'partial' ? '途中まで' : c.state === 'missed' ? 'チェック無し' : c.state === 'rest' ? '休止' : ''
  return [md(c.date), c.isToday ? '今日' : '', state].filter(Boolean).join(' ')
}

/** 題名の下の種類: everyday / weekly · mon thu / main · 4.0h/week / other */
export function kindText(repeat: Pick<Repeat, 'section' | 'days' | 'tier' | 'target_min'>): string {
  if (repeat.section === 'weekly') return ['weekly', repeat.days?.join(' ')].filter(Boolean).join(' · ')
  if (repeat.section === 'hobbies') return [repeat.tier, repeat.target_min ? `${hours(repeat.target_min)}h/week` : ''].filter(Boolean).join(' · ')
  return repeat.section
}

/** 読めなかったときに、表の代わりに出す文 */
export function unreadableText(month: Month, offline: boolean): string {
  const m = Number(month.slice(5))
  return offline ? `電波がないので、${m}月の記録は読めません。` : `${m}月の記録を読めませんでした。`
}

// ---- 週ごとの合計 ----

export const LOG_WEEKS = 8
/** start: その週の月曜。min: 月曜から日曜の合計(分)。まだ読めていない日が入る週は null。rest: 7日とも休みで、時間も0 */
export type LogWeek = { start: DateStr; min: number | null; rest?: boolean }

/** 今週までの8週の月曜。左が古い */
const weekStarts = (today: DateStr) => Array.from({ length: LOG_WEEKS }, (_, i) => addDays(weekStart(today), 7 * (i - LOG_WEEKS + 1)))

/** 8週に入る月(古い順、今月まで) */
export function weekMonths(today: DateStr): Month[] {
  const out = [monthOf(weekStarts(today)[0])]
  while (out[out.length - 1] < monthOf(today)) out.push(shiftMonth(out[out.length - 1], 1))
  return out
}

/** monthDays: その月にやった日。まだ読めていなければ null。repeat は休んだ週を見るため */
export function weekTotals(today: DateStr, monthDays: (month: Month) => DoneDays | null, repeat: Pick<Repeat, 'pauses'> = {}): LogWeek[] {
  const months = new Map(weekMonths(today).map((m) => [m, monthDays(m)]))
  return weekStarts(today).map((start) => {
    let min = 0
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i)
      if (d > today) break
      const days = months.get(monthOf(d))
      if (!days) return { start, min: null }
      min += days.get(d) ?? 0
    }
    const rest = !min && Array.from({ length: 7 }, (_, i) => addDays(start, i)).every((d) => pauseOn(repeat, d))
    return rest ? { start, min, rest } : { start, min }
  })
}

/** 棒を出すか。読めている週が全部0時間なら、見出しごと出さない */
export const hasTime = (weeks: LogWeek[]) => weeks.some((w) => !!w.min)

/** 目標の高さより上に、この割合まではいつも空ける */
const TOP_OF_TARGET = 1.4

/** 棒の高さと目標の線(0〜1)。一番高い週か、目標の1.4倍の大きいほうが上の端 */
export function barsOf(weeks: LogWeek[], target: number) {
  const top = Math.max(target * TOP_OF_TARGET, ...weeks.map((w) => w.min ?? 0)) || 1
  return {
    target: target > 0 ? target / top : null,
    bars: weeks.map((w) => ({ ...w, height: w.min === null ? null : w.min / top, reached: target > 0 && w.min !== null && w.min >= target })),
  }
}

/** 読み上げ: 11/2 の週 1.5h */
export const weekLabel = (w: LogWeek) => `${md(w.start)} の週 ${w.min === null ? '読めていません' : w.rest ? '休止' : `${hours(w.min)}h`}`
