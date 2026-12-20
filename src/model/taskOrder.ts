// タスクの並び(task-order.yaml、repeat-order.yaml と同じ所)。タスク全体で1つの id の並びを持つ。
// 締切・やる日で決まる順はそのままで、この並びが効くのは締切とやる日が同じもの同士だけ。
// 並びに無いタスク(新しく作ったものなど)は、並びの後ろに作った順で付く。2台でぶつかったら、ファイル全体で後から直したほうを残す。
import { ParseError, parseYaml, stringifyYaml } from './frontmatter'
import type { Task } from './types'

export type TaskOrder = string[]

export const TASK_ORDER_FILE = 'task-order.yaml'

export function parseTaskOrder(text: string): TaskOrder {
  const v = text.trim() === '' ? [] : parseYaml(text)
  if (v === null) return []
  if (!Array.isArray(v)) throw new ParseError(`${TASK_ORDER_FILE} が id の並びになっていません`)
  return v.map((x) => String(x))
}

export function serializeTaskOrder(o: TaskOrder): string {
  return o.length ? stringifyYaml(o) : ''
}

/**
 * 並びの中の位置を、文字でくらべられる形にする。並びにあるものが先(位置の順)、無いものは後ろに作った順。
 * 締切・やる日のあとに足して、同じもの同士の順を決める
 */
export function taskRank(order: TaskOrder | undefined) {
  const pos = new Map<string, number>()
  order?.forEach((id, i) => {
    if (!pos.has(id)) pos.set(id, i)
  })
  return (t: Pick<Task, 'id' | 'created'>) => {
    const i = pos.get(t.id)
    return i === undefined ? `1${t.created}${t.id}` : `0${String(i).padStart(8, '0')}`
  }
}

/**
 * 並べ替えたあとの並びを作る。shown は動かした範囲の新しい並び(id)。
 * 全部のタスクを今の順に並べ、範囲の行がいた場所だけを新しい順で埋める(ほかのタスクの位置は変わらない)。
 * もう無いタスクの id は落とす
 */
export function reorderTasks(order: TaskOrder, tasks: Pick<Task, 'id' | 'created'>[], shown: string[]): TaskOrder {
  const rank = taskRank(order)
  const all = [...tasks].sort((a, b) => rank(a).localeCompare(rank(b))).map((t) => t.id)
  const shownSet = new Set(shown)
  const queue = shown.filter((id) => all.includes(id))
  return all.map((id) => (shownSet.has(id) ? queue.shift()! : id))
}
