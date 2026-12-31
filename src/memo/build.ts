// メモ画面の並び(仕様書「メモ画面」): 新しい順で、日付(朝4時の決まり)で区切る。
import { composing, type KeyLike } from '../app/keys'
import { logicalDate, parseDateTime } from '../model/dates'
import { titleText, typedTitle } from '../model/files'
import type { DateStr, Memo } from '../model/types'
import { parseMarkdown, type Block, type ListItem } from './mdParse'

export type MemoGroup = { date: DateStr; label: string; memos: Memo[] }

/** 入力欄の字: まだ送れない / 「# 題名」の1行だけ(本文のシートへ移る) / そのままメモにする(body はファイルに書く字) */
export type NewMemo = { kind: 'none' } | { kind: 'title'; title: string } | { kind: 'memo'; body: string }

/**
 * 入力欄の字を読む。前後の空白・空行は落とす。
 * 1行目が # 1つで始まれば、# を外して題名にする。無ければ題名なしのメモで、1行目を空にして2行目から全部を本文にする
 */
export function readNewMemo(text: string): NewMemo {
  const t = text.replace(/\r\n?/g, '\n').replace(/^\s*\n/, '').trimEnd()
  if (!t.trim()) return { kind: 'none' }
  const [first, ...rest] = t.split('\n')
  const title = typedTitle(first)
  if (title === null) return { kind: 'memo', body: `\n${t}` }
  if (rest.length) return { kind: 'memo', body: [title, ...rest].join('\n') }
  return title ? { kind: 'title', title } : { kind: 'none' }
}

/** 入力欄の Enter で本文のシートへ移るか(変換を確定する Enter と、⇧Enter の改行では移らない) */
export function entersTitle(e: KeyLike, text: string): boolean {
  return e.key === 'Enter' && !e.shiftKey && !e.altKey && !composing(e) && readNewMemo(text).kind === 'title'
}

/** 題名(1行目。「# 」などの記号は外す)と本文(2行目から)。本文の前後の空行は落とす */
export function splitMemo(body: string): { title: string; rest: string } {
  const i = body.indexOf('\n')
  if (i < 0) return { title: titleText(body), rest: '' }
  return { title: titleText(body.slice(0, i)), rest: body.slice(i + 1).replace(/^\s*\n/, '').trimEnd() }
}

/** 本文(splitMemo の rest)の最初の行が、メモ全体の何行目か(0から)。題名と、落とした前の空行の分 */
function restStart(body: string): number {
  const i = body.indexOf('\n')
  const dropped = /^\s*\n/.exec(body.slice(i + 1))?.[0] ?? ''
  return 1 + dropped.split('\n').length - 1
}

/** その行の番号のチェック。チェックの行でなければ undefined */
export function checkAt(blocks: Block[], line: number): ListItem | undefined {
  for (const b of blocks) {
    if (b.type !== 'ul' && b.type !== 'ol') continue
    for (const it of b.items) {
      if (it.line === line) return it.checked === undefined ? undefined : it
      const kid = it.kids && checkAt(it.kids, line)
      if (kid) return kid
    }
  }
}

/** チェックの行の頭の [ ] と [x] を入れ替える */
export const flipCheck = (line: string) => line.replace(/^(\s*[-*+]\s+\[)([ xX])/, (_, head: string, mark: string) => head + (mark === ' ' ? 'x' : ' '))

/**
 * 見る画面の四角を押したあとのメモ全体の字。その行の [ ] と [x] だけを入れ替える。
 * seen は画面に出ていたメモ全体、line はその本文(splitMemo の rest)の中の行の番号、task はその行の字。
 * 今の中身(now)のその行がもうチェックの行でない・字が違うときは null(書かない)
 */
export function toggledCheck(seen: string, now: string, line: number, task: string): string | null {
  const at = restStart(seen) + line
  const found = checkAt(parseMarkdown(splitMemo(now).rest), at - restStart(now))
  if (found?.text !== task) return null
  const lines = now.split('\n')
  lines[at] = flipCheck(lines[at])
  return lines.join('\n')
}

function addDays(d: DateStr, n: number): DateStr {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** 日付の見出し: today / yesterday / 12/12。今年でなければ 2025/12/12 */
export function dateLabel(date: DateStr, today: DateStr): string {
  if (date === today) return 'today'
  if (date === addDays(today, -1)) return 'yesterday'
  const md = `${date.slice(5, 7)}/${date.slice(8, 10)}`
  return date.slice(0, 4) === today.slice(0, 4) ? md : `${date.slice(0, 4)}/${md}`
}

/** 新しい順に並べて日付で区切る */
export function groupMemos(memos: Memo[], today: DateStr): MemoGroup[] {
  const sorted = [...memos].sort((a, b) => {
    const d = parseDateTime(b.created).getTime() - parseDateTime(a.created).getTime()
    return d || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  })
  const groups: MemoGroup[] = []
  for (const m of sorted) {
    const date = logicalDate(parseDateTime(m.created))
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.memos.push(m)
    else groups.push({ date, label: dateLabel(date, today), memos: [m] })
  }
  return groups
}

/**
 * パソコンの列: 新しい順に、その時いちばん短い列(同じなら左)の下へ足していく。
 * heights はメモの高さ(まだ測っていないものは 0)。列ごとの id の並びを返す
 */
export function packColumns(ids: string[], heights: ReadonlyMap<string, number>, n: number): string[][] {
  const cols: string[][] = Array.from({ length: n }, () => [])
  const sums = new Array<number>(n).fill(0)
  for (const id of ids) {
    let k = 0
    for (let j = 1; j < n; j++) if (sums[j] < sums[k]) k = j
    cols[k].push(id)
    sums[k] += heights.get(id) ?? 0
  }
  return cols
}

/**
 * 開いて直したメモの新しい本文。保存は題名か本文があるときだけ(memoError)。
 * - 何も変えていなければ null(書かない)
 * - 題名を変えていなければ、1行目はファイルにある字(「# 」など)のまま残す。変えたら # の無い字で書く
 * - 題名を空にして本文だけ残したときは、1行目を空にする(本文の1行目を題名に繰り上げない)
 */
export function editedMemoBody(original: string, title: string, rest: string): string | null {
  const before = splitMemo(original)
  if (before.title === title && before.rest === rest) return null
  const typed = titleText(title.replace(/\r\n?/g, ''))
  const t = typed === before.title ? original.split('\n')[0] : typed.trim() ? typed : ''
  const r = rest.replace(/\r\n?/g, '\n')
  const joined = (r.trim() ? `${t}\n${r}` : t).trimEnd()
  return joined === original ? null : joined
}

/** メモの必須: 題名か本文のどちらか */
export function memoError(title: string, rest: string): string | undefined {
  return title.trim() || rest.trim() ? undefined : '題名か本文を入れてください'
}
