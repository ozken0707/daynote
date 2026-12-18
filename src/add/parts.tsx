// 追加シートと詳細シートで使い回す部品(Figma「追加シート 決定版」の行・チップ・日付・カレンダー・time・テーマ)。
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays } from '../model/dates'
import type { Area, DateStr } from '../model/types'
import { Fold } from '../ui/Fold'
import { ChipFace } from '../ui/ChipFace'
import { Icon, type IconName } from '../ui/Icon'
import { md } from './text'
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

export function Chip({ on, onClick, label, date }: { on: boolean; onClick: () => void; label: string; date?: string }) {
  return (
    <button className={`add-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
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

type DateChipsProps = {
  today: DateStr
  value?: DateStr
  /** 押した日(もう一度押したら外すかは呼ぶ側で決める) */
  onPick: (d: DateStr) => void
  calendarOpen: boolean
  onToggleCalendar: () => void
}

/** today / tomorrow / calendar。カレンダーはその場で下に開き、日を押しても閉じない */
export function DateChips({ today, value, onPick, calendarOpen, onToggleCalendar }: DateChipsProps) {
  const tomorrow = addDays(today, 1)
  const onCalendar = isCalendarDate(value, today)
  return (
    <>
      <div className="add-chips">
        <Chip on={value === today} onClick={() => onPick(today)} label="today" date={md(today)} />
        <Chip on={value === tomorrow} onClick={() => onPick(tomorrow)} label="tomorrow" date={md(tomorrow)} />
        <button
          className={`add-chip${onCalendar ? ' on' : ''}${calendarOpen ? ' open' : ''}`}
          aria-expanded={calendarOpen}
          onClick={onToggleCalendar}
        >
          <ChipFace
            face={(onFill) => (
              <>
                <Icon name="calendar" color={onFill ? 'onink' : 'ink'} />
                <span className="add-chip-label">{onCalendar && value ? md(value) : 'calendar'}</span>
              </>
            )}
          />
        </button>
      </div>
      <Fold open={calendarOpen}>
        <Calendar today={today} value={value} onPick={onPick} />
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
      <div className="add-chips">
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

const WEEK_HEAD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/**
 * 月のカレンダー。日曜始まり。日を押しても閉じない。
 * 今日より前の日は選べない。ただし今入っている日だけは、外せるように押せる
 */
export function Calendar({ today, value, onPick }: { today: DateStr; value?: DateStr; onPick: (d: DateStr) => void }) {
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
                disabled={!isSelectableDay(d, today) && d !== value}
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
