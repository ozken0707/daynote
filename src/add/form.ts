// 追加シートの中身の決まり(仕様書「追加シート」「タスクの項目」)。画面から切り離して試せるようにする。
import { addDays } from '../model/dates'
import type { Area, DateStr, Kid, Kind, Priority, Section, Themes, Tier, TimeStr, Weekday } from '../model/types'
import { WEEKDAYS } from '../model/types'
import { toggleDate } from '../model/progress'
import { kindAllowed } from '../model/kind'
import type { NewRepeat, NewTask } from '../sync/ops'

export type Mode = 'task' | 'repeat'

/**
 * 追加シートの中身。task と repeat を切り替えても、名前・エリア・テーマ・メモと、
 * それぞれで選んだものはシートを閉じるまで残す
 */
export type TaskForm = {
  mode: Mode
  title: string
  do?: DateStr
  /** 進める日。何日でも(古い順)。最初は空 */
  progress: DateStr[]
  due?: DateStr
  due_time?: TimeStr
  /** 必須。最初は soon */
  priority: Priority
  area?: Area
  theme?: string
  kind?: Kind
  body: string
  // ---- repeat ----
  /** 必須。最初は選んでいない */
  section?: Section
  /** weekly だけ。必須(1つ以上) */
  days: Weekday[]
  /** hobbies だけ。週の目標時間(時間で打つ)。必須 */
  targetHours: string
  /** hobbies だけ。任意 */
  goal: string
  /** hobbies だけ。必須。最初は main */
  tier: Tier
  /** 繰り返しの詳細だけ。子タスクと、「子タスクを追加」に打ちかけの字 */
  kids?: Kid[]
  kidText?: string
}

/**
 * やる日は開いた画面で決まる。今日画面なら見ている日(ふつうは今日)、カレンダーなら選んでいる日(過ぎた日なら空)、
 * week・すべて・メモの画面なら空
 */
export function defaultDo(screen: 'today' | 'week' | 'calendar' | 'all' | 'memo', viewing?: DateStr, today?: DateStr): DateStr | undefined {
  if (screen === 'calendar') return viewing && today && viewing >= today ? viewing : undefined
  return screen === 'today' ? viewing : undefined
}

/** Google カレンダーの予定を作る画面。date があれば、その日の終日で開く(終わりは次の日で渡す) */
export function newEventUrl(date?: DateStr): string {
  const url = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
  const plain = (d: DateStr) => d.replaceAll('-', '')
  return date ? `${url}&dates=${plain(date)}/${plain(addDays(date, 1))}` : url
}

export function emptyForm(doDate?: DateStr): TaskForm {
  return { mode: 'task', title: '', do: doDate, progress: [], priority: 'soon', body: '', days: [], targetHours: '', goal: '', tier: 'main' }
}

/** チップはもう一度押すと外れる */
export function toggle<T>(current: T | undefined, picked: T): T | undefined {
  return current === picked ? undefined : picked
}

/** やる日を選ぶ。もう一度押すと外れる。選んだ日が進める日だったら、進める日から外す */
export function pickDo(f: TaskForm, date: DateStr): TaskForm {
  const next = toggle(f.do, date)
  return { ...f, do: next, progress: f.progress.filter((d) => d !== next) }
}

/** 進める日を足す・外す。やる日と同じ日は選べない */
export function pickProgress(f: TaskForm, date: DateStr): TaskForm {
  return date === f.do ? f : { ...f, progress: toggleDate(f.progress, date) }
}

/** 締切の日付を変える。日付を外したら時刻も外す */
export function pickDue(f: TaskForm, date: DateStr): TaskForm {
  const due = toggle(f.due, date)
  return due ? { ...f, due } : { ...f, due: undefined, due_time: undefined }
}

/** 必須の項目は外せない(同じものを押しても選んだまま) */
export function pickPriority(f: TaskForm, p: Priority): TaskForm {
  return { ...f, priority: p }
}

/**
 * エリアを選ぶ。もう一度押すと外れて no area(no area のチップは無い。外すボタンは作らない決まり)。
 * テーマはエリアの中のものなので、違うエリアにしたらテーマを外す
 */
export function pickArea(f: TaskForm, area: Area, themes: Themes): TaskForm {
  const next = toggle(f.area, area)
  const keepTheme = next !== undefined && f.theme !== undefined && themes[next].includes(f.theme)
  return { ...f, area: next, theme: keepTheme ? f.theme : undefined }
}

/** テーマを選ぶとエリアが自動で付く。もう一度押すとテーマだけ外れる */
export function pickTheme(f: TaskForm, area: Area, name: string): TaskForm {
  if (f.theme === name && f.area === area) return { ...f, theme: undefined }
  return { ...f, area, theme: name }
}

export type ThemeChip = { area: Area; name: string }

/** 出すテーマ: エリアを選んでいればそのエリアのもの、選んでいなければ全部(エリアは themes.yaml の順) */
export function themeChips(themes: Themes, area?: Area): ThemeChip[] {
  const areas = area ? [area] : themes.order
  return areas.flatMap((a) => themes[a].map((name) => ({ area: a, name })))
}

export function canSubmit(f: TaskForm) {
  if (f.title.trim() === '') return false
  if (f.mode === 'task') return true
  if (!f.section) return false
  if (f.section === 'weekly') return f.days.length > 0
  if (f.section === 'hobbies') return targetMinutes(f.targetHours) !== null
  return true
}

/**
 * 見出しを選ぶ(必須なので外れない)。hobbies を選んだときエリアが空なら hobby を入れる。
 * すでに別のエリアを選んでいたら変えない。あとから変えられる
 */
export function pickSection(f: TaskForm, section: Section): TaskForm {
  return { ...f, section, area: section === 'hobbies' && !f.area ? 'hobby' : f.area }
}

/** 曜日はいくつでも選べ、もう一度押すと外れる。並びはいつも mon〜sun */
export function toggleDay(days: Weekday[], d: Weekday): Weekday[] {
  const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]
  return WEEKDAYS.filter((x) => next.includes(x))
}

/** 週の目標時間(時間で打つ。1.5 も可)を分にする。0 以下・数でないものは null */
export function targetMinutes(hours: string): number | null {
  const t = hours.trim().replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const min = Math.round(Number(t) * 60)
  return min > 0 ? min : null
}

export function toNewRepeat(f: TaskForm): NewRepeat {
  if (!f.section) throw new Error('section を選んでいません')
  return {
    title: f.title.trim(),
    section: f.section,
    days: f.days,
    target_min: targetMinutes(f.targetHours) ?? undefined,
    goal: f.goal,
    tier: f.tier,
    area: f.area,
    theme: f.theme,
    body: f.body,
  }
}

export function toNewTask(f: TaskForm): NewTask {
  return {
    title: f.title.trim(),
    priority: f.priority,
    do: f.do,
    progress: f.progress.length ? f.progress : undefined,
    due: f.due,
    due_time: f.due ? f.due_time : undefined,
    area: f.area,
    theme: f.theme,
    // エリアが university・study でなければ kind は書かない(行が隠れていても、選んだ kind は開いている間は残す)
    kind: kindAllowed(f.area) ? f.kind : undefined,
    body: f.body,
  }
}

/** today / tomorrow 以外の日をカレンダーで選んでいるか */
export function isCalendarDate(date: DateStr | undefined, today: DateStr) {
  return !!date && date !== today && date !== addDays(today, 1)
}

/** カレンダーの1か月。1行は日曜始まり(sun〜sat)、月の外は null */
export function monthGrid(year: number, month: number): (DateStr | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (DateStr | null)[] = Array(first.getUTCDay()).fill(null)
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
  while (cells.length % 7) cells.push(null)
  const weeks: (DateStr | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** 今日より前の日は選べない(do date も deadline も) */
export function isSelectableDay(date: DateStr, today: DateStr) {
  return date >= today
}

/** 今月より前の月へは戻れない(どの日も選べないので) */
export function canGoPrevMonth(year: number, month: number, today: DateStr) {
  return year * 12 + month > Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7))
}

export function shiftMonth(year: number, month: number, by: number): [number, number] {
  const m = year * 12 + (month - 1) + by
  return [Math.floor(m / 12), (m % 12) + 1]
}

/** 日本語の変換を確定する Enter では確定しない */
export function isCommitEnter(e: { key: string; nativeEvent: { isComposing?: boolean; keyCode?: number }; shiftKey?: boolean }) {
  return e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229
}
