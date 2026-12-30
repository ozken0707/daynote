// 画面の幅で3つの形にする区切り(仕様書「画面の幅で3つの形にする」)。JS ではここだけを使う。
// CSS の @media には数値を書くしかないので、同じ値を書き、そこに「media.ts と同じ」と書いておく。
// - 600px 未満: スマホの形(下のタブ、1列)
// - 600〜899px: 左のタブの列、中身は1列(Mac のウィンドウを左右半分にした幅など)
// - 900px 以上: 左のタブの列、2列(メモは3列)
// - 今日画面の予定(大きな日付の右)だけは 700px と 1100px でも形を変える
// - カレンダー画面だけは 1120px 以上で、表の右に一覧を置く

import { useSyncExternalStore } from 'react'

/** 左のタブの列にする(幅は app/gridLine.ts の gridOf) */
export const SIDE = '(min-width: 600px)'
/** 2列(今日・すべて)、メモは3列 */
export const COLS = '(min-width: 900px)'
/** 今日画面の予定の列で、終わりの時刻も出す */
export const PLAN_ENDS = '(min-width: 700px)'
/** 今日画面で、曜日と1週間の帯の間に予定の列を置く(COLS からここまでは、せまいのでスマホと同じ2段) */
export const PLAN_COLUMN = '(min-width: 1100px)'
/** カレンダー画面で、選んだ日の一覧を表の右に置く */
export const ASIDE = '(min-width: 1120px)'
/** マウス(カーソル)で使う端末。カーソルを置くと出る名前・入力欄に先にカーソルを置く、など */
export const MOUSE = '(hover: hover) and (pointer: fine)'

/** 今その形か */
export const matches = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches

/** 今その形か。幅が変わったら描き直す */
export function useMatches(q: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(q)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => matches(q),
    () => false,
  )
}
