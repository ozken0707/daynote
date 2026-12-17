// 動きの共通の決まり。端末の「視差効果を減らす」がオンなら何も動かさない(仕様書「動きの決まり」)。

import { DROP_EASE, DROP_MS, DROP_PX } from './durations'

const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

export function motionOK() {
  return !reduceQuery?.matches
}


// 追加したものが「少し上から落ちてきて行の位置で止まる」ための目印。
// 追加した側が行の key を置き、一覧がその行を初めて描いたときに受け取って落とす。
let pendingDrop: { key: string; delay: number; until: number } | null = null

/** delay: シートが閉じ終わるまで待つ時間(ms) */
export function expectDrop(key: string, delay = 0) {
  pendingDrop = { key, delay, until: Date.now() + 5000 }
}

/** その行を落とすなら待つ時間を返す(1回だけ) */
export function takeDrop(key: string): number | null {
  if (!pendingDrop || pendingDrop.key !== key) return null
  const { delay, until } = pendingDrop
  pendingDrop = null
  return Date.now() > until ? null : delay
}

/** 行を少し上から落として止める(視差効果を減らす設定なら何もしない) */
export function dropIn(el: HTMLElement, delay: number) {
  if (!motionOK()) return
  el.animate(
    [
      { transform: `translateY(-${DROP_PX}px)`, opacity: 0 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: DROP_MS, delay, easing: DROP_EASE, fill: 'backwards' },
  )
}
