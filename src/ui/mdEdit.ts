// Markdown の記法を足す・外す・続ける(仕様書「Markdown のボタンとキー」)。
// 今の字と選んでいる範囲から、書き換える範囲・新しい字・終わったあとに選ぶ範囲を出すだけで、画面には触らない(書くのは mdTools)。
import { isListLine, spacesPerLevel, writtenLevels } from '../memo/mdList'
import { typedTitle } from '../model/files'
import { FENCE, HR, parseInline, type Span } from '../memo/mdParse'

/** 設定の一覧と ⋯ の中に並べる順 */
export const MD_ACTIONS = [
  'list',
  'numbers',
  'check',
  'heading',
  'bold',
  'link',
  'italic',
  'strike',
  'code',
  'quote',
  'codeblock',
  'line',
  'indent',
  'outdent',
] as const
export type MdAction = (typeof MD_ACTIONS)[number]

export type Field = { text: string; start: number; end: number }
/** from〜to を insert に書き換え、そのあと start〜end を選ぶ。字が変わらなければ選ぶ所だけを動かす */
export type Edit = { from: number; to: number; insert: string; start: number; end: number }

export function applyEdit(f: Field, e: Edit): Field {
  return { text: f.text.slice(0, e.from) + e.insert + f.text.slice(e.to), start: e.start, end: e.end }
}

// ---- 小さい書き換えをまとめて1つの Edit にする ----

type Op = { at: number; del: number; ins: string }

/** 小さい書き換え(at の順に並べ、重ならない)を1つにする。返す at は、前の位置を新しい位置に直す(after: そこに足した字の後ろにする) */
function join(text: string, ops: Op[]) {
  const from = ops[0].at
  const last = ops[ops.length - 1]
  const to = last.at + last.del
  let insert = ''
  let pos = from
  for (const o of ops) {
    insert += text.slice(pos, o.at) + o.ins
    pos = o.at + o.del
  }
  const at = (p: number, after = true) => {
    let shift = 0
    for (const o of ops) {
      if (p < o.at || (p === o.at && !o.del && !after)) break
      if (p < o.at + o.del) return o.at + shift + (after ? o.ins.length : 0)
      shift += o.ins.length - o.del
    }
    return p + shift
  }
  return { from, to, insert, at }
}

// ---- 行 ----

type LineKind = 'list' | 'numbers' | 'check' | 'heading' | 'quote'
type Line = {
  /** 欄の字の中の場所(行の頭) */
  from: number
  text: string
  indent: string
  kind: LineKind | null
  /** 行の頭の字下げと記号の長さ */
  head: number
  number?: { n: number; dot: string }
}

const LINE_KINDS: readonly MdAction[] = ['list', 'numbers', 'check', 'heading', 'quote'] satisfies LineKind[]
const isLineKind = (a: MdAction): a is LineKind => LINE_KINDS.includes(a)
const LIST_KINDS: readonly (LineKind | null)[] = ['list', 'numbers', 'check']

function readLine(text: string, from: number): Line {
  const indent = /^\s*/.exec(text)![0]
  const line = (kind: LineKind | null, head = indent.length): Line => ({ from, text, indent, kind, head })
  if (HR.test(text)) return line(null)
  const check = /^\s*[-*+]\s+\[[ xX]\](?:\s+|$)/.exec(text)
  if (check) return line('check', check[0].length)
  const list = /^\s*[-*+]\s+/.exec(text)
  if (list) return line('list', list[0].length)
  const numbers = /^\s*(\d{1,9})([.)])\s+/.exec(text)
  if (numbers) return { ...line('numbers', numbers[0].length), number: { n: Number(numbers[1]), dot: numbers[2] } }
  const heading = /^#{1,6}\s+/.exec(text)
  if (heading) return line('heading', heading[0].length)
  const quote = /^\s*>\s?/.exec(text)
  if (quote) return line('quote', quote[0].length)
  return line(null)
}

function readLines(text: string): Line[] {
  let from = 0
  return text.split('\n').map((t) => {
    const l = readLine(t, from)
    from += t.length + 1
    return l
  })
}

const endOf = (l: Line) => l.from + l.text.length

/** 選んでいる行の番号(最初と最後)。次の行の頭まで選んだときは、その行は数えない */
function pickedLines(lines: Line[], { start, end }: Field): [number, number] {
  const at = (p: number) => lines.findIndex((l) => p <= endOf(l))
  const first = at(start)
  const last = at(end)
  return [first, last > first && lines[last].from === end ? last - 1 : last]
}

/** ``` で挟んだ所(行の番号。閉じが無ければ最後まで) */
function fences(lines: Line[]): { open: number; close: number | null }[] {
  const out: { open: number; close: number | null }[] = []
  for (let i = 0; i < lines.length; i++) {
    const mark = FENCE.exec(lines[i].text)?.[1]
    if (!mark) continue
    const open = i++
    while (i < lines.length && !lines[i].text.trim().startsWith(mark)) i++
    out.push({ open, close: i < lines.length ? i : null })
  }
  return out
}

const fenceAt = (lines: Line[], first: number, last: number) => fences(lines).find((f) => f.open <= first && (f.close === null || last <= f.close))

/** その行をふくむ、続いている箇条書き・番号の行。levels は書いてある深さ、unit は空白何個で1段か */
function listRun(lines: { text: string }[], k: number) {
  let first = k
  let last = k
  while (first > 0 && isListLine(lines[first - 1].text)) first--
  while (last + 1 < lines.length && isListLine(lines[last + 1].text)) last++
  const texts = lines.slice(first, last + 1).map((l) => l.text)
  const levels = writtenLevels(texts)
  return { first, unit: spacesPerLevel(texts), level: (i: number) => levels[i - first] }
}

/** 番号を付けるときの数: 上の同じ段(間の深い項目は飛ばす)が番号ならその次。無ければ 1 */
function nextNumber(lines: { text: string }[], k: number): string {
  const run = listRun(lines, k)
  for (let i = k - 1; i >= run.first; i--) {
    if (run.level(i) > run.level(k)) continue
    const above = run.level(i) === run.level(k) ? readLine(lines[i].text, 0).number : undefined
    return above ? `${above.n + 1}${above.dot} ` : '1. '
  }
  return '1. '
}

const LINE_MARK = { list: '- ', check: '- [ ] ', heading: '# ', quote: '> ' } as const

function toggleLines(f: Field, kind: LineKind): Edit {
  const lines = readLines(f.text)
  const [first, last] = pickedLines(lines, f)
  const picked = lines.slice(first, last + 1)
  // 空の行は、ほかに字のある行があれば飛ばす
  const filled = picked.filter((l) => l.text.trim())
  const targets = new Set(filled.length ? filled : picked)
  const off = [...targets].every((l) => l.kind === kind)
  const after: { text: string }[] = [...lines]
  const ops: Op[] = []
  picked.forEach((l, j) => {
    if (!targets.has(l) || (!off && l.kind === kind)) return
    const body = l.text.slice(l.head)
    const indent = kind === 'heading' || kind === 'quote' ? '' : l.indent
    let head = off ? indent : indent + (kind === 'numbers' ? '1. ' : LINE_MARK[kind])
    if (!off && kind === 'numbers') {
      after[first + j] = { text: head + body }
      head = indent + nextNumber(after, first + j)
    }
    after[first + j] = { text: head + body }
    ops.push({ at: l.from, del: l.head, ins: head })
  })
  const e = join(f.text, ops)
  // 行の頭から選んでいたら、記号ごと選んだままにする
  const lineTop = f.start !== f.end && lines[first].from === f.start
  return { from: e.from, to: e.to, insert: e.insert, start: lineTop ? f.start : e.at(f.start), end: e.at(f.end) }
}

// ---- 行の中 ----

const INLINE = { bold: { t: 'b', mark: '**' }, italic: { t: 'i', mark: '*' }, strike: { t: 's', mark: '~~' }, code: { t: 'code', mark: '`' } } as const
type InlineAction = keyof typeof INLINE
const isInline = (a: MdAction): a is InlineAction => a in INLINE

type Range = { s: number; e: number }

function spansOf(l: Line): Span[] {
  const out: Span[] = []
  parseInline(l.text.slice(l.head), { onSpan: (s) => out.push(s), at: l.from + l.head })
  return out
}

/** リンク。まだ名前か URL が空の「[]()」もふくむ */
function linksOf(l: Line): Span[] {
  return [...l.text.matchAll(/\[([^\]]*)\]\(([^)\s]*)\)/g)].map((m) => {
    const from = l.from + m.index
    return { t: 'a', from, open: from + 1, close: from + 1 + m[1].length, to: from + m[0].length }
  })
}

/** 選んだ字を行ごとに分ける。行の頭の記号と、前後の空白はふくめない */
function segments(f: Field): { line: Line; range: Range }[] {
  const lines = readLines(f.text)
  const [first, last] = pickedLines(lines, f)
  return lines.slice(first, last + 1).flatMap((line) => {
    let s = Math.max(f.start, line.from + line.head)
    let e = Math.min(f.end, endOf(line))
    while (s < e && /\s/.test(f.text[s])) s++
    while (s < e && /\s/.test(f.text[e - 1])) e--
    return s < e ? [{ line, range: { s, e } }] : []
  })
}

/** 記号ごと(または片方の記号だけ一緒に)選んでいたら、中の字だけにする */
function innerRange({ s, e }: Range, spans: Span[]): Range {
  for (const p of spans) if (p.from <= s && s <= p.open && p.close <= e && e <= p.to) [s, e] = [p.open, p.close]
  return { s, e }
}

const around = (r: Range, spans: Span[], t: Span['t']) => {
  const { s, e } = innerRange(r, spans)
  return spans.find((p) => p.t === t && p.open <= s && e <= p.close)
}

/** 囲む範囲を広げる: 途中から選んだほかの飾りと、中を選んだコードは丸ごと囲む(記号が食い違わないように) */
function outerRange(r: Range, spans: Span[]): Range {
  let { s, e } = r
  for (let moved = true; moved; ) {
    moved = false
    for (const p of spans) {
      const within = p.t === 'code' ? false : p.open <= s && e <= p.close
      const apart = e <= p.from || p.to <= s
      if (within || apart || (s <= p.from && p.to <= e)) continue
      s = Math.min(s, p.from)
      e = Math.max(e, p.to)
      moved = true
    }
  }
  return { s, e }
}

const caretLine = (f: Field) => {
  const lines = readLines(f.text)
  return lines[pickedLines(lines, f)[0]]
}

/** 入れたばかりで中が空の記号(**|** など)の間にカーソルがあるか */
function emptyPair(f: Field, mark: string, spans: Span[]): boolean {
  const c = f.start
  if (spans.some((p) => p.to === c || p.from === c)) return false
  const run = (s: string) => {
    let n = 0
    while (s[n] === mark[0]) n++
    return n
  }
  const before = run([...f.text.slice(0, c)].reverse().join(''))
  const after = run(f.text.slice(c))
  // * は1つなら斜体、2つなら太字、3つなら両方
  return before === after && (mark[0] === '*' ? before === 3 || before === mark.length : before === mark.length)
}

const caret = (p: number): Edit => ({ from: p, to: p, insert: '', start: p, end: p })

function removeSpans(f: Field, spans: Iterable<Span>): Edit {
  const ops = [...new Set(spans)].flatMap((p) => [
    { at: p.from, del: p.open - p.from, ins: '' },
    { at: p.close, del: p.to - p.close, ins: '' },
  ])
  const e = join(
    f.text,
    ops.sort((a, b) => a.at - b.at),
  )
  return { from: e.from, to: e.to, insert: e.insert, start: e.at(f.start), end: e.at(f.end) }
}

function toggleInline(f: Field, action: InlineAction): Edit | null {
  const { t, mark } = INLINE[action]
  if (f.start === f.end) {
    const line = caretLine(f)
    const c = f.start
    const spans = spansOf(line)
    if (emptyPair(f, mark, spans)) return { from: c - mark.length, to: c + mark.length, insert: '', start: c - mark.length, end: c - mark.length }
    const span = spans.findLast((p) => p.t === t && p.open <= c && c <= p.close)
    // 閉じる記号のすぐ手前(中の飾りの閉じだけが間にあるときも)なら、記号の外へ出る
    if (span && /^[*_~`]*$/.test(f.text.slice(c, span.close))) return caret(span.to)
    if (span) return removeSpans(f, [span])
    const at = Math.max(c, line.from + line.head)
    return { from: at, to: at, insert: mark + mark, start: at + mark.length, end: at + mark.length }
  }
  const segs = segments(f).map((s) => ({ ...s, spans: spansOf(s.line) }))
  if (!segs.length) return null
  const found = segs.map((s) => around(s.range, s.spans, t))
  if (found.every((p) => p !== undefined)) return removeSpans(f, found)
  const ops: Op[] = []
  let start = -1
  let end = -1
  segs.forEach((seg, k) => {
    const { s, e } = found[k] ? innerRange(seg.range, seg.spans) : outerRange(seg.range, seg.spans)
    if (start < 0) start = s
    end = e
    if (found[k]) return
    ops.push({ at: s, del: 0, ins: mark })
    // 中にもう同じ飾りがあれば、その記号は取って1つにまとめる
    for (const p of seg.spans)
      if (p.t === t && s <= p.from && p.to <= e) ops.push({ at: p.from, del: p.open - p.from, ins: '' }, { at: p.close, del: p.to - p.close, ins: '' })
    ops.push({ at: e, del: 0, ins: mark })
  })
  // 足す記号と取る記号が同じ所にあるときは、囲みの始まりは先、終わりは後(足した順のまま)
  const e = join(
    f.text,
    ops.sort((a, b) => a.at - b.at),
  )
  return { from: e.from, to: e.to, insert: e.insert, start: e.at(start), end: e.at(end, false) }
}

const URL = /^https?:\/\/\S+$/i

function toggleLink(f: Field): Edit | null {
  if (f.start === f.end) {
    const line = caretLine(f)
    const c = f.start
    const link = linksOf(line).find((p) => p.from < c && c < p.to)
    if (link) {
      const url = f.text.slice(link.close + 2, link.to - 1)
      if (url && c === link.to - 1) return caret(link.to)
      return removeSpans(f, [link])
    }
    const at = Math.max(c, line.from + line.head)
    return { from: at, to: at, insert: '[]()', start: at + 1, end: at + 1 }
  }
  const segs = segments(f).map((s) => ({ ...s, links: linksOf(s.line) }))
  if (!segs.length) return null
  const linkOf = ({ range: { s, e }, links }: (typeof segs)[number]) => links.find((p) => p.from <= s && e <= p.to)
  const found = segs.map(linkOf)
  if (found.every((p) => p !== undefined)) return removeSpans(f, found)
  const ops: Op[] = []
  let to = -1
  segs.forEach((seg, k) => {
    if (found[k]) return
    const url = URL.test(f.text.slice(seg.range.s, seg.range.e))
    const { s, e } = url ? seg.range : outerRange(seg.range, spansOf(seg.line))
    // カーソルは、これから打つ所(URL を選んだなら名前、字を選んだなら URL)へ。何行もあれば最初の行
    if (to < 0) to = url ? s + 1 : e + 3
    ops.push({ at: s, del: 0, ins: url ? '[](' : '[' }, { at: e, del: 0, ins: url ? ')' : ']()' })
  })
  const e = join(f.text, ops)
  return { from: e.from, to: e.to, insert: e.insert, start: to, end: to }
}

// ---- 複数行コード・区切り線 ----

function toggleCodeBlock(f: Field): Edit {
  const lines = readLines(f.text)
  const [first, last] = pickedLines(lines, f)
  const fence = fenceAt(lines, first, last)
  if (!fence) {
    const e = join(f.text, [
      { at: lines[first].from, del: 0, ins: '```\n' },
      { at: endOf(lines[last]), del: 0, ins: '\n```' },
    ])
    const inside = (p: number) => Math.min(p, endOf(lines[last])) + 4
    return { from: e.from, to: e.to, insert: e.insert, start: inside(f.start), end: inside(f.end) }
  }
  // 挟んでいる行を、改行ごと取る
  const open = lines[fence.open]
  const ops: Op[] = [{ at: open.from, del: Math.min(open.text.length + 1, f.text.length - open.from), ins: '' }]
  if (fence.close !== null) {
    const close = lines[fence.close]
    // 中が空なら、始まりの行の改行はもう取ってあるので、後ろの改行を取る
    const back = fence.close > fence.open + 1 ? 1 : 0
    const del = back ? close.text.length + 1 : Math.min(close.text.length, f.text.length - close.from)
    ops.push({ at: close.from - back, del, ins: '' })
  }
  const e = join(f.text, ops)
  return { from: e.from, to: e.to, insert: e.insert, start: e.at(f.start), end: e.at(f.end) }
}

function addRule(f: Field): Edit {
  const lines = readLines(f.text)
  const line = lines[pickedLines(lines, f)[1]]
  const empty = !line.text.trim()
  const from = empty ? line.from : endOf(line)
  // 字のある行のすぐ下に --- を置くと見出しに見えるエディタがあるので、空行を空ける
  const insert = empty ? '---\n' : '\n\n---\n'
  return { from, to: endOf(line), insert, start: from + insert.length, end: from + insert.length }
}

// ---- 字下げ ----

/** 行の頭から1段分を取る長さ(タブ1つか、空白を1段の分。4つまで) */
const levelLength = (text: string, unit: number) => (text[0] === '\t' ? 1 : /^ */.exec(text)![0].slice(0, unit).length)

/**
 * 字下げ(by 1)・戻す(by -1)。箇条書き・番号・チェックの行だけ。
 * null: 効く行が無い(Tab ならいつもどおり次の所へ移る)。'stop': これより深くできない(何もしないで止める)
 */
export function shiftLines(f: Field, by: 1 | -1): Edit | 'stop' | null {
  const lines = readLines(f.text)
  const [first, last] = pickedLines(lines, f)
  const isItem = (k: number) => LIST_KINDS.includes(lines[k].kind) && !fenceAt(lines, k, k)
  const ops: Op[] = []
  let items = 0
  /** すぐ上の選んだ行を動かしたか(null: 上は選んでいない) */
  let above: boolean | null = null
  for (let k = first; k <= last; k++) {
    if (!isItem(k)) {
      above = null
      continue
    }
    items++
    const run = listRun(lines, k)
    const { from, text } = lines[k]
    if (by < 0) {
      const del = levelLength(text, run.unit)
      if (del) ops.push({ at: from, del, ins: '' })
      continue
    }
    // 上の項目の1段下まで。続けて選んだ行は、最初の行と一緒に動く(最初の行が動けなければ、全部そのまま)
    const free: boolean = k > run.first && isItem(k - 1) && run.level(k) <= run.level(k - 1)
    const move: boolean = above ?? free
    if (move) ops.push({ at: from, del: 0, ins: '\t' })
    above = move
  }
  if (!ops.length) return items && by > 0 ? 'stop' : null
  const e = join(f.text, ops)
  const lineTop = f.start !== f.end && lines[first].from === f.start
  return { from: e.from, to: e.to, insert: e.insert, start: lineTop ? f.start : e.at(f.start), end: e.at(f.end) }
}

// ---- Enter ----

/** 箇条書き・番号・チェック・引用の行の Enter。null ならいつもどおりの改行 */
export function enterLine(f: Field): Edit | null {
  if (f.start !== f.end) return null
  const lines = readLines(f.text)
  const [k] = pickedLines(lines, f)
  const l = lines[k]
  if (!l.kind || l.kind === 'heading' || f.start < l.from + l.head || fenceAt(lines, k, k)) return null
  if (!l.text.slice(l.head).trim()) {
    // 中身が空の項目: 字下げがあれば1段戻し、無ければ記号を消す
    const back = l.kind === 'quote' ? 0 : levelLength(l.text, listRun(lines, k).unit)
    if (back) return { from: l.from, to: l.from + back, insert: '', start: f.start - back, end: f.start - back }
    return { from: l.from, to: endOf(l), insert: '', start: l.from, end: l.from }
  }
  const mark = l.number ? `${l.number.n + 1}${l.number.dot} ` : l.kind === 'check' ? `${l.text.trimStart()[0]} [ ] ` : l.kind === 'quote' ? '> ' : `${l.text.trimStart()[0]} `
  const insert = `\n${l.indent}${mark}`
  return { from: f.start, to: f.start, insert, start: f.start + insert.length, end: f.start + insert.length }
}

// ---- ボタン ----

/** ボタンを押したときの書き換え。何も変わらなければ null */
export function runAction(f: Field, action: MdAction): Edit | null {
  if (isLineKind(action)) return toggleLines(f, action)
  if (isInline(action)) return toggleInline(f, action)
  if (action === 'link') return toggleLink(f)
  if (action === 'codeblock') return toggleCodeBlock(f)
  if (action === 'line') return addRule(f)
  const e = shiftLines(f, action === 'indent' ? 1 : -1)
  return e === 'stop' ? null : e
}

/** 効いている記法(ボタンを黒くする): 選んでいる行の全部、またはカーソルのある所がその記法 */
export function activeActions(f: Field): MdAction[] {
  const lines = readLines(f.text)
  const [first, last] = pickedLines(lines, f)
  if (fenceAt(lines, first, last)) return ['codeblock']
  const filled = lines.slice(first, last + 1).filter((l) => l.text.trim())
  const out: MdAction[] = []
  const kind = filled[0]?.kind
  if (kind && filled.every((l) => l.kind === kind)) out.push(kind)
  if (f.start === f.end) {
    const c = f.start
    const spans = spansOf(lines[first])
    for (const a of Object.keys(INLINE) as InlineAction[]) {
      const { t, mark } = INLINE[a]
      if (spans.some((p) => p.t === t && p.open <= c && c <= p.close) || emptyPair(f, mark, spans)) out.push(a)
    }
    if (linksOf(lines[first]).some((p) => p.from < c && c < p.to)) out.push('link')
    return out
  }
  const segs = segments(f)
  if (!segs.length) return out
  for (const a of Object.keys(INLINE) as InlineAction[]) if (segs.every((s) => around(s.range, spansOf(s.line), INLINE[a].t))) out.push(a)
  if (segs.every(({ line, range }) => linksOf(line).some((p) => p.from <= range.s && range.e <= p.to))) out.push('link')
  return out
}

/** 新しいメモの題名(# 1つで始まる1行目)にカーソルがあるか。送るときに前の空行を落とすので、字のある最初の行までを題名とみなす */
export function inTitleLine(f: Field): boolean {
  const top = /^\s*\n/.exec(f.text)?.[0].length ?? 0
  if (typedTitle(f.text.slice(top).split('\n', 1)[0]) === null) return false
  const end = f.text.indexOf('\n', top)
  return end < 0 || f.start <= end
}
