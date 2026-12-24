// 追加・詳細シートの小さな手伝い。
import type { DateStr } from '../model/types'

/** 12/5 の形 */
export function md(d: DateStr) {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
}

/** メモ欄を中身に合わせて伸ばす(最低72px) */
export function grow(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.max(72, el.scrollHeight + 2)}px`
}

/** 日の並びを短く: 2つまで出し、残りは +1(12/26 · 12/30 +1) */
export function datesText(dates: readonly DateStr[]): string {
  const rest = dates.length - 2
  return dates.slice(0, 2).map(md).join(' · ') + (rest > 0 ? ` +${rest}` : '')
}

/** 詳細シートの進めた日。新しい順(1行に入らないとき、古い方から切れるように) */
export function progressedText(dates: readonly DateStr[]): string {
  return `進めた日 ${[...dates].sort().reverse().map(md).join(' · ')}`
}
