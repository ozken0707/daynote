// 行から日を選ぶ流れ: シートを開く → 決める → シートが下りてから書く → 日付だけ先に変え、約0.9秒あとに並び直す。
// 待つ間は前の日(do・progress)で並べ、右の日付と四角の意味だけ新しくする(並べ方は sections.ts・build.ts の withPicked)。
// まとめて選んだとき(many)も同じ流れで、全部を1回で書き、全部を一緒に並び直す。
import { useCallback, useRef, useState } from 'react'
import type { Task } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { saveDays, setTaskDo, setTaskProgress, tasksOf, type UndoSave } from '../sync/ops'
import { CHANGED, type Show } from '../ui/changed'
import { PICK_SETTLE_MS, SHEET_CLOSE_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import type { DayKind, DayPick } from './days'
import { daysFor, type ManyPick } from './many'

/** 並びを止めているタスクの、決める前の日 */
export type Held = ReadonlyMap<string, Pick<Task, 'do' | 'progress'>>

/** 開いているシートの中身。まとめて選んだときは tasks */
export type OpenPick = { task: Task; kind: DayKind } | { tasks: Task[]; kind: DayKind }

export function useDayPick(engine: SyncEngine, show: Show) {
  const [open, setOpen] = useState<{ ids: string[]; many: boolean; kind: DayKind } | null>(null)
  const [held, setHeld] = useState<Held>(new Map())
  const heldRef = useRef<Held>(held)
  /** 日を決めてから約0.9秒の間のタスクの、決める前の日。held と違い、並びを止めないとき(視差効果を減らす)も入れる */
  const [picked, setPicked] = useState<Held>(new Map())
  /** 開いているか(描き直す前に続けて届いた save も見分けるため、state とは別に持つ) */
  const live = useRef(false)
  /** 並び直しを待っているタスクと、その待ち(まとめて決めたものは同じ待ち)。あとから決め直したら、前の待ちはそのタスクに効かない */
  const waits = useRef(new Map<string, symbol>())

  const put = (next: Held) => {
    heldRef.current = next
    setHeld(next)
  }
  const without = (m: Held, ids: readonly string[]) => new Map([...m].filter(([id]) => !ids.includes(id)))
  /** 並べ替えの待ちをやめる(何件でも一緒に) */
  const settle = (ids: readonly string[], onSettle?: (next: Held) => void) => {
    for (const id of ids) waits.current.delete(id)
    setPicked((m) => without(m, ids))
    if (!ids.some((id) => heldRef.current.has(id))) return
    const next = without(heldRef.current, ids)
    onSettle?.(next)
    put(next)
  }

  const start = useCallback((id: string, kind: DayKind) => {
    live.current = true
    setOpen({ ids: [id], many: false, kind })
  }, [])
  /** まとめて選んだもののシートを開く */
  const startMany = (ids: string[], kind: DayKind) => {
    live.current = true
    setOpen({ ids, many: true, kind })
  }
  const close = useCallback(() => {
    live.current = false
    setOpen(null)
  }, [])

  /** ids の並びを止めて save で書き、text の帯を出してから、約0.9秒あとに全部を一緒に並び直す。save が null なら何も変わっていない */
  const write = async (ids: string[], save: () => Promise<{ text: string; undo: UndoSave } | null>, onSettle?: (next: Held) => void) => {
    // 開いている間に消えた・終わったものには書かない
    const tasks = tasksOf(engine).filter((t) => ids.includes(t.id) && t.status === 'todo')
    if (!tasks.length) return
    const wait = Symbol()
    for (const t of tasks) waits.current.set(t.id, wait)
    // 待っている間にもう一度決めたら、最初の並びのまま待ち直す
    const days = tasks.map((t) => [t.id, { do: t.do, progress: t.progress }] as const)
    setPicked((m) => new Map([...days, ...m]))
    if (motionOK()) put(new Map([...days, ...heldRef.current]))
    let saved: { text: string; undo: UndoSave } | null = null
    try {
      saved = await save()
    } finally {
      window.setTimeout(
        () => {
          const rest = tasks.map((t) => t.id).filter((id) => waits.current.get(id) === wait)
          if (rest.length) settle(rest, onSettle)
        },
        saved ? PICK_SETTLE_MS : 0,
      )
    }
    if (!saved) return
    const { text, undo } = saved
    show(text, () => cancel(tasks.map((t) => t.id), undo).catch((e) => console.error(e)))
    await engine.push()
  }
  /** 帯の undo: 書き戻してから、並べ替えの待ちもすぐにやめる(先にやめると、決めた日の並びが一瞬見える) */
  const cancel = async (ids: string[], undo: UndoSave) => {
    // 書き戻す間に待ちが終わらないように
    for (const id of ids) waits.current.delete(id)
    try {
      await undo()
    } finally {
      settle(ids)
    }
    await engine.push()
  }
  /** シートを閉じて、下りてから続ける。閉じている途中にもう一度押しても、続けるのは1回だけ */
  const leave = (then: () => void) => {
    if (!live.current) return
    close()
    window.setTimeout(then, motionOK() ? SHEET_CLOSE_MS : 0)
  }
  /** onSettle: 並び直す直前。next は止めるのをやめたあとの held(外れる行を薄くし、移る行を落とすため) */
  const decide = (p: DayPick, onSettle?: (next: Held) => void) =>
    leave(() => {
      const save = async () => {
        const undo = await (p.kind === 'do' ? setTaskDo(engine, p.id, p.date) : setTaskProgress(engine, p.id, p.dates))
        return undo && { text: CHANGED, undo }
      }
      write([p.id], save, onSettle).catch((e) => console.error(e))
    })
  /** まとめて決める。onLeft: シートが下りたとき(選ぶ状態を終える) */
  const decideMany = (p: ManyPick, onLeft: () => void, onSettle?: (next: Held) => void) =>
    leave(() => {
      onLeft()
      const save = async () => {
        const saved = await saveDays(engine, p.ids, (t) => daysFor(t, p))
        return saved && { text: `${saved.count}件を変更しました`, undo: saved.undo }
      }
      write(p.ids, save, onSettle).catch((e) => console.error(e))
    })

  const tasks = open ? tasksOf(engine).filter((t) => open.ids.includes(t.id)) : []
  /** 開いているシートの中身。まとめたときは選んだ順(画面に出ている順)で、終わったものは外す */
  const pick = (): OpenPick | null => {
    if (!open || !tasks.length) return null
    if (!open.many) return { task: tasks[0], kind: open.kind }
    const left = open.ids.flatMap((id) => tasks.filter((t) => t.id === id && t.status === 'todo'))
    return left.length ? { tasks: left, kind: open.kind } : null
  }
  return { held, picked, start, startMany, close, leave, decide, decideMany, pick: pick() }
}
