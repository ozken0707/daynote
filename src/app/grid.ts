// 背景の方眼の位置(.grid-layer)。光る方眼(today/motion.ts)にも同じ位置を渡す。
// - ふだん: 画面に止めておき、スクロールで少し遅れてずらす(0.18倍)。タブを変えても、ずれを引き継いで動かさない
// - カレンダーの間: 中身と同じ紙に敷き、横線を表の上の線に合わせる。スクロールにも、帯の押し下げにも、表と同じだけ動く
import { pageTop } from '../list/useColumns'
import { MOVE_EASE, setGridOffset } from '../today/motion'
import { motionOK } from '../ui/motion'
import { TAB_SLIDE_MS } from './tabSlide'

const GRID = 24
const SCROLL_RATIO = 0.18
const mod = (y: number) => ((y % GRID) + GRID) % GRID

let el: HTMLElement | null = null
/** ふだんの位置の足し分 */
let base = 0
/** 横線を合わせる相手(表の上の端)。無ければふだんの動き */
let lineOf: (() => HTMLElement | null) | null = null
/** 切り替える直前に、画面の上で横線が見えていた位置(24px の中のどこか) */
let kept = 0
let settling: Animation | null = null

function place() {
  if (!el) return
  const line = lineOf?.()
  el.classList.toggle('anchored', !!line)
  if (line) {
    const top = pageTop(line)
    el.style.transform = `translateY(${mod(top - pageTop(el.parentElement))}px)`
    setGridOffset(mod(top - scrollY))
    return
  }
  // 「視差効果を減らす」では動かさない(カレンダーから戻ったときのずれだけは残す)
  const y = -((base + (motionOK() ? Math.max(0, scrollY) * SCROLL_RATIO : 0)) % GRID)
  el.style.transform = `translateY(${y}px)`
  setGridOffset(y)
}

let ticking = false
const onScroll = () => {
  if (ticking) return
  ticking = true
  requestAnimationFrame(() => {
    ticking = false
    place()
  })
}

/** 方眼の要素を登録する(外すときは null) */
export function attachGrid(node: HTMLElement | null) {
  el = node
  if (node) {
    place()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', place)
  } else {
    removeEventListener('scroll', onScroll)
    removeEventListener('resize', place)
  }
}

/** 横線を line の上の端に合わせる。返すのはやめる関数。位置を決め直すのは placeGrid か settleGrid */
export function anchorGrid(line: () => HTMLElement | null) {
  lineOf = line
  return () => {
    if (lineOf === line) lineOf = null
  }
}

export const placeGrid = place

/** 画面を切り替える直前: 今見えている位置を覚える(動いている途中でも、見えているとおり) */
export function keepGrid() {
  if (el) kept = mod(el.getBoundingClientRect().top)
  settling?.cancel()
  settling = null
}

/** 切り替えて一番上へ戻したあと: ふだんの動きなら見えていた位置のまま、カレンダーなら表の線へ近い方から寄せる */
export function settleGrid() {
  if (!el) return
  if (!lineOf?.()) {
    base = mod(-kept)
    place()
    return
  }
  place()
  const by = mod(kept - mod(el.getBoundingClientRect().top) + GRID / 2) - GRID / 2
  if (by && motionOK()) settling = el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: TAB_SLIDE_MS, easing: MOVE_EASE, composite: 'add' })
}
