// 進める日(progress)と進めた日(progressed)の並びの決まり(仕様書「進める日(progress)」)。
// - やる日と同じ日は進める日に置かない(やる日が勝つ)
// - 過ぎた進める日は画面に出さず、ファイルからは次にそのタスクを書くときに外す(読んだだけでは書き換えない)
import type { DateStr, Task } from './types'

/** 古い順にそろえ、同じ日は1つにする */
export function sortDates(dates: readonly DateStr[]): DateStr[] {
  return [...new Set(dates)].sort()
}

/** 残っている進める日(今日から先で、やる日と同じ日を除く) */
export function openProgress(t: Pick<Task, 'do' | 'progress'>, today: DateStr): DateStr[] {
  return sortDates(t.progress ?? []).filter((d) => d >= today && d !== t.do)
}

/** 書く前に、過ぎた進める日とやる日と同じ日を外したもの(空なら項目ごと消す) */
export function tidyProgress(t: Task, today: DateStr): Task {
  if (!t.progress) return t
  const progress = openProgress(t, today)
  const next = { ...t }
  if (progress.length) next.progress = progress
  else delete next.progress
  return next
}

/** その日を足す・外す */
export function toggleDate(dates: readonly DateStr[], d: DateStr): DateStr[] {
  return dates.includes(d) ? dates.filter((x) => x !== d) : sortDates([...dates, d])
}

/**
 * 2台の進めた日を両方残して合わせる。base は前にドライブと合わせた時点(わからなければ省く)。
 * base にあって片方から消えている日は、その端末で外したものとして消す(趣味の時間の log と同じ)
 */
export function mergeDates(a: readonly DateStr[] = [], b: readonly DateStr[] = [], base: readonly DateStr[] = []): DateStr[] {
  const removed = base.filter((d) => !a.includes(d) || !b.includes(d))
  return sortDates([...a, ...b]).filter((d) => !removed.includes(d))
}
