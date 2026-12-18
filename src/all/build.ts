// すべての画面で、何をどこに出すか(仕様書「すべて画面」)。決まりはこのファイルだけにまとめる。
import { deadlineDate, isOverdue, logicalDate, parseDateTime } from '../model/dates'
import { AREAS, PRIORITIES, type DateStr, type Priority, type Repeat, type Task } from '../model/types'
import { allSortKey, hours, md, repeatOrderKey, type RowDate, type TaskRow } from '../today/sections'

/** 時期の並び。essential は固定、soon・someday はたためる */
export const PERIODS = PRIORITIES
/** エリアの並び。エリアなしは一番下に no area */
export const GROUPS = [...AREAS, 'no area'] as const
export type Group = (typeof GROUPS)[number]

/** 親の行と、その下に字下げして出す子の行 */
export type AllItem = { row: TaskRow; kids: TaskRow[] }
export type AllGroup = { name: Group; items: AllItem[] }
export type AllPeriod = {
  name: Priority
  groups: AllGroup[]
  /** たたんだときの1行。未完了の行の名前を · でつなぐ(子は入れない) */
  summary: string
}
export type RepeatLine = { key: string; id: string; title: string; sub: string; paused: boolean }
export type AllView = {
  /** 中身がある時期だけ */
  periods: AllPeriod[]
  repeats: RepeatLine[]
}

export type AllInput = { now: Date; tasks: Task[]; repeats: Repeat[] }

/** 出すもの: 未完了と、その日(朝4時の決まり)に完了・やめたにしたもの。翌日には出さない */
function visible(t: Task, today: DateStr) {
  if (t.status === 'todo') return true
  return !!t.closed && logicalDate(parseDateTime(t.closed)) === today
}

/**
 * 行の右の2段。上=期限、下=やる日(do 12/16)。下はいつもやる日。
 * 期限を過ぎた・今日までのときは上の期限を橙にするだけ(過ぎた日数は出さない)。今日までで時刻があれば期限の横に時刻を出す
 */
export function allRowDate(t: Task, now: Date): RowDate | undefined {
  const today = logicalDate(now)
  const doText = t.do ? `do ${md(t.do)}` : undefined
  if (!t.due) return doText ? { main: '\u00a0', extra: doText, warn: false } : undefined
  const day = deadlineDate(t)!
  const isToday = day === today
  const main = isToday && t.due_time ? `${md(t.due)} ${t.due_time}` : md(t.due)
  return { main, extra: doText, warn: isToday || isOverdue(t, now) }
}

function rowOf(t: Task, now: Date, sub: string | undefined): TaskRow {
  return {
    key: `task:${t.id}`,
    kind: 'task',
    id: t.id,
    title: t.title,
    sub,
    done: t.status !== 'todo',
    checkable: true,
    date: allRowDate(t, now),
  }
}

/** エリアの見出しの下に出すので、補足はテーマと種類だけ(エリアは書かない) */
function subOf(t: Task) {
  const parts = [t.theme, t.kind].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

const bySort = (a: { s: string }, b: { s: string }) => a.s.localeCompare(b.s)

export function buildAll(input: AllInput): AllView {
  const { now } = input
  const today = logicalDate(now)
  const shown = input.tasks.filter((t) => visible(t, today))
  const shownIds = new Set(shown.map((t) => t.id))
  // 子は親と同じ場所に出す。親が出ていない子だけ、自分の時期・エリアに出す
  const kidsOf = new Map<string, Task[]>()
  const tops: Task[] = []
  for (const t of shown) {
    if (t.parent && shownIds.has(t.parent)) kidsOf.set(t.parent, [...(kidsOf.get(t.parent) ?? []), t])
    else tops.push(t)
  }
  const byId = new Map(input.tasks.map((t) => [t.id, t]))

  const periods: AllPeriod[] = PERIODS.map((name) => {
    const inPeriod = tops.filter((t) => t.priority === name)
    const groups = GROUPS.map((g) => {
      const items = inPeriod
        .filter((t) => (t.area ?? 'no area') === g)
        .map((t) => {
          const kids = (kidsOf.get(t.id) ?? [])
            .map((k) => ({ row: rowOf(k, now, undefined), s: allSortKey(k, k.status !== 'todo') }))
            .sort(bySort)
            .map((x) => x.row)
          // 親が出ていない子は、補足に親の名前を出す(今日画面と同じ)
          const parent = t.parent ? byId.get(t.parent) : undefined
          return { item: { row: rowOf(t, now, parent ? parent.title : subOf(t)), kids }, s: allSortKey(t, t.status !== 'todo') }
        })
        .sort(bySort)
        .map((x) => x.item)
      return { name: g, items }
    }).filter((g) => g.items.length)
    const summary = groups
      .flatMap((g) => g.items)
      .filter((i) => !i.row.done)
      .map((i) => i.row.title)
      .join(' · ')
    return { name, groups, summary }
  }).filter((p) => p.groups.length)

  return { periods, repeats: repeatLines(input.repeats) }
}

const SECTION_ORDER: Record<Repeat['section'], number> = { everyday: 0, weekly: 1, hobbies: 2, other: 3 }

/** 繰り返しの補足: everyday / weekly · tue / 週 2.0h · sub · hobbies / テーマ · other */
export function repeatSub(r: Repeat): string {
  switch (r.section) {
    case 'everyday':
      return 'everyday'
    case 'weekly':
      return ['weekly', ...(r.days ?? [])].join(' · ')
    case 'hobbies':
      return [`週 ${hours(r.target_min ?? 0)}h`, r.tier, 'hobbies'].filter(Boolean).join(' · ')
    case 'other':
      return [r.theme ?? r.area, 'other'].filter(Boolean).join(' · ')
  }
}

/** 区分の順(everyday → weekly → hobbies → other)、その中は今日画面と同じ順(hobbies は main → sub → training、ほかは作った順)。休止中も同じ位置に出す */
export function repeatLines(repeats: Repeat[]): RepeatLine[] {
  return [...repeats]
    .sort((a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || repeatOrderKey(a).localeCompare(repeatOrderKey(b)))
    .map((r) => ({
      key: `repeat:${r.id}`,
      id: r.id,
      title: r.title,
      sub: repeatSub(r),
      paused: r.section === 'hobbies' && !!r.paused,
    }))
}

/** 時期・エリアの中の行を全部(子もふくめて)並べる */
export function rowsOfGroup(g: AllGroup): TaskRow[] {
  return g.items.flatMap((i) => [i.row, ...i.kids])
}

/** たためる時期。初めて開いた端末では soon と repeats は開き、someday は閉じている */
export const FOLDABLE = ['soon', 'someday', 'repeats'] as const
export type Foldable = (typeof FOLDABLE)[number]
export const FOLD_DEFAULT_CLOSED: Record<Foldable, boolean> = { soon: false, someday: true, repeats: false }
