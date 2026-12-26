// すべて画面の絞り込み(仕様書「絞り込み」)。選んだものの持ち方と、当てはまるかの決まり。
// 未完了の一覧も終えたタスクの一覧も、当てはまるかはここの matches だけで決める。
import { themeChips, type TaskForm, type ThemeChip } from '../add/form'
import { md } from '../add/text'
import { addDays, dueShown } from '../model/dates'
import { kindAllowed } from '../model/kind'
import { sortDates, toggleDate } from '../model/progress'
import { KINDS, PRIORITIES, type Area, type DateStr, type Kind, type Priority, type Repeat, type Task, type Themes } from '../model/types'
import type { Group } from './build'

/** 日付は today・tomorrow も YYYY-MM-DD で持つ(日をまたいでも指す日は変わらない)。theme は同じ名前が別のエリアにもあるので、エリアと組で持つ */
export type Filter = {
  do: DateStr[]
  progress: DateStr[]
  due: DateStr[]
  priority: Priority[]
  area: Group[]
  theme: ThemeChip[]
  kind: Kind[]
}
export type DateField = 'do' | 'progress' | 'due'

export const NO_FILTER: Filter = { do: [], progress: [], due: [], priority: [], area: [], theme: [], kind: [] }

const sameTheme = (a: ThemeChip, b: ThemeChip) => a.area === b.area && a.name === b.name

export const isFiltered = (f: Filter) => Object.values(f).some((v) => v.length > 0)

// ---- 選ぶ・外す ----

const flip = <T>(list: T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

export const flipDate = (f: Filter, field: DateField, d: DateStr): Filter => ({ ...f, [field]: toggleDate(f[field], d) })
export const flipPriority = (f: Filter, p: Priority): Filter => ({ ...f, priority: flip(f.priority, p) })
export const flipArea = (f: Filter, a: Group): Filter => ({ ...f, area: flip(f.area, a) })
export const flipKind = (f: Filter, k: Kind): Filter => ({ ...f, kind: flip(f.kind, k) })
export const hasTheme = (f: Filter, t: ThemeChip) => f.theme.some((x) => sameTheme(x, t))
export const flipTheme = (f: Filter, t: ThemeChip): Filter => ({
  ...f,
  theme: hasTheme(f, t) ? f.theme.filter((x) => !sameTheme(x, t)) : [...f.theme, { area: t.area, name: t.name }],
})

// ---- 当てはまるか ----

/** area と theme は1組: テーマも選んだエリアはそのテーマだけ、選んでいないエリアは全部 */
function matchesPlace(t: { area?: Area; theme?: string }, f: Filter): boolean {
  if (!f.area.length && !f.theme.length) return true
  if (t.area && t.theme && hasTheme(f, { area: t.area, name: t.theme })) return true
  return f.area.includes(t.area ?? 'no area') && !f.theme.some((x) => x.area === t.area)
}

/** 同じ段はどれか、違う段は全部。締切は一覧に出ている日(0時ちょうどは前の日)で見る */
export function matches(t: Task, f: Filter): boolean {
  const due = dueShown(t)?.date
  return (
    (!f.do.length || (!!t.do && f.do.includes(t.do))) &&
    (!f.progress.length || !!t.progress?.some((d) => f.progress.includes(d))) &&
    (!f.due.length || (!!due && f.due.includes(due))) &&
    (!f.priority.length || f.priority.includes(t.priority)) &&
    (!f.kind.length || (!!t.kind && f.kind.includes(t.kind))) &&
    matchesPlace(t, f)
  )
}

/** 繰り返しは area と theme だけで見る。日付・priority・kind のどれかを選んだら出さない */
export function matchesRepeat(r: Repeat, f: Filter): boolean {
  if (f.do.length || f.progress.length || f.due.length || f.priority.length || f.kind.length) return false
  return matchesPlace(r, f)
}

/** シートの件数: 未完了で、それ自身が当てはまるもの */
export const countTodo = (tasks: Task[], f: Filter) => tasks.filter((t) => t.status === 'todo' && matches(t, f)).length

// ---- 札 ----

/** remove: × を押したあとの絞り */
export type Tag = { key: string; label: string; remove: Filter }

const DATE_NAMES: Record<DateField, string> = { do: 'do', progress: 'progress', due: 'deadline' }

/** シートの段とチップの順。テーマも選んだエリアは、エリアの札を出さない */
export function tagsOf(f: Filter, themes: Themes, today: DateStr): Tag[] {
  const tomorrow = addDays(today, 1)
  const word = (d: DateStr) => (d === today ? 'today' : d === tomorrow ? 'tomorrow' : md(d))
  // チップの順は today・tomorrow・calendar(古い順)
  const at = (d: DateStr) => (d === today ? 0 : d === tomorrow ? 1 : 2)
  const dates = (['do', 'progress', 'due'] as const).flatMap((field) =>
    [...f[field]]
      .sort((a, b) => at(a) - at(b) || a.localeCompare(b))
      .map((d) => ({ key: `${field}:${d}`, label: `${DATE_NAMES[field]} ${word(d)}`, remove: flipDate(f, field, d) })),
  )
  const areas: Group[] = [...themes.order, 'no area']
  return [
    ...dates,
    ...PRIORITIES.filter((p) => f.priority.includes(p)).map((p) => ({ key: `priority:${p}`, label: p, remove: flipPriority(f, p) })),
    ...areas
      .filter((a) => f.area.includes(a) && !f.theme.some((t) => t.area === a))
      .map((a) => ({ key: `area:${a}`, label: a, remove: flipArea(f, a) })),
    ...themeChips(themes)
      .filter((t) => hasTheme(f, t))
      .map((t) => ({ key: `theme:${t.area}/${t.name}`, label: t.name, remove: flipTheme(f, t) })),
    ...KINDS.filter((k) => f.kind.includes(k)).map((k) => ({ key: `kind:${k}`, label: k, remove: flipKind(f, k) })),
  ]
}

/** 当てはまるものが無いときの文の頭 */
export const matchedBy = (tags: Tag[]) => `${tags.length === 1 ? tags[0].label : '選んだもの'}に当てはまる`

export const NOTHING_LEFT = '残りはありません'

// ---- テーマの名前の変更 ----

export type Renamed = { area: Area; from: string; to: string }

/** 名前を変えたテーマは新しい名前にし、もう無いテーマは外す。変わらなければ同じものを返す */
export function followThemes(f: Filter, themes: Themes, renames: readonly Renamed[]): Filter {
  if (!f.theme.length) return f
  const next: ThemeChip[] = []
  for (const t of f.theme) {
    const name = renames.reduce((n, r) => (r.area === t.area && r.from === n ? r.to : n), t.name)
    const chip = { area: t.area, name }
    if (themes[t.area].includes(name) && !next.some((x) => sameTheme(x, chip))) next.push(chip)
  }
  const same = next.length === f.theme.length && next.every((t, i) => sameTheme(t, f.theme[i]))
  return same ? f : { ...f, theme: next }
}

// ---- 追加シートに先に入れるもの ----

/** 1つだけ選んでいる段を入れる。area と theme は1組で数える。過ぎた日と no area は入れない */
export function prefillOf(f: Filter, today: DateStr): Partial<TaskForm> {
  const day = (list: DateStr[]) => (list.length === 1 && list[0] >= today ? list[0] : undefined)
  const out: Partial<TaskForm> = {}
  const doDate = day(f.do)
  const progress = day(f.progress)
  const due = day(f.due)
  if (doDate) out.do = doDate
  // やる日と同じ日は進める日に置けない(やる日が勝つ)
  if (progress && progress !== doDate) out.progress = sortDates([progress])
  if (due) out.due = due
  if (f.priority.length === 1) out.priority = f.priority[0]
  const areas = f.area.filter((a) => !f.theme.some((t) => t.area === a))
  if (areas.length + f.theme.length === 1) {
    if (f.theme.length) {
      out.area = f.theme[0].area
      out.theme = f.theme[0].name
    } else if (areas[0] !== 'no area') out.area = areas[0]
  }
  if (f.kind.length === 1 && kindAllowed(out.area)) out.kind = f.kind[0]
  return out
}
