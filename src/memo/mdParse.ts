// メモ本文の Markdown(仕様書「Markdown が使えるのは複数行の欄だけ」)。
// HTML は通さず、決まった形だけを読む: 見出し・箇条書き・番号付き・引用・コード・区切り線・太字・斜体・取り消し線・コード・リンク。
// 行の改行はそのまま改行として出す(メモは1行ずつ書くことが多いため)。箇条書きと番号は、字下げを段として入れ子で返す。
import { isListLine, OL, TASK, UL, writtenLevels } from './mdList'

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'b' | 'i' | 's'; c: Inline[] }
  | { t: 'a'; href: string; c: Inline[] }

/** 箇条書き・番号の1項目。line は読んだ字の中の行の番号(0から)、text は飾る前の字、kids は1段深い並び */
export type ListItem = { line: number; text: string; inl: Inline[]; checked?: boolean; kids?: ListBlock[] }
export type ListBlock = { type: 'ul'; items: ListItem[] } | { type: 'ol'; start: number; items: ListItem[] }

export type Block =
  | { type: 'p'; lines: Inline[][] }
  | { type: 'h'; level: number; inl: Inline[] }
  | ListBlock
  | { type: 'quote'; lines: Inline[][] }
  | { type: 'code'; text: string }
  | { type: 'hr' }

const H = /^(#{1,6})\s+(.*?)\s*#*\s*$/
export const HR = /^\s*([-*_])(\s*\1){2,}\s*$/
const QUOTE = /^\s*>\s?(.*)$/
export const FENCE = /^\s*(```|~~~)/

/** リンクにしてよい先(http・https だけ) */
const safeHref = (u: string) => (/^https?:\/\/[^\s]+$/i.test(u) ? u : null)

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const fence = FENCE.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++])
      i++ // 閉じの ```(無ければ最後まで)
      out.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const h = H.exec(line)
    if (h) {
      out.push({ type: 'h', level: h[1].length, inl: parseInline(h[2]) })
      i++
      continue
    }
    if (HR.test(line)) {
      out.push({ type: 'hr' })
      i++
      continue
    }
    if (QUOTE.test(line)) {
      const q: Inline[][] = []
      while (i < lines.length && QUOTE.test(lines[i])) q.push(parseInline(QUOTE.exec(lines[i++])![1]))
      out.push({ type: 'quote', lines: q })
      continue
    }
    if (isListLine(line)) {
      const from = i
      while (i < lines.length && isListLine(lines[i])) i++
      out.push(...parseList(lines.slice(from, i), from))
      continue
    }
    const p: Inline[][] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !FENCE.test(lines[i]) &&
      !H.test(lines[i]) &&
      !HR.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !isListLine(lines[i])
    )
      p.push(parseInline(lines[i++]))
    out.push({ type: 'p', lines: p })
  }
  return out
}

/**
 * 続いている箇条書き・番号の行を、段の入れ子にする。上の項目より何段深く書いてあっても1段だけ深くし、
 * 同じ段で箇条書きと番号が変わったら別の並びにする。from は最初の行の番号
 */
function parseList(lines: string[], from: number): ListBlock[] {
  const root: ListBlock[] = []
  const levels = writtenLevels(lines)
  const stack = [{ level: levels[0], lists: root }]
  lines.forEach((line, k) => {
    const level = levels[k]
    while (stack.length > 1 && stack[stack.length - 1].level > level) stack.pop()
    const top = stack[stack.length - 1]
    // 一番浅い段より浅い行が来たら、そこを一番浅い段にする(最初の行から字下げしてあるとき)
    if (top.level > level) top.level = level
    else if (top.level < level) {
      const above = top.lists[top.lists.length - 1].items
      stack.push({ level, lists: (above[above.length - 1].kids ??= []) })
    }
    const { lists } = stack[stack.length - 1]
    const last = lists[lists.length - 1]
    const ul = UL.exec(line)
    if (ul) {
      const task = TASK.exec(ul[1])
      const text = task ? task[2] : ul[1]
      const item: ListItem = { line: from + k, text, inl: parseInline(text) }
      if (task) item.checked = task[1] !== ' '
      if (last?.type === 'ul') last.items.push(item)
      else lists.push({ type: 'ul', items: [item] })
    } else {
      const [, n, text] = OL.exec(line)!
      const item: ListItem = { line: from + k, text, inl: parseInline(text) }
      if (last?.type === 'ol') last.items.push(item)
      else lists.push({ type: 'ol', start: Number(n), items: [item] })
    }
  })
  return root
}

/** 飾りの場所。from〜to は記号ごと、open〜close は中の字 */
export type Span = { t: 'b' | 'i' | 's' | 'code' | 'a'; from: number; open: number; close: number; to: number }

type InlineOptions = {
  /** 飾りを見つけるたびに呼ぶ(場所は at からの位置) */
  onSpan?: (s: Span) => void
  at?: number
  /** ***字***(太字の中の斜体)を読み分けない。今日画面の focus は前からの出し方のままにする */
  plainStars?: boolean
}

/** 太字と斜体が重なって始まる所(***)は、先に閉じる方が内側。次の * の続きが2つなら太字が内側 */
const italicOutside = (rest: string) => /^\*\*\*[^*]+\*\*(?!\*)/.test(rest)

/** 閉じる記号の場所(無ければ -1)。太字の中の斜体・斜体の中の太字の記号を、外側の閉じと取り違えない */
function closeOf(s: string, from: number, mark: string): number {
  const first = s.indexOf(mark, from)
  if (first < 0) return first
  if (mark === '**') {
    // 中に閉じていない * が残っていれば、*** の1つ目はその閉じ
    const open = (s.slice(from, first).split('*').length - 1) % 2 === 1
    return open && s[first + 2] === '*' ? first + 1 : first
  }
  if (mark === '*') {
    for (let j = from; ; ) {
      const k = s.indexOf('*', j)
      if (k < 0) return first
      if (s[k + 1] !== '*') return k
      const pair = s.indexOf('**', k + 2)
      if (pair < 0) return first
      j = pair + 2
    }
  }
  return first
}

/** 行の中の飾り。閉じていない記号はそのまま字として出す */
export function parseInline(s: string, options: InlineOptions = {}): Inline[] {
  const { onSpan, at = 0, plainStars = false } = options
  const out: Inline[] = []
  let text = ''
  const flush = () => {
    if (text) out.push({ t: 'text', v: text })
    text = ''
  }
  const inside = (from: number, to: number) => parseInline(s.slice(from, to), { ...options, at: at + from })
  let i = 0
  while (i < s.length) {
    const rest = s.slice(i)
    // \* のように前に \ を付けた記号は字のまま
    if (rest[0] === '\\' && /^[\\`*_~[\]()#>+\-.!]/.test(rest.slice(1))) {
      text += rest[1]
      i += 2
      continue
    }
    if (rest[0] === '`') {
      const end = s.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        onSpan?.({ t: 'code', from: at + i, open: at + i + 1, close: at + end, to: at + end + 1 })
        out.push({ t: 'code', v: s.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)
    if (link) {
      const href = safeHref(link[2])
      const label = i + 1 + link[1].length
      flush()
      if (href) onSpan?.({ t: 'a', from: at + i, open: at + i + 1, close: at + label, to: at + i + link[0].length })
      if (href) out.push({ t: 'a', href, c: inside(i + 1, label) })
      else out.push(...inside(i + 1, label))
      i += link[0].length
      continue
    }
    const url = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"、。)」]/i.exec(rest)
    if (url && (i === 0 || /[\s(「]/.test(s[i - 1]))) {
      flush()
      out.push({ t: 'a', href: url[0], c: [{ t: 'text', v: url[0] }] })
      i += url[0].length
      continue
    }
    const mark = !plainStars && italicOutside(rest) ? '*' : /^(\*\*|__|~~|\*|_)/.exec(rest)?.[1]
    if (mark) {
      const open = i + mark.length
      const end = plainStars ? s.indexOf(mark, open) : closeOf(s, open, mark)
      // 中身が空・空白で始まる/終わるものは飾りにしない。_ は語の途中(snake_case)では飾りにしない
      const inner = end > 0 ? s.slice(open, end) : ''
      const wordy = mark[0] === '_' && ((i > 0 && /\w/.test(s[i - 1])) || /\w/.test(s[end + mark.length] ?? ''))
      if (end > 0 && inner.trim() === inner && inner && !wordy) {
        flush()
        const t = mark === '~~' ? 's' : mark.length === 2 ? 'b' : 'i'
        onSpan?.({ t, from: at + i, open: at + open, close: at + end, to: at + end + mark.length })
        out.push({ t, c: inside(open, end) })
        i = end + mark.length
        continue
      }
    }
    text += rest[0]
    i++
  }
  flush()
  return out
}

/** 飾りを外した字(まとめの1行など、字だけ出す所に使う) */
export function inlineText(list: Inline[]): string {
  return list.map((n) => (n.t === 'text' || n.t === 'code' ? n.v : inlineText(n.c))).join('')
}
