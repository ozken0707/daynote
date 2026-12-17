// 「元に戻す」の帯(Figma「メモ画面 決定版」元に戻す)。下から出て、5秒たつと薄く消える。残り時間の線などは出さない。
import { useEffect, useLayoutEffect, useRef } from 'react'
import { UNDO_MS } from './durations'
import { motionOK } from './motion'
import './undo.css'

import type { UndoItem } from './useUndo'

const FADE_MS = 200

export function UndoBar({ item, onDone }: { item: UndoItem | null; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (item && motionOK()) {
      ref.current?.animate([{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
        duration: 240,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      })
    }
  }, [item])

  useEffect(() => {
    if (!item) return
    const t = setTimeout(() => {
      const el = ref.current
      if (!el || !motionOK()) return onDone()
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' }).onfinish = onDone
    }, UNDO_MS - FADE_MS)
    return () => clearTimeout(t)
  }, [item, onDone])

  if (!item) return null
  return (
    <div className={`undo${item.undo ? '' : ' plain'}`} ref={ref} role="status" key={item.id}>
      <p className="undo-text">{item.text}</p>
      {item.undo && (
        <button
          className="undo-button"
          onClick={() => {
            item.undo?.()
            onDone()
          }}
        >
          undo
        </button>
      )}
    </div>
  )
}
