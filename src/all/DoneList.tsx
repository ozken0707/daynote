// 終えたタスクの一覧(仕様書「終えたタスクの一覧」)。すべて画面のシートで done を押している間、all の代わりに出す。
// 見返すだけの一覧なので、行に四角も長押しも左スライドも無い。直す・戻す・消すのは詳細シートから。
import { useEffect } from 'react'
import { monthTitle, shiftMonth, type Month } from '../calendar/build'
import { FitSub } from '../list/FitSub'
import { pressable } from '../list/pressable'
import { useColumns } from '../list/useColumns'
import { monthOf, weekdayOf } from '../model/dates'
import type { DateStr } from '../model/types'
import type { DoneTasks, SyncEngine } from '../sync/engine'
import { toneClass } from '../today/tone'
import { Icon } from '../ui/Icon'
import { buildDone, nothingDone, readingText, splitDays, unreadableText, type DoneDay, type DoneRow } from './done'
import type { Filter, Tag } from './filter'
import '../log/log.css'
import './done.css'

type Props = {
  engine: SyncEngine
  month: Month
  onMonth: (m: Month) => void
  /** month の分(engine.doneTasks) */
  tasks: DoneTasks
  today: DateStr
  filter: Filter
  tags: Tag[]
  onOpen: (id: string) => void
}

export function DoneList({ engine, month, onMonth, tasks, today, filter, tags, onOpen }: Props) {
  const unread = tasks.state === 'unread'
  const read = () => void engine.readDoneTasks(month)
  // 月を開いたときに読む。読めなかった月は、開き直したときと「もう一度」で読み直す
  useEffect(() => {
    void engine.readDoneTasks(month)
  }, [engine, month, unread])

  const [left, right] = splitDays(tasks.state === 'read' ? buildDone(tasks.tasks, engine.knownTasks(), filter) : [])
  const { leftRef, rightRef } = useColumns(`${month}:${tasks.state}:${tags.length}`)
  const thisMonth = monthOf(today)
  const oldest = engine.oldestDoneMonth() ?? thisMonth
  const title = monthTitle(month, today)
  return (
    <div className="cols dn">
      <div className="col col-left" ref={leftRef}>
        <div className="rl-month">
          <p className="rl-month-title" aria-live="polite">
            <span className="rl-month-number">{title.number}</span>
            <span className="rl-month-name">{title.name}</span>
          </p>
          <button className="rl-step" aria-label="previous month" disabled={month <= oldest} onClick={() => onMonth(shiftMonth(month, -1))}>
            <Icon name="chevron-left" color="sub" />
          </button>
          <button className="rl-step" aria-label="next month" disabled={month >= thisMonth} onClick={() => onMonth(shiftMonth(month, 1))}>
            <Icon name="chevron-right" color="sub" />
          </button>
        </div>
        {(tasks.state === 'reading' || unread) && (
          <p className="dn-note">
            <Icon name="refresh-cw-small" color="ink" className="dn-spin" />
            {readingText(month, tasks.read, tasks.total)}
          </p>
        )}
        {tasks.state === 'failed' && (
          <p className="dn-note" role="status">
            {unreadableText(month, !!tasks.offline || !navigator.onLine)}
            <button className="dn-again" onClick={read}>
              もう一度
            </button>
          </p>
        )}
        {tasks.state === 'read' && !left.length && <p className="dn-note">{nothingDone(month, tags)}</p>}
        <Days days={left} onOpen={onOpen} />
      </div>
      <div className="col col-right" ref={rightRef}>
        <Days days={right} onOpen={onOpen} />
      </div>
    </div>
  )
}

function Days({ days, onOpen }: { days: DoneDay[]; onOpen: (id: string) => void }) {
  return days.map((d) => (
    <section key={d.date} className="dn-day">
      <h2 className="dn-date">
        <span className="dn-number">{Number(d.date.slice(8))}</span>
        <span className={toneClass(d.date)}>{weekdayOf(d.date)}</span>
      </h2>
      <div className="dn-rows">
        {d.items.map((i) => (
          <div key={i.row.key}>
            <Line row={i.row} onOpen={onOpen} />
            {i.kids.length > 0 && (
              <div className="dn-kids">
                {i.kids.map((k) => (
                  <Line key={k.key} row={k} onOpen={onOpen} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  ))
}

function Line({ row, onOpen }: { row: DoneRow; onOpen: (id: string) => void }) {
  return (
    <div className={`dn-row press${row.dropped ? ' dropped' : ''}${row.sub ? ' two' : ''}`} data-key={row.key} {...pressable(() => onOpen(row.id))}>
      <div className="row-text">
        <p className="row-title">{row.title}</p>
        {row.subParts ? <FitSub parts={row.subParts} /> : row.sub && <p className="row-sub">{row.sub}</p>}
      </div>
      {row.dropped && <p className="dn-dropped">dropped</p>}
    </div>
  )
}
