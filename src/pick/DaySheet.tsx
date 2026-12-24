// 日を選ぶ半分のシート(仕様書「進める日」の「日を選ぶ」)。行の do・progress のボタンから開く。今日画面とすべて画面で同じもの。
// do は日を押すと決まって閉じ、progress は何日でも選んで save で決める。外を押す・下へ引く・Esc は選んだ日を捨てる(聞かない)。
import { useEffect, useRef, useState } from 'react'
import { toggle } from '../add/form'
import { Calendar, DayChips } from '../add/parts'
import { datesText, md } from '../add/text'
import { dueShown } from '../model/dates'
import { openProgress, toggleDate } from '../model/progress'
import type { DateStr, Task } from '../model/types'
import { PICK_CLOSE_MS } from '../ui/durations'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import type { DayKind, DayPick } from './useDayPick'
import './day-sheet.css'

type Props = {
  /** 開いているタスクと、どちらの日か。null なら閉じている */
  pick: { task: Task; kind: DayKind } | null
  today: DateStr
  onClose: () => void
  onDecide: (p: DayPick) => void
}

export function DaySheet({ pick, today, onClose, onDecide }: Props) {
  // 閉じる間も中身を出しておく。開くたびに選び直しから始める
  const [shown, setShown] = useState(pick)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(!!pick)
  if (!!pick !== wasOpen) {
    setWasOpen(!!pick)
    if (pick) setSession((n) => n + 1)
  }
  if (pick && (pick.task !== shown?.task || pick.kind !== shown.kind)) setShown(pick)
  return (
    <HalfSheet open={!!pick} onRequestClose={onClose} label={pick?.kind ?? shown?.kind ?? 'do'}>
      {shown && <Body key={session} task={shown.task} kind={shown.kind} today={today} onClose={onClose} onDecide={onDecide} />}
    </HalfSheet>
  )
}

function Body({ task, kind, today, onClose, onDecide }: { task: Task; kind: DayKind } & Omit<Props, 'pick'>) {
  const isDo = kind === 'do'
  const [dates, setDates] = useState<DateStr[]>(() => (isDo ? (task.do ? [task.do] : []) : openProgress(task, today)))
  // do は押した日の塗りが見えてから閉じる。その間にもう一度押しても決め直さない
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const onPick = (d: DateStr) => {
    if (!isDo) return setDates((list) => toggleDate(list, d))
    if (timer.current) return
    const next = toggle(dates[0], d)
    setDates(next ? [next] : [])
    timer.current = window.setTimeout(() => onDecide({ id: task.id, kind: 'do', date: next }), PICK_CLOSE_MS)
  }

  // もう片方の日は枠、締切の日は橙。その意味を下に小さく書く
  const other = isDo ? openProgress(task, today) : task.do && task.do >= today ? [task.do] : []
  const due = dueShown(task)
  const notes = [other.length ? `枠は ${isDo ? 'progress' : 'do'} ${datesText(other)}` : '', due ? `橙は deadline ${md(due.date)}` : ''].filter(Boolean)
  const locked = isDo ? undefined : other

  return (
    <div className="ds">
      <div className="ds-head">
        <div className="ds-name">
          <p className="ds-kind">{kind}</p>
          <p className="ds-title">{task.title}</p>
        </div>
        <button className="ds-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="add-chips">
        <DayChips today={today} values={dates} locked={locked} onPick={onPick} />
      </div>
      <Calendar today={today} values={dates} onPick={onPick} ring={other} locked={locked} due={due?.date} />
      {(notes.length > 0 || !isDo) && (
        <div className="ds-foot">
          <p className="ds-note">{notes.join('、')}</p>
          {!isDo && (
            <button className="sheet-save" data-save onClick={() => onDecide({ id: task.id, kind: 'progress', dates })}>
              save
            </button>
          )}
        </div>
      )}
    </div>
  )
}
