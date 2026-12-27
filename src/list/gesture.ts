// 行に触れた指が、長押しの並べ替え・左スライド・右スライド・スクロールのどれになるかの決まり(仕様書「進める日」の「日を選ぶ」と「まとめて日を変える」)。
// 決めるのはここだけ。reorder.ts が pointerdown から追い、ここに聞く。
// スライドの手ざわりの値も、全部この下の定数にまとめる(動かすのは slide.ts)。

/** 長押しはこれより動いたらやめる */
export const HOLD_SLOP_PX = 8
/** スライドが始まる横の動き */
export const SLIDE_START_PX = 10
/** 横の動きが縦のこの倍より大きいときだけスライド */
const SLIDE_RATIO = 1.3
/** 画面の左右のこの幅から始めた指には反応しない(Android の「戻る」に譲る) */
const EDGE_PX = 28
/** ボタンの幅のこの割合を越えて離したら開く。開いているときは、右へこの割合を越えて戻したら閉じる */
const OPEN_RATIO = 0.22
/** これより速く払ったら、その向きへ開く・閉じる(px/ms) */
const FLICK_SPEED = 0.2
/** 離したあとの時間(ms)。ボタンの幅の全部なら MAX、残りが短いほど MIN に近づく */
const SETTLE_MIN_MS = 100
const SETTLE_MAX_MS = 200
/** 離したあとの動きの出だしの速さ(ならした速さの何倍か)。離した瞬間の指の速さに合わせ、この間に収める */
const SETTLE_SLOPE_MIN = 2
const SETTLE_SLOPE_MAX = 5
/** 開ききった先は、指の動きのこの割合だけ付いてくる */
const OVER_RATIO = 0.25
/** 引きすぎの一番遠い所(px) */
const OVER_MAX_PX = 24
/** 右へこれだけ引いて離すと、その行を選んで、まとめて日を変える状態が始まる */
export const PULL_PX = 44
/** 右へは、ここより先は重くなる(OVER_RATIO と同じ割合で、最大 PULL_OVER_MAX_PX) */
const PULL_FREE_PX = 56
const PULL_OVER_MAX_PX = 20
/** 離したあと、行が元の場所へ戻る時間 */
export const PULL_BACK_MS = 200

/** hold: まだ長押しになれる / wait: 長押しはもう無い、スライドはまだ決まらない / slide / pull: 右へ引いて選び始める / none: スクロールなどに譲る */
export type Gesture = 'hold' | 'wait' | 'slide' | 'pull' | 'none'

/**
 * slide: スライドできる行・指か。opened: もう開いているか(開いていれば右へは閉じるだけ)。
 * pull: 閉じている行を右へ引いて選び始められるか(カレンダーの一覧などでは付けず、右へは何も起きない)
 */
export function gestureOf(dx: number, dy: number, { slide, opened, pull = false }: { slide: boolean; opened: boolean; pull?: boolean }): Gesture {
  if (Math.hypot(dx, dy) <= HOLD_SLOP_PX) return 'hold'
  if (!slide) return 'none'
  const sideways = Math.abs(dx) > Math.abs(dy) * SLIDE_RATIO
  if (Math.abs(dx) >= SLIDE_START_PX && sideways) return dx < 0 || opened ? 'slide' : pull ? 'pull' : 'none'
  return Math.abs(dy) >= SLIDE_START_PX ? 'none' : 'wait'
}

/** 画面の端から始めた指ではないか */
export function clearOfEdge(x: number, width: number) {
  return x >= EDGE_PX && x <= width - EDGE_PX
}

/** 離したとき開いたままにするか。pulled: 左へ出ている幅、width: 全部開いた幅、speed: 離す直前の速さ(右が正) */
export function staysOpen({ pulled, width, speed, opened }: { pulled: number; width: number; speed: number; opened: boolean }) {
  if (Math.abs(speed) > FLICK_SPEED) return speed < 0
  return opened ? pulled > width * (1 - OPEN_RATIO) : pulled > width * OPEN_RATIO
}

/** 指に付いてくる位置。wanted: 指のとおりなら左へ出る幅。開ききった先は重くする(over が false ならそこで止める) */
export function pullTo(wanted: number, width: number, over: boolean) {
  if (wanted <= width) return Math.max(0, wanted)
  return width + (over ? Math.min((wanted - width) * OVER_RATIO, OVER_MAX_PX) : 0)
}

/** 右へ引いた行の位置。wanted: 指のとおりなら右へ出る幅。over が false なら、重くなる所で止める */
export function pullRight(wanted: number, over: boolean) {
  if (wanted <= PULL_FREE_PX) return Math.max(0, wanted)
  return PULL_FREE_PX + (over ? Math.min((wanted - PULL_FREE_PX) * OVER_RATIO, PULL_OVER_MAX_PX) : 0)
}

/** 右へ by 引いたときの、丸の濃さ(四角はその分薄れる)と大きさ、黒くなったか */
export function pullDot(by: number) {
  const share = Math.min(1, by / PULL_PX)
  return { share, scale: 0.6 + 0.4 * share, on: by >= PULL_PX }
}

/**
 * 離したあと、from から to へ動く時間と形。speed: 離す直前の速さ(px/ms、右が正)。
 * 出だしの傾きを指の速さに合わせて、離した所で止まって見えないようにし、最後だけゆるめる
 */
export function settleOf(from: number, to: number, width: number, speed = 0) {
  const rest = Math.abs(to - from)
  if (!rest) return { ms: 0, ease: 'linear' }
  const ms = Math.round(SETTLE_MIN_MS + (SETTLE_MAX_MS - SETTLE_MIN_MS) * Math.min(1, rest / width))
  // 左へ出る幅が増える向きは、指では左(負)
  const along = to > from ? -speed : speed
  const slope = Math.min(SETTLE_SLOPE_MAX, Math.max(SETTLE_SLOPE_MIN, (along * ms) / rest))
  return { ms, ease: `cubic-bezier(.2,${+(0.2 * slope).toFixed(3)},.3,1)` }
}
