// 動きの共通の決まり。端末の「視差効果を減らす」がオンなら何も動かさない(仕様書「動きの決まり」)。

import { DROP_EASE, DROP_MS, DROP_PX, FADE_OUT_MS } from './durations'

const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

export function motionOK() {
  return !reduceQuery?.matches
}

/** いま見えている位置と濃さを返し、前の動きをやめる。途中で押し替えたとき、そこから次の動きを続ける */
export function takeLook(el: HTMLElement): Keyframe {
  const { transform, opacity } = getComputedStyle(el)
  for (const a of el.getAnimations()) a.cancel()
  return { transform, opacity }
}

// 追加したものが「少し上から落ちてきて行の位置で止まる」ための目印。
// 追加した側が行の key を置き、一覧がその行を初めて描いたときに受け取って落とす。
let pendingDrop: { keys: string[]; delay: number; until: number } | null = null

/** keys: 落とす行(week 画面では1度に何行も出る)。delay: シートが閉じ終わるまで待つ時間(ms) */
export function expectDrop(keys: string | string[], delay = 0) {
  pendingDrop = { keys: [keys].flat(), delay, until: Date.now() + 5000 }
}

/** その行を落とすなら待つ時間を返す(1回だけ。同じ描き直しで出た行は、まとめて落とす) */
export function takeDrop(key: string): number | null {
  const p = pendingDrop
  if (!p?.keys.includes(key)) return null
  queueMicrotask(() => {
    if (pendingDrop === p) pendingDrop = null
  })
  return Date.now() > p.until ? null : p.delay
}

/** 行を少し上から落として止める(視差効果を減らす設定なら何もしない)。px: 落ちてくる高さ(カレンダーのマスの中は低くする) */
export function dropIn(el: HTMLElement, delay: number, px = DROP_PX) {
  if (!motionOK()) return
  el.animate(
    [
      { transform: `translateY(-${px}px)`, opacity: 0 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: DROP_MS, delay, easing: DROP_EASE, fill: 'backwards' },
  )
}

/**
 * 消した行: 0.2秒で薄くなる(下の行が詰まる動きは一覧の側)。
 * 一覧からはすぐ消えるので、同じ場所に写しを置いて薄くする
 */
export function fadeOutGhost(el: HTMLElement) {
  if (!motionOK()) return
  const r = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  // 写しは行として数えない(押せず、読み上げもしない)
  ghost.removeAttribute('data-key')
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', pointerEvents: 'none', zIndex: '5' })
  // 見た目の決まりが親の場所に付いていることがあるので、画面の一番外の箱に置く
  // シートの中の行はシートの中に置く(シートより下に隠れないように)
  ;(el.closest<HTMLElement>('[role="dialog"]') ?? el.closest('main')?.parentElement ?? document.body).appendChild(ghost)
  // 半分のシートの小窓(translate がある)の中では、fixed の基準が画面ではなくシートになるので、ずれた分を直す
  const g = ghost.getBoundingClientRect()
  if (g.left !== r.left) ghost.style.left = `${2 * r.left - g.left}px`
  if (g.top !== r.top) ghost.style.top = `${2 * r.top - g.top}px`
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT_MS, fill: 'forwards' }).onfinish = () => ghost.remove()
}
