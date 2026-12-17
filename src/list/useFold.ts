// たたむ・開く(今日の focus、すべての soon・someday・repeats)。閉じたかは端末ごとに覚える。
// 高さがなめらかに変わり(約0.24秒)、下の見出しもいっしょに動く。画面の半分より長いときは一気に開く。
import { useLayoutEffect, useRef, useState } from 'react'
import { FOLD_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'

function read(key: string, closedByDefault: boolean) {
  try {
    const v = localStorage.getItem(key)
    return v === null ? closedByDefault : v === '1'
  } catch {
    return closedByDefault
  }
}

export function useFold(key: string, closedByDefault = false) {
  const [closed, setClosed] = useState(() => read(key, closedByDefault))
  const bodyRef = useRef<HTMLDivElement>(null)
  const fromHeight = useRef<number | null>(null)

  const toggle = () => {
    fromHeight.current = bodyRef.current?.offsetHeight ?? null
    const next = !closed
    setClosed(next)
    try {
      localStorage.setItem(key, next ? '1' : '0')
    } catch {
      // 残せなくても動きは同じ
    }
  }

  useLayoutEffect(() => {
    const el = bodyRef.current
    const from = fromHeight.current
    fromHeight.current = null
    if (!el || from === null || !motionOK()) return
    const to = el.offsetHeight
    if (Math.max(from, to) > innerHeight / 2) return
    el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: FOLD_MS, easing: 'ease' })
  }, [closed])

  return { closed, toggle, bodyRef }
}
