// 日を選ぶシートの中の選び方。do は1日だけ、progress は何日でも。どちらも save を押すまでは印だけで、タスクは変えない。
import { openProgress, toggleDate } from '../model/progress'
import type { DateStr, Task } from '../model/types'

export type DayKind = 'do' | 'progress'
export type DayPick = { id: string; kind: 'do'; date?: DateStr } | { id: string; kind: 'progress'; dates: DateStr[] }

/** 開いたときに選んである日 */
export function pickedDays(t: Task, kind: DayKind, today: DateStr): DateStr[] {
  if (kind === 'progress') return openProgress(t, today)
  return t.do ? [t.do] : []
}

/** 日を押したあとの選んだ日。選んである日なら外れる。do で別の日を押すと選び直し */
export function pressDay(kind: DayKind, dates: DateStr[], d: DateStr): DateStr[] {
  if (kind === 'progress') return toggleDate(dates, d)
  return dates.includes(d) ? [] : [d]
}

/** save で決まる形。do で何も選んでいなければ、やる日を無くす */
export const pickOf = (id: string, kind: DayKind, dates: DateStr[]): DayPick => (kind === 'do' ? { id, kind, date: dates[0] } : { id, kind, dates })
