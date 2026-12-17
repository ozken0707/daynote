// 手元での操作。端末に残してから送る(送れなければ送れていない変更として持つ)。
import { formatDateTime, makeId } from '../model/dates'
import {
  emptyThemes,
  parseFocus,
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseTask,
  parseThemes,
  repeatDoneFileName,
  serializeMemo,
  serializeRepeatDone,
  serializeRepeat,
  serializeTask,
  serializeThemes,
} from '../model/files'
import type { Area, DateStr, FocusLine, Memo, Repeat, RepeatDone, Task, Themes } from '../model/types'
import { WEEKDAYS } from '../model/types'
import type { Change, SyncEngine } from './engine'

export function tasksOf(engine: SyncEngine): Task[] {
  return engine.liveDocs('task').map((d) => parseTask(d.text!))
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

export function focusOf(engine: SyncEngine): FocusLine[] {
  const d = engine.getDoc('focus')
  return d?.text ? parseFocus(d.text) : []
}

const taskChange = (t: Task): Change => ({ key: `task:${t.id}`, kind: 'task', text: serializeTask(t) })

/** 追加シートで選べる項目(id・状態・日時はここで付ける) */
export type NewTask = Pick<Task, 'title'> & Partial<Pick<Task, 'priority' | 'do' | 'due' | 'due_time' | 'area' | 'theme' | 'kind' | 'body'>>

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
    due: f.due,
    // 時刻は締切の日付があるときだけ
    due_time: f.due ? f.due_time || undefined : undefined,
    area: f.area,
    theme: f.theme || undefined,
    kind: f.kind,
    created: at,
    updated: at,
    body: f.body?.trim() ? f.body : '',
  }
  for (const k of Object.keys(task) as (keyof Task)[]) if (task[k] === undefined) delete task[k]
  await engine.edit([taskChange(task)])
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
  await engine.edit([parent, ...kids].map((t) => taskChange({ ...t, status, closed: at, updated: at })))
}

/** 取り消して tasks/ へ戻す。親と同時に閉じた子だけ戻す */
export async function reopenTask(engine: SyncEngine, id: string, now = new Date()) {
  const at = formatDateTime(now)
  const parent = getTask(engine, id)
  if (parent.status === 'todo') return
  const kids = tasksOf(engine).filter((t) => t.parent === id && t.status !== 'todo' && t.closed === parent.closed)
  await engine.edit(
    [parent, ...kids].map((t) => {
      const reopened: Task = { ...t, status: 'todo', updated: at }
      delete reopened.closed
      return taskChange(reopened)
    }),
  )
}

export async function addMemo(engine: SyncEngine, body: string, now = new Date()) {
  const at = formatDateTime(now)
  const memo: Memo = { id: makeId(now), created: at, updated: at, body }
  await engine.edit([{ key: `memo:${memo.id}`, kind: 'memo', text: serializeMemo(memo) }])
  return memo
}

/** 消す: ドライブのゴミ箱へ送る */
export async function deleteMemo(engine: SyncEngine, id: string) {
  await engine.edit([{ key: `memo:${id}`, kind: 'memo', text: null }])
}

const repeatDoneKey = (repeatId: string, date: DateStr) => `repeatDone:${repeatDoneFileName(repeatId, date).slice(0, -3)}`

/** その日だけ型の繰り返しを、その日に完了にする(完了したときだけファイルを作る) */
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
