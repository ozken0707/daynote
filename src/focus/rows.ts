// focus 編集シートの書きかけ(仕様書「focus 編集シート」)。画面に触らない所だけ。
// 一覧と中身の画面は、1つの書きかけ(上の行・題名と中身・足す欄の字)を一緒に持ち、save のときに focus.md の形に直す。
import { inlineText, parseMarkdown, type Block } from '../memo/mdParse'
import { NO_FOCUS, parseFocus, serializeFocus } from '../model/focus'
import { titleText, typedTitle } from '../model/files'
import type { Focus } from '../model/types'

/** was: 最後に決まった字(開いたとき・欄を離れたとき)。変えたかを見る */
export type TopRow = { key: string; text: string; was: string }
export type TopicRow = { key: string; title: string; body: string; was: string }
export type Draft = { top: TopRow[]; topics: TopicRow[]; add: string }

export const topRow = (key: string, text: string): TopRow => ({ key, text, was: text })
export const topicRow = (key: string, title: string, body = ''): TopicRow => ({ key, title, body, was: title })

export const openDraft = (focus: Focus, newKey: () => string): Draft => ({
  top: focus.top.map((text) => topRow(newKey(), text)),
  topics: focus.topics.map((t) => topicRow(newKey(), t.title, t.body)),
  add: '',
})

const plainOf = ({ top, topics }: Draft) => JSON.stringify([top.map((r) => r.text), topics.map((t) => [t.title, t.body])])
/** 開いたときから変わったか。足す欄に打っただけでも変わったと数える */
export const isDirty = (draft: Draft, first: Draft) => draft.add.trim() !== '' || plainOf(draft) !== plainOf(first)

/** 足す欄の字を入れる。# 1つなら題名の一番上、ほかは上の行の一番上。空と「#」だけなら null */
export function addTyped(draft: Draft, key: string): { draft: Draft; topic: boolean } | null {
  const title = typedTitle(draft.add)
  if (!draft.add.trim() || title === '') return null
  const rest = { ...draft, add: '' }
  return title === null
    ? { draft: { ...rest, top: [topRow(key, draft.add), ...draft.top] }, topic: false }
    : { draft: { ...rest, topics: [topicRow(key, title), ...draft.topics] }, topic: true }
}

/**
 * 上の行の欄を離れたとき: 頭の # を1つにしていたら、題名の一番上へ移す。字を変えていなければ動かさない(前からある「#旅行」など)。
 * 何行も貼ってあれば、最初の題名より上は上の行に残し、下はその題名の中身にする
 */
export function settleRow(draft: Draft, key: string): Draft {
  const row = draft.top.find((r) => r.key === key)
  if (!row || row.text === row.was) return draft
  const lines = row.text.split(/\r\n?|\n/)
  const at = lines.findIndex((l) => typedTitle(l))
  if (at < 0) return { ...draft, top: draft.top.map((r) => (r === row ? topRow(key, r.text) : r)) }
  const above = lines.slice(0, at).join('\n')
  const kept = above.trim() !== ''
  return {
    ...draft,
    top: draft.top.flatMap((r) => (r !== row ? [r] : kept ? [topRow(key, above)] : [])),
    topics: [topicRow(kept ? `${key}-title` : key, typedTitle(lines[at])!, lines.slice(at + 1).join('\n')), ...draft.topics],
  }
}

/** 題名を変えていれば、頭の「# 」を外す(メモの題名の欄と同じ) */
const titleOf = (t: TopicRow) => (t.title === t.was ? t.title : titleText(t.title)).trim()

/**
 * save するときの中身。足す欄に打ったままの字と、欄を離れていない行も入れる。題名も中身も空なら落とす。
 * noTitle: 題名が空で中身がある題名(あれば書かない)。keys は、書く題名のそれぞれが書きかけのどれか
 */
export function finish(draft: Draft): { focus: Focus; keys: string[]; noTitle: string | null } {
  let d = draft.top.reduceRight((acc, r) => settleRow(acc, r.key), draft)
  d = addTyped(d, 'typed')?.draft ?? d
  const noTitle = d.topics.find((t) => !titleOf(t) && t.body.trim())?.key ?? null
  if (noTitle) return { focus: NO_FOCUS, keys: [], noTitle }
  const topics = d.topics.filter(titleOf)
  const focus = parseFocus(serializeFocus({ top: d.top.map((r) => r.text), topics: topics.map((t) => ({ title: titleOf(t), body: t.body })) }))
  return { focus, keys: topics.map((t) => t.key), noTitle }
}

/** 並べ替えで離したあとの並び。keys はその組の新しい順 */
export function inOrder<T extends { key: string }>(rows: T[], keys: string[]): T[] {
  const at = new Map(rows.map((r) => [r.key, r]))
  return keys.map((k) => at.get(k)).filter((r): r is T => !!r)
}

function lineOf(b: Block): string {
  if (b.type === 'h') return inlineText(b.inl)
  if (b.type === 'ul' || b.type === 'ol') return inlineText(b.items[0].inl)
  if (b.type === 'code') return b.text.split('\n').find((l) => l.trim())?.trim() ?? ''
  return b.type === 'hr' ? '' : (b.lines.map(inlineText).find((l) => l.trim()) ?? '')
}
/** 題名の行の2段目: 中身の最初の行。記号と飾りは外す。無ければ空 */
export function firstLine(body: string): string {
  for (const b of parseMarkdown(body)) {
    const line = lineOf(b).trim()
    if (line) return line
  }
  return body.trim().split('\n')[0]
}

// 並べ替えの計算は今日画面の繰り返しと同じ部品(src/list/lift.ts)
export { dropIndex, move } from '../list/lift'

/**
 * 行の中の Enter: 改行せずに打ち終える。日本語の変換を確定する Enter(isComposing・keyCode 229)は打ち終えない。
 * Shift+Enter も改行にはしない(1行1つのため)
 */
export function isRowEnter(e: { key: string; nativeEvent: { isComposing?: boolean; keyCode?: number } }) {
  return e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229
}
