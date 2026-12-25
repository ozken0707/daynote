// 予定を読む範囲(仕様書「読む許可と、読めないとき」)。月の表の端の日まで読む。
import { monthWeeks, shiftMonth, type Month } from '../calendar/build'
import { monthOf } from '../model/dates'
import type { DateStr } from '../model/types'
import type { Range } from './build'

/** その月の表に出る日 */
export function monthRange(month: Month): Range {
  const weeks = monthWeeks(month)
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] }
}

/** いつも読む範囲: 先月の表の最初の日から、3か月先の表の最後の日まで */
export function baseRange(today: DateStr): Range {
  const month = monthOf(today)
  return { from: monthRange(shiftMonth(month, -1)).from, to: monthRange(shiftMonth(month, 3)).to }
}
