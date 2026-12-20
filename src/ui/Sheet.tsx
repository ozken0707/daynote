// 全画面のシート(追加・詳細・focus)。下からすべって上がり、閉じるときは下へ下りる。
// パソコンでは真ん中の縦長(Figma「追加シート 決定版」PC)。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SHEET_CLOSE_EASE, SHEET_CLOSE_MS, SHEET_OPEN_EASE, SHEET_OPEN_MS } from './durations'
import { motionOK } from './motion'
import './sheet.css'

/** これより小さい差はキーボードではない(アドレスバーの出入りなど) */
const KEYBOARD_MIN_PX = 120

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
      if (e.key !== 'Escape') return
      // シートが重なっているときは、一番上のシートだけ閉じる
      const sheets = document.querySelectorAll('.sheet')
      if (sheets[sheets.length - 1] !== ref.current) return
      onRequestClose()
    }
    addEventListener('keydown', onKey)
    return () => {
      root.style.overflow = before
      removeEventListener('keydown', onKey)
    }
  }, [mounted, onRequestClose])

  // スマホのキーボードが出ている間は、その高さを --kb に入れる(下の段をキーボードのすぐ上に上げる)。
  // 見えている範囲(visualViewport)の下端と、画面の下端の差をキーボードとみなす。小さい差(アドレスバー)は無視
  useEffect(() => {
    const vv = window.visualViewport
    const el = ref.current
    if (!mounted || !vv || !el) return
    const update = () => {
      const gap = innerHeight - vv.height - vv.offsetTop
      const kb = gap > KEYBOARD_MIN_PX ? Math.round(gap) : 0
      el.style.setProperty('--kb', `${kb}px`)
      el.classList.toggle('kb', kb > 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [mounted])

  if (!mounted) return null
  return (
    <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={label}>
      <div className="sheet-column">{children}</div>
    </div>
  )
}
