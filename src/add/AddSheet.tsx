// 追加シート(Figma「追加シート 決定版」)。task と repeat を切り替えて足す。
import { useEffect, useRef, useState } from 'react'
import { makeId } from '../model/dates'
import type { DateStr, Priority } from '../model/types'
import { PRIORITIES } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addRepeat, addTask } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { expectDrop } from '../ui/motion'
import {
  canSubmit,
  emptyForm,
  isCommitEnter,
  pickDue,
  pickPriority,
  toggle,
  toNewRepeat,
  toNewTask,
  type Mode,
  type TaskForm,
} from './form'
import { AreaThemeLine, MemoLine, RepeatFields } from './fields'
import { Chip, DateChips, Line, TimeChip } from './parts'
import './add.css'

type Props = {
  open: boolean
  onClose: () => void
  engine: SyncEngine
  /** 今日(4時で切り替わる日) */
  today: DateStr
  /** やる日の最初の値。今日画面なら今日、メモ画面なら空 */
  initialDo?: DateStr
}

export function AddSheet({ open, onClose, engine, today, initialDo }: Props) {
  // 開くたびに作り直して、毎回 task・最初の値から始める(閉じる動きの間は中身を残す)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((n) => n + 1)
  }
  return (
    <Sheet open={open} onRequestClose={onClose} label="new task">
      <TaskSheet key={session} engine={engine} today={today} initialDo={initialDo} onClose={onClose} />
    </Sheet>
  )
}

function TaskSheet({ engine, today, initialDo, onClose }: Omit<Props, 'open'>) {
  const [form, setForm] = useState<TaskForm>(() => emptyForm(initialDo))
  const [calendar, setCalendar] = useState<'do' | 'due' | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const sending = useRef(false)

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [])

  const submit = () => {
    if (!canSubmit(form) || sending.current) return
    sending.current = true
    const now = new Date()
    const id = makeId(now)
    expectDrop(`${form.mode}:${id}`, SHEET_CLOSE_MS)
    onClose()
    const op = form.mode === 'task' ? addTask(engine, toNewTask(form), now, id) : addRepeat(engine, toNewRepeat(form), now, id)
    op.then(() => engine.push())
      .catch((e) => console.error(e))
  }

  const dateRow = (which: 'do' | 'due') => (
    <DateChips
      today={today}
      value={form[which]}
      onPick={(d) => setForm((f) => (which === 'due' ? pickDue(f, d) : { ...f, do: toggle(f.do, d) }))}
      calendarOpen={calendar === which}
      onToggleCalendar={() => setCalendar((c) => (c === which ? null : which))}
    />
  )

  return (
    <div className="add">
      {/* × は左上。決める操作(↑)は下にあるので右上には何も置かない */}
      <div className="add-head sheet-top">
        <button className="add-close sheet-x" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
        <p className="add-kicker">new {form.mode}</p>
      </div>

      <div className="add-modes" role="tablist">
        {MODES.map((m) => (
          <button
            key={m}
            className={`add-mode${form.mode === m ? ' on' : ''}`}
            role="tab"
            aria-selected={form.mode === m}
            onClick={() => setForm((f) => ({ ...f, mode: m }))}
          >
            {m}
          </button>
        ))}
      </div>

      <div className="add-title">
        <input
          ref={titleRef}
          className="add-title-input"
          value={form.title}
          aria-label="title"
          enterKeyHint="send"
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          onKeyDown={(e) => {
            if (!isCommitEnter(e)) return
            e.preventDefault()
            submit()
          }}
        />
        <button className="add-send" aria-label="add" disabled={!canSubmit(form)} onClick={submit}>
          <span className="add-send-box">
            <Icon name="up" color="onink" />
          </span>
        </button>
      </div>

      <div className="add-rows">
        {form.mode === 'repeat' && <RepeatFields form={form} setForm={setForm} />}

        {form.mode === 'task' && (
          <>
        <Line icon="row-calendar" name="do date">
          {dateRow('do')}
        </Line>

        <Line icon="flag" name="deadline">
          {dateRow('due')}
          {form.due && <TimeChip value={form.due_time} onChange={(t) => setForm((f) => ({ ...f, due_time: t }))} />}
        </Line>

        <Line icon="layers" name="priority">
          <div className="add-chips">
            {PRIORITIES.map((p: Priority) => (
              <Chip key={p} on={form.priority === p} onClick={() => setForm((f) => pickPriority(f, p))} label={p} />
            ))}
          </div>
        </Line>

          </>
        )}

        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind={form.mode === 'task'} />
        <MemoLine form={form} setForm={setForm} />
      </div>
    </div>
  )
}

const MODES: Mode[] = ['task', 'repeat']
