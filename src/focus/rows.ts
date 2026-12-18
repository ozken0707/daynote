// focus 編集シートの行(仕様書「focus 編集シート」「メモ・focus・テーマ」)。
// シートでは1行をそのままの字(# 付き)で持ち、閉じるときに focus.md の形に直す。
import { parseFocus } from '../model/files'
import type { FocusLine } from '../model/types'

/** focus.md の行 → シートの行の字 */
export const toRows = (lines: FocusLine[]) => lines.map((l) => (l.heading ? `# ${l.text}` : l.text))

/** シートの行の字 → focus.md の行。空の行と # だけの行は落とし、行の中の改行は行を分ける */
export const fromRows = (rows: string[]) => parseFocus(rows.join('\n')).filter((l) => l.text.trim() !== '')

/** # で始まる行は小見出し */
export const isHeading = (raw: string) => raw.startsWith('#')

/** from 番目を to 番目へ動かした並び */
export function move<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}

/**
 * つまんだ行をどこへ入れるか。tops・heights はつまむ前の各行の位置と高さ、
 * dy はつまんだ行をどれだけ動かしたか。つまんだ行の真ん中が、ほかの行の真ん中に届いたら入れ替わる
 */
export function dropIndex(tops: number[], heights: number[], from: number, dy: number): number {
  const center = tops[from] + heights[from] / 2 + dy
  let to = from
  for (let i = 0; i < tops.length; i++) {
    if (i === from) continue
    const mid = tops[i] + heights[i] / 2
    // 一番端まで引いたときに端へ入れるよう、真ん中ちょうども越えたとみなす
    if (i < from && center <= mid) to = Math.min(to, i)
    if (i > from && center >= mid) to = Math.max(to, i)
  }
  return to
}

/**
 * 行の中の Enter: 改行せずに打ち終える。日本語の変換を確定する Enter(isComposing・keyCode 229)は打ち終えない。
 * Shift+Enter も改行にはしない(1行1つのため)
 */
export function isRowEnter(e: { key: string; nativeEvent: { isComposing?: boolean; keyCode?: number } }) {
  return e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229
}
