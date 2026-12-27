// 行から日を選ぶ流れ: シートを開く → 決める → シートが下りてから書く → 日付だけ先に変え、約0.9秒あとに並び直す。
// 待つ間は前の日(do・progress)で並べ、右の日付と四角の意味だけ新しくする(並べ方は sections.ts・build.ts の withPicked)。
import { useCallback, useRef, useState } from 'react'
import type { Task } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { setTaskDo, setTaskProgress, tasksOf, type UndoSave } from '../sync/ops'
import { CHANGED, type Show } from '../ui/changed'
import { PICK_SETTLE_MS, SHEET_CLOSE_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import type { DayKind, DayPick } from './days'

/** 並びを止めているタスクの、決める前の日 */
export type Held = ReadonlyMap<string, Pick<Task, 'do' | 'progress'>>

export function useDayPick(engine: SyncEngine, show: Show) {
  const [open, setOpen] = useState<{ id: string; kind: DayKind } | null>(null)
  const [held, setHeld] = useState<Held>(new Map())
  const heldRef = useRef<Held>(held)
  /** 日を決めてから約0.9秒の間のタスクの、決める前の日。held と違い、並びを止めないとき(視差効果を減らす)も入れる */
  const [picked, setPicked] = useState<Held>(new Map())
  /** 開いているか(描き直す前に続けて届いた save も見分けるため、state とは別に持つ) */
  const live = useRef(false)
  const timers = useRef(new Map<string, number>())

  const put = (next: Held) => {
    heldRef.current = next
    setHeld(next)
  }
  const settle = (id: string, onSettle?: (next: Held) => void) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setPicked((m) => {
      const rest = new Map(m)
      rest.delete(id)
      return rest
    })
    if (!heldRef.current.has(id)) return
    const next = new Map(heldRef.current)
    next.delete(id)
    onSettle?.(next)
    put(next)
  }

  const start = useCallback((id: string, kind: DayKind) => {
    live.current = true
    setOpen({ id, kind })
  }, [])
  const close = useCallback(() => {
    live.current = false
    setOpen(null)
  }, [])

  const write = async (p: DayPick, onSettle?: (next: Held) => void) => {
    const before = tasksOf(engine).find((t) => t.id === p.id)
    // 開いている間に消えた・終わったものには書かない
    if (!before || before.status !== 'todo') return
    clearTimeout(timers.current.get(p.id))
    // 待っている間にもう一度決めたら、最初の並びのまま待ち直す
    const days = { do: before.do, progress: before.progress }
    setPicked((m) => (m.has(p.id) ? m : new Map(m).set(p.id, days)))
    if (motionOK() && !heldRef.current.has(p.id)) put(new Map(heldRef.current).set(p.id, days))
    let undo: UndoSave | null = null
    try {
      undo = await (p.kind === 'do' ? setTaskDo(engine, p.id, p.date) : setTaskProgress(engine, p.id, p.dates))
    } finally {
      timers.current.set(p.id, window.setTimeout(() => settle(p.id, onSettle), undo ? PICK_SETTLE_MS : 0))
    }
    if (!undo) return
    const back = undo
    show(CHANGED, () => cancel(p.id, back).catch((e) => console.error(e)))
    await engine.push()
  }
  /** 帯の undo: 書き戻してから、並べ替えの待ちもすぐにやめる(先にやめると、決めた日の並びが一瞬見える) */
  const cancel = async (id: string, undo: UndoSave) => {
    clearTimeout(timers.current.get(id))
    try {
      await undo()
    } finally {
      settle(id)
    }
    await engine.push()
  }
  /** onSettle: 並び直す直前。next は止めるのをやめたあとの held(外れる行を薄くし、移る行を落とすため) */
  const decide = (p: DayPick, onSettle?: (next: Held) => void) => {
    // 閉じている途中にもう一度 save を押しても、決め直さない
    if (!live.current) return
    close()
    window.setTimeout(() => write(p, onSettle).catch((e) => console.error(e)), motionOK() ? SHEET_CLOSE_MS : 0)
  }

  const task = open && tasksOf(engine).find((t) => t.id === open.id)
  return { held, picked, start, close, decide, pick: open && task ? { task, kind: open.kind } : null }
}
