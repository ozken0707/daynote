// 今日画面の、大きな日付の右の予定(仕様書「予定(Google カレンダー)」の「今日画面」)。何を出すかの計算は events/build.ts。
// 形は2つ。two: スマホと 900〜1099px の、曜日の上の2段(全体が1つの押す所) / column: 600〜899px と 1100px 以上の、1つの列(1段ずつがリンク)
import { Fragment } from 'react'
import { columnRest, COLUMN_MAX, headLines, type EventRow, type HeadLine, type TodayEvent } from '../events/build'
import { EventLine } from '../events/EventRows'
import { Icon } from '../ui/Icon'
import type { HeadForm } from './useHeadPlans'

export type HeadPlansProps = {
  events: readonly TodayEvent[]
  form: HeadForm
  ends: boolean
  open: boolean
  /** 閉じる動きの間。増えた行は残すが、押せない */
  closing?: boolean
  onToggle: () => void
  /** 写しも無く、読めてもいない */
  missing: boolean
  /** まとめて選んでいる間は押せない(1週間の帯と同じく、薄くはしない) */
  off?: boolean
}

export function HeadPlans({ events, form, ends, open, closing, onToggle, missing, off }: HeadPlansProps) {
  if (missing) return <p className={`plans plans-${form} plans-missing`}>予定を読めていません</p>
  if (!events.length) return null
  return form === 'two' ? <Two events={events} open={open} onToggle={onToggle} off={off} /> : <Column events={events} ends={ends} open={open} closing={closing} onToggle={onToggle} off={off} />
}

const labelOf = (e: EventRow) => `${e.title} ${e.time}`
const LINK = { target: '_blank', rel: 'noopener noreferrer' }

function Two({ events, open, onToggle, off }: Pick<HeadPlansProps, 'events' | 'open' | 'onToggle' | 'off'>) {
  const lines = headLines(events).map((l, i) => <Line key={i} line={l} />)
  if (events.length > 1)
    return (
      <button className="plans plans-two" aria-expanded={open} aria-label={events.map(labelOf).join('、')} onClick={onToggle} inert={off}>
        {lines}
      </button>
    )
  const [only] = events
  return only.link ? (
    <a className="plans plans-two" href={only.link} {...LINK} aria-label={labelOf(only)} inert={off}>
      {lines}
    </a>
  ) : (
    <div className="plans plans-two">{lines}</div>
  )
}

/** 1つなら名前だけを切る。「・」でつないだ段は、段の終わりを切る */
function Line({ line: { parts, rest } }: { line: HeadLine }) {
  if (parts.length > 1)
    return (
      <span className="plan-line plan-joined">
        {parts.map((p, i) => (
          <Fragment key={i}>
            {i > 0 && '・'}
            {p.title}
            {p.time && <span className="plan-time">{p.time}</span>}
          </Fragment>
        ))}
      </span>
    )
  const [{ title, time }] = parts
  return (
    <span className="plan-line">
      {title && <span className="plan-name">{title}</span>}
      {time && <span className="plan-time">{time}</span>}
      {rest > 0 && <span className="plan-time">+{rest}</span>}
    </span>
  )
}

function Column({ events, ends, open, closing, onToggle, off }: Pick<HeadPlansProps, 'events' | 'ends' | 'open' | 'closing' | 'onToggle' | 'off'>) {
  const rest = columnRest(events)
  const rowsOf = (list: readonly TodayEvent[], from = 0) =>
    list.map((e, k) => {
      const i = from + k
      return (
        <div key={e.key} className="plan-row">
          {/* 押せるのは段の全体(::after)。「+N」はリンクの中に入れられないので、上に重ねる */}
          {e.link ? (
            <a className="plan-name" href={e.link} {...LINK} aria-label={labelOf(e)}>
              {e.title}
            </a>
          ) : (
            <span className="plan-name">{e.title}</span>
          )}
          <span className="plan-right">
            <span className="plan-time" aria-hidden={!!e.link}>
              {ends ? e.time : e.short}
            </span>
            {rest > 0 && i === COLUMN_MAX - 1 && (
              <button className="plan-more" aria-expanded={open} aria-label={open ? `ほかの${rest}件を閉じる` : `ほかの${rest}件も出す`} onClick={onToggle}>
                {open ? <Icon name="chevron-down" color="sub" /> : `+${rest}`}
              </button>
            )}
          </span>
        </div>
      )
    })
  return (
    <div className="plans plans-column" inert={off}>
      {rowsOf(events.slice(0, COLUMN_MAX))}
      {/* 5段目から。窓の下の端が動いて見えてくる(useHeadMotion.ts) */}
      {(open || closing) && (
        <div className={`plans-window${closing ? ' leaving' : ''}`} {...leaving(closing)}>
          <div className="plans-rest">{rowsOf(events.slice(COLUMN_MAX), COLUMN_MAX)}</div>
        </div>
      )}
    </div>
  )
}

/** 閉じる動きの間だけ残しているものは、押せず、読み上げもしない。画面を移るときの写しにも残さない(app/tabSlide.ts) */
const leaving = (closing?: boolean) => (closing ? { inert: true, 'aria-hidden': true, 'data-leaving': '' } : {})

/** 2段の形で開いたとき、1週間の帯の下に出す全部の行(week の予定の行と同じ形。見出しは出さない) */
export function HeadRows({ events, off, closing }: { events: readonly TodayEvent[]; off?: boolean; closing?: boolean }) {
  return (
    <div className="plans-open" inert={off} {...leaving(closing)}>
      <div className="plans-window">
        <div>
          {events.map((e) => (
            <EventLine key={e.key} row={e} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** 下へスクロールしたときの細い帯の右端。次の1件(時刻のある予定だけ) */
export function MiniPlan({ event }: { event?: TodayEvent }) {
  if (!event) return null
  return (
    <p className="mini-plan">
      <span className="plan-name">{event.title}</span>
      <span className="plan-time">{event.short}</span>
    </p>
  )
}
