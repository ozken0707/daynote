// 詳細・編集シートの決まり(仕様書「詳細・編集シート」「タスクの項目」)。画面から切り離して試せるようにする。
import { emptyForm, type TaskForm } from '../add/form'
import type { Task } from '../model/types'

/** 開いたときの中身。追加シートと同じ形を使い、同じ部品で直す */
export function formFromTask(t: Task): TaskForm {
  return {
    ...emptyForm(t.do),
    title: t.title,
    due: t.due,
    due_time: t.due ? t.due_time : undefined,
    priority: t.priority,
    area: t.area,
    theme: t.theme,
    kind: t.kind,
    body: t.body,
  }
}

/** 直した項目だけを入れたタスク。名前が空なら前の名前に戻す。日時(updated)はここでは変えない */
export function applyForm(t: Task, f: TaskForm): Task {
  const next: Task = {
    ...t,
    title: f.title.trim() || t.title,
    priority: f.priority,
    do: f.do,
    due: f.due,
    due_time: f.due ? f.due_time || undefined : undefined,
    area: f.area,
    theme: f.theme || undefined,
    kind: f.kind,
    // 空白だけのメモは空にする。そうでなければ打ったまま
    body: f.body.trim() ? f.body : '',
  }
  for (const k of Object.keys(next) as (keyof Task)[]) if (next[k] === undefined) delete next[k]
  return next
}

/**
 * 親の詳細に出す子。作った順(created、同じ秒なら id)。閉じた子もその場所に線を引いて出す。
 * id は分までと乱数なので、id だけでは同じ分に作った子の順がわからない
 */
export function childrenOf(tasks: Task[], parentId: string): Task[] {
  return tasks
    .filter((t) => t.parent === parentId)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
}
