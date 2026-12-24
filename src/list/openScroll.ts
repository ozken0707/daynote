// たたんだ見出しを押して開いたときに、中身が見える所まで画面を送る(week の no day)。
import { FOLD_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'

/**
 * 画面を動かす量(下へ送るなら正)。中身が limit(+ の上の端)までに収まるなら動かさない。収まらなければ、見出しを画面の上から3分の1へ。
 * 見出しがもうそれより上にあれば動かさない。2列で列の止まる位置が変わり、見出しが画面の上へ出てしまったときだけは戻す
 */
export function openScroll(p: { headTop: number; bodyBottom: number; limit: number; height: number }) {
  if (p.bodyBottom <= p.limit && p.headTop >= 0) return 0
  const by = Math.round(p.headTop - p.height / 3)
  return by > 0 || p.headTop < 0 ? by : 0
}

const STOPS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

/**
 * ページをその位置へすべらせる(たたむ動きと同じ長さ)。「視差効果を減らす」ならすぐ移す。
 * 開く動きの間はページがまだ短く、ふつうの smooth では行き先が手前で切れるので、毎回の描画で位置を決める。触られたら止める
 */
export function glideTo(top: number) {
  if (!motionOK()) {
    scrollTo(0, top)
    return
  }
  const from = scrollY
  /** 最初の描画の時刻(伸びる動きと同じ所から測る) */
  let t0: number | undefined
  let id = 0
  const stop = () => {
    cancelAnimationFrame(id)
    for (const s of STOPS) removeEventListener(s, stop)
  }
  const step = (now: number) => {
    t0 ??= now
    // 最後の1回は、伸びる動きが終わったあと(少し余分に待つ)
    const t = (now - t0) / FOLD_MS
    const p = Math.min(1, t)
    scrollTo(0, from + (top - from) * (1 - (1 - p) ** 3))
    if (t < 1.4) id = requestAnimationFrame(step)
    else stop()
  }
  for (const s of STOPS) addEventListener(s, stop, { passive: true })
  id = requestAnimationFrame(step)
}
