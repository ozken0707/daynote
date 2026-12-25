// 行を左へスライドして出す do・progress のボタンの動き。開くのは画面で1つだけ。
// 指に付いて動き、離したら開いた形か元の形へ(「視差効果を減らす」がオンなら付いてくる動きだけ残し、引きすぎも無し)。
// ほかの所を押す・縦にスクロールすると閉じ、そのタップでは何も起きない。
// いつスライドになるか・動きの値は gesture.ts と reorder.ts が決める。形は list.css の .row-slide・.row-acts。
import { motionOK } from '../ui/motion'
import { pullTo, settleOf, staysOpen } from './gesture'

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

const place = (s: Slide, pulled: number, transition = 'none') => {
  s.pulled = pulled
  s.body.style.transition = transition
  s.body.style.transform = pulled ? `translateX(${-pulled}px)` : ''
}
/** 離したあと、to まで動かす。かかる時間を返す */
const settle = (s: Slide, to: number, speed?: number) => {
  const { ms, ease } = settleOf(s.pulled, to, s.width, speed)
  const run = ms > 0 && motionOK()
  place(s, to, run ? `transform ${ms}ms ${ease}` : 'none')
  return run ? ms : 0
}

/** 元の形に戻し、動き終わったらボタンを隠す */
function shut(s: Slide, speed?: number) {
  if (opened?.row === s.row) opened = null
  const ms = settle(s, 0, speed)
  window.setTimeout(() => {
    if (opened?.row === s.row || moving?.row === s.row) return
    delete s.row.dataset.slid
    s.body.style.transition = ''
  }, ms)
}

export function closeSlide() {
  if (opened) shut(opened)
}

export const isOpenRow = (row: HTMLElement) => opened?.row === row
/** この指は、開いている行を閉じるために置いたものか */
export const isClosingTap = (pointerId: number) => closing === pointerId

/** 次のクリックを1回止める(キーボードで押したものは止めない)。until まで待っても来なければやめる */
export function swallowClick() {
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

/** x: スライドが始まった位置。down: 指を置いた位置と時刻(離すときの速さは、ここから測る) */
export function beginSlide(row: HTMLElement, x: number, down: { x: number; t: number }) {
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
  moving = { row, body, width, pulled: from, from, x0: x, wasOpen, trail: [down] }
  return true
}

export function moveSlide(x: number) {
  const m = moving
  if (!m) return
  const t = performance.now()
  m.trail = [...m.trail.filter((p) => t - p.t < 80), { x, t }]
  place(m, pullTo(m.from - (x - m.x0), m.width, motionOK()))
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
    settle(s, m.width, speed)
  } else shut(s, speed)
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
