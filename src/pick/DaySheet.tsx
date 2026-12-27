// 日を選ぶ半分のシート(仕様書「進める日」の「日を選ぶ」)。行の do・progress のボタンから開く。今日画面とすべて画面で同じもの。
// まとめて選んだときも同じシートで、頭と左下の文、開いたときの黒い日だけが違う(many.ts)。
// 日を押すと印だけが変わり(do は1日だけ、progress は何日でも)、save で決めて閉じる。外を押す・下へ引く・Esc は選んだ日を捨てる(聞かない)。
import { useState, type ReactNode } from 'react'
import { Calendar, DayChips } from '../add/parts'
import { datesText, md } from '../add/text'
import { dueColor, dueShown, type DueColor } from '../model/dates'
import { openProgress } from '../model/progress'
import type { DateStr, Task } from '../model/types'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { pickedDays, pickOf, pressDay, type DayKind, type DayPick } from './days'
import { commonDays, dueMarks, lockedDays, manyNote, type ManyPick, type Note } from './many'
import type { OpenPick } from './useDayPick'
import './day-sheet.css'

type Props = {
  /** 開いているタスク(まとめて選んだときは tasks)と、どちらの日か。null なら閉じている */
  pick: OpenPick | null
  today: DateStr
  onClose: () => void
  onDecide: (p: DayPick) => void
  /** × の左の印: このタスクを選んで、まとめて日を変える状態を始める。無ければ印を出さない */
  onSelect?: (id: string) => void
  onDecideMany?: (p: ManyPick) => void
}

const samePick = (a: OpenPick, b: OpenPick | null) => {
  if (!b || a.kind !== b.kind) return false
  if ('task' in a) return 'task' in b && a.task === b.task
  return 'tasks' in b && a.tasks.length === b.tasks.length && a.tasks.every((t, i) => t === b.tasks[i])
}

/** 下の説明に書く、締切の色の名前 */
const COLOR_NAME: Record<DueColor, string> = { warn: '橙', accent: '青' }

export function DaySheet({ pick, today, onClose, onDecide, onSelect, onDecideMany }: Props) {
  // 閉じる間も中身を出しておく。開くたびに選び直しから始める
  const [shown, setShown] = useState(pick)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(!!pick)
  if (!!pick !== wasOpen) {
    setWasOpen(!!pick)
    if (pick) setSession((n) => n + 1)
  }
  if (pick && !samePick(pick, shown)) setShown(pick)
  return (
    <HalfSheet open={!!pick} onRequestClose={onClose} label={pick?.kind ?? shown?.kind ?? 'do'}>
      {shown && 'task' in shown && <Body key={session} task={shown.task} kind={shown.kind} today={today} onClose={onClose} onDecide={onDecide} onSelect={onSelect} />}
      {shown && 'tasks' in shown && <ManyBody key={session} tasks={shown.tasks} kind={shown.kind} today={today} onClose={onClose} onDecide={(p) => onDecideMany?.(p)} />}
    </HalfSheet>
  )
}

function Body({ task, kind, today, onClose, onDecide, onSelect }: { task: Task; kind: DayKind } & Omit<Props, 'pick' | 'onDecideMany'>) {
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
    <Frame
      head={kind}
      title={task.title}
      mark={
        onSelect && (
          <button className="ds-select" aria-label="select" data-tip="select" onClick={() => onSelect(task.id)}>
            <Icon name="list-checks" color="sub" />
          </button>
        )
      }
      note={{ text: notes.join('、') }}
      onClose={onClose}
      onSave={() => onDecide(pickOf(task.id, kind, dates))}
    >
      <div className="add-chips">
        <DayChips today={today} values={dates} locked={locked} onPick={onPick} />
      </div>
      <Calendar today={today} values={dates} onPick={onPick} ring={other} locked={locked} due={due && [{ date: due.date, color }]} />
    </Frame>
  )
}

/** まとめて選んだとき。今の日の枠(ring)は出さず、数字の色は全部の締切に付ける */
function ManyBody({ tasks, kind, today, onClose, onDecide }: { tasks: Task[]; kind: DayKind; today: DateStr; onClose: () => void; onDecide: (p: ManyPick) => void }) {
  const [opened] = useState(() => commonDays(tasks, kind, today))
  const [dates, setDates] = useState(opened)
  const onPick = (d: DateStr) => setDates((list) => pressDay(kind, list, d))
  const locked = lockedDays(tasks, kind, today)
  return (
    <Frame
      head={
        <>
          {kind} <span className="ds-count">{tasks.length}件</span>
        </>
      }
      title={tasks.map((t) => t.title).join(' · ')}
      note={manyNote(tasks, kind, dates, today)}
      onClose={onClose}
      onSave={() => onDecide({ ids: tasks.map((t) => t.id), kind, opened, dates })}
    >
      <div className="add-chips">
        <DayChips today={today} values={dates} locked={locked} onPick={onPick} />
      </div>
      <Calendar today={today} values={dates} onPick={onPick} locked={locked} due={dueMarks(tasks, today)} />
    </Frame>
  )
}

/** 頭(種類・題名・印・×)と、左下の文・save。mark は × の左の印 */
function Frame({ head, title, mark, note, onClose, onSave, children }: { head: ReactNode; title: string; mark?: ReactNode; note: Note; onClose: () => void; onSave: () => void; children: ReactNode }) {
  return (
    <div className="ds">
      <div className="ds-head">
        <div className="ds-name">
          <p className="ds-kind">{head}</p>
          <p className="ds-title">{title}</p>
        </div>
        {mark}
        <button className="ds-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      {children}
      <div className="ds-foot">
        <p className={`ds-note${note.warn ? ' warn' : ''}`}>{note.text}</p>
        <button className="sheet-save" data-save onClick={onSave}>
          save
        </button>
      </div>
    </div>
  )
}
