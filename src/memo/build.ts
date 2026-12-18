// メモ画面の並び(仕様書「メモ画面」): 新しい順で、日付(朝4時の決まり)で区切る。
import { logicalDate, parseDateTime } from '../model/dates'
import type { DateStr, Memo } from '../model/types'

export type MemoGroup = { date: DateStr; label: string; memos: Memo[] }

/** 送るときの形: 前後の空白・空行を落とす。空なら null(送れない) */
export function memoBody(text: string): string | null {
  const t = text.replace(/\r\n?/g, '\n').replace(/^\s*\n/, '').trimEnd()
  return t.trim() ? t : null
}

/** 題名(1行目)と本文(2行目から)。本文の前後の空行は落とす */
export function splitMemo(body: string): { title: string; rest: string } {
  const i = body.indexOf('\n')
  if (i < 0) return { title: body, rest: '' }
  return { title: body.slice(0, i), rest: body.slice(i + 1).replace(/^\s*\n/, '').trimEnd() }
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
 * - 題名を空にして本文だけ残したときは、1行目を空にする(本文の1行目を題名に繰り上げない)
 */
export function editedMemoBody(original: string, title: string, rest: string): string | null {
  const before = splitMemo(original)
  if (before.title === title && before.rest === rest) return null
  const t = title.replace(/\r\n?/g, '').trim() ? title.replace(/\r\n?/g, '') : ''
  const r = rest.replace(/\r\n?/g, '\n')
  const joined = (r.trim() ? `${t}\n${r}` : t).trimEnd()
  return joined === original ? null : joined
}

/** メモの必須: 題名か本文のどちらか */
export function memoError(title: string, rest: string): string | undefined {
  return title.trim() || rest.trim() ? undefined : '題名か本文を入れてください'
}
