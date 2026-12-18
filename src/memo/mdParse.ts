// メモ本文の Markdown(仕様書「Markdown が使えるのは複数行の欄だけ」)。
// HTML は通さず、決まった形だけを読む: 見出し・箇条書き・番号付き・引用・コード・区切り線・太字・斜体・取り消し線・コード・リンク。
// 行の改行はそのまま改行として出す(メモは1行ずつ書くことが多いため)。

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'b' | 'i' | 's'; c: Inline[] }
  | { t: 'a'; href: string; c: Inline[] }

export type Block =
  | { type: 'p'; lines: Inline[][] }
  | { type: 'h'; level: number; inl: Inline[] }
  | { type: 'ul'; items: { checked?: boolean; inl: Inline[] }[] }
  | { type: 'ol'; start: number; items: Inline[][] }
  | { type: 'quote'; lines: Inline[][] }
  | { type: 'code'; text: string }
  | { type: 'hr' }

const UL = /^\s*[-*+]\s+(.*)$/
const OL = /^\s*(\d{1,9})[.)]\s+(.*)$/
const H = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/
const QUOTE = /^\s*>\s?(.*)$/
const FENCE = /^\s*(```|~~~)/
const TASK = /^\[( |x|X)\]\s+(.*)$/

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
    if (UL.test(line)) {
      const items: { checked?: boolean; inl: Inline[] }[] = []
      while (i < lines.length && UL.test(lines[i])) {
        const text = UL.exec(lines[i++])![1]
        const task = TASK.exec(text)
        items.push(task ? { checked: task[1] !== ' ', inl: parseInline(task[2]) } : { inl: parseInline(text) })
      }
      out.push({ type: 'ul', items })
      continue
    }
    if (OL.test(line)) {
      const start = Number(OL.exec(line)![1])
      const items: Inline[][] = []
      while (i < lines.length && OL.test(lines[i])) items.push(parseInline(OL.exec(lines[i++])![2]))
      out.push({ type: 'ol', start, items })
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
      !UL.test(lines[i]) &&
      !OL.test(lines[i])
    )
      p.push(parseInline(lines[i++]))
    out.push({ type: 'p', lines: p })
  }
  return out
}

/** 行の中の飾り。閉じていない記号はそのまま字として出す */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  let text = ''
  const flush = () => {
    if (text) out.push({ t: 'text', v: text })
    text = ''
  }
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
        out.push({ t: 'code', v: s.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)
    if (link) {
      const href = safeHref(link[2])
      flush()
      if (href) out.push({ t: 'a', href, c: parseInline(link[1]) })
      else out.push(...parseInline(link[1]))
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
    const mark = /^(\*\*|__|~~|\*|_)/.exec(rest)?.[1]
    if (mark) {
      const end = s.indexOf(mark, i + mark.length)
      // 中身が空・空白で始まる/終わるものは飾りにしない。_ は語の途中(snake_case)では飾りにしない
      const inner = end > 0 ? s.slice(i + mark.length, end) : ''
      const wordy = mark[0] === '_' && ((i > 0 && /\w/.test(s[i - 1])) || /\w/.test(s[end + mark.length] ?? ''))
      if (end > 0 && inner.trim() === inner && inner && !wordy) {
        flush()
        const t = mark === '~~' ? 's' : mark.length === 2 ? 'b' : 'i'
        out.push({ t, c: parseInline(inner) })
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
