// その場で下に開く・たたむ(約0.24秒)。中身の高さがなめらかに変わり、下の行もいっしょに動く。使うのはシートの中だけ。
// 途中でもう一度押したら、見えている高さから続ける。閉じる間の中身は押せない
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FOLD_MS } from './durations'
import { LEAVING } from './leaving'
import { motionOK } from './motion'
import { boxOf, seenSpan } from './seen'

export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  // 動きを減らしているときは、閉じたらすぐ消す
  if (!open && mounted && !motionOK()) setMounted(false)
  const ref = useRef<HTMLDivElement>(null)
  const was = useRef(open)
  /** 動いている途中(閉じ終わって、中身を外すまでも)。外したあとの箱のものは数えない */
  const running = useRef<{ el: HTMLElement; move: Animation } | null>(null)

  useLayoutEffect(() => {
    if (was.current === open) return
    was.current = open
    const el = ref.current
    if (!el) return
    const moving = running.current?.el === el ? running.current : null
    const from = moving || !open ? boxOf(el).height : 0
    // 並びの中の1つなので、出し入れで前後の間(gap)も1つ増減する。その分も高さと一緒に動かす
    const gap = parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0
    const margin = moving ? parseFloat(getComputedStyle(el).marginTop) : open ? -gap : 0
    moving?.move.cancel()
    running.current = null
    if (!motionOK()) return
    const { top, height } = boxOf(el)
    const [a, b] = seenSpan({ from, to: open ? height : 0, top, screen: innerHeight, floats: true })
    const move = el.animate([{ height: `${a}px`, marginTop: `${margin}px` }, { height: `${b}px`, marginTop: `${open ? 0 : -gap}px` }], { duration: FOLD_MS, easing: 'ease', fill: 'forwards' })
    running.current = { el, move }
    move.onfinish = () => {
      if (!open) return setMounted(false)
      move.cancel()
      running.current = null
    }
  }, [open])

  if (!mounted) return null
  return (
    <div ref={ref} style={{ overflow: 'hidden' }} {...(!open && LEAVING)}>
      {children}
    </div>
  )
}
