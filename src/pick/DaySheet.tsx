// 日を選ぶ半分のシート(仕様書「進める日」の「日を選ぶ」)。行の do・progress のボタンから開く。今日画面とすべて画面で同じもの。
// 日を押すと印だけが変わり(do は1日だけ、progress は何日でも)、save で決めて閉じる。外を押す・下へ引く・Esc は選んだ日を捨てる(聞かない)。
import { useState } from 'react'
import { Calendar, DayChips } from '../add/parts'
import { datesText, md } from '../add/text'
import { dueColor, dueShown, type DueColor } from '../model/dates'
import { openProgress } from '../model/progress'
import type { DateStr, Task } from '../model/types'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { pickedDays, pickOf, pressDay, type DayKind, type DayPick } from './days'
import './day-sheet.css'

type Props = {
  /** 開いているタスクと、どちらの日か。null なら閉じている */
  pick: { task: Task; kind: DayKind } | null
  today: DateStr
  onClose: () => void
  onDecide: (p: DayPick) => void
}

/** 下の説明に書く、締切の色の名前 */
const COLOR_NAME: Record<DueColor, string> = { warn: '橙', accent: '青' }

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
  const [dates, setDates] = useState(() => pickedDays(task, kind, today))
  const onPick = (d: DateStr) => setDates((list) => pressDay(kind, list, d))

  // もう片方の日は枠、締切の日は橙か青(dueColor)。その意味を下に小さく書く
  const other = isDo ? openProgress(task, today) : task.do && task.do >= today ? [task.do] : []
  const due = dueShown(task)
  const color = dueColor(task, today)
  const notes = [other.length ? `枠は ${isDo ? 'progress' : 'do'} ${datesText(other)}` : '', due && color ? `${COLOR_NAME[color]}は deadline ${md(due.date)}` : ''].filter(Boolean)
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
      <Calendar today={today} values={dates} onPick={onPick} ring={other} locked={locked} due={due && { date: due.date, color }} />
      <div className="ds-foot">
        <p className="ds-note">{notes.join('、')}</p>
        <button className="sheet-save" data-save onClick={() => onDecide(pickOf(task.id, kind, dates))}>
          save
        </button>
      </div>
    </div>
  )
}
