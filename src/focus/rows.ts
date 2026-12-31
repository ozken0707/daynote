// focus 編集シートの行(仕様書「focus 編集シート」「メモ・focus・テーマ」)。
// シートでは1行をそのままの字(# 付き)で持ち、閉じるときに focus.md の形に直す。
import { parseFocus, serializeFocus } from '../model/focus'
import type { Focus } from '../model/types'

/** focus.md の中身 → シートの行の字(ファイルの字のまま。空の行は出さない) */
export const toRows = (focus: Focus) => serializeFocus(focus).split('\n').filter((l) => l)

/** シートの行の字 → focus.md の中身。行の中の改行は行を分ける */
export const fromRows = (rows: string[]) => parseFocus(rows.join('\n'))

/** # で始まる行は小見出し */
export const isHeading = (raw: string) => raw.startsWith('#')

// 並べ替えの計算は今日画面の繰り返しと同じ部品(src/list/lift.ts)
export { dropIndex, move } from '../list/lift'

/**
 * 行の中の Enter: 改行せずに打ち終える。日本語の変換を確定する Enter(isComposing・keyCode 229)は打ち終えない。
 * Shift+Enter も改行にはしない(1行1つのため)
 */
export function isRowEnter(e: { key: string; nativeEvent: { isComposing?: boolean; keyCode?: number } }) {
  return e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229
}
