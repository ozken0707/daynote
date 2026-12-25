// week の画面で、何をどの日のどの見出しに出すか(仕様書「week 画面」)。決まりはこのファイルだけにまとめる。
// 1日ずつの作り方(sourceOf)は、カレンダー画面の選んだ日とマスでも使う(dayMaker)。
// 今日から7日間に、締切・やる日・進める日のある未完了のタスクを出す(同じタスクが別の日に何回出てもよい)。日の決まっていないものは no day。
import { placeKey } from '../list/rowKey'
import { addDays, deadlineDate, dueColor, dueKey, dueShown, isOverdue, logicalDate } from '../model/dates'
import { openProgress } from '../model/progress'
import { taskRank, type TaskOrder } from '../model/taskOrder'
import type { DateStr, Task } from '../model/types'
import { beforePick, dayWord, dueText, lateDays, movedSpots, nextDay, progressMark, subOf, wordAt, type HeldDays, type NextDay, type RowDate, type Spot, type TaskRow } from '../today/sections'

/** 今日と先の6日 */
export const WEEK_DAYS = 7
/** 1日の中の見出しの並び。同じ日に重なったら、上から順に最初に当てはまる見出しに1回だけ出す */
export const WEEK_SECTIONS = ['deadline', 'do', 'progress'] as const
export type WeekSection = (typeof WEEK_SECTIONS)[number]
/** no day の行の名前(@ のあと)と見出しの名前 */
const NO_DAY = 'no-day'

export type WeekGroup = { name: WeekSection; rows: TaskRow[] }
/** 何も無い日も groups が空のまま残す */
export type WeekDay = { date: DateStr; groups: WeekGroup[] }
export type WeekView = { today: DateStr; noDay: TaskRow[]; days: WeekDay[] }
export type WeekInput = { now: Date; tasks: Task[]; taskOrder?: TaskOrder }

type Ctx = { today: DateStr; now: Date }

/** 残っている進める日(今日から先)。今日の分をもう進めていたら、今日は数えない */
const progressDays = (t: Task, today: DateStr) => openProgress(t, today).filter((d) => !(d === today && t.progressed?.includes(d)))

const SECTION_RULES: Record<WeekSection, (t: Task, date: DateStr, today: DateStr) => boolean> = {
  deadline: (t, date) => deadlineDate(t) === date,
  do: (t, date) => t.do === date,
  progress: (t, date, today) => progressDays(t, today).includes(date),
}

/** 過ぎたやる日 */
const lateDo = (t: Task, today: DateStr) => (t.do && t.do < today ? t.do : undefined)

/**
 * no day に入るか: 今日から先にやる日も進める日も無いもの(締切だけ・締切ややる日が過ぎたものも)。someday は入れない。
 * 日付の無い子は、未完了の親があれば入れない
 */
function inNoDay(t: Task, today: DateStr, byId: ReadonlyMap<string, Task>) {
  if (t.priority === 'someday') return false
  if ((t.do && t.do >= today) || progressDays(t, today).length) return false
  return !!t.due || !!t.do || !t.parent || byId.get(t.parent)?.status !== 'todo'
}

// ---- 行の右の2段 ----

/** 上が締切(過ぎていれば 12/22 +2d)、下が second。片方しか無ければ1段 */
function twoLines(t: Task, c: Ctx, second?: NextDay): RowDate | undefined {
  const due = dueText(t, c.today)
  const day = second && dayWord(second.date, c.today)
  if (!due) return second && { main: day!, ...wordAt(second, 'main') }
  const late = lateDays(t, c.now)
  const top = { main: late ? `${due} ${late}` : due, color: dueColor(t, c.today) }
  return second ? { ...top, extra: day, ...wordAt(second, 'extra') } : top
}

const doOf = (date?: DateStr): NextDay | undefined => (date ? { date, word: 'do' } : undefined)

/** deadline の行: 時刻だけ。同じ日がやる日か進める日でもあれば、do・progress の語だけを添える(時刻があれば下の段) */
function deadlineLines(t: Task, date: DateStr, c: Ctx): RowDate | undefined {
  const time = dueShown(t)?.time
  const word = (['do', 'progress'] as const).find((s) => SECTION_RULES[s](t, date, c.today))
  const top = { main: time ?? '', color: dueColor(t, c.today) }
  if (word) return time ? { ...top, extra: '', ...wordAt({ date, word }, 'extra') } : { main: '', ...wordAt({ date, word }, 'main') }
  return time ? top : undefined
}

/** その日の行の右。do の行は締切だけ。progress の行は締切と、その日より後か過ぎたやる日(次の進める日は出さない) */
function dayLines(t: Task, section: WeekSection, date: DateStr, c: Ctx): RowDate | undefined {
  if (section === 'deadline') return deadlineLines(t, date, c)
  if (section === 'do') return twoLines(t, c)
  return twoLines(t, c, doOf(t.do && t.do > date ? t.do : lateDo(t, c.today)))
}

// ---- 並び(変えるときはここだけ)。同じもの同士は task-order.yaml の順 ----

/** no day の段: 過ぎた締切(古い順)→ 過ぎたやる日(古い順)→ 先の締切(近い順)→ 日付なし */
function noDayKey(t: Task, c: Ctx) {
  if (isOverdue(t, c.now)) return `0 ${dueKey(t)}`
  if (t.do) return `1 ${t.do}`
  return t.due ? `2 ${dueKey(t)}` : '3'
}

/** 1日ずつの一覧と no day を作る所。week は今日から7日、カレンダー画面は好きな1日を聞く */
type Source = { today: DateStr; dayOf: (date: DateStr) => WeekDay; noDay: () => TaskRow[] }

function sourceOf(input: WeekInput): Source {
  const today = logicalDate(input.now)
  const c: Ctx = { today, now: input.now }
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const open = input.tasks.filter((t) => t.status === 'todo')
  const rank = taskRank(input.taskOrder)
  const sorted = (list: Task[], keyOf: (t: Task) => string) =>
    list
      .map((t) => ({ t, s: `${keyOf(t)}|${rank(t)}` }))
      .sort((a, b) => a.s.localeCompare(b.s))
      .map((x) => x.t)
  const rowOf = (t: Task, place: string, date: RowDate | undefined): TaskRow => ({
    key: placeKey(t.id, place),
    kind: 'task',
    id: t.id,
    title: t.title,
    ...subOf(t, byId),
    done: false,
    // week には四角が無い(完了と進めたは今日画面で)
    checkable: false,
    pickable: true,
    date,
  })

  const dayOf = (date: DateStr): WeekDay => {
    const sectionOf = (t: Task) => WEEK_SECTIONS.find((s) => SECTION_RULES[s](t, date, today))
    const groups = WEEK_SECTIONS.map((name) => {
      const list = open.filter((t) => sectionOf(t) === name)
      return { name, rows: sorted(list, name === 'deadline' ? dueKey : () => '').map((t) => rowOf(t, date, dayLines(t, name, date, c))) }
    })
    return { date, groups: groups.filter((g) => g.rows.length) }
  }
  const noDay = () =>
    sorted(
      open.filter((t) => inNoDay(t, today, byId)),
      (t) => noDayKey(t, c),
    ).map((t) => rowOf(t, NO_DAY, twoLines(t, c, doOf(lateDo(t, today)))))
  return { today, dayOf, noDay }
}

const weekOf = (s: Source): WeekView => ({
  today: s.today,
  noDay: s.noDay(),
  days: Array.from({ length: WEEK_DAYS }, (_, i) => s.dayOf(addDays(s.today, i))),
})

export const buildWeek = (input: WeekInput): WeekView => weekOf(sourceOf(input))

/** 見出しの名前(行のいる所を見分ける data-section) */
export const sectionName = (date?: DateStr, name?: WeekSection) => (date ? `${date} ${name}` : NO_DAY)

export const weekSpots = (v: WeekView): Spot[] => [
  ...v.noDay.map((r) => ({ section: sectionName(), key: r.key })),
  ...v.days.flatMap((d) => d.groups.flatMap((g) => g.rows.map((r) => ({ section: sectionName(d.date, g.name), key: r.key })))),
]

/** 並び直しで外れる行と新しく出る行 */
export const movedWeekRows = (from: WeekView, to: WeekView) => movedSpots(weekSpots(from), weekSpots(to))

/** 決めた日: 新しくなったやる日か、足した進める日のうち一番早い日。外しただけなら無し */
function pickedDay(t: Task, before: Pick<Task, 'do' | 'progress'>): NextDay | undefined {
  if (t.do && t.do !== before.do) return { date: t.do, word: 'do' }
  const date = t.progress?.filter((d) => !before.progress?.includes(d)).sort()[0]
  return date ? { date, word: 'progress' } : undefined
}

/** deadline の行は日を決めても右が時刻のままなので、決めた直後だけ決めた日を出す(時刻があれば下の段) */
function showPicked(s: Source, input: WeekInput, picked: HeldDays): Source {
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const patch = (r: TaskRow): TaskRow => {
    const before = picked.get(r.id)
    const t = byId.get(r.id)
    const day = before && t && pickedDay(t, before)
    if (!day) return r
    const word = dayWord(day.date, s.today)
    const time = dueShown(t)?.time
    return { ...r, date: time ? { main: time, color: dueColor(t, s.today), extra: word, ...wordAt(day, 'extra') } : { main: word, ...wordAt(day, 'main') } }
  }
  const dayOf = (date: DateStr): WeekDay => {
    const d = s.dayOf(date)
    return { ...d, groups: d.groups.map((g) => (g.name === 'deadline' ? { ...g, rows: g.rows.map(patch) } : g)) }
  }
  return { ...s, dayOf }
}

/**
 * 日を決めてから並び直すまでの一覧(今日・すべてと同じ流れ)。並びと見出しは決める前のまま、決めたタスクの右の日付だけ新しくする。
 * 見出しから外れる行には、締切と、決めた日(do の行は新しいやる日、ほかは早いほうの日)を出す
 */
function holdRows(input: WeekInput, held: HeldDays): Source {
  const next = sourceOf(input)
  if (!held.size) return next
  const old = sourceOf({ ...input, tasks: beforePick(input.tasks, held) })
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const c: Ctx = { today: next.today, now: input.now }
  const patch = (r: TaskRow, stay: TaskRow[] | undefined, section?: WeekSection): TaskRow => {
    const t = held.has(r.id) ? byId.get(r.id) : undefined
    if (!t) return r
    const same = stay?.find((x) => x.key === r.key)
    if (same) return { ...r, date: same.date }
    const first = nextDay(t, c.today, progressMark(t, c.today, c.today) === 'todo' ? c.today : undefined)
    return { ...r, date: twoLines(t, c, section === 'do' && t.do ? doOf(t.do) : first) }
  }
  return {
    today: next.today,
    noDay: () => {
      const stay = next.noDay()
      return old.noDay().map((r) => patch(r, stay))
    },
    dayOf: (date) => {
      const stay = next.dayOf(date).groups
      const d = old.dayOf(date)
      return { ...d, groups: d.groups.map((g) => ({ ...g, rows: g.rows.map((r) => patch(r, stay.find((x) => x.name === g.name)?.rows, g.name)) })) }
    },
  }
}

/**
 * 日を決めてから約0.9秒の一覧。held のタスクは並びを決める前のままにし、picked のタスクは deadline の行にも決めた日を出す。
 * 「視差効果を減らす」では並びを止めないので、held は空で picked だけが入る
 */
function pickedSource(input: WeekInput, held: HeldDays, picked: HeldDays): Source {
  const s = holdRows(input, held)
  return picked.size ? showPicked(s, input, picked) : s
}

export const withPicked = (input: WeekInput, held: HeldDays, picked: HeldDays = held): WeekView => weekOf(pickedSource(input, held, picked))

/** 好きな1日の一覧(カレンダー画面)。week の1日と同じ決まりで、日を決めた直後の扱いも同じ。過ぎた日もそのまま聞ける */
export const dayMaker = (input: WeekInput, held: HeldDays = new Map(), picked: HeldDays = held) => pickedSource(input, held, picked).dayOf
