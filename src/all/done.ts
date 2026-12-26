// 終えたタスクの一覧の決まり(仕様書「終えたタスクの一覧」)。1か月分を日ごとにまとめる。表示はしない。
import { shiftMonth, type Month } from '../calendar/build'
import type { SubParts } from '../list/subFit'
import { logicalDate, parseDateTime } from '../model/dates'
import type { DateStr, Task } from '../model/types'
import { subLine } from '../today/sections'
import { matchedBy, matches, type Filter, type Tag } from './filter'

export type DoneRow = {
  key: string
  id: string
  title: string
  /** 2行目。親の下に並ぶ子には無い */
  sub?: string
  /** 頭に親の名前があるときの、縮め方 */
  subParts?: SubParts
  dropped: boolean
}
/** kids: 同じ日に終えた子(親の下に字下げして出す) */
export type DoneItem = { row: DoneRow; kids: DoneRow[] }
export type DoneDay = { date: DateStr; items: DoneItem[] }

/** 終えた日(朝4時の決まり) */
export const closedDate = (t: Task): DateStr => logicalDate(parseDateTime(t.closed!))

/** あとに終えたものが上。同じ時に終えたもの(親と同時に閉じた子どうし)は作った順 */
const byClosed = (a: Task, b: Task) => b.closed!.localeCompare(a.closed!) || a.created.localeCompare(b.created) || a.id.localeCompare(b.id)

/**
 * tasks: その月に終えたもの。known: 親の名前を探すところ(手元の写しと、読み終えた月)。
 * 絞っているとき親子を一緒に残すのは、同じ日に終えたものだけ
 */
export function buildDone(tasks: Task[], known: Task[], filter: Filter): DoneDay[] {
  const byId = new Map(known.map((t) => [t.id, t]))
  const inMonth = new Map(tasks.map((t) => [t.id, t]))
  const kidsOf = new Map<string, Task[]>()
  const tops: Task[] = []
  for (const t of [...tasks].sort(byClosed)) {
    const parent = t.parent ? inMonth.get(t.parent) : undefined
    if (parent && closedDate(parent) === closedDate(t)) kidsOf.set(parent.id, [...(kidsOf.get(parent.id) ?? []), t])
    else tops.push(t)
  }
  const rowOf = (t: Task, sub: Pick<DoneRow, 'sub' | 'subParts'>): DoneRow => ({ key: `task:${t.id}`, id: t.id, title: t.title, ...sub, dropped: t.status === 'dropped' })
  const days = new Map<DateStr, DoneItem[]>()
  for (const t of tops) {
    const kids = kidsOf.get(t.id) ?? []
    if (![t, ...kids].some((x) => matches(x, filter))) continue
    const parent = t.parent ? byId.get(t.parent) : undefined
    const item = { row: rowOf(t, subLine(parent?.title, [t.theme ?? t.area, t.kind])), kids: kids.map((k) => rowOf(k, {})) }
    const date = closedDate(t)
    days.set(date, [...(days.get(date) ?? []), item])
  }
  return [...days].map(([date, items]) => ({ date, items })).sort((a, b) => b.date.localeCompare(a.date))
}

const countRows = (d: DoneDay) => d.items.reduce((n, i) => n + 1 + i.kids.length, 0)

/** 2列のとき: 日の切れ目のうち、左の件数が半分に一番近くなる所で分ける(同じ近さなら左を長く) */
export function splitDays(days: DoneDay[]): [DoneDay[], DoneDay[]] {
  const half = days.reduce((n, d) => n + countRows(d), 0) / 2
  let best = days.length
  let gap = Infinity
  let left = 0
  days.forEach((d, i) => {
    left += countRows(d)
    if (Math.abs(left - half) > gap) return
    gap = Math.abs(left - half)
    best = i + 1
  })
  return [days.slice(0, best), days.slice(best)]
}

/** 開いたときの月: 今月。今月に終えたものがまだ無ければ先月(先月が一番古い月より前なら今月のまま) */
export function firstMonth(thisMonth: Month, doneThisMonth: number, oldest: Month | undefined): Month {
  const before = shiftMonth(thisMonth, -1)
  return !doneThisMonth && oldest && oldest <= before ? before : thisMonth
}

const nameOf = (month: Month) => `${Number(month.slice(5))}月`

/** シートの下の段の件数: その月に終えたもののうち、それ自身が当てはまる数 */
export const doneCount = (month: Month, tasks: Task[], filter: Filter) => `${nameOf(month)}に${tasks.filter((t) => matches(t, filter)).length}件`

export const nothingDone = (month: Month, tags: Tag[]) => `${tags.length ? `${matchedBy(tags)}、` : ''}終えたタスクは、${nameOf(month)}にはありません`

export const readingText = (month: Month, read: number, total?: number) => `${nameOf(month)}を読んでいます${total === undefined ? '' : ` ${read} / ${total}`}`

export const unreadableText = (month: Month, offline: boolean) => (offline ? `電波がないので、${nameOf(month)}は読めません` : `${nameOf(month)}は読めませんでした`)
