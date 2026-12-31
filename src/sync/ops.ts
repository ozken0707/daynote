// 手元での操作。端末に残してから送る(送れなければ送れていない変更として持つ)。
import { emptyRepeatOrder, parseRepeatOrder, reorderSection, serializeRepeatOrder, type RepeatOrder } from '../model/repeatOrder'
import { doneMonthForClosed, doneMonthsToLoad, formatDateTime, logicalDate, makeId } from '../model/dates'
import { sortDates, tidyProgress } from '../model/progress'
import { parseTaskOrder, reorderTasks, serializeTaskOrder, type TaskOrder } from '../model/taskOrder'
import {
  emptyThemes,
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseRepeatPartial,
  parseTask,
  parseThemes,
  repeatDoneFileName,
  serializeMemo,
  serializeRepeatDone,
  serializeRepeat,
  serializeRepeatPartial,
  serializeTask,
  serializeThemes,
} from '../model/files'
import { NO_FOCUS, parseFocus, sameFocus, serializeFocus } from '../model/focus'
import { endPause, movePauseEnd, pauseOn, startPause } from '../model/pause'
import type { Area, DateStr, Focus, Kid, Memo, Pause, Repeat, RepeatDone, RepeatPartial, Section, Status, Task, Themes } from '../model/types'
import { WEEKDAYS } from '../model/types'
import { kindAllowed, withoutStrayKind } from '../model/kind'
import type { Change, SyncEngine } from './engine'
import { readTask } from './readTask'

/** 手元の全部のタスク。1件ずつは使い回す物なので、直接書き換えない(並びは毎回新しい) */
export function tasksOf(engine: SyncEngine): Task[] {
  return engine.liveDocs('task').map(readTask)
}

export function memosOf(engine: SyncEngine): Memo[] {
  return engine.liveDocs('memo').map((d) => parseMemo(d.text!))
}

export function repeatsOf(engine: SyncEngine): Repeat[] {
  return engine.liveDocs('repeat').map((d) => parseRepeat(d.text!))
}

export function repeatDonesOf(engine: SyncEngine): RepeatDone[] {
  return engine.liveDocs('repeatDone').map((d) => parseRepeatDone(d.text!))
}

export function repeatPartialsOf(engine: SyncEngine): RepeatPartial[] {
  return engine.liveDocs('repeatPartial').map((d) => parseRepeatPartial(d.text!))
}

export function focusOf(engine: SyncEngine): Focus {
  const d = engine.getDoc('focus')
  return d?.text ? parseFocus(d.text) : NO_FOCUS
}

/** focus.md を書き直す(並びの順が並び順)。読んだ中身が同じなら、書き方が違っても書かない。書いたら true */
export async function saveFocus(engine: SyncEngine, focus: Focus): Promise<boolean> {
  const text = serializeFocus(focus)
  if (sameFocus(engine.getDoc('focus')?.text ?? '', text)) return false
  await engine.edit([{ key: 'focus', kind: 'focus', text }])
  return true
}

/** focus.md の字をそのまま書き換える(チェックの1行だけを替えるとき。ほかの行の書き方を変えない) */
export const saveFocusText = (engine: SyncEngine, text: string) => engine.edit([{ key: 'focus', kind: 'focus', text }])

/** タスクを書くときは必ずここを通す。過ぎた進める日と、やる日と同じ進める日はこのときに外す */
const taskChange = (t: Task, now: Date): Change => ({ key: `task:${t.id}`, kind: 'task', text: serializeTask(tidyProgress(t, logicalDate(now))) })

/** 追加シートで選べる項目(id・状態・日時はここで付ける) */
export type NewTask = Pick<Task, 'title'> & Partial<Pick<Task, 'priority' | 'do' | 'progress' | 'due' | 'due_time' | 'area' | 'theme' | 'kind' | 'body'>>

/** 追加する。時期は選ばなければ soon。空の項目は書かない */
/** id は先に決めておける(追加した行を落とす動きのため) */
export async function addTask(engine: SyncEngine, input: string | NewTask, now = new Date(), id = makeId(now)) {
  const f: NewTask = typeof input === 'string' ? { title: input } : input
  const at = formatDateTime(now)
  const task: Task = {
    id,
    title: f.title.trim(),
    status: 'todo',
    priority: f.priority ?? 'soon',
    do: f.do,
    progress: f.progress,
    due: f.due,
    // 時刻は締切の日付があるときだけ
    due_time: f.due ? f.due_time || undefined : undefined,
    area: f.area,
    theme: f.theme || undefined,
    // 種類はエリアが university・study のときだけ
    kind: kindAllowed(f.area) ? f.kind : undefined,
    created: at,
    updated: at,
    body: f.body?.trim() ? f.body : '',
  }
  for (const k of Object.keys(task) as (keyof Task)[]) if (task[k] === undefined) delete task[k]
  await engine.edit([taskChange(task, now)])
  return task
}

/** 追加シートの repeat で選べる項目 */
export type NewRepeat = Pick<Repeat, 'title' | 'section'> &
  Partial<Pick<Repeat, 'days' | 'target_min' | 'goal' | 'tier' | 'area' | 'theme' | 'body'>>

/**
 * 繰り返しを repeats/ に足す。見出し(section)に合わない項目は書かない:
 * days は weekly だけ、target_min・goal・tier は hobbies だけ(tier は最初 main)
 */
export async function addRepeat(engine: SyncEngine, f: NewRepeat, now = new Date(), id = makeId(now)) {
  const at = formatDateTime(now)
  const hobbies = f.section === 'hobbies'
  const rep: Repeat = {
    id,
    title: f.title.trim(),
    section: f.section,
    days: f.section === 'weekly' ? WEEKDAYS.filter((d) => f.days?.includes(d)) : undefined,
    target_min: hobbies ? f.target_min : undefined,
    goal: hobbies ? f.goal?.trim() || undefined : undefined,
    tier: hobbies ? (f.tier ?? 'main') : undefined,
    area: f.area,
    theme: f.theme || undefined,
    created: at,
    updated: at,
    body: f.body?.trim() ? f.body : '',
  }
  for (const k of Object.keys(rep) as (keyof Repeat)[]) if (rep[k] === undefined) delete rep[k]
  await engine.edit([{ key: `repeat:${rep.id}`, kind: 'repeat', text: serializeRepeat(rep) }])
  return rep
}

/** 繰り返しの並び(repeat-order.yaml)。無ければ空 */
export function repeatOrderOf(engine: SyncEngine): RepeatOrder {
  const d = engine.getDoc('repeatOrder')
  return d?.text ? parseRepeatOrder(d.text) : emptyRepeatOrder()
}

/** 今日画面で長押しして並べ替えた見出しの並びを書く。shown は画面に出ている行の新しい並び(id)。中身が同じなら書かない */
export async function saveRepeatOrder(engine: SyncEngine, section: Section, shown: string[]) {
  const before = repeatOrderOf(engine)
  const next = reorderSection(before, repeatsOf(engine), section, shown)
  const text = serializeRepeatOrder(next)
  if (text === (engine.getDoc('repeatOrder')?.text ?? '')) return false
  await engine.edit([{ key: 'repeatOrder', kind: 'repeatOrder', text }])
  return true
}

/** タスクの並び(task-order.yaml)。無ければ空(全部作った順) */
export function taskOrderOf(engine: SyncEngine): TaskOrder {
  const d = engine.getDoc('taskOrder')
  return d?.text ? parseTaskOrder(d.text) : []
}

/**
 * 長押しで並べ替えた範囲の新しい並び(id)を書く。全部の画面で同じ1つの並びを使う。
 * もう無いタスクの id はこのときに外す。中身が同じなら書かない。書いたら true
 */
export async function saveTaskOrder(engine: SyncEngine, shown: string[]) {
  const next = reorderTasks(taskOrderOf(engine), tasksOf(engine), shown)
  const text = serializeTaskOrder(next)
  if (text === (engine.getDoc('taskOrder')?.text ?? '')) return false
  await engine.edit([{ key: 'taskOrder', kind: 'taskOrder', text }])
  return true
}

export function themesOf(engine: SyncEngine): Themes {
  const d = engine.getDoc('themes')
  return d?.text ? parseThemes(d.text) : emptyThemes()
}

/**
 * エリアにテーマを足し、使う名前を返す。同じエリアに同じ名前があれば足さずにその名前を返す。
 * 空の名前は足さない(null)
 */
export async function addTheme(engine: SyncEngine, area: Area, name: string): Promise<string | null> {
  const n = name.trim()
  if (!n) return null
  const themes = themesOf(engine)
  if (themes[area].includes(n)) return n
  const next = { ...themes, [area]: [...themes[area], n] }
  await engine.edit([{ key: 'themes', kind: 'themes', text: serializeThemes(next) }])
  return n
}

export type ThemeNameResult = 'ok' | 'same' | 'empty' | 'taken'

/**
 * テーマの名前を変える。空・同じエリアにある名前なら変えない(呼ぶ側で帯に理由を出す)。
 * 未完了・終わったタスクと繰り返しのテーマ名も全部変える。送る順は engine.renameTheme を見る
 */
export async function renameTheme(engine: SyncEngine, area: Area, from: string, name: string): Promise<ThemeNameResult> {
  const to = name.trim()
  if (to === from) return 'same'
  if (!to) return 'empty'
  const themes = themesOf(engine)
  if (themes[area].includes(to)) return 'taken'
  const i = themes[area].indexOf(from)
  if (i < 0) return 'same'
  const list = [...themes[area]]
  list[i] = to
  await engine.renameTheme(area, from, to, serializeThemes({ ...themes, [area]: list }))
  return 'ok'
}

/** エリアの並びを書く(themes の画面で並べ替えたとき)。変わらなければ書かずに false */
export async function saveAreaOrder(engine: SyncEngine, order: Area[]): Promise<boolean> {
  return writeThemes(engine, { ...themesOf(engine), order })
}

/** エリアの中のテーマの並びを書く。今のテーマと同じ顔ぶれのときだけ(その間に足した・消したものは残す) */
export async function saveThemeOrder(engine: SyncEngine, area: Area, names: string[]): Promise<boolean> {
  const themes = themesOf(engine)
  const now = themes[area]
  const list = [...names.filter((n) => now.includes(n)), ...now.filter((n) => !names.includes(n))]
  return writeThemes(engine, { ...themes, [area]: list })
}

async function writeThemes(engine: SyncEngine, themes: Themes): Promise<boolean> {
  const text = serializeThemes(themes)
  if ((engine.getDoc('themes')?.text ?? '') === text) return false
  await engine.edit([{ key: 'themes', kind: 'themes', text }])
  return true
}

/** そのテーマの未完了のタスク(子も含む)。残っていると消せない */
export function openTasksOfTheme(engine: SyncEngine, area: Area, name: string): Task[] {
  return tasksOf(engine).filter((t) => t.status === 'todo' && t.area === area && t.theme === name)
}

/**
 * そのテーマの止めていない繰り返し(hobbies も含む)。残っていると消せない(消した名前のまま新しいタスクが作られ続けるため)。
 * 決めずに休んでいるものは数えない。再開の日があるものは、その日にまた出るので数える
 */
export function activeRepeatsOfTheme(engine: SyncEngine, area: Area, name: string, now = new Date()): Repeat[] {
  const today = logicalDate(now)
  return repeatsOf(engine).filter((r) => {
    const pause = pauseOn(r, today)
    return !(pause && !pause.to) && r.area === area && r.theme === name
  })
}

/**
 * テーマを消す。未完了のタスクか止めていない繰り返しが残っていたら消さずに null。消したら元に戻すための並びの位置を返す。
 * 終わったタスクと止めた繰り返しのテーマ名は文字のまま残す
 */
export async function deleteTheme(engine: SyncEngine, area: Area, name: string, now = new Date()): Promise<number | null> {
  if (openTasksOfTheme(engine, area, name).length || activeRepeatsOfTheme(engine, area, name, now).length) return null
  const themes = themesOf(engine)
  const i = themes[area].indexOf(name)
  if (i < 0) return null
  await engine.edit([{ key: 'themes', kind: 'themes', text: serializeThemes({ ...themes, [area]: themes[area].filter((x) => x !== name) }) }])
  return i
}

/** 消したテーマを元の位置に戻す(その間に同じ名前ができていれば何もしない) */
export async function restoreTheme(engine: SyncEngine, area: Area, name: string, index: number) {
  const themes = themesOf(engine)
  if (themes[area].includes(name)) return
  const list = [...themes[area]]
  list.splice(Math.min(index, list.length), 0, name)
  await engine.edit([{ key: 'themes', kind: 'themes', text: serializeThemes({ ...themes, [area]: list }) }])
}

function getTask(engine: SyncEngine, id: string): Task {
  const d = engine.getDoc(`task:${id}`)
  if (!d?.text) throw new Error(`タスクがありません: ${id}`)
  return parseTask(d.text)
}

/** 完了・やめた。残りの子もまとめて同じにする */
export async function closeTask(engine: SyncEngine, id: string, status: 'done' | 'dropped', now = new Date()) {
  const at = formatDateTime(now)
  const parent = getTask(engine, id)
  if (parent.status !== 'todo') return
  const kids = tasksOf(engine).filter((t) => t.parent === id && t.status === 'todo')
  await engine.edit([parent, ...kids].map((t) => taskChange({ ...t, status, closed: at, updated: at }, now)))
}

/** 直す前のタスクのファイル。元に戻すときに、この中身をそのまま書き直す(restoreTask) */
export type TaskFile = { id: string; text: string }

const filesOf = (engine: SyncEngine, ids: string[]): TaskFile[] => ids.map((id) => ({ id, text: engine.getDoc(`task:${id}`)!.text! }))

/** 閉じたタスクと、それと同時に閉じた子 */
export function closedTogether(engine: SyncEngine, parent: Task): Task[] {
  return [parent, ...tasksOf(engine).filter((t) => t.parent === parent.id && t.status !== 'todo' && t.closed === parent.closed)]
}

/** 取り消して tasks/ へ戻す。親と同時に閉じた子だけ戻す(子の時期は親にそろえる)。戻す前の中身を返す */
export async function reopenTask(engine: SyncEngine, id: string, now = new Date()): Promise<TaskFile[]> {
  const at = formatDateTime(now)
  const parent = getTask(engine, id)
  if (parent.status === 'todo') return []
  const all = closedTogether(engine, parent)
  const before = filesOf(engine, all.map((t) => t.id))
  await engine.edit(
    all.map((t) => {
      const reopened: Task = { ...t, status: 'todo', updated: at }
      if (t !== parent && !parent.parent) reopened.priority = parent.priority
      delete reopened.closed
      return taskChange(reopened, now)
    }),
  )
  return before
}

/**
 * 終えたものの done と dropped を入れ替える。終えた日時は変えない(前に終えたものが今日へ移らないように)。
 * 親と同時に閉じた子もいっしょに入れ替える。入れ替える前の中身を返す
 */
export async function switchClosed(engine: SyncEngine, id: string, status: 'done' | 'dropped', now = new Date()): Promise<TaskFile[]> {
  const all = closedTogether(engine, getTask(engine, id))
  const before = filesOf(engine, all.map((t) => t.id))
  await engine.edit(all.map((t) => taskChange({ ...t, status, updated: formatDateTime(now) }, now)))
  return before
}

/** 左スライド・カーソルのボタンから、やる日だけを決める(undefined で外す)。進める日だった日は進める日から外れる。返すものは saveTask と同じ */
export function setTaskDo(engine: SyncEngine, id: string, date: DateStr | undefined, now = new Date()) {
  return saveTask(engine, { ...getTask(engine, id), do: date }, now)
}

/** 進める日だけを決める(選んだ日の全部)。返すものは saveTask と同じ */
export function setTaskProgress(engine: SyncEngine, id: string, dates: DateStr[], now = new Date()) {
  return saveTask(engine, { ...getTask(engine, id), progress: sortDates(dates) }, now)
}

/**
 * その日の分を進めた・戻した。progressed に足す・外すだけで、progress(選んだ日)と本体の状態は変えない。
 * 書いたら true
 */
export async function setProgressed(engine: SyncEngine, id: string, date: DateStr, on: boolean, now = new Date()): Promise<boolean> {
  const t = getTask(engine, id)
  const had = t.progressed ?? []
  if (had.includes(date) === on) return false
  const next: Task = { ...t, progressed: on ? sortDates([...had, date]) : had.filter((d) => d !== date), updated: formatDateTime(now) }
  await engine.edit([taskChange(next, now)])
  return true
}

/** 状態を変える(親と同時に閉じた子もいっしょに動く) */
export async function setTaskStatus(engine: SyncEngine, id: string, status: Status, now = new Date()) {
  const t = getTask(engine, id)
  if (t.status === status) return
  if (status === 'todo') await reopenTask(engine, id, now)
  else if (t.status === 'todo') await closeTask(engine, id, status, now)
  else await switchClosed(engine, id, status, now)
}

/** 直したものを元に戻す: その save で変えた項目だけを前の値にする(帯が出ている間に変わったほかの項目は残す) */
export type UndoSave = (now?: Date) => Promise<void>

/** a と b で値が違う項目 */
function changedKeys<T extends object, K extends keyof T>(keys: readonly K[], a: T, b: T): K[] {
  return keys.filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null))
}

/** current のうち、keys だけを before の値にしたもの */
function putBack<T extends object, K extends keyof T>(current: T, before: T, keys: readonly K[]): T {
  const next = { ...current }
  for (const k of keys) {
    if (before[k] === undefined) delete next[k]
    else next[k] = before[k]
  }
  return next
}

/**
 * タスクをまとめて書き(engine.edit は1回)、元に戻す関数を返す。戻すときは今の中身を読み直し、変えた項目だけを前の値にして、
 * これも1回で書く。もう消えているタスクは飛ばす。過ぎた進める日は、書くときに外れるだけなので比べない
 */
async function writeTasks(engine: SyncEngine, pairs: { before: Task; after: Task }[], now: Date): Promise<UndoSave> {
  const today = logicalDate(now)
  const edits = pairs.map(({ before, after }) => ({ before, keys: changedKeys(EDITABLE, tidyProgress(before, today), tidyProgress(after, today)) }))
  await engine.edit(pairs.map((p) => taskChange(p.after, now)))
  return async (at = new Date()) => {
    const changes = edits.flatMap(({ before, keys }) => {
      const text = engine.getDoc(`task:${before.id}`)?.text
      if (!text) return []
      const current = parseTask(text)
      let next = putBack(current, before, keys)
      // その間に別の端末でエリアや締切が変わっていたら、合わなくなった種類・時刻は戻さない
      if (next.area !== before.area) next = withoutStrayKind(next)
      if (!next.due) delete next.due_time
      return changedKeys(EDITABLE, current, next).length ? [taskChange({ ...next, updated: formatDateTime(at) }, at)] : []
    })
    if (changes.length) await engine.edit(changes)
  }
}

/**
 * 詳細シートで直したものを残す。直した項目が無ければ何も書かず(updated も変えない)、null を返す。
 * 親の時期を変えたら、残りの子も同じ時期に変える。親のエリア・テーマを変えたら、子も全部(閉じた子も)同じにする。
 * 書いたら、一緒に変わった子も含めて元に戻す関数を返す
 */
export async function saveTask(engine: SyncEngine, edited: Task, now = new Date()): Promise<UndoSave | null> {
  const before = getTask(engine, edited.id)
  // エリアが university・study でなければ kind は消す(今あるファイルの合わない kind も、save したときに消す)
  const next = withoutStrayKind(edited)
  // 過ぎた進める日を外しただけの違いは、直したことにしない
  const today = logicalDate(now)
  const [was, will] = [tidyProgress(before, today), tidyProgress(next, today)]
  const changed = EDITABLE.some((k) => String(was[k] ?? '') !== String(will[k] ?? ''))
  if (!changed) return null
  const at = formatDateTime(now)
  const saved: Task = { ...before, ...pickEditable(next), updated: at }
  for (const k of EDITABLE) if (next[k] === undefined) delete saved[k]
  if (!saved.title.trim()) saved.title = before.title
  // 子のエリア・テーマは親のもの(子の詳細では変えられない)
  if (saved.parent) {
    const p = engine.getDoc(`task:${saved.parent}`)
    if (p?.text) Object.assign(saved, withParentPlace(saved, parseTask(p.text)))
    if (!kindAllowed(saved.area)) delete saved.kind
  }
  const pairs = [{ before, after: saved }]
  if (!saved.parent) {
    for (const kid of tasksOf(engine)) {
      if (kid.parent !== saved.id) continue
      let next = withParentPlace(kid, saved)
      if (kid.status === 'todo' && saved.priority !== before.priority && kid.priority !== saved.priority) next = { ...next, priority: saved.priority }
      if (next === kid) continue
      pairs.push({ before: kid, after: { ...next, updated: at } })
    }
  }
  return writeTasks(engine, pairs, now)
}

/**
 * 何件かの、やる日と進める日を一度に決める。全部を1回の engine.edit で書く(途中で切れて一部だけが変わらないように)。
 * 今の中身から daysOf で決め、変わらないもの・もう終わった・消えたものには書かない。1件も変わらなければ null。
 * 書いたら、本当に変わった件数と、全部を1回で元に戻す関数を返す
 */
export async function saveDays(
  engine: SyncEngine,
  ids: readonly string[],
  daysOf: (t: Task) => Pick<Task, 'do' | 'progress'>,
  now = new Date(),
): Promise<{ count: number; undo: UndoSave } | null> {
  const today = logicalDate(now)
  const pairs = ids.flatMap((id) => {
    const text = engine.getDoc(`task:${id}`)?.text
    const before = text ? parseTask(text) : undefined
    if (before?.status !== 'todo') return []
    const after = putBack(before, { ...before, ...daysOf(before) }, ['do', 'progress'])
    if (!changedKeys(['do', 'progress'], tidyProgress(before, today), tidyProgress(after, today)).length) return []
    return [{ before, after: withoutStrayKind({ ...after, updated: formatDateTime(now) }) }]
  })
  return pairs.length ? { count: pairs.length, undo: await writeTasks(engine, pairs, now) } : null
}

/**
 * タスクを消す: ドライブのゴミ箱へ送る。親なら、読んでいる子も全部(done・dropped も)まとめて消す。
 * task-order.yaml に残る id はそのまま(次に並べ替えたときに外れる)。元に戻すための中身を返す
 */
export async function deleteTask(engine: SyncEngine, id: string): Promise<TaskFile[]> {
  getTask(engine, id)
  const ids = [id, ...tasksOf(engine).filter((t) => t.parent === id).map((t) => t.id)]
  const files = filesOf(engine, ids)
  await engine.edit(files.map((f): Change => ({ key: `task:${f.id}`, kind: 'task', text: null })))
  return files
}

/** タスク(と子)を、消す前・状態を変える前の中身にまとめて戻す。置き場所(tasks/ か done/YYYY-MM/)は中身から決まる */
export async function restoreTask(engine: SyncEngine, files: TaskFile[]) {
  await engine.edit(files.map((f): Change => ({ key: `task:${f.id}`, kind: 'task', text: f.text })))
}

const samePlace = (a: Task, b: Task) => (a.area ?? '') === (b.area ?? '') && (a.theme ?? '') === (b.theme ?? '')

/**
 * 子のエリア・テーマを親と同じにしたもの(同じならそのまま返す)。書き換えるついでに、
 * エリアが university・study でなくなる子の kind も消す(この端末の save でも、別の端末の直しに合わせるときでも)
 */
function withParentPlace(kid: Task, parent: Task): Task {
  if (samePlace(kid, parent)) return kid
  const next: Task = withoutStrayKind({ ...kid, area: parent.area, theme: parent.theme })
  if (next.area === undefined) delete next.area
  if (next.theme === undefined) delete next.theme
  return next
}

/**
 * 親とエリア・テーマが違う子を、親に合わせて直す(前に作った子や、別の端末で親を直したときのため)。直したら true。
 * 先月より前に終えた子は、終えたタスクの一覧で開いて見ただけで書き換えないよう、ここでは直さない(親を直したときは saveTask が直す)
 */
export async function alignKids(engine: SyncEngine, now = new Date()): Promise<boolean> {
  const all = tasksOf(engine)
  const byId = new Map(all.map((t) => [t.id, t]))
  const at = formatDateTime(now)
  const months = doneMonthsToLoad(now)
  const changes = all.flatMap((kid) => {
    if (kid.closed && !months.includes(doneMonthForClosed(kid.closed))) return []
    const p = kid.parent ? byId.get(kid.parent) : undefined
    if (!p || samePlace(kid, p)) return []
    return [taskChange({ ...withParentPlace(kid, p), updated: at }, now)]
  })
  if (!changes.length) return false
  await engine.edit(changes)
  return true
}

const EDITABLE = ['title', 'priority', 'do', 'progress', 'due', 'due_time', 'area', 'theme', 'kind', 'body'] as const

function pickEditable(t: Task): Partial<Task> {
  const out: Partial<Task> = {}
  for (const k of EDITABLE) if (t[k] !== undefined) (out as Record<string, unknown>)[k] = t[k]
  return out
}

/**
 * 子タスクを足す(親の詳細シートからだけ)。親のエリア・テーマ・時期を引き継ぐ。やる日・締切・種類は空で作る。
 * 深さは1段だけなので、子に子は付けない
 */
export async function addSubtask(
  engine: SyncEngine,
  parent: Pick<Task, 'id' | 'priority' | 'area' | 'theme' | 'parent'>,
  title: string,
  now = new Date(),
  id = makeId(now),
  /** 子タスクのシートで一緒に決めたもの(やる日・進める日・締切・時刻・種類)。↑ ですぐ作るときは空 */
  fields: Pick<Task, 'do' | 'progress' | 'due' | 'due_time' | 'kind'> = {},
) {
  if (parent.parent) throw new Error('子タスクには子を付けられません')
  const t = title.trim()
  if (!t) return null
  const at = formatDateTime(now)
  const task: Task = {
    id,
    title: t,
    status: 'todo',
    priority: parent.priority,
    area: parent.area,
    theme: parent.theme,
    do: fields.do,
    progress: fields.progress,
    due: fields.due,
    due_time: fields.due ? fields.due_time : undefined,
    // kind はエリアが university・study のときだけ
    kind: kindAllowed(parent.area) ? fields.kind : undefined,
    parent: parent.id,
    created: at,
    updated: at,
    body: '',
  }
  for (const k of Object.keys(task) as (keyof Task)[]) if (task[k] === undefined) delete task[k]
  await engine.edit([taskChange(task, now)])
  return task
}

export async function addMemo(engine: SyncEngine, body: string, now = new Date()) {
  const at = formatDateTime(now)
  const memo: Memo = { id: makeId(now), created: at, updated: at, body }
  await engine.edit([{ key: `memo:${memo.id}`, kind: 'memo', text: serializeMemo(memo) }])
  return memo
}

/** 開いて直したメモを残す。本文が同じなら書かない(updated も変えない)。書いたら true */
export async function saveMemo(engine: SyncEngine, id: string, body: string, now = new Date()): Promise<boolean> {
  const text = engine.getDoc(`memo:${id}`)?.text
  if (!text) return false
  const memo = parseMemo(text)
  if (memo.body === body) return false
  const next: Memo = { ...memo, body, updated: formatDateTime(now) }
  await engine.edit([{ key: `memo:${id}`, kind: 'memo', text: serializeMemo(next) }])
  return true
}

/** 消す: ドライブのゴミ箱へ送る。元に戻すための中身を返す */
export async function deleteMemo(engine: SyncEngine, id: string): Promise<string> {
  const key = `memo:${id}`
  const text = engine.getDoc(key)?.text
  if (!text) throw new Error(`メモがありません: ${id}`)
  await engine.edit([{ key, kind: 'memo', text: null }])
  return text
}

/** 消したメモを元に戻す */
export async function restoreMemo(engine: SyncEngine, id: string, text: string) {
  await engine.edit([{ key: `memo:${id}`, kind: 'memo', text }])
}

const repeatDoneKey = (repeatId: string, date: DateStr) => `repeatDone:${repeatDoneFileName(repeatId, date).slice(0, -3)}`

const repeatPartialKey = (repeatId: string, date: DateStr) => `repeatPartial:${repeatDoneFileName(repeatId, date).slice(0, -3)}`

/** その日だけ型の繰り返しを、その日に完了にする(完了したときだけファイルを作る)。子の途中まで(partial/)には触らない */
export async function checkRepeat(engine: SyncEngine, repeat: Pick<Repeat, 'id' | 'title'>, date: DateStr) {
  const key = repeatDoneKey(repeat.id, date)
  if (engine.getDoc(key)?.text) return
  const done: RepeatDone = { repeat: repeat.id, title: repeat.title, date, body: '' }
  await engine.edit([{ key, kind: 'repeatDone', text: serializeRepeatDone(done) }])
}

/** 完了を取り消す: その日の完了ファイルをゴミ箱へ送る */
export async function uncheckRepeat(engine: SyncEngine, repeatId: string, date: DateStr) {
  const key = repeatDoneKey(repeatId, date)
  if (!engine.getDoc(key)?.text) return
  await engine.edit([{ key, kind: 'repeatDone', text: null }])
}

/**
 * 繰り返しの子を、その日に終えた・外した。子だけの分は partial/ に書き、親は完了にしない(全部終えても)。
 * 親が完了の日に外したら、親の完了を取り消し、外した子のほかを全部終えた形にする(書くのは1回)
 */
export async function toggleKid(engine: SyncEngine, repeatId: string, kidId: string, date: DateStr) {
  const repeat = getRepeat(engine, repeatId)
  const kids = repeat.kids ?? []
  const kid = kids.find((k) => k.id === kidId)
  if (!kid) return
  const [doneKey, key] = [repeatDoneKey(repeatId, date), repeatPartialKey(repeatId, date)]
  const text = engine.getDoc(key)?.text
  const partial: RepeatPartial = text ? parseRepeatPartial(text) : { repeat: repeatId, title: repeat.title, date, kids: [], body: '' }
  const rest = partial.kids.filter((k) => k.id !== kidId)
  const parentDone = !!engine.getDoc(doneKey)?.text
  // もう繰り返しから外した子の分は残すが、今ある子が1つも残らなければファイルごと消す
  const gone = rest.filter((k) => !kids.some((x) => x.id === k.id))
  const next = parentDone ? [...gone, ...kids.filter((k) => k.id !== kidId)] : rest.length === partial.kids.length ? [...rest, kid] : rest
  const left = next.some((k) => kids.some((x) => x.id === k.id))
  await engine.edit([
    ...(parentDone ? [{ key: doneKey, kind: 'repeatDone' as const, text: null }] : []),
    ...(left || text ? [{ key, kind: 'repeatPartial' as const, text: left ? serializeRepeatPartial({ ...partial, title: repeat.title, kids: next }) : null }] : []),
  ])
}

/** 子の並びを書き換える。shown は画面で動かしたまとまり(未完了どうし・完了どうし)の新しい順で、ほかの子の場所は変えない。変わらなければ書かない */
export async function saveKidOrder(engine: SyncEngine, repeatId: string, shown: string[], now = new Date()): Promise<boolean> {
  const repeat = getRepeat(engine, repeatId)
  const kids = repeat.kids ?? []
  const queue = shown.flatMap((id) => kids.filter((k) => k.id === id))
  const next = kids.map((k) => (shown.includes(k.id) ? queue.shift()! : k))
  if (next.every((k, i) => k.id === kids[i].id)) return false
  await engine.edit([repeatChange({ ...repeat, kids: next, updated: formatDateTime(now) })])
  return true
}

/** 足す子の id。同じ繰り返しの中で重ならない4文字の16進数 */
export function newKidId(kids: readonly Kid[], make = () => makeId(new Date()).slice(-4)): string {
  for (;;) {
    const id = make()
    if (!kids.some((k) => k.id === id)) return id
  }
}

// ---- 繰り返しの詳細 ----

const repeatChange = (r: Repeat): Change => ({ key: `repeat:${r.id}`, kind: 'repeat', text: serializeRepeat(r) })

function getRepeat(engine: SyncEngine, id: string): Repeat {
  const d = engine.getDoc(`repeat:${id}`)
  if (!d?.text) throw new Error(`繰り返しがありません: ${id}`)
  return parseRepeat(d.text)
}

const REPEAT_EDITABLE = ['title', 'section', 'days', 'target_min', 'goal', 'tier', 'kids', 'area', 'theme', 'body'] as const

/** 詳細シートで直した繰り返しを残す。休止(pauses)はここでは変えず、ファイルの今の値を残す。何も変えていなければ書かず(updated も変えない)、null。書いたら元に戻す関数を返す */
export async function saveRepeat(engine: SyncEngine, next: Repeat, now = new Date()): Promise<UndoSave | null> {
  const before = getRepeat(engine, next.id)
  const keys = changedKeys(REPEAT_EDITABLE, before, next)
  if (!keys.length) return null
  await engine.edit([repeatChange({ ...putBack(before, next, keys), updated: formatDateTime(now) })])
  return async (at = new Date()) => {
    // もう消えていたら何もしない
    const text = engine.getDoc(`repeat:${next.id}`)?.text
    if (!text) return
    const current = parseRepeat(text)
    const back = putBack(current, before, keys)
    if (changedKeys(REPEAT_EDITABLE, current, back).length) await engine.edit([repeatChange({ ...back, updated: formatDateTime(at) })])
  }
}

/** 休止の書き込みを元に戻す: pauses だけを押す前に戻す(同時に保存したほかの直しはそのまま) */
export type UndoPause = (now?: Date) => Promise<void>

/** pauses だけを書き換える。変わらなければ書かずに null */
async function writePauses(engine: SyncEngine, id: string, change: (r: Repeat) => Pause[] | undefined, now: Date): Promise<UndoPause | null> {
  const write = async (r: Repeat, pauses: Pause[] | undefined, at: Date) => {
    const next: Repeat = { ...r, pauses, updated: formatDateTime(at) }
    if (!pauses) delete next.pauses
    await engine.edit([repeatChange(next)])
  }
  const r = getRepeat(engine, id)
  const before = r.pauses
  const after = change(r)
  if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return null
  await write(r, after, now)
  return (at = new Date()) => write(getRepeat(engine, id), before, at)
}

/** 今日から休む(4種類とも)。to は再開の日で、無ければ決めずに休む。もう休んでいれば何もしない */
export function pauseRepeat(engine: SyncEngine, id: string, to?: DateStr, now = new Date()) {
  return writePauses(engine, id, (r) => startPause(r, logicalDate(now), to), now)
}

/** 休んでいる間に、再開の日を変える(undefined で外す)。休んでいなければ何もしない */
export function setResumeDay(engine: SyncEngine, id: string, to?: DateStr, now = new Date()) {
  return writePauses(engine, id, (r) => movePauseEnd(r, logicalDate(now), to), now)
}

/** 今日からまた出す。to に今日を入れ、休み始めた日ならその期間ごと消す */
export function resumeRepeat(engine: SyncEngine, id: string, now = new Date()) {
  return writePauses(engine, id, (r) => endPause(r, logicalDate(now)), now)
}

/**
 * 繰り返しを消す: repeats/ のファイルはドライブのゴミ箱へ。done/ の完了の記録は残す。
 * 元に戻すときのため、消す前の中身を返す
 */
export async function deleteRepeat(engine: SyncEngine, id: string): Promise<string> {
  const d = engine.getDoc(`repeat:${id}`)
  if (!d?.text) throw new Error(`繰り返しがありません: ${id}`)
  const text = d.text
  await engine.edit([{ key: d.key, kind: 'repeat', text: null }])
  return text
}

/** 消した繰り返しを元に戻す(消す前の中身をそのまま書き直す) */
export async function restoreRepeat(engine: SyncEngine, id: string, text: string) {
  await engine.edit([{ key: `repeat:${id}`, kind: 'repeat', text }])
}

// ---- 趣味の時間 ----

/** 足した1回。取り消すときはこれで探す */
export type HobbyLog = { at: string; min: number }

/** 1回に足せる分の上限(1日分) */
export const MAX_HOBBY_MIN = 24 * 60

/**
 * 趣味の時間を足す。同じ日の分は「繰り返しのid_日付.md」の log に at と min で追記する(無ければ作る)。
 * 足した1回を返す
 */
export async function addHobbyTime(
  engine: SyncEngine,
  repeat: Pick<Repeat, 'id' | 'title'>,
  date: DateStr,
  min: number,
  now = new Date(),
): Promise<HobbyLog> {
  if (!Number.isInteger(min) || min <= 0 || min > MAX_HOBBY_MIN) throw new Error(`足せない分です: ${min}`)
  const key = repeatDoneKey(repeat.id, date)
  const text = engine.getDoc(key)?.text
  const entry: HobbyLog = { at: formatDateTime(now), min }
  const done: RepeatDone = text ? parseRepeatDone(text) : { repeat: repeat.id, title: repeat.title, date, body: '' }
  // その時の名前を残す
  const next: RepeatDone = { ...done, title: repeat.title, log: [...(done.log ?? []), entry] }
  await engine.edit([{ key, kind: 'repeatDone', text: serializeRepeatDone(next) }])
  return entry
}

/** 足した1回だけ消す。log が空になったらファイルを消す(ゴミ箱へ) */
export async function removeHobbyTime(engine: SyncEngine, repeatId: string, date: DateStr, entry: HobbyLog) {
  const key = repeatDoneKey(repeatId, date)
  const text = engine.getDoc(key)?.text
  if (!text) return
  const done = parseRepeatDone(text)
  const log = [...(done.log ?? [])]
  const i = log.findIndex((l) => l.at === entry.at && l.min === entry.min)
  if (i < 0) return
  log.splice(i, 1)
  await engine.edit([{ key, kind: 'repeatDone', text: log.length ? serializeRepeatDone({ ...done, log }) : null }])
}

/** その日に足した回(足した順) */
export function hobbyLogsOn(engine: SyncEngine, repeatId: string, date: DateStr): HobbyLog[] {
  const text = engine.getDoc(repeatDoneKey(repeatId, date))?.text
  return text ? (parseRepeatDone(text).log ?? []) : []
}
