// 端末に持つ写しの1件(ドライブの1ファイルに当たる)と、置き場所の決まり。
import { doneMonthForClosed, monthOf } from '../model/dates'
import {
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseRepeatPartial,
  parseTask,
  parseThemes,
  repeatDoneFileName,
} from '../model/files'
import { parseFocus } from '../model/focus'
import { parseRepeatOrder, REPEAT_ORDER_FILE } from '../model/repeatOrder'
import { parseTaskOrder, TASK_ORDER_FILE } from '../model/taskOrder'

export type DocKind = 'task' | 'repeat' | 'repeatDone' | 'repeatPartial' | 'memo' | 'focus' | 'themes' | 'repeatOrder' | 'taskOrder'

/** 目次の1行: ドライブのどのファイルか */
export type RemoteRef = {
  fileId: string
  /** 例 tasks/20261217-1030-a3f9.md、done/2026-12/…、focus.md */
  path: string
  parentId: string
  modifiedTime: string
}

export type Doc = {
  /** 例 task:20261217-1030-a3f9、repeatDone:<repeat>_<date>、repeatPartial:<repeat>_<date>、focus */
  key: string
  kind: DocKind
  /** 手元の中身。null は消した(まだドライブのゴミ箱へ送っていない) */
  text: string | null
  /** 最後にドライブと合わせたときの中身 */
  base: string | null
  remote: RemoteRef | null
  /** 送れていない変更がある */
  dirty: boolean
  /** 手元で最後に直した時刻(ISO)。focus・themes の後先に使う */
  editedAt?: string
}

const DONE_FILE = /^(.+)_(\d{4}-\d{2}-\d{2})\.md$/

/** ドライブのパスから、どの写しに当たるかを決める。関係のないファイルは null */
export function keyFromPath(path: string): { key: string; kind: DocKind } | null {
  if (path === 'focus.md') return { key: 'focus', kind: 'focus' }
  if (path === 'themes.yaml') return { key: 'themes', kind: 'themes' }
  if (path === REPEAT_ORDER_FILE) return { key: 'repeatOrder', kind: 'repeatOrder' }
  if (path === TASK_ORDER_FILE) return { key: 'taskOrder', kind: 'taskOrder' }
  const parts = path.split('/')
  const name = parts[parts.length - 1]
  if (!name.endsWith('.md')) return null
  const id = name.slice(0, -3)
  if (parts.length === 2 && parts[0] === 'tasks') return { key: `task:${id}`, kind: 'task' }
  if (parts.length === 2 && parts[0] === 'repeats') return { key: `repeat:${id}`, kind: 'repeat' }
  if (parts.length === 2 && parts[0] === 'memos') return { key: `memo:${id}`, kind: 'memo' }
  if (parts.length === 3 && parts[0] === 'done' && /^\d{4}-\d{2}$/.test(parts[1])) {
    return DONE_FILE.test(name) ? { key: `repeatDone:${id}`, kind: 'repeatDone' } : { key: `task:${id}`, kind: 'task' }
  }
  if (parts.length === 3 && parts[0] === 'partial' && /^\d{4}-\d{2}$/.test(parts[1]) && DONE_FILE.test(name)) return { key: `repeatPartial:${id}`, kind: 'repeatPartial' }
  return null
}

/** 中身から、ドライブのどこに置くかを決める */
export function pathFor(kind: DocKind, text: string): string {
  switch (kind) {
    case 'task': {
      const t = parseTask(text)
      if (t.status === 'todo') return `tasks/${t.id}.md`
      if (!t.closed) throw new Error(`閉じた日時のない完了タスクです: ${t.id}`)
      return `done/${doneMonthForClosed(t.closed)}/${t.id}.md`
    }
    case 'repeat':
      return `repeats/${parseRepeat(text).id}.md`
    case 'repeatDone': {
      const d = parseRepeatDone(text)
      return `done/${monthOf(d.date)}/${repeatDoneFileName(d.repeat, d.date)}`
    }
    case 'repeatPartial': {
      const p = parseRepeatPartial(text)
      return `partial/${monthOf(p.date)}/${repeatDoneFileName(p.repeat, p.date)}`
    }
    case 'memo':
      return `memos/${parseMemo(text).id}.md`
    case 'focus':
      return 'focus.md'
    case 'themes':
      return 'themes.yaml'
    case 'repeatOrder':
      return REPEAT_ORDER_FILE
    case 'taskOrder':
      return TASK_ORDER_FILE
  }
}

/** 読めるかを確かめる(読めなければ ParseError) */
export function check(kind: DocKind, text: string): void {
  const parsers = {
    task: parseTask,
    repeat: parseRepeat,
    repeatDone: parseRepeatDone,
    repeatPartial: parseRepeatPartial,
    memo: parseMemo,
    focus: parseFocus,
    themes: parseThemes,
    repeatOrder: parseRepeatOrder,
    taskOrder: parseTaskOrder,
  }
  parsers[kind](text)
}

export function dirname(path: string) {
  const i = path.lastIndexOf('/')
  return i < 0 ? '' : path.slice(0, i)
}
export function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}
