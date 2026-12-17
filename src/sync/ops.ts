// 手元での操作。端末に残してから送る(送れなければ送れていない変更として持つ)。
import { formatDateTime, makeId } from '../model/dates'
import {
  parseFocus,
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseTask,
  repeatDoneFileName,
  serializeMemo,
  serializeRepeatDone,
  serializeTask,
} from '../model/files'
import type { DateStr, FocusLine, Memo, Repeat, RepeatDone, Task } from '../model/types'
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

/** 追加したとき最初から soon */
export async function addTask(engine: SyncEngine, title: string, now = new Date()) {
  const at = formatDateTime(now)
  const task: Task = { id: makeId(now), title, status: 'todo', priority: 'soon', created: at, updated: at, body: '' }
  await engine.edit([taskChange(task)])
  return task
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
