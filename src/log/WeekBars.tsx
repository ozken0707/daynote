// 過去8週間の棒(趣味の時間のシートと、hobbies の記録で同じもの)。月曜から日曜の合計で、点線は今の週の目標。
import type { CSSProperties } from 'react'
import { md } from '../today/sections'
import { Icon } from '../ui/Icon'
import { barsOf, hasTime, weekLabel, type LogWeek } from './build'
import './log.css'

const percent = (n: number) => `${n * 100}%`

/** 8週とも0時間なら、見出しごと出さない */
export function WeekBars({ weeks, target }: { weeks: LogWeek[]; target: number }) {
  if (!hasTime(weeks)) return null
  const { bars, target: line } = barsOf(weeks, target)
  return (
    <div className="wb">
      <p className="wb-heading">last 8 weeks</p>
      <div className="wb-bars" role="img" aria-label={weeks.map(weekLabel).join('、')} style={line === null ? undefined : ({ '--wb-target': percent(line) } as CSSProperties)}>
        {bars.map((b) =>
          b.rest ? (
            <span key={b.start} className="wb-rest">
              <Icon name="pause-small" color="faint" />
            </span>
          ) : (
            <span key={b.start} className={`wb-bar${b.height === null ? ' unread' : b.reached ? ' reached' : ''}`} style={{ height: percent(b.height ?? 0) }} />
          ),
        )}
        {line !== null && <span className="wb-target" />}
      </div>
      <div className="wb-ends">
        <span>{md(weeks[0].start)}</span>
        <span>this week</span>
      </div>
    </div>
  )
}
