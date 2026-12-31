// 記録に要る月を、開いたときに読みに行く。読み終わると engine が描き直させるので、中身は描くたびに engine から取る。
import { useEffect } from 'react'
import type { Month } from '../calendar/build'
import type { DateStr, Repeat } from '../model/types'
import type { DoneMonth, SyncEngine } from '../sync/engine'
import { weekMonths, weekTotals, type LogWeek } from './build'

/** 先月より前の月があれば読む(読めなかった月は、その月をもう一度開いたときに読み直す) */
export function useDoneMonths(engine: SyncEngine, repeatId: string, months: Month[], minutes: boolean): DoneMonth[] {
  const key = months.join()
  useEffect(() => {
    for (const m of key.split(',')) void engine.readDoneMonth(repeatId, m, minutes)
  }, [engine, repeatId, key, minutes])
  return months.map((m) => engine.doneMonth(repeatId, m, minutes))
}

/** 出せるもの: 読み終えた月か、手元に写しのある月。どちらでもなければ null */
export const knownDays = (m: DoneMonth) => (m.state === 'read' || m.days.size > 0 || m.partials.size > 0 ? m.days : null)

/** 過去8週間の合計(hobbies) */
export function useLogWeeks(engine: SyncEngine, repeat: Pick<Repeat, 'id' | 'pauses'>, today: DateStr): LogWeek[] {
  const months = weekMonths(today)
  const read = useDoneMonths(engine, repeat.id, months, true)
  return weekTotals(today, (m) => knownDays(read[months.indexOf(m)]), repeat)
}
