// 行を左へスライドして出す do・progress のボタンの動きと、右へ引いて選び始める動き。開くのは画面で1つだけ。
// 指に付いて動き、離したら開いた形か元の形へ(「視差効果を減らす」がオンなら付いてくる動きだけ残し、引きすぎも無し)。
// ほかの所を押す・縦にスクロールすると閉じ、そのタップでは何も起きない。
// いつスライドになるか・動きの値は gesture.ts と reorder.ts が決める。形は list.css の .row-slide・.row-acts。
import { motionOK } from '../ui/motion'
import { makePickDot } from '../pick/pickDot'
import { MOVE_EASE } from '../today/motion'
import { buzz } from './buzz'
import { PULL_BACK_MS, pullDot, pullRight, pullTo, settleOf, staysOpen } from './gesture'

/** 離したあとのクリックを止めておく時間 */
const TAP_MS = 120

type Slide = { row: HTMLElement; body: HTMLElement; width: number; pulled: number }

/** 開いている行 */
let opened: Slide | null = null
/** 指で動かしている行 */
let moving: (Slide & { from: number; x0: number; wasOpen: boolean; trail: { x: number; t: number }[] }) | null = null
/** 右へ引いている行。check は四角(week には無い) */
let pulling: { row: HTMLElement; body: HTMLElement; check: HTMLElement | null; dot: HTMLElement; x0: number; by: number; buzzed: boolean; onSelect: () => void } | null = null
/** 四角の無い行(week)で、丸を出す所(行の左の端から丸の左の端まで)と、選び始めたとき題名が右へ寄る幅(丸14px+間10px) */
const DOT_LEFT_PX = 28
const DOT_SPACE_PX = 24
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
    if (opened?.row === s.row || moving?.row === s.row || pulling?.row === s.row) return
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

/** 右へ引き始めた。x: 引き始めた位置。onSelect: 選んで始める(その場で描き直すこと) */
export function beginPull(row: HTMLElement, x: number, onSelect: () => void) {
  const body = row.querySelector<HTMLElement>(':scope > .row-slide')
  if (!body) return false
  closeSlide()
  // 前に引いて戻る途中なら、そこから始め直す
  body.querySelector('.pick-dot.pulling')?.remove()
  const check = body.querySelector<HTMLElement>(':scope > .check')
  const dot = makePickDot()
  dot.style.left = `${check ? check.offsetLeft : 2 - DOT_LEFT_PX}px`
  dot.style.top = check ? `${check.offsetTop}px` : 'calc(50% - 7px)'
  body.append(dot)
  if (check) check.style.transition = 'none'
  row.dataset.pull = ''
  pulling = { row, body, check, dot, x0: x, by: 0, buzzed: false, onSelect }
  movePull(x)
  return true
}

function movePull(x: number) {
  const p = pulling!
  p.by = pullRight(x - p.x0, motionOK())
  const { share, scale, on } = pullDot(p.by)
  p.body.style.transition = 'none'
  p.body.style.transform = `translateX(${p.by}px)`
  p.dot.style.opacity = String(share)
  p.dot.style.transform = `scale(${scale})`
  p.dot.classList.toggle('on', on)
  if (p.check) p.check.style.opacity = String(1 - share)
  if (on && !p.buzzed) {
    p.buzzed = true
    buzz()
  }
}

/** 離した。黒い丸まで引いてあれば、その行を選んで始める。行は0.2秒で元の場所へ戻る */
function endPull(cancelled: boolean) {
  const p = pulling!
  pulling = null
  if (!cancelled) swallowClick()()
  const { row, body, check, dot } = p
  const back = motionOK() ? `${PULL_BACK_MS}ms ${MOVE_EASE}` : ''
  if (!cancelled && pullDot(p.by).on) {
    p.onSelect()
    // ここで行の丸に入れ替わる。week は題名が右へ寄った分だけ戻しておき、見えていた場所から続ける
    dot.remove()
    body.style.transform = `translateX(${check ? p.by : p.by - DOT_SPACE_PX}px)`
  } else if (back) {
    dot.style.transition = `opacity ${back}, transform ${back}`
    if (check) check.style.transition = `opacity ${back}`
    dot.getBoundingClientRect()
    dot.style.opacity = '0'
    dot.style.transform = 'scale(0.6)'
  }
  if (check) check.style.opacity = ''
  body.getBoundingClientRect()
  body.style.transition = back && `transform ${back}`
  body.style.transform = ''
  window.setTimeout(
    () => {
      dot.remove()
      if (pulling?.row === row) return
      delete row.dataset.pull
      if (opened?.row === row || moving?.row === row) return
      body.style.transition = ''
      if (check) check.style.transition = ''
    },
    back ? PULL_BACK_MS : 0,
  )
}

export function moveSlide(x: number) {
  if (pulling) return movePull(x)
  const m = moving
  if (!m) return
  const t = performance.now()
  m.trail = [...m.trail.filter((p) => t - p.t < 80), { x, t }]
  place(m, pullTo(m.from - (x - m.x0), m.width, motionOK()))
}

/** 離した。cancelled は端末に取り上げられたとき(元の形へ)。x: 離した位置(右へ引いたとき、速く払っても離した所で決める) */
export function endSlide(cancelled = false, x?: number) {
  if (pulling) {
    if (x !== undefined && !cancelled) movePull(x)
    return endPull(cancelled)
  }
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
    opened = moving = pulling = null
  }
}
