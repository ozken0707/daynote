// 繰り返しの記録(仕様書「繰り返しの記録」)。詳細シートの右上の印から、上に重なる半分のシート。月の表を見るだけで、日は押せない。
// どの日に何を出すかは build.ts、先月より前の月を読むのは sync/engine.ts。
import { useState } from 'react'
import { monthTitle, shiftMonth, type Month } from '../calendar/build'
import { useNow } from '../list/useNow'
import { logicalDate, monthOf } from '../model/dates'
import type { DateStr, Repeat } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { hours } from '../today/sections'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { dayLabel, hasFrames, hasLegend, kindText, monthLog, unreadableText, type LogDay } from './build'
import { knownDays, useDoneMonths, useLogWeeks } from './useDoneMonths'
import { WeekBars } from './WeekBars'
import './log.css'

const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

type Props = {
  /** 記録を開いている繰り返し(保存してある中身)。null なら閉じている */
  repeat: Repeat | null
  engine: SyncEngine
  onClose: () => void
}

export function LogSheet({ repeat, engine, onClose }: Props) {
  // 閉じる間も中身を出しておく。開くたびに今月から始める
  const [shown, setShown] = useState(repeat)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(!!repeat)
  if (!!repeat !== wasOpen) {
    setWasOpen(!!repeat)
    if (repeat) setSession((n) => n + 1)
  }
  if (repeat && repeat !== shown) setShown(repeat)
  return (
    <HalfSheet open={!!repeat} onRequestClose={onClose} label="log">
      {shown && <Body key={session} repeat={shown} engine={engine} onClose={onClose} />}
    </HalfSheet>
  )
}

function Body({ repeat, engine, onClose }: { repeat: Repeat; engine: SyncEngine; onClose: () => void }) {
  const today = logicalDate(useNow())
  const thisMonth = monthOf(today)
  // null は今月(朝4時に月が変わったら、新しい今月になる)
  const [picked, setPicked] = useState<Month | null>(null)
  const month = picked ?? thisMonth
  const go = (m: Month) => setPicked(m === thisMonth ? null : m)
  const title = monthTitle(month, today)
  const hobby = repeat.section === 'hobbies'
  // 途中までの日しか無い月にも戻れる(hobbies に途中までは無い)
  const oldest = (hobby ? engine.oldestDoneMonth() : engine.oldestLogMonth()) ?? thisMonth

  return (
    <div className="rl">
      <div className="rl-head">
        <div className="rl-name">
          <p className="rl-title">{repeat.title}</p>
          <p className="rl-kind">{kindText(repeat)}</p>
        </div>
        <button className="rl-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="rl-month">
        <p className="rl-month-title" aria-live="polite">
          <span className="rl-month-number">{title.number}</span>
          <span className="rl-month-name">{title.name}</span>
        </p>
        {month !== thisMonth && (
          <button className="rl-today" onClick={() => setPicked(null)}>
            today
          </button>
        )}
        <button className="rl-step" aria-label="previous month" disabled={month <= oldest} onClick={() => go(shiftMonth(month, -1))}>
          <Icon name="chevron-left" color="sub" />
        </button>
        <button className="rl-step" aria-label="next month" disabled={month >= thisMonth} onClick={() => go(shiftMonth(month, 1))}>
          <Icon name="chevron-right" color="sub" />
        </button>
      </div>
      <MonthTable repeat={repeat} engine={engine} month={month} today={today} hobby={hobby} />
      {hobby && <HobbyWeeks repeat={repeat} engine={engine} today={today} />}
    </div>
  )
}

type TableProps = { repeat: Repeat; engine: SyncEngine; month: Month; today: DateStr; hobby: boolean }

function MonthTable({ repeat, engine, month, today, hobby }: TableProps) {
  // 枠を出し始める日は前の月で決まるので、枠を出す見出しだけ前の月も読む
  const [now, before] = useDoneMonths(engine, repeat.id, hasFrames(repeat) ? [month, shiftMonth(month, -1)] : [month], hobby)
  const done = knownDays(now)
  if (now.state === 'failed' && !done)
    return (
      <p className="rl-unreadable" role="status">
        {unreadableText(month, !!now.offline || !navigator.onLine)}
      </p>
    )
  // 月をまたぐ休みの線のため、隣の日にやったかを手元で分かる分だけ見る(このために読みには行かない)
  const doneOutside = (d: DateStr) => {
    const m = engine.doneMonth(repeat.id, monthOf(d), hobby)
    return m.days.has(d) || m.partials.has(d)
  }
  const { partials } = now
  const weeks = monthLog({ repeat, month, today, done, partials, doneBefore: !!before && before.days.size + before.partials.size > 0, doneOutside })
  return (
    <div>
      <div className="rl-names" aria-hidden>
        {WEEKDAY_NAMES.map((name) => (
          <span key={name} className={name === 'sun' ? 'tone-sunday' : name === 'sat' ? 'tone-saturday' : ''}>
            {name}
          </span>
        ))}
      </div>
      {/* いつも6週分の高さ。月を移っても ‹ › の場所が動かない */}
      <div className="rl-table">{weeks.flat().map((c, i) => (c ? <Day key={c.date} cell={c} hobby={hobby} /> : <span key={i} />))}</div>
      {/* 記録の無い月の文と印の説明は同じ段に置き、月を移っても高さを変えない */}
      {now.state === 'read' && !now.days.size && !partials.size ? (
        <p className="rl-none">この月の記録はありません</p>
      ) : hasLegend(repeat, partials) ? (
        <Legend />
      ) : (
        <p className="rl-none" />
      )}
    </div>
  )
}

const LEGEND = [
  ['done', '完了'],
  ['partial', '途中まで'],
  ['missed', 'なし'],
] as const

/** 四角の印の説明。日ごとの読み上げがあるので、読み上げには出さない */
function Legend() {
  return (
    <p className="rl-legend" aria-hidden>
      {LEGEND.map(([state, name]) => (
        <span key={state} className={state}>
          <i className="rl-box" />
          {name}
        </span>
      ))}
    </p>
  )
}

function Day({ cell, hobby }: { cell: LogDay; hobby: boolean }) {
  return (
    <span className={`rl-day ${cell.state}`} role="img" aria-label={dayLabel(cell, hobby)}>
      <span className="rl-number">
        {cell.day}
        {cell.isToday && <i className="rl-dot" />}
      </span>
      {cell.state === 'done' && hobby ? (
        <span className="rl-hours">{hours(cell.min)}</span>
      ) : (
        (cell.state === 'done' || cell.state === 'partial' || cell.state === 'missed') && <i className="rl-box" />
      )}
      {cell.line && <i className={`rl-line${cell.line.left ? ' left' : ''}${cell.line.right ? ' right' : ''}`} />}
    </span>
  )
}

function HobbyWeeks({ repeat, engine, today }: { repeat: Repeat; engine: SyncEngine; today: DateStr }) {
  return <WeekBars weeks={useLogWeeks(engine, repeat, today)} target={repeat.target_min ?? 0} />
}
