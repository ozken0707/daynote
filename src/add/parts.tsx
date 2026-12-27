// 追加シートと詳細シートで使い回す部品(Figma「追加シート 決定版」の行・チップ・日付・カレンダー・time・テーマ)。
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, type DueColor } from '../model/dates'
import type { Area, DateStr } from '../model/types'
import { Fold } from '../ui/Fold'
import { ChipFace } from '../ui/ChipFace'
import { Icon, type IconName } from '../ui/Icon'
import { datesText, md } from './text'
import { canGoPrevMonth, isCalendarDate, isCommitEnter, isSelectableDay, monthGrid, shiftMonth, type ThemeChip } from './form'

/** 大きい行(アイコンと名前つき) */
export function Line({ icon, name, children }: { icon: IconName; name: string; children: ReactNode }) {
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

export function Chip({ on, onClick, label, date, disabled }: { on: boolean; onClick: () => void; label: string; date?: string; disabled?: boolean }) {
  return (
    <button className={`add-chip${on ? ' on' : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <ChipFace
        face={() => (
          <>
            <span className="add-chip-label">{label}</span>
            {date && <span className="add-chip-date">{date}</span>}
          </>
        )}
      />
    </button>
  )
}

type DayChipsProps = { today: DateStr; values: DateStr[]; locked?: DateStr[]; onPick: (d: DateStr) => void }

/** today / tomorrow のチップ。locked の日(進める日のときのやる日)は選べない */
export function DayChips({ today, values, locked, onPick }: DayChipsProps) {
  return [
    { label: 'today', day: today },
    { label: 'tomorrow', day: addDays(today, 1) },
  ].map(({ label, day }) => (
    <Chip key={label} on={values.includes(day)} disabled={locked?.includes(day)} onClick={() => onPick(day)} label={label} date={md(day)} />
  ))
}

type DateChipsProps = {
  today: DateStr
  /** 選んである日。do・deadline は1つまで、進める日は何日でも */
  values: DateStr[]
  /** 選べない日。カレンダーでは枠で示す(進める日のときのやる日) */
  locked?: DateStr[]
  /** 押した日(もう一度押したら外すかは呼ぶ側で決める) */
  onPick: (d: DateStr) => void
  calendarOpen: boolean
  onToggleCalendar: () => void
  /** 過ぎた日と過ぎた月も選べる(絞り込み) */
  past?: boolean
}

/** today / tomorrow / calendar。カレンダーはその場で下に開き、日を押しても閉じない */
export function DateChips({ today, values, locked, onPick, calendarOpen, onToggleCalendar, past }: DateChipsProps) {
  // カレンダーのチップには today・tomorrow 以外の選んだ日を出す
  const others = values.filter((d) => isCalendarDate(d, today))
  const onCalendar = others.length > 0
  return (
    <>
      <div className="add-chips">
        <DayChips today={today} values={values} locked={locked} onPick={onPick} />
        <button
          className={`add-chip${onCalendar ? ' on' : ''}${calendarOpen ? ' open' : ''}`}
          aria-expanded={calendarOpen}
          onClick={onToggleCalendar}
        >
          <ChipFace
            face={(onFill) => (
              <>
                <Icon name="calendar" color={onFill ? 'onink' : 'ink'} />
                <span className="add-chip-label">{onCalendar ? datesText(others) : 'calendar'}</span>
              </>
            )}
          />
        </button>
      </div>
      <Fold open={calendarOpen}>
        <Calendar today={today} values={values} onPick={onPick} ring={locked} locked={locked} past={past} />
        {locked?.length ? <p className="cal-note">枠は do {datesText(locked)}</p> : null}
      </Fold>
    </>
  )
}

type ThemeChipsProps = {
  chips: ThemeChip[]
  area?: Area
  theme?: string
  onPick: (area: Area, name: string) => void
  onCreate: (name: string) => Promise<void>
}

/** テーマの並び。最後の「+ new」はエリアを選んでいるときだけ出し、その場で名前を打って作る */
export function ThemeChips({ chips, area, theme, onPick, onCreate }: ThemeChipsProps) {
  const [typing, setTyping] = useState(false)
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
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
      <div className="add-chips add-themes">
        {chips.map((c) => (
          <Chip key={`${c.area}/${c.name}`} on={area === c.area && theme === c.name} onClick={() => onPick(c.area, c.name)} label={c.name} />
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
export function TimeChip({ value, onChange }: { value?: string; onChange: (t: string | undefined) => void }) {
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
          <ChipFace
            face={() => (
              <>
                <span className="add-time-name">time</span>
                <span className="add-time-value">{value ?? '--:--'}</span>
              </>
            )}
          />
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

type CalendarProps = { today: DateStr; values: DateStr[]; onPick: (d: DateStr) => void; ring?: DateStr[]; locked?: DateStr[]; due?: readonly { date: DateStr; color?: DueColor }[]; only?: readonly DateStr[]; start?: DateStr; past?: boolean }

const WEEK_HEAD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/**
 * 月のカレンダー。日曜始まり。日を押しても閉じない。
 * 今日より前の日は選べない。ただし今入っている日だけは、外せるように押せる。
 * values: 選んである日(進める日は何日でも)/ ring: 枠で示すもう片方の日 / locked: 選べない日 / due: 数字に色を付ける締切の日(dueColor、何日でも)
 * past: 過ぎた日と過ぎた月も選べる(絞り込み)
 * only: この日だけを枠付きで選べるようにし、ほかは薄くする(過ぎた日も選べる。バックアップの日)/ start: 最初に出す月の日
 */
export function Calendar({ today, values, onPick, ring, locked, due, only, start = values[0] ?? today, past }: CalendarProps) {
  const [ym, setYm] = useState<[number, number]>([Number(start.slice(0, 4)), Number(start.slice(5, 7))])
  const [y, m] = ym
  const canPick = (d: DateStr) => (only ? only.includes(d) : !locked?.includes(d) && (past || isSelectableDay(d, today) || values.includes(d)))
  const month = `${y}-${String(m).padStart(2, '0')}`
  const dueClass = (d: DateStr) => {
    const color = due?.find((x) => x.date === d)?.color
    return color ? ` due-${color}` : ''
  }
  const canPrev = only ? only.some((d) => d.slice(0, 7) < month) : past || canGoPrevMonth(y, m, today)
  const canNext = !only || month < today.slice(0, 7) || only.some((d) => d.slice(0, 7) > month)
  return (
    <div className={`cal${only ? ' only' : ''}`}>
      <div className="cal-month">
        <button
          className="cal-nav"
          aria-label="previous month"
          disabled={!canPrev}
          onClick={() => setYm(shiftMonth(y, m, -1))}
        >
          <Icon name="chevron-left" color="sub" />
        </button>
        <p className="cal-title">
          {y}.{String(m).padStart(2, '0')}
        </p>
        <button className="cal-nav" aria-label="next month" disabled={!canNext} onClick={() => setYm(shiftMonth(y, m, 1))}>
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
                className={`cal-cell cal-day${values.includes(d) ? ' on' : ''}${ring?.includes(d) ? ' ring' : ''}${only?.includes(d) ? ' has' : ''}${dueClass(d)}`}
                aria-pressed={values.includes(d)}
                aria-label={d}
                disabled={!canPick(d)}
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
