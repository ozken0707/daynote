// 行をつまんで並べ替える動き(focus の編集シートと今日画面の繰り返しで同じものを使う)。
// つまんだ行は少し浮き(.lifting)、ほかの行がよけ、離すとその場に収まる。動かせるのは渡した行の中だけ。
import { motionOK, MOVE_EASE, MOVE_MS } from '../today/motion'

/** from 番目を to 番目へ動かした並び */
export function move<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}

/**
 * つまんだ行をどこへ入れるか。tops・heights はつまむ前の各行の位置と高さ、
 * dy はつまんだ行をどれだけ動かしたか。つまんだ行の真ん中が、ほかの行の真ん中に届いたら入れ替わる
 */
export function dropIndex(tops: number[], heights: number[], from: number, dy: number): number {
  const center = tops[from] + heights[from] / 2 + dy
  let to = from
  for (let i = 0; i < tops.length; i++) {
    if (i === from) continue
    const mid = tops[i] + heights[i] / 2
    // 一番端まで引いたときに端へ入れるよう、真ん中ちょうども越えたとみなす
    if (i < from && center <= mid) to = Math.min(to, i)
    if (i > from && center >= mid) to = Math.max(to, i)
  }
  return to
}

/**
 * 指(マウス)をどれだけ動かしたかから、つまんだ行の位置と入れる場所を決める。行の並びの外へは出さない。
 * 端まで引いたら端へ入れる(つまんだ行が端の行より高いと、真ん中に届かないため)
 */
export function liftTarget(tops: number[], heights: number[], from: number, rawDy: number): { dy: number; to: number } {
  const n = tops.length
  const min = tops[0] - tops[from]
  const max = tops[n - 1] + heights[n - 1] - (tops[from] + heights[from])
  const dy = Math.max(min, Math.min(max, rawDy))
  const to = dy >= max && max > 0 ? n - 1 : dy <= min && min < 0 ? 0 : dropIndex(tops, heights, from, dy)
  return { dy, to }
}

export type Lift = { els: HTMLElement[]; from: number; to: number; tops: number[]; heights: number[] }

/** つまむ。ほかの行はよけるときにすべるようにしておく */
export function beginLift(els: HTMLElement[], from: number): Lift {
  els.forEach((el, i) => {
    el.style.transition = i === from || !motionOK() ? 'none' : `transform ${MOVE_MS}ms ${MOVE_EASE}`
  })
  els[from].classList.add('lifting')
  return { els, from, to: from, tops: els.map((el) => el.offsetTop), heights: els.map((el) => el.offsetHeight) }
}

/** つまんだ行を rawDy だけ動かし、ほかの行をよけさせる */
export function placeLift(l: Lift, rawDy: number) {
  const { dy, to } = liftTarget(l.tops, l.heights, l.from, rawDy)
  l.to = to
  l.els[l.from].style.transform = `translateY(${dy}px)`
  const h = l.heights[l.from]
  l.els.forEach((el, i) => {
    if (i === l.from) return
    const shift = l.from < to && i > l.from && i <= to ? -h : to < l.from && i >= to && i < l.from ? h : 0
    el.style.transform = shift ? `translateY(${shift}px)` : ''
  })
}

/** つまんだ・よけた跡を消す */
export function clearLift(els: Iterable<HTMLElement>) {
  for (const el of els) {
    el.style.transition = ''
    el.style.transform = ''
    el.classList.remove('lifting')
  }
}

/** 動かさずに離した: つまんだ行を元の場所へ戻す */
export function returnLift(l: Lift) {
  const el = l.els[l.from]
  el.style.transition = motionOK() ? `transform ${MOVE_MS}ms ${MOVE_EASE}` : 'none'
  el.style.transform = ''
  window.setTimeout(() => clearLift(l.els), motionOK() ? MOVE_MS : 0)
}

/**
 * 新しい並びで描き直したあとに呼ぶ。ほかの行はもうよけた位置にいるので動かさず、
 * つまんだ行(key)だけを離したときの見た目の場所(fromTop)から収める
 */
export function settleLift(els: HTMLElement[], key: string, fromTop: number) {
  clearLift(els)
  const el = els.find((e) => e.dataset.key === key)
  if (el && motionOK()) {
    const delta = fromTop - el.getBoundingClientRect().top
    el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: MOVE_EASE })
  }
}
