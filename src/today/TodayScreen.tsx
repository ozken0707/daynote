// 今日の画面(Figma「今日画面 決定版」)。1段目は並びと表示だけ。押して動く所は2段目。
import { useEffect, useState } from 'react'
import { loginAndSync, useEngine } from '../app/sync'
import { logicalDate, weekDates, weekdayOf } from '../model/dates'
import type { FocusLine } from '../model/types'
import { focusOf, repeatDonesOf, repeatsOf, tasksOf } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { buildToday, hours, type HobbyRow, type TaskRow } from './sections'
import './today.css'

const WEEKDAY_FULL = {
  mon: 'monday',
  tue: 'tuesday',
  wed: 'wednesday',
  thu: 'thursday',
  fri: 'friday',
  sat: 'saturday',
  sun: 'sunday',
} as const

/** 朝4時をまたいだら日付を変える(1分ごとに見る) */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export default function TodayScreen() {
  const { engine, needLogin } = useEngine()
  const now = useNow()
  const view = buildToday({
    now,
    tasks: tasksOf(engine),
    repeats: repeatsOf(engine),
    repeatDones: repeatDonesOf(engine),
    focus: focusOf(engine),
  })

  const left = (
    <>
      <FocusSection lines={view.focus} />
      {view.empty && (
        <div className="section">
          <p className="empty">今日のタスクはありません</p>
        </div>
      )}
      {view.tasks.map((s) => (
        <Section key={s.name} title={s.name}>
          {s.rows.map((r) => (
            <Row key={r.key} row={r} />
          ))}
        </Section>
      ))}
    </>
  )
  const right = (
    <>
      {view.everyday.length > 0 && (
        <Section title="everyday">
          {view.everyday.map((r) => (
            <Row key={r.key} row={r} everyday />
          ))}
        </Section>
      )}
      {view.weekly.length > 0 && (
        <Section title="weekly">
          {view.weekly.map((r) => (
            <Row key={r.key} row={r} />
          ))}
        </Section>
      )}
      {view.hobbies.length > 0 && <Hobbies rows={view.hobbies} />}
      {view.other.length > 0 && (
        <Section title="other">
          {view.other.map((r) => (
            <Row key={r.key} row={r} />
          ))}
        </Section>
      )}
    </>
  )

  return (
    <div className="today grid-bg">
      <Tabs />
      <main className="today-main">
        {needLogin && (
          // 仮: ログイン画面は別に作る
          <button className="temp-login" onClick={loginAndSync}>
            ログイン(仮)
          </button>
        )}
        <Header now={now} />
        <div className="today-list">
          <div className="col col-left">{left}</div>
          <div className="col col-right">{right}</div>
        </div>
      </main>
      <button className="add-button" aria-label="add" title="add">
        <Icon name="plus" color="onink" />
      </button>
    </div>
  )
}

function Header({ now }: { now: Date }) {
  const today = logicalDate(now)
  const [, m, d] = today.split('-')
  return (
    <header className="today-header">
      <div className="date-row">
        <p className="big-date">
          {m}.{d}
        </p>
        <p className="weekday-name">{WEEKDAY_FULL[weekdayOf(today)]}</p>
      </div>
      <div className="week-strip">
        {weekDates(today).map((date) => {
          const wd = weekdayOf(date)
          const selected = date === today
          const weekend = wd === 'sat' || wd === 'sun'
          return (
            <div key={date} className={`day${selected ? ' selected' : ''}${weekend ? ' weekend' : ''}`}>
              <span className="day-name">{wd}</span>
              <span className="day-num">{Number(date.slice(8))}</span>
              {date === today && <span className="today-dot" />}
            </div>
          )
        })}
      </div>
    </header>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <h2 className="heading">{title}</h2>
      <div className="items">{children}</div>
    </section>
  )
}

function FocusSection({ lines }: { lines: FocusLine[] }) {
  return (
    <section className="section focus">
      <div className="heading-row">
        <h2 className="heading">focus</h2>
        <Icon name="chevron-down" color="faint" />
      </div>
      <div className="focus-items">
        {lines.length === 0 && <p className="focus-empty">focusを書く</p>}
        {lines.map((l, i) =>
          l.heading ? (
            <p key={i} className={`focus-sub${i === 0 ? ' first' : ''}`}>
              {l.text}
            </p>
          ) : (
            <p key={i} className="focus-item">
              {l.text}
            </p>
          ),
        )}
      </div>
    </section>
  )
}

function Row({ row, everyday }: { row: TaskRow; everyday?: boolean }) {
  return (
    <div className={`row${row.done ? ' done' : ''}`}>
      <span className="check">{row.done && <Icon name={everyday ? 'check' : 'check-task'} color="onink" className="mark" />}</span>
      <div className="row-text">
        <p className="row-title">{row.title}</p>
        {row.sub && <p className="row-sub">{row.sub}</p>}
      </div>
      {row.date && (
        <div className={`row-date${row.date.warn && !row.done ? ' warn' : ''}`}>
          <p className="row-date-main">{row.date.main}</p>
          {row.date.extra && <p className="row-date-extra">{row.date.extra}</p>}
        </div>
      )}
    </div>
  )
}

function Hobbies({ rows }: { rows: HobbyRow[] }) {
  return (
    <section className="section">
      <h2 className="heading">hobbies</h2>
      <div className="hobby-items">
        <div className="hobby-cols">
          <p>hobby · category</p>
          <p>this week / target</p>
        </div>
        {rows.map((h) => (
          <div key={h.key} className="hobby">
            <div className="hobby-top">
              <p className="hobby-title">{h.title}</p>
              <p className="hobby-tier">{h.tier}</p>
              <p className="hobby-now">{hours(h.weekMin)}</p>
              <p className="hobby-target">/{hours(h.targetMin)}h</p>
            </div>
            <div className="hobby-bar">
              <div className="hobby-fill" style={{ width: `${h.targetMin ? Math.min(100, (h.weekMin / h.targetMin) * 100) : 0}%` }} />
            </div>
            {h.goal && <p className="hobby-goal">{h.goal}</p>}
          </div>
        ))}
      </div>
    </section>
  )
}

const TABS = [
  { name: 'today', icon: 'today' },
  { name: 'all', icon: 'all' },
  { name: 'memo', icon: 'memo' },
] as const

function Tabs() {
  return (
    <nav className="tabs" aria-label="tabs">
      <p className="logo">
        d<span>.</span>
      </p>
      {TABS.map((t) => (
        <button key={t.name} className={`tab${t.name === 'today' ? ' current' : ''}`} aria-label={t.name} title={t.name} aria-current={t.name === 'today' ? 'page' : undefined}>
          <Icon name={t.icon} color={t.name === 'today' ? 'ink' : 'sub'} />
          {t.name === 'today' && <span className="tab-mark" />}
        </button>
      ))}
      <span className="tabs-spacer" />
      <button className="tab" aria-label="settings" title="settings">
        <Icon name="settings" color="sub" />
      </button>
    </nav>
  )
}
