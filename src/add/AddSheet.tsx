// 追加シート(Figma「追加シート 決定版」)。task と repeat を切り替えて足す。
import { useEffect, useRef, useState } from 'react'
import { makeId } from '../model/dates'
import type { DateStr, Kind, Priority } from '../model/types'
import { AREAS, KINDS, PRIORITIES, SECTIONS, TIERS, WEEKDAYS, type Section } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addRepeat, addTask, addTheme, themesOf } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { expectDrop } from '../ui/motion'
import {
  canSubmit,
  emptyForm,
  isCommitEnter,
  pickArea,
  pickDue,
  pickPriority,
  pickSection,
  pickTheme,
  themeChips,
  toggle,
  toggleDay,
  toNewRepeat,
  toNewTask,
  type Mode,
  type TaskForm,
} from './form'
import { Chip, DateChips, Line, ThemeChips, TimeChip } from './parts'
import { grow } from './text'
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
  const themes = themesOf(engine)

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

  const chips = themeChips(themes, form.area)

  return (
    <div className="add">
      <div className="add-head">
        <p className="add-kicker">new {form.mode}</p>
        <button className="add-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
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
        {form.mode === 'repeat' && (
          <>
            <Line icon="repeat" name="repeat">
              <div className="add-chips">
                {SECTIONS.map((sec) => (
                  // 必須なので、もう一度押しても外れない
                  <Chip key={sec} on={form.section === sec} onClick={() => setForm((f) => pickSection(f, sec))} label={sec} />
                ))}
              </div>
              {form.section && <p className="add-hint">{SECTION_HINT[form.section]}</p>}
              {form.section === 'weekly' && (
                <div className="add-chips">
                  {WEEKDAYS.map((d) => (
                    <Chip key={d} on={form.days.includes(d)} onClick={() => setForm((f) => ({ ...f, days: toggleDay(f.days, d) }))} label={d} />
                  ))}
                </div>
              )}
            </Line>
            {form.section === 'hobbies' && (
              <div className="add-inner add-inner-rows">
                <div className="add-line">
                  <p className="add-inner-name">target</p>
                  <label className="add-target">
                    <input
                      className="add-target-input"
                      inputMode="decimal"
                      aria-label="target hours per week"
                      value={form.targetHours}
                      size={Math.max(1, form.targetHours.length)}
                      onChange={(e) => setForm((f) => ({ ...f, targetHours: e.target.value }))}
                    />
                    <span className="add-target-unit">時間</span>
                  </label>
                </div>
                <div className="add-line">
                  <p className="add-inner-name">goal</p>
                  <input
                    className="add-line-input"
                    placeholder="任意(例: 1曲通して弾けるように)"
                    aria-label="goal"
                    value={form.goal}
                    onChange={(e) => setForm((f) => ({ ...f, goal: e.target.value }))}
                  />
                </div>
                <div className="add-line">
                  <p className="add-inner-name">tier</p>
                  <div className="add-chips">
                    {TIERS.map((t) => (
                      <Chip key={t} on={form.tier === t} onClick={() => setForm((f) => ({ ...f, tier: t }))} label={t} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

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

        <Line icon="tag" name="area & theme">
          <div className="add-inner">
            <p className="add-inner-name">area</p>
            <div className="add-chips">
              {AREAS.map((a) => (
                <Chip key={a} on={form.area === a} onClick={() => setForm((f) => pickArea(f, a, themes))} label={a} />
              ))}
              <Chip on={!form.area} onClick={() => setForm((f) => pickArea(f, undefined, themes))} label="no area" />
            </div>

            {(chips.length > 0 || form.area) && (
              <>
                <p className="add-inner-name">theme</p>
                <ThemeChips
                  chips={chips}
                  area={form.area}
                  theme={form.theme}
                  onPick={(area, name) => setForm((f) => pickTheme(f, area, name))}
                  onCreate={async (name) => {
                    const area = form.area
                    if (!area) return
                    const made = await addTheme(engine, area, name)
                    if (made) setForm((f) => ({ ...f, area, theme: made }))
                    // 追加しないで閉じても、作ったテーマはドライブへ送る
                    engine.push().catch((e) => console.error(e))
                  }}
                />
              </>
            )}

            {form.mode === 'task' && (
              <>
                <p className="add-inner-name">kind</p>
                <div className="add-chips">
                  {KINDS.map((k: Kind) => (
                    <Chip key={k} on={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: toggle(f.kind, k) }))} label={k} />
                  ))}
                </div>
              </>
            )}
          </div>
        </Line>

        <Line icon="text" name="memo">
          <textarea
            className="add-memo"
            placeholder="メモ"
            value={form.body}
            onChange={(e) => {
              setForm((f) => ({ ...f, body: e.target.value }))
              grow(e.currentTarget)
            }}
          />
        </Line>
      </div>
    </div>
  )
}

const MODES: Mode[] = ['task', 'repeat']

/** 見出しを選んだときの説明。weekly・hobbies は Figma の文、everyday・other は仮 */
const SECTION_HINT: Record<Section, string> = {
  everyday: '毎日出ます。',
  weekly: '選んだ曜日に出ます。',
  hobbies: '曜日は決めず、週の目標時間で進めます。',
  other: '曜日は決めず、余裕があるときにやるものとして出ます。',
}
