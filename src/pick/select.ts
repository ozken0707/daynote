// まとめて日を変えるときの、選んでいるもの(id の集まり)の決まり(仕様書「まとめて日を変える」の「選んでいる間」)。画面から切り離して試せるようにする。
// 選べるのは、画面に見えている未完了のタスクだけ。見えているかは DOM ではなく、画面を組み立てたデータから求める。
import type { Task } from '../model/types'
import type { TaskRow } from '../today/sections'

export type Selected = ReadonlySet<string>

/** 画面に見えている選べるもの。ids は出ている順で、2か所に出ていても1回だけ。kids は親の id → 見えている子の id */
export type Visible = { ids: string[]; kids: ReadonlyMap<string, string[]> }

/** その行を選べるか(完了した行・繰り返しは選べない) */
export const selectable = (r: TaskRow) => r.kind === 'task' && !!r.pickable && !r.done

/** 行の並びの中の選べるものの id(同じタスクは1回だけ) */
export const idsOf = (rows: readonly TaskRow[]): string[] => [...new Set(rows.filter(selectable).map((r) => r.id))]

export function visibleOf(rows: readonly TaskRow[], tasks: readonly Task[]): Visible {
  const ids = idsOf(rows)
  const parentOf = new Map(tasks.map((t) => [t.id, t.parent]))
  const kids = new Map<string, string[]>()
  for (const id of ids) {
    const parent = parentOf.get(id)
    if (parent) kids.set(parent, [...(kids.get(parent) ?? []), id])
  }
  return { ids, kids }
}

const withKids = (v: Visible, ids: readonly string[]) => ids.flatMap((id) => [id, ...(v.kids.get(id) ?? [])])

function change(sel: Selected, ids: readonly string[], on: boolean): Selected {
  const next = new Set(sel)
  for (const id of ids) {
    if (on) next.add(id)
    else next.delete(id)
  }
  return next
}

/** 1件を押す。親なら、見えている未完了の子も一緒に選ぶ・外す。子だけを押したら、親はそのまま */
export const pressOne = (sel: Selected, v: Visible, id: string): Selected => change(sel, withKids(v, [id]), !sel.has(id))

/** 見出しの行(ids。子も入っている)が全部選ばれているか。一部だけなら false(丸は空のまま) */
export const allSelected = (sel: Selected, ids: readonly string[]) => ids.length > 0 && ids.every((id) => sel.has(id))

/** 見出しの丸を押す: 空なら全部選び、全部選ばれていれば全部外す。親が入っていれば、よその見出しに見えている子も1件ずつ押したときと同じ */
export const pressAll = (sel: Selected, v: Visible, ids: readonly string[]): Selected => change(sel, withKids(v, ids), !allSelected(sel, ids))

/** 見えなくなったもの(たたんだ・終わった・消えた)を外す。変わらなければ同じものを返す */
export function keepVisible(sel: Selected, v: Visible): Selected {
  const seen = new Set(v.ids)
  const left = [...sel].filter((id) => seen.has(id))
  return left.length === sel.size ? sel : new Set(left)
}
