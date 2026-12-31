// 今日画面の focus の計算(仕様書「focus の題名と中身」)。画面に触らない所だけ。
import { checkAt, flipCheck } from '../memo/build'
import { inlineText, parseInline, parseMarkdown } from '../memo/mdParse'
import { readFocus, subHeading } from '../model/focus'
import type { Focus, FocusTopic } from '../model/types'

const plain = (s: string) => inlineText(parseInline(s))

/** たたんだ1行: 題名を · でつなぎ、上の行があればその件数。中身と小見出しは数えない(小見出ししか無いときだけ、その字を出す) */
export function focusSummary({ top, topics }: Focus): string {
  const subs = top.map(subHeading)
  const count = subs.filter((s) => s === null).length
  const out = [...topics.map((t) => plain(t.title)), ...(count ? [`${count}件`] : [])]
  return (out.length ? out : subs.map((s) => plain(s ?? ''))).join(' · ')
}

// ---- どの題名か ----

/** 題名の字と、同じ名前の中で上から何番目か(0から) */
export type TopicRef = { title: string; nth: number }

export function refOf(topics: FocusTopic[], i: number): TopicRef {
  const { title } = topics[i]
  return { title, nth: topics.slice(0, i).filter((t) => t.title === title).length }
}

/** その題名の場所。無ければ -1 */
export function findTopic(topics: FocusTopic[], ref: TopicRef): number {
  let n = 0
  return topics.findIndex((t) => t.title === ref.title && n++ === ref.nth)
}

/** 見せる題名: 覚えている題名(同じ名前が減っていたら、その名前の一番下)。無くなっていたら一番上 */
export function shownTopic(topics: FocusTopic[], seen: TopicRef | null): number {
  if (!seen) return 0
  const i = findTopic(topics, seen)
  return i >= 0 ? i : Math.max(0, topics.map((t) => t.title).lastIndexOf(seen.title))
}

export function readRef(raw: string | null): TopicRef | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<TopicRef> | null
    return typeof v?.title === 'string' && Number.isInteger(v.nth) ? { title: v.title, nth: v.nth! } : null
  } catch {
    return null
  }
}

// ---- チェック ----

/**
 * 中身の四角を押したあとの focus.md の字。text は今の focus.md、line は中身の中の行の番号、task はその行の字。
 * 同じ題名の同じ行がまだそのチェックのときだけ、ファイルのその行の [ ] と [x] を入れ替える。違っていれば null(書かない)
 */
export function toggledFocus(text: string, ref: TopicRef, line: number, task: string): string | null {
  const { focus, from } = readFocus(text)
  const i = findTopic(focus.topics, ref)
  if (i < 0 || checkAt(parseMarkdown(focus.topics[i].body), line)?.text !== task) return null
  // 改行の字も残して分ける(ほかの行を変えない)
  const parts = text.split(/(\r\n?|\n)/)
  const at = (from[i] + line) * 2
  parts[at] = flipCheck(parts[at])
  return parts.join('')
}

// ---- 10行で切る ----

export const CUT_LINES = 10

/** 字の置かれた四角(上と下の位置) */
export type Glyphs = { top: number; bottom: number }

/** 字の四角を、折り返したあとの行にまとめる。太字・コードなど高さの違う字が混ざっても、真ん中が行の高さの半分より近ければ同じ行 */
export function textLines(rects: Glyphs[], lineHeight: number): Glyphs[] {
  const mid = (r: Glyphs) => (r.top + r.bottom) / 2
  const out: (Glyphs & { mid: number })[] = []
  for (const r of [...rects].sort((a, b) => mid(a) - mid(b))) {
    const last = out[out.length - 1]
    if (last && mid(r) - last.mid < lineHeight / 2) {
      last.top = Math.min(last.top, r.top)
      last.bottom = Math.max(last.bottom, r.bottom)
    } else out.push({ ...r, mid: mid(r) })
  }
  return out.map(({ top, bottom }) => ({ top, bottom }))
}

/** 切る高さと残りの行数。1行だけ残るとき(11行)までは切らない。切る所は、10行目の字の下と11行目の字の上の間 */
export function cutOf(lines: Glyphs[]): { height: number; rest: number } | null {
  if (lines.length <= CUT_LINES + 1) return null
  const { bottom } = lines[CUT_LINES - 1]
  return { height: Math.round(Math.min(bottom + 1, (bottom + lines[CUT_LINES].top) / 2)), rest: lines.length - CUT_LINES }
}
