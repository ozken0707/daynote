// 子タスクを、やる日・締切・時刻・種類と一緒に作るシート。詳細シートの子タスクの欄の details から、詳細シートの上に重ねて開く。
// 追加シートの子タスク用の形: 見出しは subtask、task / repeat の切り替えは無し、題名の下に親の名前(押せない)、行は do・due・time・kind だけ。
// 一番下の save で作って閉じる(題名が無ければ題名の下に理由)。× は作らずに閉じ、打った題名は子タスクの欄に戻す(変更があれば聞く)。
// 子を作るのは押した時点で効き、親の詳細シートの save とは別
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { KindLine } from '../add/fields'
import { pickDue, toggle, type TaskForm } from '../add/form'
import { DateChips, Line, TimeChip } from '../add/parts'
import { kindAllowed } from '../model/kind'
import type { Area, DateStr } from '../model/types'
import { Sheet } from '../ui/Sheet'
import { useDiscardGuard } from '../ui/discardGuard'
import { DiscardConfirm, FieldError, SheetFoot, SheetHead } from '../ui/SheetParts'
import { sameForm, subtaskForm, taskErrors } from './form'

type Props = {
  open: boolean
  /** 開いたときの題名(子タスクの欄に打っていた文字) */
  title: string
  parentTitle: string
  /** 親の保存済みのエリア(save していない変更は使わない)。kind の行はこれが university・study のときだけ */
  parentArea?: Area
  today: DateStr
  /** × で閉じた。打っていた題名を返す */
  onCancel: (title: string) => void
  /** save を押した(作るのは呼ぶ側) */
  onSave: (form: TaskForm) => void
}

export function SubtaskSheet(props: Props) {
  // 開くたびに作り直して、毎回そのときの題名から始める(閉じる動きの間は中身を残す)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(props.open)
  if (props.open !== wasOpen) {
    setWasOpen(props.open)
    if (props.open) setSession((n) => n + 1)
  }
  const cancel = useRef<() => void>(() => {})
  return createPortal(
    <Sheet open={props.open} onRequestClose={() => cancel.current()} label="new subtask">
      <SubtaskForm key={session} {...props} cancelRef={cancel} />
    </Sheet>,
    document.body,
  )
}

function SubtaskForm({ title, parentTitle, parentArea, today, onCancel, onSave, cancelRef }: Omit<Props, 'open'> & { cancelRef: React.RefObject<() => void> }) {
  const [initial] = useState(() => subtaskForm(title))
  const [form, setForm] = useState<TaskForm>(initial)
  const [tried, setTried] = useState(false)
  const [calendar, setCalendar] = useState<'do' | 'due' | null>(null)
  const errors = taskErrors(form)
  const discard = useDiscardGuard(!sameForm(form, initial))
  const titleRef = useRef<HTMLInputElement>(null)
  const done = useRef(false)

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [])

  const close = () =>
    discard.request(() => {
      if (done.current) return
      done.current = true
      onCancel(form.title)
    })
  useEffect(() => {
    cancelRef.current = close
  })

  const save = () => {
    if (done.current) return
    if (errors.title) return setTried(true)
    done.current = true
    onSave(form)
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
    <div className="add detail">
      <SheetHead kicker="subtask" onClose={close} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />

      <div className="add-title">
        <input
          ref={titleRef}
          className="add-title-input"
          value={form.title}
          aria-label="title"
          enterKeyHint="done"
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          onKeyDown={(e) => {
            // Enter では作らない(名前を打ち終えるだけ。作るのは save)
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
          }}
        />
      </div>
      <FieldError text={tried ? errors.title : undefined} />

      <div className="add-rows">
        <Line icon="corner-down-right" name="parent">
          <div className="detail-parent">
            <span className="detail-parent-title">{parentTitle}</span>
          </div>
        </Line>

        <Line icon="row-calendar" name="do date">
          {dateRow('do')}
        </Line>

        <Line icon="flag" name="deadline">
          {dateRow('due')}
          {form.due && <TimeChip value={form.due_time} onChange={(t) => setForm((f) => ({ ...f, due_time: t }))} />}
        </Line>

        {kindAllowed(parentArea) && <KindLine form={form} setForm={setForm} />}
      </div>

      <SheetFoot onSave={save} canSave={!errors.title} />
    </div>
  )
}
