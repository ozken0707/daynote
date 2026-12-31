// たたむ・開くで動かす高さ(仕様書「たたむ・開く」)。動かすのは画面に見えている分だけなので、長い中身でも同じ0.24秒で動かせる。
// 前半は画面に触らない計算、後半は動きを付ける所が一緒に使うもの。

type Span = {
  /** 今の高さ */
  from: number
  /** 終わりの高さ(全部) */
  to: number
  /** 箱の上の端(画面の上から) */
  top: number
  /** 画面の高さ */
  screen: number
  /** 見える下の端が動きの途中で変わる所(シートの中、画面も一緒に送られる所)。画面1つ分の高さまでにする */
  floats?: boolean
}

/**
 * 動かす高さの、始まりと終わり。画面の下の端より先は動かさない(伸び終わったら高さの指定を外し、縮むときは先に切り詰める)。
 * 切り詰めても、見えている形は変わらない。始まりと終わりが同じなら、見える所は何も動かない
 */
export function seenSpan({ from, to, top, screen, floats }: Span): [number, number] {
  const room = Math.max(0, screen - (floats ? Math.min(0, top) : top))
  return to > from ? [from, Math.min(to, Math.max(from, room))] : [Math.min(from, Math.max(to, room)), to]
}

/** 下の端(bottom)が画面の下へはみ出している分 */
export const overScreen = (bottom: number, screen: number) => Math.max(0, bottom - screen)

/** 画面の中の場所と、見えている高さ(動いている途中なら、その高さ) */
export function boxOf(el: Element) {
  const { top, height } = el.getBoundingClientRect()
  return { top, height }
}

/**
 * 押した直後に呼ぶ。次に描くまで、ページを今より短くしない。
 * 中身を替えてから動きを付けるまでの間に高さを測ると、短くなったページに合わせてスクロールの位置が戻ってしまうため
 */
export function pinPage() {
  const root = document.documentElement
  root.style.minHeight = `${root.scrollHeight}px`
  requestAnimationFrame(() => {
    root.style.minHeight = ''
  })
}
