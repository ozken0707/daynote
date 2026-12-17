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
