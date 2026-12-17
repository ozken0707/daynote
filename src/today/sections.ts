// 今日の画面で、何をどの見出しに出すか(仕様書「画面」「今日画面の…」)。決まりはこのファイルだけにまとめる。
import {
  addDays,
  deadlineDate,
  isOverdue,
  logicalDate,
  parseDateTime,
  weekStart,
  weekdayOf,
} from '../model/dates'
import type { DateStr, FocusLine, Repeat, RepeatDone, Task, Tier } from '../model/types'

// ---- 見出しの並び(変えるときはここだけ) ----

/** 左の列(パソコン)。上から順に当てはめ、最初に当てはまった見出しに1回だけ出す */
export const TASK_SECTIONS = ['essential', 'overdue', 'deadline', 'do today', 'carried over'] as const
/** 右の列(パソコン) */
export const REPEAT_SECTIONS = ['everyday', 'weekly', 'hobbies', 'other'] as const

export type TaskSection = (typeof TASK_SECTIONS)[number]

type Ctx = { today: DateStr; at: Date }

const TASK_RULES: Record<TaskSection, (t: Task, c: Ctx) => boolean> = {
  essential: (t) => t.priority === 'essential',
  overdue: (t, c) => isOverdue(t, c.at),
  deadline: (t, c) => deadlineDate(t) === c.today,
  'do today': (t, c) => t.do === c.today,
  'carried over': (t, c) => !!t.do && t.do < c.today,
}

export function sectionOf(t: Task, c: Ctx): TaskSection | undefined {
  return TASK_SECTIONS.find((s) => TASK_RULES[s](t, c))
}

// ---- 表示用の形 ----

export type RowDate = { main: string; extra?: string; warn: boolean }

export type TaskRow = {
  key: string
  title: string
  sub?: string
  done: boolean
  date?: RowDate
}

export type HobbyRow = {
  key: string
  title: string
  tier?: Tier
  weekMin: number
  targetMin: number
  goal?: string
}

export type TodayView = {
  today: DateStr
  focus: FocusLine[]
  tasks: { name: TaskSection; rows: TaskRow[] }[]
  everyday: TaskRow[]
  weekly: TaskRow[]
  hobbies: HobbyRow[]
  other: TaskRow[]
  /** 今日の見出しが全部空 */
  empty: boolean
}

export type TodayInput = {
  now: Date
  tasks: Task[]
  repeats: Repeat[]
  repeatDones: RepeatDone[]
  focus: FocusLine[]
}

/** 12/5 の形 */
export function md(date: DateStr): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d}`
}

function daysBetween(a: DateStr, b: DateStr) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400_000)
}

/** 行の右の日付 */
export function rowDate(t: Task, c: Ctx): RowDate | undefined {
  if (t.due) {
    const day = deadlineDate(t)!
    const over = isOverdue(t, c.at)
    if (day === c.today) return { main: t.due_time ?? md(t.due), warn: true }
    if (over) {
      const late = daysBetween(day, c.today)
      return { main: md(t.due), extra: late > 0 ? `+${late}d` : undefined, warn: true }
    }
    return { main: md(t.due), warn: false }
  }
  if (t.do && t.do !== c.today) return { main: md(t.do), warn: false }
  return undefined
}

function subOf(t: Task, byId: Map<string, Task>): string | undefined {
  if (t.parent) {
    const p = byId.get(t.parent)
    if (p) return p.title
  }
  const parts = [t.theme ?? t.area, t.kind].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

function closedToday(t: Task, today: DateStr) {
  return t.status === 'done' && !!t.closed && logicalDate(parseDateTime(t.closed)) === today
}

const TIER_ORDER: Record<Tier, number> = { main: 0, sub: 1, training: 2 }

export function buildToday(input: TodayInput): TodayView {
  const { now } = input
  const today = logicalDate(now)
  const byId = new Map(input.tasks.map((t) => [t.id, t]))

  // タスク: 未完了と、今日完了にしたもの(完了したときの時点で見出しを決める)
  const buckets = new Map<TaskSection, { row: TaskRow; sort: string }[]>(TASK_SECTIONS.map((s) => [s, []]))
  for (const t of input.tasks) {
    const done = closedToday(t, today)
    if (t.status !== 'todo' && !done) continue
    const c: Ctx = { today, at: done ? parseDateTime(t.closed!) : now }
    const s = sectionOf(t, c)
    if (!s) continue
    const day = deadlineDate(t) ?? t.do ?? '9999-99-99'
    buckets.get(s)!.push({
      row: { key: `task:${t.id}`, title: t.title, sub: subOf(t, byId), done, date: rowDate(t, c) },
      sort: done ? `1${t.closed}` : `0${day}${t.due_time ?? '99:99'}${t.id}`,
    })
  }
  const tasks = TASK_SECTIONS.map((name) => ({
    name,
    rows: buckets
      .get(name)!
      .sort((a, b) => a.sort.localeCompare(b.sort))
      .map((x) => x.row),
  })).filter((s) => s.rows.length)

  // 繰り返し
  const doneToday = new Set(input.repeatDones.filter((d) => d.date === today).map((d) => d.repeat))
  const wd = weekdayOf(today)
  const repeatRows = (list: Repeat[], withSub: boolean): TaskRow[] =>
    list
      .map((r) => ({
        row: {
          key: `repeat:${r.id}`,
          title: r.title,
          sub: withSub ? (r.theme ?? r.area) : undefined,
          done: doneToday.has(r.id),
        },
        id: r.id,
      }))
      .sort((a, b) => Number(a.row.done) - Number(b.row.done) || a.id.localeCompare(b.id))
      .map((x) => x.row)

  const ofSection = (s: Repeat['section']) => input.repeats.filter((r) => r.section === s)
  const everyday = repeatRows(ofSection('everyday'), false)
  const weekly = repeatRows(ofSection('weekly').filter((r) => r.days?.includes(wd)), true)
  const other = repeatRows(ofSection('other'), true)

  const thisWeek = weekStart(today)
  const weekEnd = addDays(thisWeek, 6)
  const hobbies: HobbyRow[] = ofSection('hobbies')
    .filter((r) => !r.paused)
    .map((r) => ({
      key: `repeat:${r.id}`,
      title: r.title,
      tier: r.tier,
      targetMin: r.target_min ?? 0,
      goal: r.goal,
      weekMin: input.repeatDones
        .filter((d) => d.repeat === r.id && d.date >= thisWeek && d.date <= weekEnd)
        .reduce((sum, d) => sum + (d.log ?? []).reduce((s, l) => s + l.min, 0), 0),
      sortKey: `${TIER_ORDER[r.tier ?? 'main']}${r.id}`,
    }))
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map(({ sortKey: _s, ...h }) => h)

  const empty = !tasks.length && !everyday.length && !weekly.length && !hobbies.length && !other.length
  return { today, focus: input.focus, tasks, everyday, weekly, hobbies, other, empty }
}

/** 0.5 の形(時間、小数1桁) */
export function hours(min: number) {
  return (min / 60).toFixed(1)
}
