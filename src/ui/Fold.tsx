// その場で下に開く・たたむ(約0.24秒)。中身の高さがなめらかに変わり、下の行もいっしょに動く。
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FOLD_MS } from './durations'
import { motionOK } from './motion'

export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  // 動きを減らしているときは、閉じたらすぐ消す
  if (!open && mounted && !motionOK()) setMounted(false)
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(true)

  useLayoutEffect(() => {
    const el = ref.current
    const isFirst = first.current
    first.current = false
    if (!el) return
    const h = el.scrollHeight
    // 画面の半分より長いときは一気に開く(仕様書の[推測])
    const smooth = motionOK() && !isFirst && h <= innerHeight / 2
    if (open) {
      if (smooth) el.animate([{ height: '0px' }, { height: `${h}px` }], { duration: FOLD_MS, easing: 'ease' })
      return
    }
    if (!smooth) {
      // 一気にたたむ(次の描画で消す)
      const t = requestAnimationFrame(() => setMounted(false))
      return () => cancelAnimationFrame(t)
    }
    const a = el.animate([{ height: `${h}px` }, { height: '0px' }], { duration: FOLD_MS, easing: 'ease', fill: 'forwards' })
    a.onfinish = () => setMounted(false)
    return () => a.cancel()
  }, [open])

  if (!mounted) return null
  return (
    <div ref={ref} style={{ overflow: 'hidden' }}>
      {children}
    </div>
  )
}
