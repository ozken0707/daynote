// こちらで直した focus.md・themes.yaml・repeat-order.yaml が、もう1台の後からの直しに負けて置き換わったときの帯の文(元に戻すは付けない)
import { compareRepeats, parseRepeatOrder } from '../model/repeatOrder'
import type { Repeat } from '../model/types'

export const REPLACED_TEXT = {
  focus: 'focus を別の端末の内容に合わせました',
  themes: 'テーマを別の端末の内容に合わせました',
  repeatOrder: '並び順を別の端末の内容に合わせました',
} as const

/** 画面に出ている繰り返しの行。group は同じ見出しの中のまとまり(今日画面の未完了・完了など) */
export type ShownRepeat = { id: string; group?: string }

/**
 * 並び順が置き換わったとき、今見ている画面の並びが実際に変わるか。
 * 画面に出ている繰り返しを、見出し・まとまりごとに前の並びと新しい並びで並べてくらべる
 */
export function shownOrderChanged(shown: ShownRepeat[], repeats: Repeat[], beforeText: string, afterText: string): boolean {
  let before, after
  try {
    before = compareRepeats(parseRepeatOrder(beforeText))
    after = compareRepeats(parseRepeatOrder(afterText))
  } catch {
    return true
  }
  const byId = new Map(repeats.map((r) => [r.id, r]))
  const parts = new Map<string, Repeat[]>()
  for (const s of shown) {
    const r = byId.get(s.id)
    if (!r) continue
    const k = `${r.section}:${s.group ?? ''}`
    parts.set(k, [...(parts.get(k) ?? []), r])
  }
  for (const list of parts.values()) {
    const a = [...list].sort(before).map((r) => r.id)
    const b = [...list].sort(after).map((r) => r.id)
    if (a.join('\n') !== b.join('\n')) return true
  }
  return false
}
