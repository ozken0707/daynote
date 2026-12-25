// 背景の方眼の位置(.grid-layer)。光る方眼(today/motion.ts)にも同じ位置を渡す。
// - どの画面でも、画面に止めておき、スクロールで少し遅れてずらす(0.18倍)。タブを変えても、見えていた位置を引き継いで動かさない
// - カレンダーの間だけ、一番上にいるときの横線を表の上の線に合わせる。帯(電波なしなど)が表を押し下げる分は、list.css の .anchored がいっしょに下げる
import { pageTop } from '../list/useColumns'
import { MOVE_EASE, setGridOffset } from '../today/motion'
import { motionOK } from '../ui/motion'
import { TAB_SLIDE_MS } from './tabSlide'

const GRID = 24
const SCROLL_RATIO = 0.18
const mod = (y: number) => ((y % GRID) + GRID) % GRID

let el: HTMLElement | null = null
/** ふだんの、一番上にいるときの位置(上へずれている分) */
let base = 0
/** 一番上にいるとき横線を合わせる相手(表の上の端)。無ければ base の位置 */
let lineOf: (() => HTMLElement | null) | null = null
/** 切り替える直前に、画面の上で横線が見えていた位置(24px の中のどこか) */
let kept = 0
let settling: Animation | null = null

function place() {
  if (!el) return
  const line = lineOf?.()
  if (el.classList.contains('anchored') !== !!line) {
    // 帯が出たまま切り替えたときは、帯の分をすぐ動かす(0.2秒かけて動くのは、帯が出る・消えるときだけ)
    el.style.transition = 'none'
    el.classList.toggle('anchored', !!line)
    void el.offsetTop
    el.style.transition = ''
  }
  // 「視差効果を減らす」では、スクロールしても動かさない
  const scrolled = motionOK() ? Math.max(0, scrollY) * SCROLL_RATIO : 0
  const top = line ? pageTop(line) - pageTop(el.parentElement) : -base
  // 上へ 0〜24px ずらす(下へずらすと、画面の上に方眼の無い所が出る)
  const y = -mod(scrolled - top)
  el.style.transform = `translateY(${y}px)`
  const band = line ? parseFloat(document.documentElement.style.getPropertyValue('--band-h')) || 0 : 0
  setGridOffset(y + band)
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

/** 帯が出た・消えたとき、光る方眼の位置も合わせ直す */
const bandWatch = typeof MutationObserver === 'function' ? new MutationObserver(place) : null

/** 方眼の要素を登録する(外すときは null) */
export function attachGrid(node: HTMLElement | null) {
  el = node
  if (node) {
    place()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', place)
    bandWatch?.observe(document.documentElement, { attributeFilter: ['style'] })
  } else {
    removeEventListener('scroll', onScroll)
    removeEventListener('resize', place)
    bandWatch?.disconnect()
  }
}

/** 一番上にいるときの横線を line の上の端に合わせる。返すのはやめる関数。位置を決め直すのは placeGrid か settleGrid */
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

/** 切り替えて一番上へ戻したあと: ほかの画面なら見えていた位置のまま、カレンダーなら表の線へ近い方から寄せる */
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
