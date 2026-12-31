// 今日画面の予定を押して開く・閉じるときの動き(仕様書「押したときに開く・閉じる」)。行はその場にあって動かず、下にあるものがどくと、上から見えてくる。
// 並びは、開くときも閉じるときも先に終わりの形にして、下にあるもの(1週間の帯と一覧の列)を、前に見えていた場所から translate で動かす。
// 行は窓(.plans-window)の中に置く。窓を上へずらし、中を同じだけ下へ戻すと、行は止まったまま、窓の下の端だけが動く。
// transform は、スクロールで縮む動き(TodayScreen)が使っているので触らない。
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import { PLANS_CLOSE_MS, PLANS_OPEN_MS, SHEET_CLOSE_EASE } from '../ui/durations'
import { overScreen } from '../ui/seen'
import { motionOK, MOVE_EASE } from './motion'

/** 予定の下にあって、いっしょに動くもの。列は途中で止まる(sticky)ので、1つずつ測る */
const BELOW = '.week-strip, .today-list > .col'

const windowOf = (root: HTMLElement | null) => root?.querySelector<HTMLElement>('.plans-window') ?? null
/** 動いている途中の、縦にずれている量 */
const shiftOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).translate.split(' ')[1] ?? '0')

/** 押した瞬間に見えている形 */
type Look = { scroll: number; tops: Map<Element, number>; shift?: number; left: number; width: number; columns: string }

type Options = {
  open: boolean
  closing: boolean
  /** 開いている間の件数。変わったら、動かさずに決め直す */
  count: number
  /** 列の止める位置を決め直す(list/useColumns) */
  placeNow: () => void
  onClosed: () => void
}

export function useHeadMotion(rootRef: RefObject<HTMLElement | null>, { open, closing, count, placeNow, onClosed }: Options) {
  const look = useRef<Look | null>(null)
  const running = useRef<Animation[]>([])
  const closed = useEffectEvent(onClosed)

  /** 動きをやめ、動かす間だけ付けた形を外す */
  const stop = useCallback(() => {
    for (const a of running.current) {
      a.onfinish = null
      a.cancel()
    }
    running.current = []
    const win = windowOf(rootRef.current)
    for (const el of [win, win?.firstElementChild, win?.closest('.plans-open')]) el?.removeAttribute('style')
  }, [rootRef])

  /** 押した直後、並びを変える前に呼ぶ。返すのは、閉じる動きを付けるか */
  const press = () => {
    const root = rootRef.current
    if (!root || !motionOK()) return false
    const win = windowOf(root)
    const box = win?.getBoundingClientRect()
    look.current = {
      scroll: scrollY,
      tops: new Map([...root.querySelectorAll(BELOW)].map((el) => [el, el.getBoundingClientRect().top])),
      shift: win ? shiftOf(win) : undefined,
      left: box?.left ?? 0,
      width: box?.width ?? 0,
      columns: win ? getComputedStyle(win).gridTemplateColumns : '',
    }
    return true
  }

  useLayoutEffect(() => {
    const from = look.current
    look.current = null
    stop()
    const root = rootRef.current
    const win = windowOf(root)
    const inner = win?.firstElementChild as HTMLElement | null | undefined
    const rows = win?.closest<HTMLElement>('.plans-open')
    // 開いた行が、下のものを押し下げている高さ
    const push = rows ? rows.offsetHeight + parseFloat(getComputedStyle(rows).marginTop) : (win?.offsetHeight ?? 0)
    if (win && closing && from) {
      // 並びは先に閉じた形にする。行だけは前の場所に残す
      if (rows) rows.style.marginBottom = `${-push}px`
      else Object.assign(win.style, { left: `${from.left - win.offsetParent!.getBoundingClientRect().left}px`, width: `${from.width}px`, gridTemplateColumns: from.columns })
    }
    placeNow()
    // 閉じて短くなり、スクロールの位置が端へ戻されたときは、上の日付も動くので、つながずすぐ替える
    const moves = root && win && inner && from && from.scroll === scrollY
    if (!moves) {
      if (closing) closed()
      return
    }
    const opts: KeyframeAnimationOptions = closing ? { duration: PLANS_CLOSE_MS, easing: SHEET_CLOSE_EASE, fill: 'forwards' } : { duration: PLANS_OPEN_MS, easing: MOVE_EASE }
    const slide = (el: Element, a: number, b: number) => running.current.push(el.animate([{ translate: `0 ${a}px` }, { translate: `0 ${b}px` }], opts))
    const now = [...root.querySelectorAll(BELOW)].map((el) => [el, el.getBoundingClientRect().top] as const)
    // 列の形では、窓は縮んだ日付の行の中にある。見た目で下のものと同じだけ動くように、縮んだ分を戻す
    const box = win.getBoundingClientRect()
    const scale = win.offsetHeight / box.height
    // 動かすのは見えている分だけ。長い行の、画面の下の端より先の分は、始まり(閉じる)か終わり(開く)から引く
    const cut = overScreen(box.bottom + (closing ? (from.shift ?? 0) / scale : 0), innerHeight)
    for (const [el, top] of now) {
      const before = from.tops.get(el)
      if (before === undefined || before === top) continue
      const rest = Math.min(cut, overScreen(closing ? before : top, innerHeight))
      slide(el, before - top - (closing ? rest : 0), closing ? 0 : -rest)
    }
    // 窓は上へずれるので、上にある帯や日付を押せるように、押せるのは中の行だけにする
    Object.assign(win.style, { overflow: 'hidden', pointerEvents: 'none' })
    inner.style.pointerEvents = 'auto'
    const away = -push * scale
    const [a, b] = closing ? [(from.shift ?? 0) - cut * scale, away] : [from.shift ?? away, -cut * scale]
    slide(win, a, b)
    slide(inner, -a, -b)
    running.current.at(-1)!.onfinish = () => (closing ? closed() : stop())
  }, [open, closing, count, placeNow, rootRef, stop])

  // 動いている途中に窓の幅が変わったら、すぐ終わりの形にする
  useEffect(() => {
    let width = innerWidth
    const onResize = () => {
      if (innerWidth === width) return
      width = innerWidth
      if (!running.current.length) return
      stop()
      closed()
    }
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [stop])

  return press
}
