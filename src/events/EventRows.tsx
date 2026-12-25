// 1日のいちばん下に出す予定(week と、カレンダーの選んだ日の一覧で同じ)。タスクの行(list/Rows)とは別のもので、
// 四角・左スライド・長押し・落とす動きは無い。押すと Google カレンダーを新しいタブで開く。
import type { EventRow } from './build'
import './events.css'

export function EventRows({ rows }: { rows: EventRow[] }) {
  if (!rows.length) return null
  return (
    <div className="week-group ev-group">
      <h3 className="week-label">event</h3>
      <div className="ev-rows">
        {rows.map((r) => {
          const inside = (
            <>
              <span className="ev-title">{r.title}</span>
              <span className="ev-time">
                <span>{r.time}</span>
                {r.end && <span className="ev-end">{r.end}</span>}
              </span>
            </>
          )
          return r.link ? (
            <a key={r.key} className="ev-row" href={r.link} target="_blank" rel="noopener noreferrer">
              {inside}
            </a>
          ) : (
            <div key={r.key} className="ev-row">
              {inside}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** 曜日の右の、祝日と行事の名前 */
export function DayName({ name }: { name?: string }) {
  return name ? <p className="ev-day-name">{name}</p> : null
}

/** 写しも無く、読めてもいないとき、一番上の小さい字の右に */
export function EventsMissing({ show }: { show: boolean }) {
  return show ? <p className="ev-missing">予定を読めていません</p> : null
}
