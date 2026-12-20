// 画面の幅で3つの形にする区切り(仕様書「画面の幅で3つの形にする」)。JS ではここだけを使う。
// CSS の @media には数値を書くしかないので、同じ値を書き、そこに「media.ts と同じ」と書いておく。
// - 600px 未満: スマホの形(下のタブ、1列)
// - 600〜899px: 左のタブの列、中身は1列(Mac のウィンドウを左右半分にした幅など)
// - 900px 以上: 左のタブの列、2列(メモは3列)

/** 左のタブの列(72px)にする */
export const SIDE = '(min-width: 600px)'
/** 2列(今日・すべて)、メモは3列 */
export const COLS = '(min-width: 900px)'
/** マウス(カーソル)で使う端末。カーソルを置くと出る名前・入力欄に先にカーソルを置く、など */
export const MOUSE = '(hover: hover) and (pointer: fine)'

/** 今その形か */
export const matches = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches
