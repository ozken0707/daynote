// 何件かの日を一度に決めるときの決まり(仕様書「まとめて日を変える」の「日を選ぶシート(まとめて)」)。
// 開いたときの黒い日・押せない日・save で各タスクに入る日・数字の色・左下の文。
import { datesText, md } from '../add/text'
import { deadlineDate, dueColor, dueShown, type DueColor } from '../model/dates'
import { openProgress, sortDates } from '../model/progress'
import type { DateStr, Task } from '../model/types'
import type { DayKind } from './days'

/** save で決まる形。opened: 開いたときの黒い日、dates: save したときの黒い日 */
export type ManyPick = { ids: string[]; kind: DayKind; opened: DateStr[]; dates: DateStr[] }

/** 全部の do が同じ日なら、その日 */
function commonDo(tasks: readonly Task[]): DateStr | undefined {
  const day = tasks[0]?.do
  return tasks.every((t) => t.do === day) ? day : undefined
}

/** 開いたときに黒くする日。do は全部が同じ日のときだけ、progress は全部が持っている、これからの日だけ */
export function commonDays(tasks: readonly Task[], kind: DayKind, today: DateStr): DateStr[] {
  if (!tasks.length) return []
  if (kind === 'do') {
    const day = commonDo(tasks)
    return day ? [day] : []
  }
  const [first, ...rest] = tasks.map((t) => openProgress(t, today))
  return first.filter((d) => rest.every((days) => days.includes(d)))
}

/** progress で押せない日(全部の do が同じ日) */
export function lockedDays(tasks: readonly Task[], kind: DayKind, today: DateStr): DateStr[] {
  const day = kind === 'progress' ? commonDo(tasks) : undefined
  return day && day >= today ? [day] : []
}

/**
 * save でそのタスクに入る日。do は黒い日(無ければ日付なし)にし、進める日だったら進める日から外す。
 * progress は開いたときの黒い日を外して今の黒い日を足す(一部だけが持っていた日は残る)。do と同じ日には入れない
 */
export function daysFor(t: Pick<Task, 'do' | 'progress'>, p: Pick<ManyPick, 'kind' | 'opened' | 'dates'>): Pick<Task, 'do' | 'progress'> {
  const day = p.kind === 'do' ? p.dates[0] : t.do
  const progress = p.kind === 'do' ? (t.progress ?? []) : [...(t.progress ?? []).filter((d) => !p.opened.includes(d)), ...p.dates]
  const rest = sortDates(progress).filter((d) => d !== day)
  return { do: day, progress: rest.length ? rest : undefined }
}

export type DueMark = { date: DateStr; color: DueColor }

/** カレンダーの数字に付ける締切の色。同じ日に橙と青があれば橙(古い順) */
export function dueMarks(tasks: readonly Task[], today: DateStr): DueMark[] {
  const marks = new Map<DateStr, DueColor>()
  for (const t of tasks) {
    const due = dueShown(t)
    const color = dueColor(t, today)
    if (due && color && marks.get(due.date) !== 'warn') marks.set(due.date, color)
  }
  return [...marks].map(([date, color]) => ({ date, color })).sort((a, b) => a.date.localeCompare(b.date))
}

/** 文の中の題名の長さ。左下は2行までに収め、日を押すたびにシートの高さが変わらないようにする */
const NAME_MAX = 12
const nameOf = (t: Task) => {
  const chars = Array.from(t.title)
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX).join('')}…` : t.title
}
const others = (n: number) => (n > 1 ? ` ほか${n - 1}件` : '')

export type Note = { text: string; warn?: boolean }

/** 左下の文。上から順に、当てはまる1つだけ: 締切のあと(橙)→ do の日なので入らない → いつもの色の説明 */
export function manyNote(tasks: readonly Task[], kind: DayKind, dates: readonly DateStr[], today: DateStr): Note {
  // do の日と同じ進める日はそのタスクには入らないので、締切と比べない
  const late = tasks.filter((t) => {
    const due = deadlineDate(t)
    return !!due && dates.some((d) => d > due && !(kind === 'progress' && d === t.do))
  })
  if (late.length) return { text: `締切のあと: ${nameOf(late[0])} ${md(dueShown(late[0])!.date)}${others(late.length)}`, warn: true }

  const kept = kind === 'progress' ? tasks.filter((t) => t.do && dates.includes(t.do)) : []
  if (kept.length) return { text: `${datesText(sortDates(kept.map((t) => t.do!)))} は do の日なので、${nameOf(kept[0])}${others(kept.length)}には入りません` }

  const marks = dueMarks(tasks, today)
  const days = (color: DueColor) => datesText(marks.filter((m) => m.color === color).map((m) => m.date))
  const [locked, warn, accent] = [datesText(lockedDays(tasks, kind, today)), days('warn'), days('accent')]
  return { text: [locked && `${locked} は do の日`, warn && `橙は deadline ${warn}`, accent && `青は deadline ${accent}`].filter(Boolean).join('、') }
}
