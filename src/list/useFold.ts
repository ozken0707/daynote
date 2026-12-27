// たたむ・開く(今日の focus、すべての soon・someday・repeats)。閉じたかは端末ごとに覚える。
// 高さがなめらかに変わり(約0.24秒)、下の見出しもいっしょに動く。画面の半分より長いときは一気に開く。
import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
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

/** 次にその見出しを出すとき、開いた形にする(ほかの画面から、そこを見せに行くとき) */
export function setFoldOpen(key: string) {
  try {
    localStorage.setItem(key, '0')
  } catch {
    // 残せなければ、閉じたままの見出しへ移る
  }
}

/**
 * たたむ見出しがいくつもある画面で、今どれを閉じているか(まとめて選んでいる間に、見えている行を求めるため)。
 * 見出しは report を useReportFold に渡して知らせる
 */
export function useFoldedNames() {
  const [names, setNames] = useState<ReadonlySet<string>>(new Set())
  const report = useCallback((name: string, closed: boolean) => {
    setNames((s) => {
      if (s.has(name) === closed) return s
      const next = new Set(s)
      if (closed) next.add(name)
      else next.delete(name)
      return next
    })
  }, [])
  return { folded: names, report }
}

/** 描く前に知らせる(たたんだ中のものを、同じ描き直しで選びから外すため) */
export function useReportFold(name: string, closed: boolean, report: (name: string, closed: boolean) => void) {
  useLayoutEffect(() => {
    report(name, closed)
  }, [name, closed, report])
}

/**
 * onOpened: 押して開いた直後(中身の高さが決まり、伸びる動きの始まる前)に呼ぶ。
 * temporary: 覚えている形にかかわらず開いて始め、押しても端末に覚えない(絞り込みで someday を選んでいる間)
 */
export function useFold(key: string, closedByDefault = false, onOpened?: () => void, temporary = false) {
  const [closed, setClosed] = useState(() => !temporary && read(key, closedByDefault))
  const bodyRef = useRef<HTMLDivElement>(null)
  const fromHeight = useRef<number | null>(null)

  const toggle = () => {
    fromHeight.current = bodyRef.current?.offsetHeight ?? null
    const next = !closed
    setClosed(next)
    if (temporary) return
    try {
      localStorage.setItem(key, next ? '1' : '0')
    } catch {
      // 残せなくても動きは同じ
    }
  }

  const opened = useEffectEvent(() => onOpened?.())

  useLayoutEffect(() => {
    const el = bodyRef.current
    const from = fromHeight.current
    fromHeight.current = null
    if (!el || from === null) return
    if (!closed) opened()
    if (!motionOK()) return
    const to = el.offsetHeight
    if (Math.max(from, to) > innerHeight / 2) return
    el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: FOLD_MS, easing: 'ease' })
  }, [closed])

  return { closed, toggle, bodyRef }
}
