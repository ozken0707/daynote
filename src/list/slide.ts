// 行を左へスライドして出す do・progress のボタンの動き。開くのは画面で1つだけ。
// 指に付いて動き、離したら開いた形か元の形へ(0.26秒。「視差効果を減らす」がオンなら付いてくる動きだけ残す)。
// ほかの所を押す・縦にスクロールすると閉じ、そのタップでは何も起きない。
// いつスライドになるかは gesture.ts と reorder.ts が決める。形は list.css の .row-slide・.row-acts。
import { motionOK, MOVE_EASE } from '../today/motion'
import { SLIDE_MS } from '../ui/durations'
import { staysOpen } from './gesture'

/** 離したあとのクリックを止めておく時間 */
const TAP_MS = 120

type Slide = { row: HTMLElement; body: HTMLElement; width: number; pulled: number }

/** 開いている行 */
let opened: Slide | null = null
/** 指で動かしている行 */
let moving: (Slide & { from: number; x0: number; wasOpen: boolean; trail: { x: number; t: number }[] }) | null = null
/** 開いている行の上に置いた指。そのまま離したら閉じる */
let closeOnUp: number | null = null
/** 開いている行を閉じるために置いた指(この指では長押しを始めない) */
let closing: number | null = null

const place = (s: Slide, pulled: number, ms = 0) => {
  s.pulled = pulled
  s.body.style.transition = ms && motionOK() ? `transform ${ms}ms ${MOVE_EASE}` : 'none'
  s.body.style.transform = pulled ? `translateX(${-pulled}px)` : ''
}

/** 元の形に戻し、動き終わったらボタンを隠す */
function shut(s: Slide) {
  if (opened?.row === s.row) opened = null
  place(s, 0, SLIDE_MS)
  window.setTimeout(
    () => {
      if (opened?.row === s.row || moving?.row === s.row) return
      delete s.row.dataset.slid
      s.body.style.transition = ''
    },
    motionOK() ? SLIDE_MS : 0,
  )
}

export function closeSlide() {
  if (opened) shut(opened)
}

export const isOpenRow = (row: HTMLElement) => opened?.row === row
/** この指は、開いている行を閉じるために置いたものか */
export const isClosingTap = (pointerId: number) => closing === pointerId

/** 次のクリックを1回止める(キーボードで押したものは止めない)。until まで待っても来なければやめる */
function swallowClick() {
  const stop = (e: MouseEvent) => {
    if (e.detail === 0) return
    e.stopPropagation()
    e.preventDefault()
    off()
  }
  const off = () => {
    removeEventListener('click', stop, { capture: true })
    removeEventListener('pointerup', later)
    removeEventListener('pointercancel', later)
  }
  const later = () => window.setTimeout(off, TAP_MS)
  addEventListener('click', stop, { capture: true })
  addEventListener('pointerup', later)
  addEventListener('pointercancel', later)
  return later
}

export function beginSlide(row: HTMLElement, x: number) {
  const body = row.querySelector<HTMLElement>(':scope > .row-slide')
  const acts = body?.querySelector<HTMLElement>('.row-acts')
  if (!body || !acts) return false
  if (opened && opened.row !== row) closeSlide()
  const wasOpen = opened?.row === row
  row.dataset.slid = ''
  closeOnUp = null
  // ボタンの右端が行の右端にそろうまで
  const width = acts.offsetLeft + acts.offsetWidth - body.offsetWidth
  const from = wasOpen ? opened!.pulled : 0
  moving = { row, body, width, pulled: from, from, x0: x, wasOpen, trail: [{ x, t: performance.now() }] }
  return true
}

export function moveSlide(x: number) {
  const m = moving
  if (!m) return
  const t = performance.now()
  m.trail = [...m.trail.filter((p) => t - p.t < 80), { x, t }]
  place(m, Math.max(0, Math.min(m.width, m.from - (x - m.x0))))
}

/** 離した。cancelled は端末に取り上げられたとき(元の形へ) */
export function endSlide(cancelled = false) {
  const m = moving
  if (!m) return
  moving = null
  const [a, b] = [m.trail[0], m.trail[m.trail.length - 1]]
  // 止めてから離したときは、払ったことにしない
  const speed = performance.now() - b.t > 80 ? 0 : (b.x - a.x) / Math.max(1, b.t - a.t)
  const s: Slide = { row: m.row, body: m.body, width: m.width, pulled: m.pulled }
  if (!cancelled) swallowClick()()
  if (cancelled ? m.wasOpen : staysOpen({ pulled: m.pulled, width: m.width, speed, opened: m.wasOpen })) {
    opened = s
    place(s, m.width, SLIDE_MS)
  } else shut(s)
}

/** 開いている間の、ほかの所を押す・スクロールする、を見る(一覧の画面が1つ付ける) */
export function watchSlide() {
  const down = (e: PointerEvent) => {
    closing = null
    if (!opened) return
    const t = e.target as Element
    // ボタンはふつうに押せる
    if (opened.row.contains(t) && t.closest('.row-acts')) return
    closing = e.pointerId
    swallowClick()
    // 開いている行の上なら、右へ戻す動きになるかもしれないので、離すまで待つ
    if (opened.row.contains(t)) closeOnUp = e.pointerId
    else closeSlide()
  }
  const up = (e: PointerEvent) => {
    if (closeOnUp !== e.pointerId) return
    closeOnUp = null
    closeSlide()
  }
  const scroll = () => {
    if (!moving) closeSlide()
  }
  addEventListener('pointerdown', down, { capture: true })
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
  addEventListener('scroll', scroll, { passive: true })
  return () => {
    removeEventListener('pointerdown', down, { capture: true })
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
    removeEventListener('scroll', scroll)
    opened = moving = null
  }
}
