// 行から日を選ぶ流れ: シートを開く → 決める → シートが下りてから書く → 日付だけ先に変え、約0.9秒あとに並び直す。
// 待つ間は前の日(do・progress)で並べ、右の日付と四角の意味だけ新しくする(並べ方は sections.ts・build.ts の withPicked)。
import { useCallback, useRef, useState } from 'react'
import type { DateStr, Task } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { setTaskDo, setTaskProgress, tasksOf } from '../sync/ops'
import { PICK_SETTLE_MS, SHEET_CLOSE_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'

export type DayKind = 'do' | 'progress'
export type DayPick = { id: string; kind: 'do'; date?: DateStr } | { id: string; kind: 'progress'; dates: DateStr[] }
/** 並びを止めているタスクの、決める前の日 */
export type Held = ReadonlyMap<string, Pick<Task, 'do' | 'progress'>>

export function useDayPick(engine: SyncEngine) {
  const [open, setOpen] = useState<{ id: string; kind: DayKind } | null>(null)
  const [held, setHeld] = useState<Held>(new Map())
  const heldRef = useRef<Held>(held)
  const timers = useRef(new Map<string, number>())

  const put = (next: Held) => {
    heldRef.current = next
    setHeld(next)
  }
  const settle = (id: string, onSettle?: (next: Held) => void) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    if (!heldRef.current.has(id)) return
    const next = new Map(heldRef.current)
    next.delete(id)
    onSettle?.(next)
    put(next)
  }

  const start = useCallback((id: string, kind: DayKind) => setOpen({ id, kind }), [])
  const close = useCallback(() => setOpen(null), [])

  const write = async (p: DayPick, onSettle?: (next: Held) => void) => {
    const before = tasksOf(engine).find((t) => t.id === p.id)
    // 開いている間に消えた・終わったものには書かない
    if (!before || before.status !== 'todo') return
    if (motionOK()) {
      clearTimeout(timers.current.get(p.id))
      // 待っている間にもう一度決めたら、最初の並びのまま待ち直す
      if (!heldRef.current.has(p.id)) put(new Map(heldRef.current).set(p.id, { do: before.do, progress: before.progress }))
    }
    let wrote = false
    try {
      wrote = await (p.kind === 'do' ? setTaskDo(engine, p.id, p.date) : setTaskProgress(engine, p.id, p.dates))
    } finally {
      timers.current.set(p.id, window.setTimeout(() => settle(p.id, onSettle), wrote ? PICK_SETTLE_MS : 0))
    }
    if (wrote) await engine.push()
  }
  /** onSettle: 並び直す直前。next は止めるのをやめたあとの held(外れる行を薄くし、移る行を落とすため) */
  const decide = (p: DayPick, onSettle?: (next: Held) => void) => {
    setOpen(null)
    window.setTimeout(() => write(p, onSettle).catch((e) => console.error(e)), motionOK() ? SHEET_CLOSE_MS : 0)
  }

  const task = open && tasksOf(engine).find((t) => t.id === open.id)
  return { held, start, close, decide, pick: open && task ? { task, kind: open.kind } : null }
}
