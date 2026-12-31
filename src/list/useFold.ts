// たたむ・開く(今日の focus、すべての soon・someday・repeats、week の no day)。閉じたかは端末ごとに覚える。
// 高さがなめらかに変わり、下の見出しもいっしょに動く。中身が長くても、見えている分だけを、その長さに合わせた0.24〜0.5秒で動かす(ui/seen.ts)。
// 閉じる間は、前の中身をはっきり見せたまま縮め(子タスクと同じ)、終わりの0.1秒だけで、同じ場所のたたんだ1行に入れ替える。
import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { FOLD_SWAP_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import { boxOf, foldMs, seenSpan } from '../ui/seen'
import { placeColumns } from './useColumns'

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

const px = (v: string) => parseFloat(v) || 0
const insideOf = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .fold-inside')
const lineOf = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .fold-line')
const opacityOf = (el: HTMLElement | null) => (el ? parseFloat(getComputedStyle(el).opacity) : undefined)

/** 押した瞬間に見えている形 */
type Look = { top: number; height: number; inside?: number; line?: number }
type State = {
  closed: boolean
  /** 前の中身とたたんだ1行の、両方を出している間(閉じる途中と、そこから開き直した途中) */
  moving: boolean
}
/** by: 下へ送る量。start には伸びる動きの時間を渡す(動かないときは undefined) */
export type Glide = { by: number; start: (ms?: number) => void }
type Options = {
  closedByDefault?: boolean
  /** 押して開いた直後(中身の高さが決まり、伸びる動きの始まる前)に呼ぶ。画面も一緒に送るなら、その量と始め方を返す */
  onOpened?: () => Glide | void
  /** 覚えている形にかかわらず開いて始め、押しても端末に覚えない(絞り込みで someday を選んでいる間) */
  temporary?: boolean
  /** 開くのと一緒に画面が送られる(week の no day) */
  glides?: boolean
}

export type Fold = ReturnType<typeof useFold>

/** 出すものは FoldBody が決める。closed は押した時点で変わる(閉じる途中の中身は、もう数えない) */
export function useFold(key: string, { closedByDefault = false, onOpened, temporary = false, glides = false }: Options = {}) {
  const [{ closed, moving }, setState] = useState<State>(() => ({ closed: !temporary && read(key, closedByDefault), moving: false }))
  const bodyRef = useRef<HTMLDivElement>(null)
  const look = useRef<Look | null>(null)
  const running = useRef<Animation[]>([])

  const stop = useCallback(() => {
    for (const a of running.current) {
      a.onfinish = null
      a.cancel()
    }
    running.current = []
  }, [])

  /** 今の形を覚える。このあと形を変えたら、そこから続けて動く */
  const hold = () => {
    const el = bodyRef.current
    if (!el) return
    look.current = { ...boxOf(el), inside: opacityOf(insideOf(el)), line: opacityOf(lineOf(el)) }
  }

  const toggle = () => {
    hold()
    const next = !closed
    setState({ closed: next, moving: motionOK() && (next || moving) })
    if (temporary) return
    try {
      localStorage.setItem(key, next ? '1' : '0')
    } catch {
      // 残せなくても動きは同じ
    }
  }

  /** hold で覚えた形から、今の形まで動かす(描く前に呼ぶ)。返すのは動きの時間。動かないときは undefined。by は一緒に画面を送る量 */
  const move = (by = 0) => {
    const el = bodyRef.current
    const from = look.current
    look.current = null
    if (!el || !from) return
    stop()
    if (!motionOK()) return
    const inside = insideOf(el)
    const line = lineOf(el)
    let { top } = from
    let to: number
    if (closed) {
      // 中身はまだ並びの中にあるので、終わりの高さは1行の高さから出す
      const s = getComputedStyle(el)
      to = (line?.getBoundingClientRect().height ?? 0) + px(s.paddingTop) + px(s.paddingBottom)
    } else {
      // 2列で止まっていた列は、伸びると動く。終わりの場所で、どこまで見えるかを決める
      placeColumns()
      const box = boxOf(el)
      to = box.height
      if (to > from.height) top = box.top
    }
    const floats = glides && !closed
    const [a, b] = seenSpan({ from: from.height, to, top, screen: innerHeight, floats })
    const settle = () => setState((s) => (s.moving ? { ...s, moving: false } : s))
    if (a === b) {
      settle()
      return
    }
    // 画面も送られるときは、送り終わりに見えている分で時間を決める(閉じるときと同じ長さになる)
    const ms = foldMs(a, floats ? seenSpan({ from: a, to: b, top: top - by, screen: innerHeight })[1] : b)
    const opts: KeyframeAnimationOptions = { duration: ms, easing: 'ease', fill: 'forwards' }
    const height = el.animate([{ height: `${a}px` }, { height: `${b}px` }], opts)
    running.current = [height]
    // 測るために決めた列の位置を、始まりの高さに合わせて戻す
    if (!closed) placeColumns()
    if (line && inside) {
      // 入れ替えの途中で押し返されたら、まず中身だけの形に戻す。閉じるなら、終わりにたたんだ1行へ替える
      const swap = FOLD_SWAP_MS / ms
      const fade = (x: HTMLElement, now: number, open: number) => {
        const steps = [{ opacity: now }, { opacity: open, offset: swap }, { opacity: open, offset: 1 - swap }, { opacity: closed ? 1 - open : open }]
        running.current.push(x.animate(steps, { duration: ms, fill: 'forwards' }))
      }
      fade(inside, from.inside ?? 1, 1)
      fade(line, from.line ?? 0, 0)
    }
    height.onfinish = () => {
      if (!moving) return stop()
      // 閉じた高さと濃さは、前の中身を外すまでそのままにする(外したあとの始末は下の effect)
      if (!closed) height.cancel()
      settle()
    }
    return ms
  }

  const changed = useEffectEvent(() => {
    if (!look.current) return
    // 動いている途中の高さを、中身の高さと間違えないように
    stop()
    const glide = closed ? undefined : onOpened?.()
    const ms = move(glide?.by)
    glide?.start(ms)
  })
  useLayoutEffect(() => changed(), [closed])
  useLayoutEffect(() => {
    if (!moving) stop()
  }, [moving, stop])

  return { closed, moving, toggle, bodyRef, hold, move, isMoving: () => running.current.length > 0 }
}
