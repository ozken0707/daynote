// focus 編集シートの、一覧と中身の画面の行き来。設定の themes と同じ動き(中身が右から入り、戻るときは右へ出る)。
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { motionOK } from '../ui/motion'

/** 一覧は 'list'、中身の画面はその題名の key */
export const LIST = 'list'

export function usePanes(stageRef: RefObject<HTMLDivElement | null>, start: string) {
  const [pane, setPane] = useState(start)
  /** 入れ替わる間だけ残しておく、前の画面 */
  const [leaving, setLeaving] = useState<string | null>(null)
  const from = useRef<{ scroll: number } | null>(null)
  const listScroll = useRef(0)

  const go = (next: string) => {
    if (next === pane) return
    const scroll = stageRef.current?.closest('.sheet')?.scrollTop ?? 0
    if (pane === LIST) listScroll.current = scroll
    from.current = { scroll }
    setLeaving(motionOK() ? pane : null)
    setPane(next)
  }

  useLayoutEffect(() => {
    const f = from.current
    from.current = null
    const stage = stageRef.current
    const sheet = stage?.closest('.sheet')
    if (!f || !stage || !sheet) return
    // 中身の画面は上から、一覧は前に見ていた所から
    sheet.scrollTop = pane === LIST ? listScroll.current : 0
    const ghost = stage.querySelector<HTMLElement>('.fs-pane.ghost')
    if (!ghost) return
    // 前の画面は、見えていた所のまま残す
    ghost.style.top = `${sheet.scrollTop - f.scroll}px`
    const forward = pane !== LIST
    const moving = forward ? stage.querySelector<HTMLElement>('.fs-pane:not(.ghost)')! : ghost
    const frames = [{ transform: 'translateX(100%)' }, { transform: 'none' }]
    const a = moving.animate(forward ? frames : frames.reverse(), { duration: MOVE_MS, easing: MOVE_EASE, fill: forward ? 'none' : 'forwards' })
    a.onfinish = () => setLeaving(null)
    return () => a.cancel()
  }, [pane, stageRef])

  return { pane, leaving: leaving === pane ? null : leaving, go }
}
