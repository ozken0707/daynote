// 大きな日付と曜日の、変わった字だけを上下で入れ替える(仕様書「曜日を選ぶと、上の大きな日付と曜日も選んだ日に変わる…」)。

import { DAY_SWITCH_MS } from './motion'

/** 帯の黒い印・一覧の見出しと同じ時間(約0.36秒) */
export const ROLL_MS = DAY_SWITCH_MS

/**
 * 入れ替える単位ごとに、前と新しい中身。by 'char' は字の位置ごと(日付の数字。長さが違えば足りない側を空にする)、
 * by 'word' は全体を1つ(曜日の英字は単語ごと1回で入れ替える)
 */
export function rollCells(prev: string, next: string, by: 'char' | 'word' = 'char'): { from: string; to: string; changed: boolean }[] {
  const a = by === 'word' ? [prev] : [...prev]
  const b = by === 'word' ? [next] : [...next]
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => {
    const from = a[i] ?? ''
    const to = b[i] ?? ''
    return { from, to, changed: from !== to }
  })
}

/** 先の日へは古い字が上へ抜けて新しい字が下から入る(1)。前の日へは逆(-1)。同じ日は 0 */
export function rollDir(prevDate: string, nextDate: string) {
  return nextDate > prevDate ? 1 : nextDate < prevDate ? -1 : 0
}
