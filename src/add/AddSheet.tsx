// 追加シート(Figma「追加シート 決定版」)。task と repeat を切り替えて足す。
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { makeId } from '../model/dates'
import type { DateStr, Priority } from '../model/types'
import { PRIORITIES } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addRepeat, addTask } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { expectDrop, motionOK } from '../ui/motion'
import {
  canSubmit,
  emptyForm,
  isCommitEnter,
  newEventUrl,
  pickPriority,
  toNewRepeat,
  toNewTask,
  type Mode,
  type TaskForm,
} from './form'
import { AreaThemeLine, DateLines, MemoLine, RepeatFields } from './fields'
import { Chip, Line } from './parts'
import { useModeSwap } from './useModeSwap'
import './add.css'

type Props = {
  open: boolean
  onClose: () => void
  engine: SyncEngine
  /** 今日(4時で切り替わる日) */
  today: DateStr
  /** やる日の最初の値。今日画面なら今日、メモ画面なら空 */
  initialDo?: DateStr
  /** 先に入れておくもの(すべて画面で絞っているとき)。シートの中で外したり変えたりできる */
  prefill?: Partial<TaskForm>
  /** event ↗ で開く日。カレンダー画面で選んでいる日(過ぎた日でも) */
  eventDate?: DateStr
}

export function AddSheet({ open, onClose, engine, today, initialDo, prefill, eventDate }: Props) {
  // 開くたびに作り直して、毎回 task・最初の値から始める(閉じる動きの間は中身を残す)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((n) => n + 1)
  }
  return (
    <Sheet open={open} onRequestClose={onClose} label="new task">
      <TaskSheet key={session} engine={engine} today={today} initialDo={initialDo} prefill={prefill} eventDate={eventDate} onClose={onClose} />
    </Sheet>
  )
}

function TaskSheet({ engine, today, initialDo, prefill, eventDate, onClose }: Omit<Props, 'open'>) {
  const [form, setForm] = useState<TaskForm>(() => ({ ...emptyForm(initialDo), ...prefill }))
  const titleRef = useRef<HTMLInputElement>(null)
  // task / repeat の下線: 押した方へ横にすべる(チップと同じ0.35秒)
  const modesRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLSpanElement>(null)
  useModeLine(modesRef, lineRef, form.mode)
  const rowsRef = useRef<HTMLDivElement>(null)
  const pressMode = useModeSwap(rowsRef, form.mode)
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

  return (
    <div className="add">
      <div className="add-head">
        <p className="add-kicker">new {form.mode}</p>
        <button className="add-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>

      <div className="add-kinds">
        <div className="add-modes" role="tablist" ref={modesRef}>
          <span className="add-mode-line" ref={lineRef} aria-hidden />
          {MODES.map((m) => (
            <button
              key={m}
              className={`add-mode${form.mode === m ? ' on' : ''}`}
              role="tab"
              aria-selected={form.mode === m}
              onClick={() => {
                pressMode()
                setForm((f) => ({ ...f, mode: m }))
              }}
            >
              {m}
            </button>
          ))}
        </div>
        {/* 予定は Google カレンダーで足す。切り替えではなくリンクで、シートは開いたまま */}
        <a className="add-mode add-event" href={newEventUrl(eventDate)} target="_blank" rel="noopener noreferrer">
          event
          <Icon name="arrow-up-right" color="sub" />
        </a>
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
        <button className="add-send" aria-label="add" data-save disabled={!canSubmit(form)} onClick={submit}>
          <span className="add-send-box">
            <Icon name="up" color="onink" />
          </span>
        </button>
      </div>

      <div className="add-rows" ref={rowsRef}>
        {/* 替わる項目は1つの箱にまとめ、替えるたびに作り直す(動きは useModeSwap.ts) */}
        <div key={form.mode} className="add-swap">
          {form.mode === 'repeat' ? (
            <RepeatFields form={form} setForm={setForm} />
          ) : (
            <>
              <DateLines form={form} setForm={setForm} today={today} />

              <Line icon="layers" name="priority">
                <div className="add-chips">
                  {PRIORITIES.map((p: Priority) => (
                    <Chip key={p} on={form.priority === p} onClick={() => setForm((f) => pickPriority(f, p))} label={p} />
                  ))}
                </div>
              </Line>
            </>
          )}
        </div>

        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind={form.mode === 'task'} />
        <MemoLine form={form} setForm={setForm} />
      </div>
    </div>
  )
}

const MODES: Mode[] = ['task', 'repeat']

/**
 * task / repeat の下線を、選んでいる方の下へ置く。切り替えたら今の位置から横にすべる(task→repeat は右へ、repeat→task は左へ)。
 * 開いたときと大きさが変わったときは動かさずに置く。視差効果を減らす設定のときは動かさない
 */
function useModeLine(modesRef: React.RefObject<HTMLDivElement | null>, lineRef: React.RefObject<HTMLSpanElement | null>, mode: string) {
  const shown = useRef<string | null>(null)
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const line = lineRef.current
      const on = modesRef.current?.querySelector<HTMLElement>('.add-mode.on')
      if (!line || !on || !on.offsetWidth) return false
      line.style.transition = animate && motionOK() ? 'transform 0.35s cubic-bezier(0.25, 0.8, 0.3, 1), width 0.35s cubic-bezier(0.25, 0.8, 0.3, 1)' : 'none'
      line.style.width = `${on.offsetWidth}px`
      line.style.transform = `translateX(${on.offsetLeft}px)`
      return true
    }
    const switched = shown.current !== null && shown.current !== mode
    if (place(switched)) shown.current = mode
    // シートが閉じていて測れなかったときは、見えたときに置く
    const box = modesRef.current
    if (!box) return
    // 見張り始めたときの1回目は飛ばす(すべっている途中で止めない)。幅が変わったときだけ置き直す
    let lastWidth = box.offsetWidth
    const ro = new ResizeObserver(() => {
      if (box.offsetWidth === lastWidth && shown.current === mode) return
      lastWidth = box.offsetWidth
      if (place(false)) shown.current = mode
    })
    ro.observe(box)
    return () => ro.disconnect()
  }, [mode, modesRef, lineRef])
}
