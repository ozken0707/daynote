// 繰り返しの休止(仕様書「繰り返しの休止」)。いつ休んでいるかは、期間(pauses)から毎回ここで決める。ほかに休止中の印は持たない。
import type { DateStr, Pause, Repeat } from './types'

type HasPauses = Pick<Repeat, 'pauses'>

const covers = (p: Pause, date: DateStr) => p.from <= date && (p.to === undefined || date < p.to)

/** その日に休んでいれば、その期間。from の日から休み、to の日からまた出る。今日は logicalDate(朝4時で変わる)を渡す */
export function pauseOn(r: HasPauses, date: DateStr): Pause | undefined {
  return r.pauses?.findLast((p) => covers(p, date))
}

/** ファイルに書く形: from の順。to が from と同じか前の期間は残さない。1つも無ければ undefined */
export function tidyPauses(pauses: Pause[] | undefined): Pause[] | undefined {
  const list = (pauses ?? [])
    .filter((p) => p.to === undefined || p.to > p.from)
    .map((p): Pause => (p.to === undefined ? { from: p.from } : { from: p.from, to: p.to }))
    .sort((a, b) => a.from.localeCompare(b.from) || (a.to ?? '9999').localeCompare(b.to ?? '9999'))
  return list.length ? list : undefined
}

/** 今日から休む。to は再開の日(無ければ決めずに休む)。もう休んでいれば変えない */
export function startPause(r: HasPauses, today: DateStr, to?: DateStr): Pause[] | undefined {
  return pauseOn(r, today) ? r.pauses : tidyPauses([...(r.pauses ?? []), { from: today, to }])
}

/** 今の休みの再開の日を変える(undefined で外す)。休んでいなければ変えない */
export function movePauseEnd(r: HasPauses, today: DateStr, to?: DateStr): Pause[] | undefined {
  const now = pauseOn(r, today)
  return now ? tidyPauses(r.pauses!.map((p) => (p === now ? { from: p.from, to } : p))) : r.pauses
}

/** 今日からまた出す。休み始めた日なら、その期間ごと残さない */
export function endPause(r: HasPauses, today: DateStr): Pause[] | undefined {
  return tidyPauses(r.pauses?.map((p) => (covers(p, today) ? { from: p.from, to: today } : p)))
}
