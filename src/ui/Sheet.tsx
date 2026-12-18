// 全画面のシート(追加・詳細・focus)。下からすべって上がり、閉じるときは下へ下りる。
// パソコンでは真ん中の縦長(Figma「追加シート 決定版」PC)。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SHEET_CLOSE_EASE, SHEET_CLOSE_MS, SHEET_OPEN_EASE, SHEET_OPEN_MS } from './durations'
import { motionOK } from './motion'
import './sheet.css'
import './sheet-parts.css'

type Props = {
  open: boolean
  /** 閉じたいとき(Esc など)。閉じるかどうかは呼ぶ側が open で決める */
  onRequestClose: () => void
  label: string
  children: ReactNode
}

export function Sheet({ open, onRequestClose, label, children }: Props) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  // 動きを減らしているときは、閉じたらすぐ消す
  if (!open && mounted && !motionOK()) setMounted(false)
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (open) {
      if (motionOK()) el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: SHEET_OPEN_MS, easing: SHEET_OPEN_EASE })
      return
    }
    if (!motionOK()) return
    const a = el.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], {
      duration: SHEET_CLOSE_MS,
      easing: SHEET_CLOSE_EASE,
      fill: 'forwards',
    })
    a.onfinish = () => setMounted(false)
    return () => a.cancel()
  }, [open])

  // 開いている間は後ろをスクロールさせない。パソコンは Esc で閉じる
  useEffect(() => {
    if (!mounted) return
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onRequestClose()
    }
    addEventListener('keydown', onKey)
    return () => {
      root.style.overflow = before
      removeEventListener('keydown', onKey)
    }
  }, [mounted, onRequestClose])

  if (!mounted) return null
  return (
    <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={label}>
      <div className="sheet-column">{children}</div>
    </div>
  )
}
