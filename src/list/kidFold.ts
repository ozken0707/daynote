// 子タスクをたたむ(仕様書「子タスクをたたむ」)。たたんだかは親ごとに端末が覚え、今日・ほかの日・すべて・do today の写しで同じ。
// 出ている所が開いたまま一緒に変わるよう、見出しの useFold と違って、変わったことをみんなに知らせる。
import { useCallback, useState, useSyncExternalStore } from 'react'
import type { RowDue, TaskRow } from '../today/sections'

/** 端末に覚える名前。タスクと繰り返しで分ける */
export const kidFoldKey = (kind: 'task' | 'repeat', id: string) => `daynote.fold.${kind}.${id}`

/** 端末に残せないときも、開いている間は同じ形でいるための写し */
const memory = new Map<string, boolean>()
const listeners = new Set<() => void>()

export function isFolded(key: string): boolean {
  const known = memory.get(key)
  if (known !== undefined) return known
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function setFolded(key: string, closed: boolean) {
  memory.set(key, closed)
  try {
    // 開いているのが初めの形なので、開いたら消す(消したタスクの分がたまらない)
    if (closed) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // 残せなくても動きは同じ
  }
  for (const tell of listeners) tell()
}

const subscribe = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/**
 * 親1つの、たたんだか。forced: 絞り込みで子だけが当てはまる間は、覚えにかかわらず開いて始め、押しても端末に覚えない
 */
export function useKidFold(key: string, forced = false) {
  const stored = useSyncExternalStore(subscribe, () => isFolded(key), () => false)
  const [closedNow, setClosedNow] = useState(false)
  const [wasForced, setWasForced] = useState(forced)
  if (wasForced !== forced) {
    setWasForced(forced)
    setClosedNow(false)
  }
  const closed = forced ? closedNow : stored
  const toggle = useCallback(() => (forced ? setClosedNow((c) => !c) : setFolded(key, !isFolded(key))), [forced, key])
  return { closed, toggle }
}

/** たたんだ親の題名の右に出すもの */
export type FoldLabel = { count: string; due?: RowDue }

/**
 * 件数は、親の下に並んでいる子だけを数える。未完了があれば「あと3件」、全部終えていれば「済み 3件」。
 * 締切は、親より早い未完了の子のうち一番早い1つ(親に締切が無くても出す)
 */
export function foldLabel(parent: TaskRow, kids: readonly TaskRow[]): FoldLabel {
  const left = kids.filter((k) => !k.done)
  if (!left.length) return { count: `済み ${kids.length}件` }
  const due = left
    .flatMap((k) => k.due ?? [])
    .sort((a, b) => a.key.localeCompare(b.key))
    .find((d) => !parent.due || d.key < parent.due.key)
  return { count: `あと${left.length}件`, due }
}
