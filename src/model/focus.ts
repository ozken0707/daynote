// focus.md の読み書き(仕様書「メモ・focus・テーマ」)。
// 最初の題名より上は1行1つ(上の行)。「# 」で始まる行が題名で、次の題名の手前までがその中身。
// 題名の # と分けるため、中身の見出しはファイルの中だけ # が1つ多い(画面と書く画面では # から始まる)。
import { FENCE } from '../memo/mdParse'
import type { Focus } from './types'

export const NO_FOCUS: Focus = { top: [], topics: [] }

const splitLines = (text: string) => text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)

/** 閉じてある複数行コード(``` か ~~~)の行かを行ごとに返す。open は、閉じ忘れた最初の記号 */
function findCode(lines: string[]): { inCode: boolean[]; open: string | null } {
  const inCode = lines.map(() => false)
  let open: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const mark = FENCE.exec(lines[i])?.[1]
    if (!mark) continue
    const close = lines.findIndex((l, k) => k > i && l.trim().startsWith(mark))
    if (close < 0) {
      open ??= mark
      continue
    }
    inCode.fill(true, i, close + 1)
    i = close
  }
  return { inCode, open }
}

const isTitle = (line: string) => /^#\s+\S/.test(line)

/** 中身の形をそろえる: 行の終わりの空白と、前後の空の行を落とす。空の行と行の頭の字下げは残す */
function tidyBody(lines: string[]): string {
  const ls = lines.map((l) => l.trimEnd())
  const first = ls.findIndex((l) => l !== '')
  if (first < 0) return ''
  return ls.slice(first, ls.findLastIndex((l) => l !== '') + 1).join('\n')
}

/** 読んだ形と、それぞれの中身の1行目がファイルの何行目か(0から。中身が無ければ -1) */
export function readFocus(text: string): { focus: Focus; from: number[] } {
  const lines = splitLines(text).map((l) => l.trimEnd())
  const { inCode } = findCode(lines)
  const titles = lines.flatMap((l, i) => (!inCode[i] && isTitle(l) ? [i] : []))
  const top = lines.slice(0, titles[0] ?? lines.length).filter((l) => l !== '' && !/^#+$/.test(l))
  const from: number[] = []
  const topics = titles.map((at, n) => {
    const end = titles[n + 1] ?? lines.length
    from.push(lines.findIndex((l, i) => i > at && i < end && l !== ''))
    const body = lines.slice(at + 1, end).map((l, k) => (inCode[at + 1 + k] ? l : l.replace(/^#(?=#+\s+\S)/, '')))
    return { title: lines[at].replace(/^#\s+/, ''), body: tidyBody(body) }
  })
  return { focus: { top, topics }, from }
}

export const parseFocus = (text: string): Focus => readFocus(text).focus

/** 閉じ忘れた複数行コードがあれば、最後に閉じを足す(足さないと、次の題名までコードに入る) */
function closeCode(lines: string[]): string[] {
  const { open } = findCode(lines)
  return open ? [...lines, open] : lines
}

function writeBody(body: string): string[] {
  const tidy = tidyBody(splitLines(body))
  if (!tidy) return []
  const lines = closeCode(tidy.split('\n'))
  const { inCode } = findCode(lines)
  return lines.map((l, i) => (inCode[i] ? l : l.replace(/^#+(?=\s+\S)/, '#$&')))
}

export function serializeFocus({ top, topics }: Focus): string {
  const rows = top.flatMap(splitLines).map((l) => l.trimEnd()).filter((l) => l !== '' && !/^#+$/.test(l))
  const out = topics.length ? closeCode(rows) : rows
  for (const t of topics) {
    const title = t.title.replace(/[\r\n]+/g, ' ').trim()
    const body = writeBody(t.body)
    if (!title && !body.length) continue
    if (out.length) out.push('')
    out.push(`# ${title}`, ...body)
  }
  return out.length ? out.join('\n') + '\n' : ''
}

/** 読んだ中身が同じか(空の行の有る無しなど、書き方だけの違いは同じとみなす) */
export const sameFocus = (a: string, b: string) => JSON.stringify(parseFocus(a)) === JSON.stringify(parseFocus(b))

/** 上の行のうち小見出し(## から下)の字。小見出しでなければ null */
export const subHeading = (line: string): string | null => (/^##+\s+\S/.test(line) ? line.replace(/^#+\s+/, '') : null)
