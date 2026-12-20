// 行をつまんで並べ替える動き(focus の編集シート・今日画面・すべて画面・詳細シートの子で同じものを使う)。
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

/**
 * 持ち上げている間の自動スクロール。y が見えている範囲(top〜bottom)の端から edge の幅に入ったら、
 * 端に近いほど速く(1回で speed まで)その向きへスクロールする量。外へ出ても speed のまま
 */
export function edgeStep(y: number, top: number, bottom: number, edge = 64, speed = 14): number {
  const up = y - (top + edge)
  const down = y - (bottom - edge)
  if (up < 0) return Math.max(-speed, up / 4)
  if (down > 0) return Math.min(speed, down / 4)
  return 0
}

/**
 * つまんでいる間の形。els は動かす単位の先頭の行、blocks はいっしょに動く行のまとまり
 * (今日画面で親を持ち上げたら、下に字下げして出している子もいっしょに動く)
 */
export type Lift = { els: HTMLElement[]; blocks: HTMLElement[][]; from: number; to: number; tops: number[]; heights: number[] }

const bottomOf = (b: HTMLElement[]) => b[b.length - 1].offsetTop + b[b.length - 1].offsetHeight

/** つまむ。ほかの行はよけるときにすべるようにしておく */
export function beginLift(els: HTMLElement[], from: number, blocks: HTMLElement[][] = els.map((el) => [el])): Lift {
  blocks.forEach((b, i) =>
    b.forEach((el) => {
      el.style.transition = i === from || !motionOK() ? 'none' : `transform ${MOVE_MS}ms ${MOVE_EASE}`
    }),
  )
  blocks[from].forEach((el, i) => el.classList.add(i === 0 ? 'lifting' : 'lifting-follow'))
  return {
    els,
    blocks,
    from,
    to: from,
    tops: blocks.map((b) => b[0].offsetTop),
    heights: blocks.map((b) => bottomOf(b) - b[0].offsetTop),
  }
}

const shiftBlock = (b: HTMLElement[], y: number) => b.forEach((el) => (el.style.transform = y ? `translateY(${y}px)` : ''))

/** つまんだ行を rawDy だけ動かし、ほかの行をよけさせる */
export function placeLift(l: Lift, rawDy: number) {
  const { dy, to } = liftTarget(l.tops, l.heights, l.from, rawDy)
  l.to = to
  l.blocks[l.from].forEach((el) => (el.style.transform = `translateY(${dy}px)`))
  const h = l.heights[l.from]
  l.blocks.forEach((b, i) => {
    if (i === l.from) return
    const shift = l.from < to && i > l.from && i <= to ? -h : to < l.from && i >= to && i < l.from ? h : 0
    shiftBlock(b, shift)
  })
}

/** つまんだ・よけた跡を消す */
export function clearLift(els: Iterable<HTMLElement>) {
  for (const el of els) {
    el.style.transition = ''
    el.style.transform = ''
    el.classList.remove('lifting', 'lifting-follow')
  }
}

/** 動かさずに離した: つまんだ行を元の場所へ戻す */
export function returnLift(l: Lift) {
  for (const el of l.blocks[l.from]) {
    el.style.transition = motionOK() ? `transform ${MOVE_MS}ms ${MOVE_EASE}` : 'none'
    el.style.transform = ''
  }
  window.setTimeout(() => clearLift(l.blocks.flat()), motionOK() ? MOVE_MS : 0)
}

/**
 * 新しい並びで描き直したあとに呼ぶ。ほかの行はもうよけた位置にいるので動かさず、
 * つまんだ行(key)だけを離したときの見た目の場所(fromTop)から収める。follow はいっしょに動く行(親の下の子)
 */
export function settleLift(els: HTMLElement[], key: string, fromTop: number, follow: (el: HTMLElement) => HTMLElement[] = () => []) {
  clearLift(els)
  const el = els.find((e) => (e.dataset.move ?? e.dataset.key) === key)
  if (el && motionOK()) {
    const delta = fromTop - el.getBoundingClientRect().top
    for (const x of [el, ...follow(el)]) {
      x.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: MOVE_EASE })
    }
  }
}
