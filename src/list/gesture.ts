// 行に触れた指が、長押しの並べ替え・左スライド・スクロールのどれになるかの決まり(仕様書「進める日」の「日を選ぶ」)。
// 決めるのはここだけ。reorder.ts が pointerdown から追い、ここに聞く。

/** 長押しはこれより動いたらやめる */
export const HOLD_SLOP_PX = 8
/** スライドが始まる横の動き */
export const SLIDE_START_PX = 10
/** 横の動きが縦のこの倍より大きいときだけスライド */
const SLIDE_RATIO = 1.3
/** 画面の左右のこの幅から始めた指には反応しない(Android の「戻る」に譲る) */
const EDGE_PX = 28
/** ボタンの幅のこの割合を越えて離したら開く */
const OPEN_RATIO = 0.35
/** これより速く払ったら、その向きへ開く・閉じる(px/ms) */
const FLICK_SPEED = 0.4

/** hold: まだ長押しになれる / wait: 長押しはもう無い、スライドはまだ決まらない / slide / none: スクロールなどに譲る */
export type Gesture = 'hold' | 'wait' | 'slide' | 'none'

/** slide: スライドできる行・指か。opened: もう開いているか(閉じているときは左へだけ動く) */
export function gestureOf(dx: number, dy: number, { slide, opened }: { slide: boolean; opened: boolean }): Gesture {
  if (Math.hypot(dx, dy) <= HOLD_SLOP_PX) return 'hold'
  if (!slide) return 'none'
  const sideways = Math.abs(dx) > Math.abs(dy) * SLIDE_RATIO
  if (Math.abs(dx) >= SLIDE_START_PX && sideways) return dx < 0 || opened ? 'slide' : 'none'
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
