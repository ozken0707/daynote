// 背景の方眼(24px)に合わせる計算(仕様書「方眼はどの画面でも固定する」)。方眼は画面の左と上の端から24pxごとで、動かない。
// 合わせるのは表のほう(カレンダーと week の時間割)。計る所は useGridLine.ts。表示はしない。

/** 方眼の1マス(tokens.css の --grid-size と同じ) */
export const GRID = 24

/** at より後ろで(ちょうどでもよい)最初の線 */
export const nextLine = (at: number) => Math.ceil(at / GRID) * GRID

/**
 * 線に合わせるためにずらす量。at は元の位置(画面の端から)、min はずらしてよい一番小さい量。
 * 許すのは min から24px分(min 以上 min+24 未満)なので、答えはいつも1つに決まる
 */
export const lineShift = (at: number, min: number) => nextLine(at + min) - at
