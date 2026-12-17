// 追加シート(Figma「追加シート 決定版」)。1段目は task だけ。repeat の切り替えは見た目だけ。
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, makeId } from '../model/dates'
import type { DateStr, Kind, Priority } from '../model/types'
import { AREAS, KINDS, PRIORITIES, SECTIONS, TIERS, WEEKDAYS, type Section } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addRepeat, addTask, addTheme, themesOf } from '../sync/ops'
import { Fold } from '../ui/Fold'
import { Icon, type IconName } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { expectDrop } from '../ui/motion'
import {
  canGoPrevMonth,
  canSubmit,
  emptyForm,
  isCalendarDate,
  isCommitEnter,
  isSelectableDay,
  monthGrid,
  pickArea,
  pickDue,
  pickPriority,
  pickSection,
  pickTheme,
  shiftMonth,
  themeChips,
  toggle,
  toggleDay,
  toNewRepeat,
  toNewTask,
  type Mode,
  type TaskForm,
} from './form'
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

  const tomorrow = addDays(today, 1)
  const dateRow = (which: 'do' | 'due') => {
    const value = form[which]
    const setDate = (d: DateStr) =>
      setForm((f) => (which === 'due' ? pickDue(f, d) : { ...f, do: toggle(f.do, d) }))
    const onCalendar = isCalendarDate(value, today)
    return (
      <>
        <div className="add-chips">
          <Chip on={value === today} onClick={() => setDate(today)} label="today" date={md(today)} />
          <Chip on={value === tomorrow} onClick={() => setDate(tomorrow)} label="tomorrow" date={md(tomorrow)} />
          <button
            className={`add-chip${onCalendar ? ' on' : ''}${calendar === which ? ' open' : ''}`}
            aria-expanded={calendar === which}
            onClick={() => setCalendar((c) => (c === which ? null : which))}
          >
            <Icon name="calendar" color={onCalendar ? 'onink' : 'ink'} />
            <span className="add-chip-label">{onCalendar && value ? md(value) : 'calendar'}</span>
          </button>
        </div>
        <Fold open={calendar === which}>
          <Calendar today={today} value={value} onPick={setDate} />
        </Fold>
      </>
    )
  }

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
                  form={form}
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

function Line({ icon, name, children }: { icon: IconName; name: string; children: ReactNode }) {
  return (
    <div className="add-line">
      <p className="add-line-name">
        <Icon name={icon} color="sub" />
        {name}
      </p>
      {children}
    </div>
  )
}

function Chip({ on, onClick, label, date }: { on: boolean; onClick: () => void; label: string; date?: string }) {
  return (
    <button className={`add-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
      <span className="add-chip-label">{label}</span>
      {date && <span className="add-chip-date">{date}</span>}
    </button>
  )
}

type ThemeChipsProps = {
  chips: ReturnType<typeof themeChips>
  form: TaskForm
  onPick: (area: (typeof AREAS)[number], name: string) => void
  onCreate: (name: string) => Promise<void>
}

/** テーマの並び。最後の「+ new」はエリアを選んでいるときだけ出し、その場で名前を打って作る */
function ThemeChips({ chips, form, onPick, onCreate }: ThemeChipsProps) {
  const [typing, setTyping] = useState(false)
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const area = form.area
  const showTyping = typing && !!area

  useEffect(() => {
    if (showTyping) inputRef.current?.focus()
  }, [showTyping])

  const done = () => {
    setTyping(false)
    setName('')
  }

  return (
    <>
      <div className="add-chips">
        {chips.map((c) => (
          <Chip key={`${c.area}/${c.name}`} on={form.area === c.area && form.theme === c.name} onClick={() => onPick(c.area, c.name)} label={c.name} />
        ))}
        {area && !showTyping && (
          <button className="add-chip add-chip-new" onClick={() => setTyping(true)}>
            <span className="add-chip-label">+ new</span>
          </button>
        )}
      </div>
      {showTyping && (
        <input
          ref={inputRef}
          className="add-new-theme"
          placeholder="新しいテーマ(Enterで決定)"
          aria-label="new theme"
          enterKeyHint="done"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              done()
              return
            }
            if (!isCommitEnter(e)) return
            e.preventDefault()
            const n = name.trim()
            if (!n) return
            onCreate(n).then(done, (err) => console.error(err))
          }}
          onBlur={() => {
            if (!name.trim()) done()
          }}
        />
      )}
    </>
  )
}

/**
 * 時刻。締切を選んだときだけ出る。押すとその下に時刻を選ぶ所が開き、
 * 入っているときはそこに「外す」を置く(外さなくても選び直せる)。もう一度押すと閉じる
 */
function TimeChip({ value, onChange }: { value?: string; onChange: (t: string | undefined) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLInputElement>(null)

  // 開いたら、できる端末ではそのまま時刻を選ぶ所を出す
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    el.focus({ preventScroll: true })
    try {
      el.showPicker()
    } catch {
      // 出せない端末は欄を押して選ぶ
    }
  }, [open])

  return (
    <>
      <div className="add-chips">
        <button
          className={`add-chip add-time${value ? ' on' : ''}${open ? ' open' : ''}`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="add-time-name">time</span>
          <span className="add-time-value">{value ?? '--:--'}</span>
        </button>
      </div>
      <Fold open={open}>
        <div className="add-chips add-time-pick">
          <input
            ref={ref}
            className="add-time-field"
            type="time"
            aria-label="time"
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
          {value && (
            <button
              className="add-chip"
              onClick={() => {
                onChange(undefined)
                setOpen(false)
              }}
            >
              <span className="add-chip-label">外す</span>
            </button>
          )}
        </div>
      </Fold>
    </>
  )
}

const WEEK_HEAD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** 月のカレンダー。日曜始まり。日を押しても閉じない */
function Calendar({ today, value, onPick }: { today: DateStr; value?: DateStr; onPick: (d: DateStr) => void }) {
  const start = value ?? today
  const [ym, setYm] = useState<[number, number]>([Number(start.slice(0, 4)), Number(start.slice(5, 7))])
  const [y, m] = ym
  return (
    <div className="cal">
      <div className="cal-month">
        <button
          className="cal-nav"
          aria-label="previous month"
          disabled={!canGoPrevMonth(y, m, today)}
          onClick={() => setYm(shiftMonth(y, m, -1))}
        >
          <Icon name="chevron-left" color="sub" />
        </button>
        <p className="cal-title">
          {y}.{String(m).padStart(2, '0')}
        </p>
        <button className="cal-nav" aria-label="next month" onClick={() => setYm(shiftMonth(y, m, 1))}>
          <Icon name="chevron-right" color="sub" />
        </button>
      </div>
      <div className="cal-week">
        {WEEK_HEAD.map((w) => (
          <p key={w} className="cal-cell cal-head">
            {w}
          </p>
        ))}
      </div>
      {monthGrid(y, m).map((week, i) => (
        <div key={i} className="cal-week">
          {week.map((d, j) =>
            d ? (
              <button
                key={d}
                className={`cal-cell cal-day${d === value ? ' on' : ''}`}
                aria-pressed={d === value}
                aria-label={d}
                disabled={!isSelectableDay(d, today)}
                onClick={() => onPick(d)}
              >
                <span className="cal-box">
                  <span className="cal-num">{Number(d.slice(8))}</span>
                  {d === today && <span className="cal-today" />}
                </span>
              </button>
            ) : (
              <span key={`e${j}`} className="cal-cell" />
            ),
          )}
        </div>
      ))}
    </div>
  )
}

function md(d: DateStr) {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
}

function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${Math.max(72, el.scrollHeight + 2)}px`
}
