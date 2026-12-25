// 日付の決まりはすべてここ(仕様書「日付と週」)。
// - 時刻はいつも日本時間(+09:00)。端末の時間帯の設定には左右されない
// - 日付が変わるのは朝4時。夜中の0〜4時は前の日
// - 週(趣味の合計)は月曜の朝4時から。今日画面の帯の並びだけ日曜始まり
// - 時刻つきの締切はその時刻を過ぎたら overdue、日付だけの締切は日付が変わったら(朝4時)overdue
import { WEEKDAYS, type DateStr, type DateTimeStr, type Task, type TimeStr, type Weekday } from './types'

export const DAY_START_HOUR = 4
const JST_MS = 9 * 3600_000
const DAY_MS = 86400_000

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** 日本時間の暦の値(論理日ではなく、時計どおり) */
function jst(at: Date) {
  const d = new Date(at.getTime() + JST_MS)
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    min: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  }
}

/** 例 2026-12-17T10:30:15+09:00 */
export function formatDateTime(at: Date): DateTimeStr {
  const p = jst(at)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.min)}:${pad(p.s)}+09:00`
}

export function parseDateTime(s: DateTimeStr): Date {
  const t = Date.parse(s)
  if (Number.isNaN(t)) throw new Error(`日時が読めません: ${s}`)
  return new Date(t)
}

function random4() {
  const b = crypto.getRandomValues(new Uint8Array(2))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** 例 20261216-2108-a3f9(作った時計どおりの日時+小文字16進4文字) */
export function makeId(at: Date): string {
  const p = jst(at)
  return `${p.y}${pad(p.m)}${pad(p.d)}-${pad(p.h)}${pad(p.min)}-${random4()}`
}

// ---- 論理日(朝4時で変わる日付) ----

/** その時点の日付。0:00〜3:59 は前の日 */
export function logicalDate(at: Date): DateStr {
  const p = jst(new Date(at.getTime() - DAY_START_HOUR * 3600_000))
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

/** その日が始まる時点(日本時間の朝4時) */
export function dayStart(date: DateStr): Date {
  return new Date(Date.parse(`${date}T${pad(DAY_START_HOUR)}:00:00+09:00`))
}

function dateToUtcMs(date: DateStr) {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function utcMsToDate(ms: number): DateStr {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function addDays(date: DateStr, n: number): DateStr {
  return utcMsToDate(dateToUtcMs(date) + n * DAY_MS)
}

export function weekdayOf(date: DateStr): Weekday {
  // getUTCDay: 0=日曜。WEEKDAYS は mon 始まり
  return WEEKDAYS[(new Date(dateToUtcMs(date)).getUTCDay() + 6) % 7]
}

// ---- 週(月曜の朝4時から) ----

/** その日を含む週の月曜 */
export function weekStart(date: DateStr): DateStr {
  return addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)))
}

/** 今日画面の帯の7日。並びだけ日曜始まり(sun〜sat)で、趣味の合計が使う weekStart・isSameWeek(月曜から)とは別 */
export function weekDates(date: DateStr): DateStr[] {
  const sun = addDays(date, -new Date(dateToUtcMs(date)).getUTCDay())
  return WEEKDAYS.map((_, i) => addDays(sun, i))
}

/** 土日の色の名前(tokens.css の --sunday・--saturday)。平日は無し。祝日は日曜と同じ(土曜と重なっても) */
export type DayTone = 'sunday' | 'saturday'

export function dayTone(date: DateStr, holiday = false): DayTone | undefined {
  if (holiday) return 'sunday'
  const day = weekdayOf(date)
  return day === 'sun' ? 'sunday' : day === 'sat' ? 'saturday' : undefined
}

export function isSameWeek(a: DateStr, b: DateStr) {
  return weekStart(a) === weekStart(b)
}

// ---- 月(done/YYYY-MM/) ----

export function monthOf(date: DateStr): string {
  return date.slice(0, 7)
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`
}

/** 開いたときに読む done/ の月: 今月と先月 */
export function doneMonthsToLoad(now: Date): string[] {
  const m = monthOf(logicalDate(now))
  return [m, prevMonth(m)]
}

/** 閉じたタスクを入れる done/YYYY-MM/ の月。閉じた時点の論理日の月 */
export function doneMonthForClosed(closed: DateTimeStr): string {
  return monthOf(logicalDate(parseDateTime(closed)))
}

// ---- 締切 ----

/** 時刻つきの締切の時点。時刻は時計どおり(12/18 01:00 は 12/18 の午前1時) */
export function dueInstant(due: DateStr, dueTime: TimeStr): Date {
  return new Date(Date.parse(`${due}T${dueTime}:00+09:00`))
}

/**
 * 締切をどの日の deadline に出すか。時刻つきは朝4時の決まりで数える
 * (12/19 00:00 締切は 12/18 の deadline)。overdue になる時刻は時計どおりのまま
 */
export function deadlineDate(task: Pick<Task, 'due' | 'due_time'>): DateStr | undefined {
  if (!task.due) return undefined
  if (task.due_time) return logicalDate(dueInstant(task.due, task.due_time))
  return task.due
}

/**
 * 一覧に出す締切。夜中0時ちょうどの締切は前の日の 24:00 と出す(ファイルの due・due_time はそのまま)。
 * 1:00〜3:59 は時計どおり
 */
export function dueShown(task: Pick<Task, 'due' | 'due_time'>): { date: DateStr; time?: string } | undefined {
  if (!task.due) return undefined
  if (task.due_time === '00:00') return { date: addDays(task.due, -1), time: '24:00' }
  return { date: task.due, time: task.due_time }
}

/**
 * 締切の早い順に並べるための字(どの画面でも同じ)。同じ日の中は時刻の早い順で、0:00〜3:59 はその日の時刻つきの最後、時刻なしはその後。
 * 締切なしは一番後
 */
export function dueKey(task: Pick<Task, 'due' | 'due_time'>): string {
  return `${deadlineDate(task) ?? '9999-99-99'} ${task.due_time ? `${task.due} ${task.due_time}` : '9999'}`
}

/** 締切の字の色(色の変数の名前)。warn は橙、accent は青 */
export type DueColor = 'warn' | 'accent'

/**
 * 締切の字の色。今日の締切と過ぎた締切は橙、まだ先の締切は青。締切なしと、終わったものは色なし(灰色のまま)。
 * today は本当の今日(朝4時の決まり)。曜日でほかの日を見ているときも、見ている日ではなく今日を渡す
 */
export function dueColor(task: Pick<Task, 'due' | 'due_time' | 'status'>, today: DateStr): DueColor | undefined {
  const day = deadlineDate(task)
  if (!day || task.status !== 'todo') return undefined
  return day <= today ? 'warn' : 'accent'
}

export function isOverdue(task: Pick<Task, 'due' | 'due_time'>, now: Date): boolean {
  if (!task.due) return false
  if (task.due_time) return now.getTime() > dueInstant(task.due, task.due_time).getTime()
  return logicalDate(now) > task.due
}
