// 今日の画面で、何をどの見出しに出すか(仕様書「画面」「今日画面の…」)。決まりはこのファイルだけにまとめる。
import { inlineText, parseInline } from '../memo/mdParse'
import {
  addDays,
  deadlineDate,
  isOverdue,
  logicalDate,
  parseDateTime,
  weekDates,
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

/** 曜日で今日以外の日を選んだとき(仕様書「曜日を押すと…」)。deadline と do の両方なら deadline */
export const DAY_SECTIONS = ['deadline', 'do'] as const
export type DaySection = (typeof DAY_SECTIONS)[number]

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
  kind: 'task' | 'repeat'
  id: string
  title: string
  sub?: string
  done: boolean
  /** 先の日の繰り返しは見るだけ */
  checkable: boolean
  date?: RowDate
}

export type HobbyRow = {
  key: string
  title: string
  tier?: Tier
  weekMin: number
  targetMin: number
  goal?: string
  /** 過ぎた日だけ: その日に足した時間(分) */
  dayMin?: number
}

export type TodayView = {
  today: DateStr
  /** 出している日(ふつうは今日) */
  date: DateStr
  isToday: boolean
  /** 今日以外では出さない */
  focus: FocusLine[] | null
  tasks: { name: TaskSection | DaySection; rows: TaskRow[] }[]
  everyday: TaskRow[]
  weekly: TaskRow[]
  hobbies: HobbyRow[]
  other: TaskRow[]
  /** week: 今週/目標、day: 過ぎた日にその日足した時間 */
  hobbyMode: 'week' | 'day'
  /** その日の見出しが全部空(focus は数えない) */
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

export function daysBetween(a: DateStr, b: DateStr) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400_000)
}

/** 行の右の日付 */
export function rowDate(t: Task, c: Ctx): RowDate | undefined {
  if (t.due) {
    const day = deadlineDate(t)!
    const over = isOverdue(t, c.at)
    if (day === c.today) return { main: t.due_time ?? md(t.due), warn: true }
    if (over) {
      const late = daysBetween(day, logicalDate(c.at))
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

export function buildToday(input: TodayInput): TodayView {
  return buildDay(input, logicalDate(input.now))
}

type Bucket = { row: TaskRow; sort: string }

function sortRows(list: Bucket[]) {
  return list.sort((a, b) => a.sort.localeCompare(b.sort)).map((x) => x.row)
}

// ---- 見出しの中の並び(変えるときはここだけ)。終わったものはどの見出しでも一番下(終えた順) ----

const NO_DAY = '9999-99-99'
/** 締切の近い順。同じ日は時刻つきを時刻順に先へ、締切なしは最後 */
const deadlineKey = (t: Task) => `${deadlineDate(t) ?? NO_DAY}${t.due_time ?? '99:99'}`
/** やる日の古い順。やる日なしは最後 */
const doKey = (t: Task) => t.do ?? NO_DAY
/** 作った順 */
const createdKey = (t: { created: string; id: string }) => `${t.created}${t.id}`

/** 締切で並べる見出し(essential・overdue・deadline)。ほかの日の deadline も */
const BY_DEADLINE: readonly string[] = ['essential', 'overdue', 'deadline']

/**
 * 今日画面の見出しの中の並び。essential・overdue・deadline は締切が近い順、do today・carried over(ほかの日の do)はやる日が古い順。
 * 同じなら作った順
 */
export function sortKey(t: Task, done: boolean, section: TaskSection | DaySection) {
  if (done) return `1${t.closed}`
  return `0${BY_DEADLINE.includes(section) ? deadlineKey(t) : doKey(t)}${createdKey(t)}`
}

/** すべて画面のエリアの中の並び: 締切 → やる日 → 作った順 */
export function allSortKey(t: Task, done: boolean) {
  if (done) return `1${t.closed}`
  return `0${deadlineKey(t)}${doKey(t)}${createdKey(t)}`
}

/** 繰り返しの区分(main → sub → training)の並び */
export const TIER_ORDER: Record<Tier, number> = { main: 0, sub: 1, training: 2 }

/** 繰り返しの並び(今日・すべてで同じ): hobbies は区分の順、その中と、ほかの見出しは作った順 */
export function repeatOrderKey(r: Repeat) {
  return `${r.section === 'hobbies' ? TIER_ORDER[r.tier ?? 'main'] : 0}${createdKey(r)}`
}

/** date の一覧。今日なら今日の見出し、ほかの日ならその日の見出し */
export function buildDay(input: TodayInput, date: DateStr): TodayView {
  const { now } = input
  const today = logicalDate(now)
  const isToday = date === today
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const taskRow = (t: Task, done: boolean, c: Ctx): TaskRow => ({
    key: `task:${t.id}`,
    kind: 'task',
    id: t.id,
    title: t.title,
    sub: subOf(t, byId),
    done,
    checkable: true,
    date: rowDate(t, c),
  })

  let tasks: TodayView['tasks']
  if (isToday) {
    // 未完了と、今日完了にしたもの(完了したときの時点で見出しを決める)
    const buckets = new Map<TaskSection, Bucket[]>(TASK_SECTIONS.map((s) => [s, []]))
    for (const t of input.tasks) {
      const done = closedToday(t, today)
      if (t.status !== 'todo' && !done) continue
      const c: Ctx = { today, at: done ? parseDateTime(t.closed!) : now }
      const s = sectionOf(t, c)
      if (!s) continue
      buckets.get(s)!.push({ row: taskRow(t, done, c), sort: sortKey(t, done, s) })
    }
    tasks = TASK_SECTIONS.map((name) => ({ name, rows: sortRows(buckets.get(name)!) })).filter((s) => s.rows.length)
  } else {
    // その日が期限・やる日のもの。完了したものは線を引いて出す(やめたものは出さない)
    const buckets = new Map<DaySection, Bucket[]>(DAY_SECTIONS.map((s) => [s, []]))
    const c: Ctx = { today: date, at: now }
    for (const t of input.tasks) {
      if (t.status === 'dropped') continue
      const s: DaySection | undefined = deadlineDate(t) === date ? 'deadline' : t.do === date ? 'do' : undefined
      if (!s) continue
      const done = t.status === 'done'
      buckets.get(s)!.push({ row: taskRow(t, done, c), sort: sortKey(t, done, s) })
    }
    tasks = DAY_SECTIONS.map((name) => ({ name, rows: sortRows(buckets.get(name)!) })).filter((s) => s.rows.length)
  }

  // 繰り返し
  const doneOn = new Set(input.repeatDones.filter((d) => d.date === date).map((d) => d.repeat))
  const checkable = date <= today
  const wd = weekdayOf(date)
  const repeatRows = (list: Repeat[], withSub: boolean): TaskRow[] =>
    list
      .map((r) => ({
        row: {
          key: `repeat:${r.id}`,
          kind: 'repeat' as const,
          id: r.id,
          title: r.title,
          sub: withSub ? (r.theme ?? r.area) : undefined,
          done: doneOn.has(r.id),
          checkable,
        },
        order: repeatOrderKey(r),
      }))
      .sort((a, b) => Number(a.row.done) - Number(b.row.done) || a.order.localeCompare(b.order))
      .map((x) => x.row)

  const ofSection = (s: Repeat['section']) => input.repeats.filter((r) => r.section === s)
  const everyday = repeatRows(ofSection('everyday'), false)
  const weekly = repeatRows(ofSection('weekly').filter((r) => r.days?.includes(wd)), true)
  const other = repeatRows(ofSection('other'), true)

  const hobbyMode = date < today ? 'day' : 'week'
  const thisWeek = weekStart(today)
  const weekEnd = addDays(thisWeek, 6)
  const minutes = (r: Repeat, from: DateStr, to: DateStr) =>
    input.repeatDones
      .filter((d) => d.repeat === r.id && d.date >= from && d.date <= to)
      .reduce((sum, d) => sum + (d.log ?? []).reduce((s, l) => s + l.min, 0), 0)
  const hobbies: HobbyRow[] = ofSection('hobbies')
    .filter((r) => !r.paused)
    .map((r) => ({
      key: `repeat:${r.id}`,
      title: r.title,
      tier: r.tier,
      targetMin: r.target_min ?? 0,
      goal: r.goal,
      weekMin: minutes(r, thisWeek, weekEnd),
      dayMin: hobbyMode === 'day' ? minutes(r, date, date) : undefined,
      sortKey: repeatOrderKey(r),
    }))
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map(({ sortKey: _s, ...h }) => h)

  const empty = !tasks.length && !everyday.length && !weekly.length && !hobbies.length && !other.length
  return {
    today,
    date,
    isToday,
    focus: isToday ? input.focus : null,
    tasks,
    everyday,
    weekly,
    hobbies,
    other,
    hobbyMode,
    empty,
  }
}

/** 見せる日: 選んだ曜日。選んでいない・週が変わったときは今日 */
export function selectedDay(today: DateStr, picked: DateStr | null): DateStr {
  return picked && weekDates(today).includes(picked) ? picked : today
}

/** たたんだ focus の1行: 小見出しを · でつなぎ、件数を足す */
export function focusSummary(lines: FocusLine[]): string {
  // まとめの1行は字だけ(Markdown の飾りは外す)
  const heads = lines.filter((l) => l.heading).map((l) => inlineText(parseInline(l.text)))
  const count = lines.filter((l) => !l.heading).length
  return [...heads, `${count}件`].join(' · ')
}

/** 0.5 の形(時間、小数1桁) */
export function hours(min: number) {
  return (min / 60).toFixed(1)
}

// ---- やめた行を少しだけ残す ----

/** やめたにした行。ファイルはすぐ dropped にするが、一覧ではペンの線と輪の間だけ完了の形で残す */
export type Linger = { section: TaskSection | DaySection; row: TaskRow; index: number }

/**
 * 一覧から消えた行を、消える前の見出しの同じ位置に完了の形で差し込む。
 * 見出しごと消えていたら、見出しの並びの位置に作り直す
 */
export function withLinger(v: TodayView, list: Linger[]): TodayView {
  const order: readonly string[] = v.isToday ? TASK_SECTIONS : DAY_SECTIONS
  const present = new Set(v.tasks.flatMap((s) => s.rows.map((r) => r.key)))
  const add = list.filter((l) => !present.has(l.row.key) && order.includes(l.section))
  if (!add.length) return v
  const tasks = order
    .map((name) => {
      const rows = [...(v.tasks.find((s) => s.name === name)?.rows ?? [])]
      for (const l of add.filter((x) => x.section === name).sort((a, b) => a.index - b.index)) {
        rows.splice(Math.min(l.index, rows.length), 0, { ...l.row, done: true })
      }
      return { name: name as TaskSection | DaySection, rows }
    })
    .filter((s) => s.rows.length)
  return { ...v, tasks, empty: false }
}
