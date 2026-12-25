// 半分のシート(趣味の時間・設定)。後ろを少し暗くし、外を押すか上のつまみを下へ引くと閉じる。
// パソコンは真ん中の小窓。動きはスマホと同じく下から上がる(約0.32秒)、閉じるときは下へ下りる(約0.24秒)。
import { isSaveKey, saveKeyPresses } from '../app/keys'
import { matches, SIDE } from './media'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SHEET_CLOSE_EASE, SHEET_CLOSE_MS, SHEET_OPEN_EASE, SHEET_OPEN_MS } from './durations'
import { motionOK } from './motion'
import { useScrollLock } from './scrollLock'
import { topSheet } from './topSheet'
import './half-sheet.css'

/** つまみをこれより下へ引いたら閉じる(px)。速く払ったときも閉じる */
const DRAG_CLOSE_PX = 80
const DRAG_CLOSE_SPEED = 0.5

type Props = {
  open: boolean
  onRequestClose: () => void
  label: string
  children: ReactNode
}

/** スマホは自分の高さ分、広い画面(600px 以上)の小窓は画面の下まで */
const away = () => (matches(SIDE) ? 'translateY(100vh)' : 'translateY(100%)')

export function HalfSheet({ open, onRequestClose, label, children }: Props) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  if (!open && mounted && !motionOK()) setMounted(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const dimRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null)
  const dragged = useRef(0)

  useLayoutEffect(() => {
    const el = sheetRef.current
    const dim = dimRef.current
    if (!el || !dim) return
    if (open) {
      dragged.current = 0
      if (!motionOK()) return
      el.animate([{ transform: away() }, { transform: 'none' }], { duration: SHEET_OPEN_MS, easing: SHEET_OPEN_EASE })
      dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHEET_OPEN_MS, easing: 'ease' })
      return
    }
    if (!motionOK()) return
    // つまみを引いた所から下りる
    const from = dragged.current ? `translateY(${dragged.current}px)` : 'none'
    const a = el.animate([{ transform: from }, { transform: away() }], { duration: SHEET_CLOSE_MS, easing: SHEET_CLOSE_EASE, fill: 'forwards' })
    dim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SHEET_CLOSE_MS, easing: 'ease', fill: 'forwards' })
    a.onfinish = () => setMounted(false)
    return () => a.cancel()
  }, [open])

  // 開いている間(閉じる動きの間も)は後ろをスクロールさせない。数え直すのは出し入れのときだけ
  useScrollLock(mounted)
  // パソコンは Esc で閉じ、⌘(Ctrl)+Enter で save(data-save のボタンがあるときだけ)。onRequestClose が変わっても付け直さない(いつも今のものを呼ぶ)
  const requestClose = useRef(onRequestClose)
  const openRef = useRef(open)
  useLayoutEffect(() => {
    requestClose.current = onRequestClose
    openRef.current = open
  })
  useEffect(() => {
    if (!mounted) return
    const onKey = (e: KeyboardEvent) => {
      // 下の全画面のシートが、このキーで閉じたあとの重なりを見ないよう、閉じる前に一番上を決めておく
      topSheet(e)
      if (e.key === 'Escape') return requestClose.current()
      const btn = isSaveKey(e) ? sheetRef.current?.querySelector<HTMLButtonElement>('[data-save]') : null
      if (!btn || !openRef.current) return
      e.preventDefault()
      if (saveKeyPresses({ hasButton: true, disabled: btn.disabled, confirming: false })) btn.click()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [mounted])

  const onDown = (e: React.PointerEvent) => {
    if (!open) return
    // 指がつまみの外へ出ても追えるように(できない環境もあるので、できなくても続ける)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 追えなくても引ける */
    }
    drag.current = { y0: e.clientY, t0: performance.now(), dy: 0 }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    const el = sheetRef.current
    if (!d || !el) return
    d.dy = Math.max(0, e.clientY - d.y0)
    el.style.transform = d.dy ? `translateY(${d.dy}px)` : ''
  }
  const onUp = () => {
    const d = drag.current
    const el = sheetRef.current
    drag.current = null
    if (!d || !el) return
    const speed = d.dy / Math.max(1, performance.now() - d.t0)
    if (d.dy > DRAG_CLOSE_PX || (d.dy > 12 && speed > DRAG_CLOSE_SPEED)) {
      dragged.current = d.dy
      el.style.transform = ''
      onRequestClose()
      return
    }
    // 届かなければ元の位置へ戻す
    el.style.transform = ''
    if (d.dy && motionOK()) el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: 'none' }], { duration: SHEET_CLOSE_MS, easing: SHEET_OPEN_EASE })
  }

  if (!mounted) return null
  return (
    <div className="half-root" data-closing={open ? undefined : ''}>
      <div className="half-dim" ref={dimRef} onClick={onRequestClose} aria-hidden />
      <div className="half" ref={sheetRef} role="dialog" aria-modal="true" aria-label={label}>
        <div className="half-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-hidden>
          <span className="half-grab-bar" />
        </div>
        {children}
      </div>
    </div>
  )
}
