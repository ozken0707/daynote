// 手元での操作。端末に残してから送る(送れなければ送れていない変更として持つ)。
import { formatDateTime, makeId } from '../model/dates'
import { parseFocus, parseMemo, parseRepeat, parseRepeatDone, parseTask, serializeMemo, serializeTask } from '../model/files'
import type { FocusLine, Memo, Repeat, RepeatDone, Task } from '../model/types'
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
