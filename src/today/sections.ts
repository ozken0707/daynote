// 今日の画面で、何をどの見出しに出すか(仕様書「画面」「今日画面の…」)。決まりはこのファイルだけにまとめる。
import { compareRepeats, type RepeatOrder } from '../model/repeatOrder'
import { pauseOn } from '../model/pause'
import { openProgress } from '../model/progress'
import { taskRank, type TaskOrder } from '../model/taskOrder'
import { inlineText, parseInline } from '../memo/mdParse'
import {
  addDays,
  deadlineDate,
  dueColor,
  dueKey,
  dueShown,
  isOverdue,
  logicalDate,
  parseDateTime,
  weekDates,
  weekStart,
  weekdayOf,
  type DueColor,
} from '../model/dates'
import type { DateStr, Focus, Repeat, RepeatDone, RepeatPartial, Task, Tier } from '../model/types'
import { copyKey } from '../list/rowKey'
import { subText, type SubParts } from '../list/subFit'

// ---- 見出しの並び(変えるときはここだけ) ----

/**
 * 左の列(パソコン)。上から順に当てはめ、最初に当てはまった見出しに1回だけ出す。
 * ただし essential でやる日か進める日が今日のものは、do today にも写しを出す(copyTo)
 */
export const TASK_SECTIONS = ['essential', 'overdue', 'deadline', 'do today', 'carried over'] as const
/** 右の列(パソコン) */
export const REPEAT_SECTIONS = ['everyday', 'weekly', 'hobbies', 'other'] as const

export type TaskSection = (typeof TASK_SECTIONS)[number]

/** 曜日で今日以外の日を選んだとき(仕様書「曜日を押すと…」)。deadline と do の両方なら deadline */
export const DAY_SECTIONS = ['deadline', 'do'] as const
export type DaySection = (typeof DAY_SECTIONS)[number]

type Ctx = { today: DateStr; at: Date }

/** その日の進める分。todo: まだ、done: 進めた */
export type ProgressMark = 'todo' | 'done'

/**
 * date がそのタスクの進める日か(real は本当の今日)。やる日と同じ日なら、やる日だけにする。
 * 今日: 選んだ日(progress)か進めた日(progressed)。先の日: 選んだ日(未完了だけ)。過ぎた日: 進めた記録だけ
 */
export function progressMark(t: Task, date: DateStr, real: DateStr): ProgressMark | undefined {
  if (t.do === date) return undefined
  if (date <= real && t.progressed?.includes(date)) return 'done'
  if (date < real || !t.progress?.includes(date)) return undefined
  return date === real || t.status === 'todo' ? 'todo' : undefined
}

/** 進める日のタスクを混ぜて出す見出し。四角が「今日の分は進めた」になるのは、ここの行と、親の下に字下げして出す子だけ */
const PROGRESS_SECTIONS: readonly string[] = ['do today', 'do']

/** 締切が今日か過ぎたもの。進める日が今日でも進める行にはせず、四角は完了のまま */
export const urgentAt = (t: Task, c: Ctx) => deadlineDate(t) === c.today || isOverdue(t, c.at)

const TASK_RULES: Record<TaskSection, (t: Task, c: Ctx) => boolean> = {
  essential: (t) => t.priority === 'essential',
  overdue: (t, c) => isOverdue(t, c.at),
  deadline: (t, c) => deadlineDate(t) === c.today,
  'do today': (t, c) => t.do === c.today || !!progressMark(t, c.today, c.today),
  'carried over': (t, c) => !!t.do && t.do < c.today,
}

/** near: essential に出す範囲のまとまりか(farFamilies に無い)。範囲の外なら、残りの見出しの決まりに当てはめる */
export function sectionOf(t: Task, c: Ctx, near: boolean): TaskSection | undefined {
  return TASK_SECTIONS.find((s) => (near || s !== 'essential') && TASK_RULES[s](t, c))
}

/** essential に出す締切の範囲: 今日と先の6日(week 画面の7日と同じ) */
const ESSENTIAL_DAYS = 7

/** 親と子は1つのまとまり(親の id で呼ぶ) */
const familyOf = (t: Task) => t.parent ?? t.id

/**
 * 一番近い締切が essential の範囲より先のまとまり。過ぎた締切は範囲の中、締切が1つも無いまとまりも範囲の中。
 * shown は未完了と今日完了にしたもの(今日終えた子の締切もその日のうちは数え、終えたとたんにまとまりごと消えないようにする)
 */
function farFamilies(shown: Task[], today: DateStr): Set<string> {
  const nearest = new Map<string, DateStr>()
  for (const t of shown) {
    const day = deadlineDate(t)
    const before = nearest.get(familyOf(t))
    if (day && (!before || day < before)) nearest.set(familyOf(t), day)
  }
  const end = addDays(today, ESSENTIAL_DAYS)
  return new Set([...nearest].filter(([, day]) => day >= end).map(([family]) => family))
}

/**
 * essential に置かれたタスク(親が essential のまとまりの中の子も)のうち、やる日が今日のものは1件ずつ do today にも出す。
 * 進める日が今日のもの(mark。締切が今日か過ぎたものには付かない)も写すが、親の下の子は写さず、その場で進める行にする。
 * overdue・deadline に出るものは二重に出さない。写しの行は名前(key)に ~copy を付けて分ける
 */
const copyToDoToday = (e: Entry<TaskSection>, section: TaskSection, child: boolean): TaskSection | undefined =>
  section === 'essential' && (e.t.do === e.ctx.today || (e.mark && !child)) ? 'do today' : undefined

// ---- 表示用の形 ----

/**
 * 行の右の日付。doAt・progressAt: やる日・進める日の段(その段の前に小さく薄い do・progress を付ける)。締切には語を付けない。
 * color: 締切の字の色(dueColor)。締切の段だけに付き、やる日・進める日の段は灰色のまま
 */
export type RowDate = { main: string; extra?: string; color?: DueColor; doAt?: 'main' | 'extra'; progressAt?: 'main' | 'extra' }

/** 締切の並べ方(dueKey)・行の右と同じ書き方と色。たたんだ親に、早い子の締切を出すため */
export type RowDue = { key: string; text: string; color: DueColor }

/** 未完了で締切のあるタスクだけ。real は本当の今日。farTime は dueText と同じ */
export function rowDue(t: Task, real: DateStr, farTime = false): RowDue | undefined {
  const [text, color] = [dueText(t, real, farTime), dueColor(t, real)]
  return text && color ? { key: dueKey(t), text, color } : undefined
}

export type TaskRow = {
  key: string
  /** repeatKid: 繰り返しの子(id は kidRowId) */
  kind: 'task' | 'repeat' | 'repeatKid'
  id: string
  title: string
  /** 2行目 */
  sub?: string
  /**
   * 親が並んでいない子の2行目の分け方(親の名前・テーマかエリア・種類)。sub はこれを · でつないだもの。
   * はみ出すときは親の名前、次にテーマを「…」で縮め、種類は残す(fitSub)
   */
  subParts?: SubParts
  done: boolean
  /** この行の四角が「今日の分は進めた」の意味になる行(右の日付に progress today と出る)。無ければ四角は完了 */
  progress?: ProgressMark
  /** 先の日の繰り返しと、今日以外の日の進める行は見るだけ */
  checkable: boolean
  date?: RowDate
  /** 締切(未完了だけ)。右の日付(date)とは別に、親と子の早さを比べるのに使う */
  due?: RowDue
  /** 日を選べる行(未完了のタスク)。左へスライドすると do・progress のボタンが出る */
  pickable?: boolean
  /** 出ている親の下に字下げして出す子 */
  child?: boolean
  /** child の行の、親の行の名前(key) */
  parent?: string
  /**
   * 長押しで並べ替えられる範囲(締切とやる日が同じ行)。同じ値の行の中だけで動かせる。
   * 動かせる相手がいない行・完了した行には付けない
   */
  range?: string
}

/** 繰り返しの子の行の id。子の id は繰り返しをまたぐと重なるので、親の id と合わせる */
export const kidRowId = (repeatId: string, kidId: string) => `${repeatId}/${kidId}`
export const splitKidRowId = (id: string) => ({ repeatId: id.slice(0, id.lastIndexOf('/')), kidId: id.slice(id.lastIndexOf('/') + 1) })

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
  focus: Focus | null
  tasks: { name: TaskSection | DaySection; rows: TaskRow[] }[]
  /** 今日の essential の見出しに出ていない、未完了の essential の数(do today や carried over にだけ出ているものも数える。親子は1件)。essential の一番下に「あとN件」と出す。行ではないので、光り方や並べ替えには数えない */
  moreEssential: number
  everyday: TaskRow[]
  weekly: TaskRow[]
  hobbies: HobbyRow[]
  other: TaskRow[]
  /** week: 今週/目標、day: 過ぎた日にその日足した時間 */
  hobbyMode: 'week' | 'day'
  /** 今日休んでいる繰り返しの件数(曜日でない weekly も、再開の日があるものも)。今日を見ているときだけ、ほかの日は 0 */
  pausedCount: number
  /** その日の見出しが全部空(focus は数えない) */
  empty: boolean
}

export type TodayInput = {
  now: Date
  tasks: Task[]
  repeats: Repeat[]
  repeatDones: RepeatDone[]
  /** 繰り返しの子だけを終えた分 */
  repeatPartials?: RepeatPartial[]
  focus: Focus
  /** repeat-order.yaml の並び。無ければ作った順 */
  repeatOrder?: RepeatOrder
  /** task-order.yaml の並び。無ければ作った順 */
  taskOrder?: TaskOrder
}

/** 12/5 の形 */
export function md(date: DateStr): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d}`
}

export function daysBetween(a: DateStr, b: DateStr) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400_000)
}

const WEEKDAY_WORDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/** 省略しない小文字の曜日(wednesday) */
export const weekdayWord = (date: DateStr) => WEEKDAY_WORDS[new Date(`${date}T00:00:00Z`).getUTCDay()]

/**
 * 締切・やる日の日の書き方。本当の今日(朝4時の決まり)から数えて、今日なら today、明日なら tomorrow、
 * 2〜6日先なら曜日(wednesday)、7日以上先と過ぎた日は 12/5
 */
export function dayWord(date: DateStr, today: DateStr): string {
  const ahead = daysBetween(today, date)
  if (ahead === 0) return 'today'
  if (ahead === 1) return 'tomorrow'
  if (ahead >= 2 && ahead <= 6) return weekdayWord(date)
  return md(date)
}

/**
 * 行の右の締切の字。today・tomorrow・曜日(6日先まで)は締切が入る日(朝4時の決まり)で数え、時刻はそのあとに時計どおり(today 23:59・wednesday 23:59)。
 * 12/21 00:00 は今日の夜なら today 24:00、12/16 00:01 も 12/15 なら today 00:01。0時ちょうどは前の日の曜日で 24:00。
 * 7日以上先と過ぎた日は日付だけ(0時ちょうどは前の日の日付)。farTime なら7日以上先にも時刻を付ける(1/4 09:00。すべて画面だけ)
 */
export function dueText(t: Pick<Task, 'due' | 'due_time'>, today: DateStr, farTime = false): string | undefined {
  const shown = dueShown(t)
  if (!shown) return undefined
  const day = deadlineDate(t)!
  const word = dayWord(day, today)
  if (word === md(day)) return farTime && day > today && shown.time ? `${md(shown.date)} ${shown.time}` : md(shown.date)
  return shown.time ? `${word} ${shown.time}` : word
}

/** 締切に遅れた日数(+3d)。過ぎていない・今日の時刻を過ぎただけなら無し */
export function lateDays(t: Pick<Task, 'due' | 'due_time'>, at: Date): string | undefined {
  const late = isOverdue(t, at) ? daysBetween(deadlineDate(t)!, logicalDate(at)) : 0
  return late > 0 ? `+${late}d` : undefined
}

/** 行の右に出す、次に手を付ける日 */
export type NextDay = { date: DateStr; word: 'do' | 'progress' }

/**
 * やる日と次の進める日の早いほう。過ぎたやる日はそのまま先に出る。
 * 今日の進める日は、四角が今日の分になる行(shown に見ている日を渡した行)だけに出し、ほかの行では次の日付にする
 */
export function nextDay(t: Task, real: DateStr, shown?: DateStr): NextDay | undefined {
  if (shown) return { date: shown, word: 'progress' }
  const p = t.status === 'todo' ? openProgress(t, real).find((d) => d > real) : undefined
  if (t.do && !(p && p < t.do)) return { date: t.do, word: 'do' }
  return p ? { date: p, word: 'progress' } : undefined
}

/** do・progress を付ける段 */
export const wordAt = (n: NextDay, at: 'main' | 'extra'): Pick<RowDate, 'doAt' | 'progressAt'> => (n.word === 'do' ? { doAt: at } : { progressAt: at })

/**
 * 今日画面・ほかの日の一覧の行の右の日付。real は本当の今日(ほかの日を見ているときも today・tomorrow はここから数える)。
 * essential: 締切と、やる日か進める日(早いほう)の両方があれば、すべて画面と同じ2段(上が締切、下が do か progress)。やる日が今日でも do today と出す。
 *   締切を過ぎていれば締切の横に遅れた日数(+3d)。
 * 進める行(mark): 締切があれば2段。まだなら progress today、進めたあとは次の日付(無ければ出さない)。
 * do today のほかの行: やる日の段は出さない(締切があれば締切だけ)。ほかは締切があれば締切、無ければ見ている日でないやる日か次の進める日
 */
export function rowDate(t: Task, c: Ctx, real: DateStr, section?: string, mark?: ProgressMark): RowDate | undefined {
  const due = dueText(t, real)
  const next = nextDay(t, real, mark === 'todo' ? c.today : undefined)
  if (due) {
    const color = dueColor(t, real)
    const lateText = lateDays(t, c.at)
    // essential は overdue に移らないので、2段でも遅れた日数を締切の横に出す(12/12 +3d)
    if (next && (section === 'essential' || mark)) {
      return { main: lateText ? `${due} ${lateText}` : due, extra: dayWord(next.date, real), ...wordAt(next, 'extra'), color }
    }
    // 見ている日が締切の日なら、過ぎていても日数は出さない
    return deadlineDate(t) !== c.today && lateText ? { main: due, extra: lateText, color } : { main: due, color }
  }
  if (!next || !(mark || section === 'essential' || (section !== 'do today' && t.do !== c.today))) return undefined
  return { main: dayWord(next.date, real), ...wordAt(next, 'main') }
}

/**
 * 2行目。parentTitle があれば(親が並んでいない子)頭に親の名前を付け、はみ出すときはそこを縮める。
 * 無い所は省く。行が無くなれば undefined
 */
export function subLine(parentTitle: string | undefined, [mid, tail]: [string?, string?]): Pick<TaskRow, 'sub' | 'subParts'> {
  const parts: SubParts = { lead: parentTitle || undefined, mid: mid || undefined, tail: tail || undefined }
  const sub = subText(parts) || undefined
  return { sub, subParts: parts.lead ? parts : undefined }
}

/** 今日画面・ほかの日・week 画面の2行目: 親の名前(親が並んでいない子) · テーマ(無ければエリア) · 種類 */
export function subOf(t: Task, byId: ReadonlyMap<string, Task>) {
  const parent = t.parent ? byId.get(t.parent) : undefined
  return subLine(parent?.title, [t.theme ?? t.area, t.kind])
}

function closedToday(t: Task, today: DateStr) {
  return t.status === 'done' && !!t.closed && logicalDate(parseDateTime(t.closed)) === today
}

export function buildToday(input: TodayInput): TodayView {
  return buildDay(input, logicalDate(input.now))
}

/** range は並べ替えられる範囲(未完了のものだけ) */
type Bucket = { rows: TaskRow[]; sort: string; range?: string }

/** 並べ、同じ範囲に2つ以上あるものだけに範囲を付ける(1つだけなら持ち上がらない) */
function sortRows(list: Bucket[]) {
  const sorted = list.sort((a, b) => a.sort.localeCompare(b.sort))
  markRanges(sorted, (b, range) => (b.rows[0] = { ...b.rows[0], range }))
  return sorted.flatMap((x) => x.rows)
}

/** 同じ range を持つものが2つ以上あるときだけ set を呼ぶ */
export function markRanges<T extends { range?: string }>(list: T[], set: (x: T, range: string) => void) {
  const count = new Map<string, number>()
  for (const x of list) if (x.range) count.set(x.range, (count.get(x.range) ?? 0) + 1)
  for (const x of list) if (x.range && count.get(x.range)! > 1) set(x, x.range)
}

/** その日の一覧に出すタスク1つ(見出しが無いのは、出ている親の下にだけ出す子)。mark: その日が進める日(締切が先に立つものには付けない) */
type Entry<S extends string> = { t: Task; done: boolean; section?: S; ctx: Ctx; mark?: ProgressMark }

/** その見出しの中で、進める行として扱うか。親の下の子(child)は、どの見出しでも自分の進める日で決まる */
const markIn = (e: Entry<string>, section: string, child = false) => (child || PROGRESS_SECTIONS.includes(section) ? e.mark : undefined)

/** 子を下に並べる親か。進める日だけで出ている親の下には並べず、子は自分の日付のときだけ1行で出す */
const leads = (e: Entry<string> | undefined) => !!e?.section && !markIn(e, e.section)

/** 見出しの中の段: まだ → 今日の分は進めた → 完了 */
const levelOf = (e: Entry<string>, section: string, child = false) => (e.done ? 2 : markIn(e, section, child) === 'done' ? 1 : 0)

/**
 * 見出しごとに並べる。親が出ているときは、残っている子を全部(日付が無い子も)親の下に字下げして出す。
 * まとまりは、まだ終えていないもの(親と残っている子)のうち一番上の見出しに当てはまるものの見出しに置き、
 * 並びもその中で一番先に来るものの締切・やる日の位置(同じなら親の task-order.yaml の位置)。全部終えていれば見出しの一番下。
 * 子どうしは同じ見出しの並び。進める日だけで出ている親は子を連れない(leads)
 */
function placeTasks<S extends TaskSection | DaySection>(
  order: readonly S[],
  entries: Entry<S>[],
  all: Task[],
  extraKid: (t: Task) => Entry<S> | undefined,
  rowOf: (e: Entry<S>, section: S, child?: boolean) => TaskRow,
  rank: Rank,
  copyTo: (e: Entry<S>, section: S, child: boolean) => S | undefined = () => undefined,
): { name: S; rows: TaskRow[] }[] {
  const byId = new Map(entries.map((e) => [e.t.id, e]))
  const kidsOf = new Map<string, Entry<S>[]>()
  for (const t of all) {
    if (!t.parent || !leads(byId.get(t.parent))) continue
    const e = byId.get(t.id) ?? extraKid(t)
    if (e) kidsOf.set(t.parent, [...(kidsOf.get(t.parent) ?? []), e])
  }
  const buckets = new Map<S, Bucket[]>(order.map((s) => [s, []]))
  const idx = (s?: S) => (s ? order.indexOf(s) : Infinity)
  /** e(と子)を section の中に置く形。並びと並べ替えの範囲は section の決まり */
  const bucketOf = (e: Entry<S>, kids: Entry<S>[], section: S): Bucket => {
    const dayOf = (x: Entry<S>, child = false) => dayKey(x.t, section, markIn(x, section, child))
    const sortOf = (x: Entry<S>, child = false) => {
      const level = levelOf(x, section, child)
      return `${level}${level === 2 ? x.t.closed : level === 1 ? '' : dayOf(x, child)}${rank(x.t)}`
    }
    if (!kids.length) {
      const range = levelOf(e, section) ? undefined : `${section}|${dayOf(e)}`
      return { rows: [rowOf(e, section)], sort: sortOf(e), range }
    }
    // まとまりの位置は見出しの決まりで数える(締切の見出しでは、子を進めても親ごと動かない)
    const group = [e, ...kids]
    const open = group.filter((x) => levelOf(x, section) === 0)
    const kidItems = kids
      .map((k) => ({
        // 親の下に字下げして並ぶ子は、種類があるときだけ2行目に種類
        row: { ...rowOf(k, section, true), ...subLine(undefined, [k.t.kind]), child: true, parent: `task:${e.t.id}` } as TaskRow,
        sort: sortOf(k, true),
        range: levelOf(k, section, true) ? undefined : `kids:${e.t.id}|${dayOf(k, true)}`,
      }))
      .sort((a, b) => a.sort.localeCompare(b.sort))
    markRanges(kidItems, (k, range) => (k.row = { ...k.row, range }))
    const first = open.map((x) => dayOf(x)).sort()[0]
    // 残りが進めた行だけなら進めた行の段、全部完了なら一番下
    const half = group.some((x) => levelOf(x, section) === 1)
    const sort = first !== undefined ? `0${first}${rank(e.t)}` : half ? `1${rank(e.t)}` : `2${e.t.closed}${rank(e.t)}`
    const range = first !== undefined ? `${section}|${first}` : undefined
    return { rows: [rowOf(e, section), ...kidItems.map((k) => k.row)], sort, range }
  }
  for (const e of entries) {
    if (!e.section) continue
    // 親が出ている子は親のまとまりに入れる
    if (e.t.parent && leads(byId.get(e.t.parent))) continue
    const kids = kidsOf.get(e.t.id) ?? []
    // まとまりの見出しは、まだ終えていないもの(親と残っている子)だけで決める。全部終えていれば見出しの一番下
    const group = [e, ...kids]
    const open = group.filter((x) => !x.done)
    const counted = open.some((x) => x.section) ? open : group
    const section = kids.length ? order[Math.min(...counted.map((x) => idx(x.section)))] : e.section
    buckets.get(section)!.push(bucketOf(e, kids, section))
    // 写し(essential でやる日か進める日が今日のものを do today にも)。1件ずつ決め、行の名前を分ける。
    // 親もやる日が今日なら、写す子を親の下に字下げしてまとめる。子だけ写すとき・親は進める日だけのときは1行ずつ(2行目に親の名前)
    const copy = (b: Bucket): Bucket => ({ ...b, rows: b.rows.map((r) => ({ ...r, key: copyKey(r.key), ...(r.parent && { parent: copyKey(r.parent) }) })) })
    const headTo = copyTo(e, section, false)
    const kidCopies = kids.filter((k) => copyTo(k, section, true))
    const together = headTo && !markIn(e, headTo)
    if (headTo) buckets.get(headTo)!.push(copy(bucketOf(e, together ? kidCopies : [], headTo)))
    if (!together) for (const k of kidCopies) buckets.get(copyTo(k, section, true)!)!.push(copy(bucketOf(k, [], copyTo(k, section, true)!)))
  }
  return order.map((name) => ({ name, rows: sortRows(buckets.get(name)!) })).filter((s) => s.rows.length)
}

// ---- 見出しの中の並び(変えるときはここだけ)。終わったものはどの見出しでも一番下(終えた順)、その上に今日の分を進めた行 ----

const NO_DAY = '9999-99-99'
/** 進める行の位置: やる日が今日の行のあと、日付の無い子の前。進める行どうしだけが並べ替えの範囲になる */
const PROGRESS_DAY = '9998-99-99'
/** やる日の古い順。やる日なしは最後 */
const doKey = (t: Task) => t.do ?? NO_DAY
/** 締切・やる日が同じもの同士の順(task-order.yaml の位置。無ければ作った順) */
export type Rank = (t: Pick<Task, 'id' | 'created'>) => string
const createdRank: Rank = taskRank(undefined)

/** 締切で並べる見出し(essential・overdue・deadline)。ほかの日の deadline も */
const BY_DEADLINE: readonly string[] = ['essential', 'overdue', 'deadline']

/**
 * 見出しの中で、締切・やる日で決まる位置。締切の見出しは締切 → やる日、やる日の見出し(do today・carried over・ほかの日の do)は
 * やる日だけ(締切では区切らない)。同じ値の行どうしが、長押しで並べ替えられる範囲
 */
function dayKey(t: Task, section: TaskSection | DaySection, mark?: ProgressMark) {
  const day = mark ? PROGRESS_DAY : doKey(t)
  return BY_DEADLINE.includes(section) ? `${dueKey(t)}${day}` : day
}

/** すべて画面のエリアの中の並び: 締切 → やる日 → task-order.yaml の順(無ければ作った順) */
export function allSortKey(t: Task, done: boolean, rank: Rank = createdRank) {
  if (done) return `1${t.closed}`
  return `0${allDayKey(t)}${rank(t)}`
}

/** すべて画面で、長押しで並べ替えられる範囲(締切とやる日が同じ) */
export function allDayKey(t: Task) {
  return `${dueKey(t)}${doKey(t)}`
}

/** その日に趣味へ足した分の合計 */
const minutesOn = (dones: RepeatDone[], id: string, from: DateStr, to: DateStr) =>
  dones.filter((d) => d.repeat === id && d.date >= from && d.date <= to).reduce((sum, d) => sum + (d.log ?? []).reduce((s, l) => s + l.min, 0), 0)

/** その日の一覧から、休止で外れるか。休んでいても、その日のチェック(hobbies はその日の時間)か、途中まで終えた子があれば残す */
export function restsOn(r: Repeat, date: DateStr, dones: RepeatDone[], partials: RepeatPartial[] = []): boolean {
  if (!pauseOn(r, date)) return false
  return r.section === 'hobbies' ? !minutesOn(dones, r.id, date, date) : ![...dones, ...partials].some((d) => d.repeat === r.id && d.date === date)
}

/** date の一覧。今日なら今日の見出し、ほかの日ならその日の見出し */
export function buildDay(input: TodayInput, date: DateStr): TodayView {
  const { now } = input
  const today = logicalDate(now)
  const isToday = date === today
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const rank = taskRank(input.taskOrder)
  const taskRow = (e: Entry<TaskSection | DaySection>, section: string, child = false): TaskRow => {
    const { t, done } = e
    const progress = done ? undefined : markIn(e, section, child)
    return {
      key: `task:${t.id}`,
      kind: 'task',
      id: t.id,
      title: t.title,
      ...subOf(t, byId),
      done,
      progress,
      // 今日以外の日の進める行は見るだけ
      checkable: isToday || !progress,
      date: rowDate(t, e.ctx, today, section, progress),
      due: rowDue(t, today),
      pickable: t.status === 'todo',
    }
  }

  let tasks: TodayView['tasks']
  let moreEssential = 0
  if (isToday) {
    // 未完了と、今日完了にしたもの(完了したときの時点で見出しを決める)
    const entries: Entry<TaskSection>[] = []
    const shown = input.tasks.filter((t) => t.status === 'todo' || closedToday(t, today))
    const far = farFamilies(shown, today)
    for (const t of shown) {
      const done = t.status !== 'todo'
      const c: Ctx = { today, at: done ? parseDateTime(t.closed!) : now }
      entries.push({ t, done, section: sectionOf(t, c, !far.has(familyOf(t))), ctx: c, mark: urgentAt(t, c) ? undefined : progressMark(t, today, today) })
    }
    tasks = placeTasks(TASK_SECTIONS, entries, input.tasks, () => undefined, taskRow, rank, copyToDoToday)
    const placed = new Set(tasks.filter((s) => s.name === 'essential').flatMap((s) => s.rows.map((r) => familyOf(byId.get(r.id)!))))
    moreEssential = new Set(shown.filter((t) => t.status === 'todo' && t.priority === 'essential' && !placed.has(familyOf(t))).map(familyOf)).size
  } else {
    // その日が期限・やる日・進める日のもの。完了したものは線を引いて出す(やめたものは出さない)
    const c: Ctx = { today: date, at: now }
    const entries: Entry<DaySection>[] = []
    for (const t of input.tasks) {
      if (t.status === 'dropped') continue
      const due = deadlineDate(t) === date
      const mark = due ? undefined : progressMark(t, date, today)
      const s: DaySection | undefined = due ? 'deadline' : t.do === date || mark ? 'do' : undefined
      if (!s) continue
      // 進めた日の行は、その日に完了したのでなければ、あとで完了にしていても「進めた」の形
      const done = mark ? closedToday(t, date) : t.status === 'done'
      entries.push({ t, done, section: s, ctx: c, mark })
    }
    // 親が出ている日は、その日に当てはまらない子も残っていれば親の下に出す
    const extraKid = (t: Task): Entry<DaySection> | undefined => (t.status === 'todo' ? { t, done: false, ctx: c } : undefined)
    tasks = placeTasks(DAY_SECTIONS, entries, input.tasks, extraKid, taskRow, rank)
  }

  // 繰り返し
  const doneOn = new Set(input.repeatDones.filter((d) => d.date === date).map((d) => d.repeat))
  const checkable = date <= today
  const wd = weekdayOf(date)
  const byOrder = compareRepeats(input.repeatOrder)
  // 並びは repeat-order.yaml の順(完了したものは一番下)。2行目はテーマ(無ければエリア)、どちらも無ければ1行
  const partials = input.repeatPartials ?? []
  const kidsDone = new Map(partials.filter((p) => p.date === date).map((p) => [p.repeat, new Set(p.kids.map((k) => k.id))]))
  /** 親の下に出す子。親が完了なら全部完了の形。終えた子は一番下、並びは kids の順で、動かせるのは未完了どうし・完了どうし */
  const kidRows = (r: Repeat): TaskRow[] => {
    const rows = (r.kids ?? []).map((k): TaskRow => {
      const id = kidRowId(r.id, k.id)
      const done = doneOn.has(r.id) || !!kidsDone.get(r.id)?.has(k.id)
      return { key: `repeatKid:${id}`, kind: 'repeatKid', id, title: k.title, done, checkable, child: true, parent: `repeat:${r.id}`, range: `kids:${r.id}|${done ? 'done' : 'todo'}` }
    })
    const count = (range?: string) => rows.filter((x) => x.range === range).length
    return rows.map((x) => (count(x.range) > 1 ? x : { ...x, range: undefined })).sort((a, b) => Number(a.done) - Number(b.done))
  }
  const repeatRows = (list: Repeat[]): TaskRow[] =>
    [...list]
      .sort((a, b) => Number(doneOn.has(a.id)) - Number(doneOn.has(b.id)) || byOrder(a, b))
      .flatMap((r) => [
        {
          key: `repeat:${r.id}`,
          kind: 'repeat' as const,
          id: r.id,
          title: r.title,
          sub: r.theme ?? r.area,
          done: doneOn.has(r.id),
          checkable,
        },
        ...kidRows(r),
      ])

  const ofSection = (s: Repeat['section']) => input.repeats.filter((r) => r.section === s && !restsOn(r, date, input.repeatDones, partials))
  const everyday = repeatRows(ofSection('everyday'))
  const weekly = repeatRows(ofSection('weekly').filter((r) => r.days?.includes(wd)))
  const other = repeatRows(ofSection('other'))

  const hobbyMode = date < today ? 'day' : 'week'
  const thisWeek = weekStart(today)
  const weekEnd = addDays(thisWeek, 6)
  const minutes = (r: Repeat, from: DateStr, to: DateStr) => minutesOn(input.repeatDones, r.id, from, to)
  const hobbies: HobbyRow[] = ofSection('hobbies')
    .sort(byOrder)
    .map((r) => ({
      key: `repeat:${r.id}`,
      title: r.title,
      tier: r.tier,
      targetMin: r.target_min ?? 0,
      goal: r.goal,
      weekMin: minutes(r, thisWeek, weekEnd),
      dayMin: hobbyMode === 'day' ? minutes(r, date, date) : undefined,
    }))

  const empty = !tasks.length && !everyday.length && !weekly.length && !hobbies.length && !other.length
  return {
    today,
    date,
    isToday,
    focus: isToday ? input.focus : null,
    tasks,
    moreEssential,
    everyday,
    weekly,
    hobbies,
    other,
    hobbyMode,
    pausedCount: isToday ? input.repeats.filter((r) => pauseOn(r, today)).length : 0,
    empty,
  }
}

/** 見せる日: 選んだ曜日。選んでいない・週が変わったときは今日 */
export function selectedDay(today: DateStr, picked: DateStr | null): DateStr {
  return picked && weekDates(today).includes(picked) ? picked : today
}

/** focus の行(題名も中身も1行ずつ。空の行は出さない)。## の行と題名は小見出し */
export function focusLines({ top, topics }: Focus): { heading: boolean; text: string }[] {
  const line = (l: string) => ({ heading: /^#+\s+\S/.test(l), text: l.replace(/^#+\s+/, '') })
  return [...top.map(line), ...topics.flatMap((t) => [{ heading: true, text: t.title }, ...t.body.split('\n').filter((l) => l).map(line)])]
}

/** たたんだ focus の1行: 小見出しを · でつなぎ、件数を足す */
export function focusSummary(focus: Focus): string {
  const lines = focusLines(focus)
  // まとめの1行は字だけ(Markdown の飾りは外す)
  const heads = lines.filter((l) => l.heading).map((l) => inlineText(parseInline(l.text)))
  const count = lines.filter((l) => !l.heading).length
  return [...heads, `${count}件`].join(' · ')
}

/** 0.5 の形(時間、小数1桁) */
export function hours(min: number) {
  return (min / 60).toFixed(1)
}

// ---- 同じタスクの行(写し)と、完了にした・進めたときの光り方 ----

export type Place = { section: string; rows: TaskRow[]; row: TaskRow }

/** 見出しごとの行(タスクの見出しと、完了にできる繰り返しの見出し) */
export const groupsOf = (v: TodayView): [string, TaskRow[]][] => [
  ...v.tasks.map((s): [string, TaskRow[]] => [s.name, s.rows]),
  ['everyday', v.everyday],
  ['weekly', v.weekly],
  ['other', v.other],
]

/** 同じタスク(繰り返し)の行か。essential でやる日が今日のタスクは do today にも写しがあり、名前(key)は違う */
export const sameItem = (a: TaskRow, b: TaskRow) => a.kind === b.kind && a.id === b.id

/** 平らに並んだ行を、親とその下の子に分ける。親の行が無い子は、1つの行として並べる */
export function familiesOf(rows: readonly TaskRow[]): { row: TaskRow; kids: TaskRow[] }[] {
  const keys = new Set(rows.map((r) => r.key))
  const under = (r: TaskRow) => !!r.parent && keys.has(r.parent)
  return rows.filter((r) => !under(r)).map((row) => ({ row, kids: rows.filter((k) => k.parent === row.key) }))
}

/** そのタスク(繰り返し)の行が出ている所全部(写しも) */
export function placesOf(v: TodayView, item: TaskRow): Place[] {
  return groupsOf(v).flatMap(([section, rows]) => rows.filter((r) => sameItem(r, item)).map((row) => ({ section, rows, row })))
}

/** その日の分が終わった行(完了か、今日の分を進めた) */
export const settled = (r: TaskRow) => r.done || r.progress === 'done'

/**
 * row を完了にした・進めたときの方眼の光り方。その日の最後の1件(タスクとして数え、写しを二重に数えない)なら day、
 * 終わりの形になる行の見出しのどれかが全部終わるなら section、ほかは check(進めたときは薄く小さい progress)の輪だけ。
 * 繰り返しの子は、押したときは輪だけで、day・section にも数えない(親だけで数える)。
 * 進めた行もその日の分は終わりと数える。essential と do today の両方に出ているものは、do today の側で進めたら終わり
 */
export function glowOf(v: TodayView, row: TaskRow, how: 'done' | 'progress' = 'done'): 'day' | 'section' | 'check' | 'progress' {
  if (row.kind === 'repeatKid') return 'check'
  const all = groupsOf(v)
    .flatMap(([, rows]) => rows)
    .filter((o) => o.checkable && o.kind !== 'repeatKid')
  const others = all.filter((o) => !sameItem(o, row))
  if (others.every((o) => settled(o) || all.some((x) => sameItem(x, o) && settled(x)))) return 'day'
  // 進めたときに形が変わるのは、押した行だけ(essential の側はそのまま)
  const mine = (o: TaskRow) => (how === 'progress' ? o.key === row.key : sameItem(o, row))
  const places = placesOf(v, row).filter((p) => mine(p.row))
  if (places.some((p) => p.rows.every((o) => mine(o) || settled(o) || !o.checkable || o.kind === 'repeatKid'))) return 'section'
  return how === 'progress' ? 'progress' : 'check'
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
        rows.splice(Math.min(l.index, rows.length), 0, { ...l.row, done: true, progress: undefined, pickable: false })
      }
      return { name: name as TaskSection | DaySection, rows }
    })
    .filter((s) => s.rows.length)
  return { ...v, tasks, empty: false }
}

// ---- 日を決めた直後 ----

/** 並びを止めているタスクの、決める前の日(id ごと) */
export type HeldDays = ReadonlyMap<string, Pick<Task, 'do' | 'progress'>>

/** 止めているタスクだけ、決める前の日に戻した並び */
export const beforePick = (tasks: Task[], held: HeldDays) => tasks.map((t) => (held.has(t.id) ? { ...t, ...held.get(t.id) } : t))

/**
 * 日を決めてから並び直すまでの一覧。並びと見出しは決める前のまま、決めたタスクの右の日付と四角の意味だけ新しくする。
 * 見出しから外れる行の日付は、行き先での形(progress today)か、締切と次の日の形にする
 */
export function withPicked(input: TodayInput, date: DateStr, held: HeldDays): TodayView {
  const next = buildDay(input, date)
  if (!held.size) return next
  const old = buildDay({ ...input, tasks: beforePick(input.tasks, held) }, date)
  const byId = new Map(input.tasks.map((t) => [t.id, t]))
  const patch = (section: string, r: TaskRow): TaskRow => {
    if (!held.has(r.id) || r.done) return r
    const places = placesOf(next, r)
    const to = places.find((p) => p.section === section && p.row.key === r.key) ?? places.find((p) => p.row.progress)
    if (to) return { ...r, date: to.row.date, progress: to.row.progress, checkable: to.row.checkable }
    return { ...r, date: rowDate(byId.get(r.id)!, { today: date, at: input.now }, next.today, 'essential'), progress: undefined }
  }
  return { ...old, tasks: old.tasks.map((s) => ({ ...s, rows: s.rows.map((r) => patch(s.name, r)) })) }
}

/** 行のいる所(見出しと行の名前) */
export type Spot = { section: string; key: string }

/** 並び直しで外れる行と新しく出る行 */
export function movedSpots(from: Spot[], to: Spot[]) {
  const has = (l: Spot[], x: Spot) => l.some((o) => o.section === x.section && o.key === x.key)
  return { gone: from.filter((x) => !has(to, x)), added: to.filter((x) => !has(from, x)) }
}

/** 並び直しで外れる行と新しく出る行(今日画面・ほかの日) */
export function movedRows(from: TodayView, to: TodayView) {
  const list = (v: TodayView): Spot[] => v.tasks.flatMap((s) => s.rows.map((r) => ({ section: s.name, key: r.key })))
  return movedSpots(list(from), list(to))
}
