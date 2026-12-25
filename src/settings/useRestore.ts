// 「戻す」の画面の中身を持つ。設定シートの一番外で持つので、画面が横にすべる間も、戻っても、同じ中身のまま。
import { useCallback, useEffect, useRef, useState } from 'react'
import { backup } from '../app/backup'
import type { Diff, DiffRow } from '../backup/diff'
import type { BackupDay, Known, Progress } from '../backup/restore'
import { FADE_OUT_MS, UNDO_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'

export type RestoreView = {
  day: BackupDay
  /** 見ている zip */
  name: string
  diff?: Diff
  known?: Known
  /** くらべられなかった・戻せなかった理由 */
  error?: string
  busy: boolean
  /** 送っている間の進み具合 */
  progress?: Progress
  undoing?: boolean
  picked: ReadonlySet<string>
  /** ▾ で中身を開いている行 */
  open: ReadonlySet<string>
  /** 最初の形から開け閉めした closed の見出し */
  turned: ReadonlySet<string>
  /** 戻し終えて消した行と、薄くなっている途中の行 */
  gone: ReadonlySet<string>
  fading: ReadonlySet<string>
  done?: { count: number; undo: () => void }
}

const EMPTY: ReadonlySet<string> = new Set()
const start = (day: BackupDay, name: string): RestoreView => ({ day, name, busy: false, picked: EMPTY, open: EMPTY, turned: EMPTY, gone: EMPTY, fading: EMPTY })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** まだ戻していない行 */
export const rowsLeft = (v: RestoreView): DiffRow[] => (v.diff?.sections ?? []).flatMap((s) => s.rows).filter((r) => !v.gone.has(r.id))

export function useRestore() {
  const [view, setView] = useState<RestoreView | null>(null)
  /** フォルダを読めないときは null */
  const [days, setDays] = useState<BackupDay[] | null>(null)
  /** 日や zip を選び直したら、前の結果は捨てる */
  const seq = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const loadDays = useCallback(() => backup.days().then(setDays), [])

  const load = (day: BackupDay, name: string) => {
    const mine = ++seq.current
    clearTimeout(timer.current)
    // 許可を求めるのは押した直後だけ。ほかの処理より先に呼ぶ
    const opening = backup.open(name)
    setView(start(day, name))
    void opening.then((r) => {
      if (seq.current !== mine) return
      setView((v) => v && (r.ok ? { ...v, diff: r.diff, known: r.known } : { ...v, error: r.reason }))
    })
  }

  const toggle = (key: 'picked' | 'open' | 'turned', ids: string[], on?: boolean) =>
    setView((v) => {
      if (!v || v.busy) return v
      const next = new Set(v[key])
      for (const id of ids) {
        if (on ?? !next.has(id)) next.add(id)
        else next.delete(id)
      }
      // 選び直したら、前に戻せなかった理由は消して件数を出す
      return { ...v, [key]: next, ...(key === 'picked' && { error: undefined }) }
    })

  const restore = async () => {
    if (!view || view.busy) return
    const rows = rowsLeft(view).filter((r) => view.picked.has(r.id))
    if (!rows.length) return
    const mine = seq.current
    const current = () => seq.current === mine
    clearTimeout(timer.current)
    const running = backup.restore(rows, view.known, (progress) => current() && setView((v) => v && { ...v, progress }))
    setView({ ...view, busy: true, progress: undefined, undoing: false, error: undefined, done: undefined })
    const r = await running
    void loadDays()
    if (!current()) return
    if (!r.ok) return setView((v) => v && { ...v, busy: false, error: r.reason })
    const ids = rows.map((x) => x.id)
    if (motionOK()) {
      setView((v) => v && { ...v, fading: new Set(ids) })
      await wait(FADE_OUT_MS)
      if (!current()) return
    }
    const undo = async () => {
      clearTimeout(timer.current)
      setView((v) => v && { ...v, busy: true, progress: undefined, undoing: true, done: undefined })
      const error = await r.undo().then(() => undefined, () => '元に戻せませんでした。')
      if (!current()) return
      setView((v) => v && { ...v, busy: false, error, ...(!error && { gone: new Set([...v.gone].filter((id) => !ids.includes(id))) }) })
    }
    setView((v) => v && { ...v, busy: false, fading: EMPTY, picked: EMPTY, gone: new Set([...v.gone, ...ids]), done: { count: r.count, undo: () => void undo() } })
    timer.current = setTimeout(() => current() && setView((v) => v && { ...v, done: undefined }), UNDO_MS)
  }

  return {
    view,
    days,
    loadDays,
    pick: (day: string) => {
      const d = days?.find((x) => x.day === day)
      // 同じ日に別名の zip もあれば、まずその日の zip を出す
      if (d) load(d, (d.zips.find((z) => !z.name.includes('-before-')) ?? d.zips[0]).name)
    },
    pickZip: (name: string) => {
      if (view && !view.busy && name !== view.name) load(view.day, name)
    },
    toggle,
    restore: () => void restore(),
  }
}

export type RestoreControl = ReturnType<typeof useRestore>
