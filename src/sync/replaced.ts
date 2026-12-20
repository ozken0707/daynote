// こちらで直した focus.md・themes.yaml・repeat-order.yaml・task-order.yaml が、もう1台の後からの直しに負けて置き換わったときの帯の文(元に戻すは付けない)
import { compareRepeats, parseRepeatOrder } from '../model/repeatOrder'
import { parseTaskOrder, taskRank } from '../model/taskOrder'
import type { Repeat, Task } from '../model/types'

export const REPLACED_TEXT = {
  focus: 'focus を別の端末の内容に合わせました',
  themes: 'テーマを別の端末の内容に合わせました',
  repeatOrder: '並び順を別の端末の内容に合わせました',
  taskOrder: '並び順を別の端末の内容に合わせました',
} as const

/** 画面に出ている繰り返しの行。group は同じ見出しの中のまとまり(今日画面の未完了・完了など) */
export type ShownRepeat = { id: string; group?: string }

/**
 * 並び順が置き換わったとき、今見ている画面の並びが実際に変わるか。
 * 画面に出ている繰り返しを、見出し・まとまりごとに前の並びと新しい並びで並べてくらべる
 */
export function shownOrderChanged(shown: ShownRepeat[], repeats: Repeat[], beforeText: string, afterText: string): boolean {
  let before, after
  try {
    before = compareRepeats(parseRepeatOrder(beforeText))
    after = compareRepeats(parseRepeatOrder(afterText))
  } catch {
    return true
  }
  const byId = new Map(repeats.map((r) => [r.id, r]))
  const parts = new Map<string, Repeat[]>()
  for (const s of shown) {
    const r = byId.get(s.id)
    if (!r) continue
    const k = `${r.section}:${s.group ?? ''}`
    parts.set(k, [...(parts.get(k) ?? []), r])
  }
  for (const list of parts.values()) {
    const a = [...list].sort(before).map((r) => r.id)
    const b = [...list].sort(after).map((r) => r.id)
    if (a.join('\n') !== b.join('\n')) return true
  }
  return false
}

/**
 * タスクの並び順が置き換わったとき、今見ている画面の並びが実際に変わるか。
 * shown は画面の並べ替えられる範囲ごとの行(id)。範囲の中は締切とやる日が同じなので、並びの位置だけでくらべる
 */
export function shownTaskOrderChanged(shown: string[][], tasks: Pick<Task, 'id' | 'created'>[], beforeText: string, afterText: string): boolean {
  let before, after
  try {
    before = taskRank(parseTaskOrder(beforeText))
    after = taskRank(parseTaskOrder(afterText))
  } catch {
    return true
  }
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const sortBy = (rank: (t: Pick<Task, 'id' | 'created'>) => string, list: Pick<Task, 'id' | 'created'>[]) =>
    [...list].sort((a, b) => rank(a).localeCompare(rank(b))).map((t) => t.id).join('\n')
  return shown.some((ids) => {
    const list = ids.map((id) => byId.get(id)).filter((t) => !!t)
    return sortBy(before, list) !== sortBy(after, list)
  })
}
