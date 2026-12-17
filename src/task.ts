// 仮の画面用: 新しいタスクを1件作る。形と日付の決まりは src/model に任せる。
import { formatDateTime, makeId } from './model/dates'
import { serializeTask } from './model/files'

export function newTaskMarkdown(title: string, now = new Date()) {
  const id = makeId(now)
  const at = formatDateTime(now)
  const md = serializeTask({ id, title, status: 'todo', priority: 'soon', created: at, updated: at, body: '' })
  return { id, md }
}
