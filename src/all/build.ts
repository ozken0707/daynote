// すべての画面で、何をどこに出すか(仕様書「すべて画面」)。決まりはこのファイルだけにまとめる。
import { dueColor, logicalDate, parseDateTime } from '../model/dates'
import { pauseOn } from '../model/pause'
import { compareRepeats, type RepeatOrder } from '../model/repeatOrder'
import { taskRank, type TaskOrder } from '../model/taskOrder'
import { isFiltered, matches, matchesRepeat, type Filter } from './filter'
import { AREAS, PRIORITIES, type Area, SECTIONS, type DateStr, type Pause, type Priority, type Repeat, type Section, type Task } from '../model/types'
import { allDayKey, allSortKey, beforePick, dayWord, dueText, hours, markRanges, md, nextDay, progressMark, rowDue, subLine, urgentAt, wordAt, type ProgressMark, type RowDate, type TaskRow } from '../today/sections'

/** 時期の並び。essential は固定、soon・someday はたためる */
export const PERIODS = PRIORITIES
/** エリアの並び。エリアなしは一番下に no area */
export type Group = Area | 'no area'

/** 親の行と、その下に字下げして出す子の行 */
export type AllItem = { row: TaskRow; kids: TaskRow[]; /** 絞り込みで、子だけが当てはまる(絞っている間は開いて出す) */ kidHit?: boolean }
export type AllGroup = { name: Group; items: AllItem[] }
export type AllPeriod = {
  name: Priority
  groups: AllGroup[]
  /** たたんだときの1行。未完了の行の名前を · でつなぐ(子は入れない) */
  summary: string
}
export type RepeatLine = {
  key: string
  id: string
  title: string
  sub?: string
  /** 今日休んでいれば、右の下の段(since 12/15 か、再開の日があれば resume 2/8) */
  paused?: string
  /** 長押しで並べ替えられる範囲(hobbies は区分ごと)。休止中と、動かせる相手がいないものは無し */
  range?: string
}
/** repeats の中の小見出し(everyday / weekly / hobbies / other)ごとのまとまり */
export type RepeatGroup = { name: Section; lines: RepeatLine[] }
export type AllView = {
  /** 中身がある時期だけ */
  periods: AllPeriod[]
  /** 中身がある小見出しだけ */
  repeats: RepeatGroup[]
}

/** areaOrder: エリアのまとまりの順(themes.yaml のエリアの順)。no area はいつも最後 */
export type AllInput = { now: Date; tasks: Task[]; repeats: Repeat[]; repeatOrder?: RepeatOrder; taskOrder?: TaskOrder; areaOrder?: Area[] }

/** 出すもの: 未完了と、その日(朝4時の決まり)に完了・やめたにしたもの。翌日には出さない */
function visible(t: Task, today: DateStr) {
  if (t.status === 'todo') return true
  return !!t.closed && logicalDate(parseDateTime(t.closed)) === today
}

/** 締切が今日か過ぎている(進める日が今日でも、四角は完了のまま) */
const urgent = (t: Task, now: Date) => urgentAt(t, { today: logicalDate(now), at: now })

/** 四角が「今日の分は進めた」の意味になる行か。締切が今日か過ぎたもの・閉じたものは完了のまま */
function allMark(t: Task, now: Date): ProgressMark | undefined {
  const today = logicalDate(now)
  return t.status === 'todo' && !urgent(t, now) ? progressMark(t, today, today) : undefined
}

/**
 * 行の右の2段。上=期限、下=やる日と進める日の早いほう(前に小さく do・progress)。
 * 今日が進める日なら progress today(締切が今日か過ぎたものには出さず、その次の日付)。
 * 期限の色は dueColor(過ぎた・今日は橙、先は青)。過ぎた日数は出さない。
 * 今日・明日は日付の代わりに today・tomorrow と出し、時刻はそのあと(dueText)。この画面だけは7日以上先の締切にも時刻を出す
 */
export function allRowDate(t: Task, now: Date): RowDate | undefined {
  const today = logicalDate(now)
  const next = nextDay(t, today, allMark(t, now) === 'todo' ? today : undefined)
  const lower = next ? { extra: dayWord(next.date, today), ...wordAt(next, 'extra') } : undefined
  const due = dueText(t, today, true)
  if (!due) return lower ? { main: '\u00a0', ...lower } : undefined
  return { main: due, ...lower, color: dueColor(t, today) }
}

function rowOf(t: Task, now: Date, sub: Pick<TaskRow, 'sub' | 'subParts'>): TaskRow {
  return {
    key: `task:${t.id}`,
    kind: 'task',
    id: t.id,
    title: t.title,
    ...sub,
    done: t.status !== 'todo',
    progress: allMark(t, now),
    checkable: true,
    pickable: t.status === 'todo',
    date: allRowDate(t, now),
    due: rowDue(t, logicalDate(now), true),
  }
}

/** エリアの見出しの下に出すので、補足は(親が並んでいない子は親の名前 ·)テーマ · 種類(エリアは書かない) */
function subOf(t: Task, parentTitle?: string) {
  return subLine(parentTitle, [t.theme, t.kind])
}

const bySort = (a: { s: string }, b: { s: string }) => a.s.localeCompare(b.s)

const summaryOf = (groups: AllGroup[]) =>
  groups
    .flatMap((g) => g.items)
    .filter((i) => !i.row.done)
    .map((i) => i.row.title)
    .join(' · ')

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
  const rank = taskRank(input.taskOrder)
  const groupOrder: Group[] = [...(input.areaOrder ?? AREAS), 'no area']
  // 並べ替えられる範囲: 締切とやる日が同じ未完了の行(子は同じ親の子どうし)
  const rangeOf = (t: Task, where: string) => (t.status === 'todo' ? `${where}|${allDayKey(t)}` : undefined)

  const periods: AllPeriod[] = PERIODS.map((name) => {
    const inPeriod = tops.filter((t) => t.priority === name)
    const groups = groupOrder.map((g) => {
      const items = inPeriod
        .filter((t) => (t.area ?? 'no area') === g)
        .map((t) => {
          const kids = (kidsOf.get(t.id) ?? [])
            // 親の下に字下げして並ぶ子は、種類があるときだけ2行目に種類
            .map((k) => ({ row: rowOf(k, now, subLine(undefined, [k.kind])), s: allSortKey(k, k.status !== 'todo', rank), range: rangeOf(k, `kids:${t.id}`) }))
            .sort(bySort)
          markRanges(kids, (k, range) => (k.row = { ...k.row, range }))
          // 親が出ていない子は、補足の頭に親の名前を出す(今日画面と同じ)
          const parent = t.parent ? byId.get(t.parent) : undefined
          return {
            item: { row: rowOf(t, now, subOf(t, parent?.title)), kids: kids.map((k) => k.row) },
            s: allSortKey(t, t.status !== 'todo', rank),
            range: rangeOf(t, `${name}:${g}`),
          }
        })
        .sort(bySort)
      markRanges(items, (x, range) => (x.item.row = { ...x.item.row, range }))
      return { name: g, items: items.map((x) => x.item) }
    }).filter((g) => g.items.length)
    return { name, groups, summary: summaryOf(groups) }
  }).filter((p) => p.groups.length)

  return { periods, repeats: repeatGroups(input.repeats, input.repeatOrder, logicalDate(input.now)) }
}

/**
 * 繰り返しの2行目: テーマ(無ければエリア) · その区分の補足。区分の名前は小見出しにあるので書かない。
 * 補足は weekly なら曜日、hobbies なら週の目標(2.5h/week)と区分。hobbies はエリアを書かない(テーマだけ)。子があれば最後に件数(hobbies では出さない)。何も無ければ1行
 */
export function repeatSub(r: Repeat): string | undefined {
  const parts =
    r.section === 'hobbies'
      ? [r.theme, `${hours(r.target_min ?? 0)}h/week`, r.tier].filter(Boolean)
      : [r.theme ?? r.area, ...(r.section === 'weekly' ? (r.days ?? []) : []), r.kids?.length && `子${r.kids.length}件`].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

const pausedSince = (p: Pause | undefined) => p && (p.to ? `resume ${md(p.to)}` : `since ${md(p.from)}`)

/** 小見出しの順(everyday → weekly → hobbies → other)、その中は repeat-order.yaml の順(今日画面と同じ)。休止中は小見出しの一番下(hobbies は区分をまたぐ) */
export function repeatGroups(repeats: Repeat[], order: RepeatOrder | undefined, today: DateStr): RepeatGroup[] {
  const byOrder = compareRepeats(order)
  const rests = (r: Repeat) => !!pauseOn(r, today)
  return SECTIONS.map((name) => {
    const list = repeats.filter((r) => r.section === name).sort((a, b) => Number(rests(a)) - Number(rests(b)) || byOrder(a, b))
    // 今日画面と同じ並び。hobbies は区分(main・sub・training)をまたがない
    const rangeOf = (r: Repeat) => (name === 'hobbies' ? (r.tier ?? 'main') : name)
    const count = new Map<string, number>()
    for (const r of list) if (!rests(r)) count.set(rangeOf(r), (count.get(rangeOf(r)) ?? 0) + 1)
    const lines = list.map((r) => ({
      key: `repeat:${r.id}`,
      id: r.id,
      title: r.title,
      sub: repeatSub(r),
      paused: pausedSince(pauseOn(r, today)),
      range: !rests(r) && count.get(rangeOf(r))! > 1 ? rangeOf(r) : undefined,
    }))
    return { name, lines }
  }).filter((g) => g.lines.length)
}

/** 日を決めてから並び直すまでの一覧(今日画面と同じ)。並びは決める前のまま、決めたタスクの右の日付と四角の意味だけ新しくする */
export function withPicked(input: AllInput, held: Parameters<typeof beforePick>[1]): AllView {
  if (!held.size) return buildAll(input)
  const old = buildAll({ ...input, tasks: beforePick(input.tasks, held) })
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const patch = (r: TaskRow): TaskRow => {
    const t = held.has(r.id) ? byId.get(r.id) : undefined
    return t ? { ...r, date: allRowDate(t, input.now), progress: allMark(t, input.now) } : r
  }
  const periods = old.periods.map((p) => ({ ...p, groups: p.groups.map((g) => ({ ...g, items: g.items.map((i) => ({ row: patch(i.row), kids: i.kids.map(patch) })) })) }))
  return { ...old, periods }
}

/** 並べ替えられる相手が一緒に残っていない行は、範囲を外す */
function keepRanges<T extends { range?: string }>(list: T[]): T[] {
  const count = new Map<string, number>()
  for (const x of list) if (x.range) count.set(x.range, (count.get(x.range) ?? 0) + 1)
  return list.map((x) => (x.range && count.get(x.range)! < 2 ? { ...x, range: undefined } : x))
}

/**
 * 一覧を絞る。並び・見出し・行の形はそのままで、当てはまらないものと空になった見出しを落とすだけ。
 * 親か子のどちらかが当てはまれば、親子を一緒に残す。
 * 日を決めてから並び直すまで(held)は、決める前の日で見る(並び直すときに消える)
 */
export function filterAll(view: AllView, input: Pick<AllInput, 'tasks' | 'repeats'>, filter: Filter, held: Parameters<typeof beforePick>[1] = new Map()): AllView {
  if (!isFiltered(filter)) return view
  const hit = new Set(beforePick(input.tasks, held).filter((t) => matches(t, filter)).map((t) => t.id))
  const repeats = new Set(input.repeats.filter((r) => matchesRepeat(r, filter)).map((r) => r.id))
  const periods = view.periods
    .map((p) => {
      const groups = p.groups
        .map((g) => {
          const items = g.items.filter((i) => hit.has(i.row.id) || i.kids.some((k) => hit.has(k.id)))
          const rows = keepRanges(items.map((i) => i.row))
          return { ...g, items: items.map((i, n) => ({ ...i, row: rows[n], ...(!hit.has(i.row.id) && { kidHit: true }) })) }
        })
        .filter((g) => g.items.length)
      return { ...p, groups, summary: summaryOf(groups) }
    })
    .filter((p) => p.groups.length)
  return { periods, repeats: view.repeats.map((g) => ({ ...g, lines: keepRanges(g.lines.filter((l) => repeats.has(l.id))) })).filter((g) => g.lines.length) }
}

/** 時期・エリアの中の行を全部(子もふくめて)並べる */
export function rowsOfGroup(g: AllGroup): TaskRow[] {
  return g.items.flatMap((i) => [i.row, ...i.kids])
}

/** 完了したときの光り方。v は絞る前の一覧(見えている分を終えただけで、波を出さないため)。親を終えると残りの子もいっしょに終わる */
export function glowOf(v: AllView, group: AllGroup, key: string): 'day' | 'section' | 'check' {
  const item = group.items.find((i) => i.row.key === key)
  const closing = new Set([key, ...(item?.kids.map((k) => k.key) ?? [])])
  const after = (o: TaskRow) => o.done || closing.has(o.key)
  if (v.periods.every((p) => p.groups.every((g) => rowsOfGroup(g).every(after)))) return 'day'
  return rowsOfGroup(group).every(after) ? 'section' : 'check'
}

/** たためる時期。初めて開いた端末では soon と repeats は開き、someday は閉じている */
export const FOLDABLE = ['soon', 'someday', 'repeats'] as const
export type Foldable = (typeof FOLDABLE)[number]
/** 閉じたかを端末に覚える名前 */
export const foldKey = (name: Foldable) => `daynote.fold.${name}`
export const FOLD_DEFAULT_CLOSED: Record<Foldable, boolean> = { soon: false, someday: true, repeats: false }
