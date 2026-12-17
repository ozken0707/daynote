// 今日の画面(Figma「今日画面 決定版」、動きは仕様書「今日画面の動きと色」)。
// focus 編集・趣味の時間・設定のシートと、ほかのタブの画面はまだ無いので、押しても何もしない。
// 【仮】趣味の行は繰り返しの詳細を開く。趣味の時間のシートができたら、行を押すと時間のシートを開くように切り替え、
// 詳細へは時間のシートの edit hobby から行く(仕様書「趣味の時間・設定・ログイン」)。下の Hobbies の onOpen も同じ。
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddSheet } from '../add/AddSheet'
import { defaultDo } from '../add/form'
import { DetailSheet } from '../detail/DetailSheet'
import { RepeatSheet, type RepeatAction } from '../detail/RepeatSheet'
import { loginAndSync, useEngine } from '../app/sync'
import { logicalDate, weekDates, weekdayOf } from '../model/dates'
import type { DateStr, FocusLine } from '../model/types'
import {
  checkRepeat,
  closeTask,
  deleteRepeat,
  focusOf,
  reopenTask,
  repeatDonesOf,
  repeatsOf,
  restoreRepeat,
  setRepeatPaused,
  setTaskStatus,
  tasksOf,
  uncheckRepeat,
} from '../sync/ops'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { dropIn, fadeOutGhost, takeDrop } from '../ui/motion'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { attachFxCanvas, FOLD_MS, glow, motionOK, MOVE_EASE, MOVE_MS, PEN_MS, setGridOffset, SINK_AFTER_PEN_MS } from './motion'
import { buildDay, focusSummary, hours, withLinger, type HobbyRow, type Linger, type TaskRow, type TodayView } from './sections'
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

const FOCUS_CLOSED_KEY = 'daynote.focusClosed'
const PC_QUERY = '(min-width: 900px)'

/** 朝4時をまたいだら日付を変える(1分ごとに見る) */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

/**
 * 完了した行は、ペンの線を引き終わってから少しあとに一番下へ移す。
 * その間は見出しの中の並びを止めておく。
 */
function useHold() {
  const [held, setHeld] = useState<Record<string, string[]>>({})
  const timers = useRef<Record<string, number>>({})
  const release = useCallback((name: string) => {
    clearTimeout(timers.current[name])
    setHeld((h) => {
      if (!(name in h)) return h
      const n = { ...h }
      delete n[name]
      return n
    })
  }, [])
  const hold = useCallback(
    (name: string, keys: string[]) => {
      if (!motionOK()) return
      setHeld((h) => (h[name] ? h : { ...h, [name]: keys }))
      clearTimeout(timers.current[name])
      timers.current[name] = window.setTimeout(() => release(name), PEN_MS + SINK_AFTER_PEN_MS)
    },
    [release],
  )
  const order = useCallback(
    (name: string, rows: TaskRow[]) => {
      const keys = held[name]
      if (!keys) return rows
      const at = (r: TaskRow) => {
        const i = keys.indexOf(r.key)
        return i < 0 ? keys.length : i
      }
      return [...rows].sort((a, b) => at(a) - at(b))
    },
    [held],
  )
  return { hold, release, order }
}

type Toggle = (row: TaskRow, section: string, sectionRows: TaskRow[], el: HTMLElement) => void

/** 一覧のどこにその行があるか */
function findRow(v: TodayView, key: string): { section: string; rows: TaskRow[]; row: TaskRow } | null {
  const groups: [string, TaskRow[]][] = [...v.tasks.map((s): [string, TaskRow[]] => [s.name, s.rows]), ['everyday', v.everyday], ['weekly', v.weekly], ['other', v.other]]
  for (const [section, rows] of groups) {
    const row = rows.find((r) => r.key === key)
    if (row) return { section, rows, row }
  }
  return null
}

const STATUS_TEXT = { done: '完了にしました', dropped: 'やめたにしました' } as const
const REPEAT_TEXT = { pause: '休止にしました', delete: '繰り返しを消しました' } as const

export default function TodayScreen() {
  const { engine, needLogin, introSeq } = useEngine()
  const now = useNow()
  const today = logicalDate(now)
  const [picked, setPicked] = useState<DateStr>(today)
  // 週が変わったら今日に戻す
  const selected = weekDates(today).includes(picked) ? picked : today
  // やめたにした行は一覧から消えるので、ペンの線と輪を見せる間だけ完了の形で残す(ファイルはすぐ書く)
  const [lingering, setLingering] = useState<{ date: DateStr; item: Linger }[]>([])
  const view = withLinger(
    buildDay(
      {
        now,
        tasks: tasksOf(engine),
        repeats: repeatsOf(engine),
        repeatDones: repeatDonesOf(engine),
        focus: focusOf(engine),
      },
      selected,
    ),
    lingering.filter((l) => l.date === selected).map((l) => l.item),
  )
  const { hold, release, order } = useHold()
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const [repeatId, setRepeatId] = useState<string | null>(null)
  const closeRepeat = useCallback(() => setRepeatId(null), [])
  const undo = useUndo()
  const unlinger = (key: string) => setLingering((list) => list.filter((l) => l.item.row.key !== key))

  /** 完了にしたときの光り方を決め、見出しの並びを止める */
  const celebrate = (v: TodayView, row: TaskRow, section: string, sectionRows: TaskRow[], el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const others = allCheckable(v).filter((o) => o.key !== row.key)
    if (others.every((o) => o.done)) glow('day', x, y)
    else if (sectionRows.every((o) => o.key === row.key || o.done)) glow('section', x, y)
    else glow('check', x, y)
    hold(`${v.date}:${section}`, sectionRows.map((o) => o.key))
  }

  // 詳細シートの done / dropped は、シートが下りてから一覧の行で動かす。そのとき一覧は直したあとの形
  const viewRef = useRef(view)
  useLayoutEffect(() => {
    viewRef.current = view
  })
  const onDetailStatus = (id: string, status: 'done' | 'dropped') => {
    const before = tasksOf(engine).find((t) => t.id === id)?.status
    if (!before) return
    const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
    // 閉じたものをもう一度押したら戻す。閉じたものを別の状態にするときは書き換えるだけ
    if (before !== 'todo') {
      if (before === status) {
        const f = findRow(viewRef.current, `task:${id}`)
        if (f) release(`${viewRef.current.date}:${f.section}`)
        run(reopenTask(engine, id))
      } else {
        run(setTaskStatus(engine, id, status))
        undo.show(STATUS_TEXT[status], () => run(setTaskStatus(engine, id, before)))
      }
      return
    }
    setTimeout(() => {
      const v = viewRef.current
      const key = `task:${id}`
      const found = findRow(v, key)
      const el = document.querySelector<HTMLElement>(`[data-key="${key}"] .check`)
      const animate = !!found && !!el && found.row.checkable && !found.row.done && motionOK()
      if (animate) celebrate(v, found.row, found.section, found.rows, el)
      if (status === 'dropped' && animate) {
        const index = found.rows.findIndex((r) => r.key === key)
        const item: Linger = { section: found.section as Linger['section'], row: found.row, index }
        setLingering((list) => [...list.filter((l) => l.item.row.key !== key), { date: v.date, item }])
        window.setTimeout(() => unlinger(key), PEN_MS + SINK_AFTER_PEN_MS)
      }
      run(closeTask(engine, id, status))
      undo.show(STATUS_TEXT[status], () => {
        if (found) release(`${v.date}:${found.section}`)
        unlinger(key)
        run(reopenTask(engine, id))
      })
    }, motionOK() ? SHEET_CLOSE_MS : 0)
  }

  // 繰り返しの pause / delete もシートが下りてから。行は 0.2秒で薄くなり、下の行が詰まる(ファイルはすぐ書く)
  const onRepeatAction = (id: string, action: RepeatAction) => {
    const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
    setTimeout(() => {
      if (action === 'resume') {
        run(setRepeatPaused(engine, id, false))
        return
      }
      const el = document.querySelector<HTMLElement>(`[data-key="repeat:${id}"]`)
      if (el) fadeOutGhost(el)
      if (action === 'pause') {
        run(setRepeatPaused(engine, id, true))
        undo.show(REPEAT_TEXT.pause, () => run(setRepeatPaused(engine, id, false)))
        return
      }
      const removed = deleteRepeat(engine, id)
      run(removed)
      undo.show(REPEAT_TEXT.delete, () => run(removed.then((text) => restoreRepeat(engine, id, text))))
    }, motionOK() ? SHEET_CLOSE_MS : 0)
  }

  const toggle: Toggle = (row, section, sectionRows, el) => {
    if (!row.checkable) return
    const willDone = !row.done
    const holdKey = `${view.date}:${section}`
    if (willDone) {
      celebrate(view, row, section, sectionRows, el)
    } else {
      release(holdKey)
    }
    const op =
      row.kind === 'task'
        ? willDone
          ? closeTask(engine, row.id, 'done')
          : reopenTask(engine, row.id)
        : willDone
          ? checkRepeat(engine, row, view.date)
          : uncheckRepeat(engine, row.id, view.date)
    op.then(() => engine.push()).catch((e) => console.error(e))
  }

  const rowsOf = (section: string, rows: TaskRow[]) => order(`${view.date}:${section}`, rows)

  const sectionOfRows = (name: string, rows: TaskRow[], everyday = false) => (
    <Section key={name} title={name} rowsKey={view.date}>
      {rowsOf(name, rows).map((r) => (
        <Row
          key={r.key}
          row={r}
          everyday={everyday}
          onToggle={(el) => toggle(r, name, rows, el)}
          onOpen={() => (r.kind === 'task' ? setDetailId(r.id) : setRepeatId(r.id))}
        />
      ))}
    </Section>
  )

  const left = (
    <>
      {view.focus && <FocusSection lines={view.focus} />}
      {view.empty && (
        <div className="section">
          <p className="empty">{view.isToday ? '今日のタスクはありません' : 'この日のタスクはありません'}</p>
        </div>
      )}
      {view.tasks.map((s) => sectionOfRows(s.name, s.rows))}
    </>
  )
  const right = (
    <>
      {view.everyday.length > 0 && sectionOfRows('everyday', view.everyday, true)}
      {view.weekly.length > 0 && sectionOfRows('weekly', view.weekly)}
      {view.hobbies.length > 0 && <Hobbies rows={view.hobbies} mode={view.hobbyMode} onOpen={setRepeatId} />}
      {view.other.length > 0 && sectionOfRows('other', view.other)}
    </>
  )

  // ---- スクロール: 上の日付と帯が縮み、下まで行くと細い帯に日付が残る。方眼は少し遅れてずれる ----
  const dateRef = useRef<HTMLDivElement>(null)
  const weekRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const miniRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let ticking = false
    const apply = () => {
      ticking = false
      const y = Math.max(0, scrollY)
      const p = Math.min(1, y / 190)
      const date = dateRef.current
      const week = weekRef.current
      const grid = gridRef.current
      const mini = miniRef.current
      if (!date || !week || !grid || !mini) return
      if (!motionOK()) {
        date.style.transform = week.style.transform = grid.style.transform = ''
        date.style.opacity = week.style.opacity = ''
        setGridOffset(0)
        mini.style.opacity = y > 190 ? '1' : '0'
        return
      }
      date.style.transform = `translateY(${p * 44}px) scale(${1 - 0.38 * p})`
      date.style.opacity = String(1 - 0.75 * p)
      week.style.transform = `translateY(${p * 30}px)`
      week.style.opacity = String(1 - p)
      const gy = -((y * 0.18) % 24)
      grid.style.transform = `translateY(${gy}px)`
      setGridOffset(gy)
      mini.style.opacity = String(Math.min(1, Math.max(0, (y - 150) / 60)))
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(apply)
    }
    apply()
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [])

  // ---- 開いたとき: 日付 → 帯 → 見出しの順に並ぶ(約1秒) ----
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!introSeq || !motionOK() || !rootRef.current) return
    const els = rootRef.current.querySelectorAll<HTMLElement>('.date-row, .week-strip, .today-list .section')
    const step = Math.min(80, 600 / Math.max(1, els.length))
    els.forEach((el, i) =>
      el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], {
        duration: 400,
        delay: i * step,
        easing: 'cubic-bezier(.3,.6,.3,1)',
        fill: 'backwards',
      }),
    )
  }, [introSeq])

  // ---- パソコン: 短い列を画面に止め、長い列と同時に終わるようにする ----
  const leftRef = useRef<HTMLDivElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const cols = [leftRef.current, rightRef.current].filter((c): c is HTMLDivElement => !!c)
    const pc = matchMedia(PC_QUERY)
    // 列の下の端が画面の下(余白48px)に来たら止める。最後は長い列と下の端がそろう。
    // 最初の位置より下へは押し下げない
    const place = () => {
      for (const c of cols) {
        if (!pc.matches) {
          c.style.top = ''
          continue
        }
        const listTop = (c.parentElement?.getBoundingClientRect().top ?? 0) + scrollY
        c.style.top = `${Math.min(listTop, innerHeight - c.offsetHeight - 48)}px`
      }
    }
    place()
    const ro = new ResizeObserver(place)
    cols.forEach((c) => ro.observe(c))
    addEventListener('resize', place)
    return () => {
      ro.disconnect()
      removeEventListener('resize', place)
    }
    // 一覧は写しを読み終えてから出る
  }, [introSeq])

  const toTop = () => scrollTo({ top: 0, behavior: motionOK() ? 'smooth' : 'auto' })

  return (
    <div className="today" ref={rootRef}>
      <div className="grid-layer grid-bg" ref={gridRef} aria-hidden />
      <canvas className="fx" ref={attachFxCanvas} aria-hidden />
      <div className="mini" ref={miniRef} aria-hidden>
        <div>
          <b>
            {today.slice(5, 7)}.{today.slice(8)}
          </b>
          <span>{weekdayOf(today)}</span>
        </div>
      </div>
      <Tabs onToday={toTop} />
      <main className="today-main">
        {needLogin && (
          // 仮: ログイン画面は別に作る
          <button className="temp-login" onClick={loginAndSync}>
            ログイン(仮)
          </button>
        )}
        <Header today={today} selected={selected} onPick={setPicked} dateRef={dateRef} weekRef={weekRef} />
        {introSeq > 0 && (
          <div className="today-list">
            <div className="col col-left" ref={leftRef}>
              {left}
            </div>
            <div className="col col-right" ref={rightRef}>
              {right}
            </div>
          </div>
        )}
      </main>
      <button className="add-button" aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <UndoBar item={undo.item} onDone={undo.clear} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo('today', selected)} />
      <RepeatSheet repeatId={repeatId} engine={engine} onClose={closeRepeat} onAction={onRepeatAction} onNotice={(text) => undo.show(text)} />
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onDetailStatus} />
    </div>
  )
}

/** その日の最後の1件かを見るための、完了にできる行すべて(趣味は除く) */
function allCheckable(v: TodayView): TaskRow[] {
  return [...v.tasks.flatMap((s) => s.rows), ...v.everyday, ...v.weekly, ...v.other].filter((r) => r.checkable)
}

type HeaderProps = {
  today: DateStr
  selected: DateStr
  onPick: (d: DateStr) => void
  dateRef: React.RefObject<HTMLDivElement | null>
  weekRef: React.RefObject<HTMLDivElement | null>
}

function Header({ today, selected, onPick, dateRef, weekRef }: HeaderProps) {
  const [, m, d] = today.split('-')
  const selRef = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)

  // 黒い印を選んだ日へすべらせる(約0.36秒)
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const box = selRef.current
      const day = weekRef.current?.querySelector<HTMLElement>('.day.selected')
      if (!box || !day) return
      box.style.transition = animate && motionOK() ? `transform 360ms ${MOVE_EASE}` : 'none'
      box.style.width = `${day.offsetWidth}px`
      box.style.transform = `translateX(${day.offsetLeft}px)`
    }
    place(placed.current)
    placed.current = true
    const onResize = () => place(false)
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [selected, weekRef])

  return (
    <header className="today-header">
      {/* 曜日を選んでも、大きな日付は今日のまま */}
      <div className="date-row" ref={dateRef}>
        <p className="big-date">
          {m}.{d}
        </p>
        <p className="weekday-name">{WEEKDAY_FULL[weekdayOf(today)]}</p>
      </div>
      <div className="week-strip" ref={weekRef}>
        <span className="wsel" ref={selRef} aria-hidden />
        {weekDates(today).map((date) => {
          const wd = weekdayOf(date)
          const isSel = date === selected
          const weekend = wd === 'sat' || wd === 'sun'
          return (
            <button
              key={date}
              className={`day${isSel ? ' selected' : ''}${weekend ? ' weekend' : ''}`}
              aria-pressed={isSel}
              aria-label={`${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`}
              onClick={() => onPick(date)}
            >
              <span className="day-name">{wd}</span>
              <span className="day-num">{Number(date.slice(8))}</span>
              {date === today && <span className="today-dot" />}
            </button>
          )
        })}
      </div>
    </header>
  )
}

/** 並びが変わったら、行を前の位置から今の位置へすべらせる */
function MovingItems({ children, className }: { children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const prev = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const next = new Map<string, number>()
    for (const c of el.children) {
      const item = c as HTMLElement
      const key = item.dataset.key
      if (!key) continue
      next.set(key, item.offsetTop)
      const before = prev.current.get(key)
      // 追加した行は少し上から落ちてきて止まる
      const drop = before === undefined ? takeDrop(key) : null
      if (drop !== null) dropIn(item, drop)
      if (before !== undefined && before !== item.offsetTop && motionOK()) {
        item.animate([{ transform: `translateY(${before - item.offsetTop}px)` }, { transform: 'none' }], {
          duration: MOVE_MS,
          easing: MOVE_EASE,
        })
      }
    }
    prev.current = next
  })
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}

function Section({ title, rowsKey, children }: { title: string; rowsKey: string; children: ReactNode }) {
  return (
    <section className="section">
      <h2 className="heading">{title}</h2>
      {/* 日を変えたら作り直す(すべらせない) */}
      <MovingItems key={rowsKey} className="items">
        {children}
      </MovingItems>
    </section>
  )
}

function readFocusClosed() {
  try {
    return localStorage.getItem(FOCUS_CLOSED_KEY) === '1'
  } catch {
    return false
  }
}

function FocusSection({ lines }: { lines: FocusLine[] }) {
  const [closed, setClosed] = useState(readFocusClosed)
  const bodyRef = useRef<HTMLDivElement>(null)
  const fromHeight = useRef<number | null>(null)

  const toggle = () => {
    fromHeight.current = bodyRef.current?.offsetHeight ?? null
    const next = !closed
    setClosed(next)
    try {
      localStorage.setItem(FOCUS_CLOSED_KEY, next ? '1' : '0')
    } catch {
      // 残せなくても動きは同じ
    }
  }

  // 高さをなめらかに変える(約0.24秒)。画面の半分より長いときは一気に開く
  useLayoutEffect(() => {
    const el = bodyRef.current
    const from = fromHeight.current
    fromHeight.current = null
    if (!el || from === null || !motionOK()) return
    const to = el.offsetHeight
    if (Math.max(from, to) > innerHeight / 2) return
    el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: FOLD_MS, easing: 'ease' })
  }, [closed])

  return (
    <section className={`section focus${closed ? ' closed' : ''}`}>
      <button className="heading-row" aria-expanded={!closed} onClick={toggle}>
        <h2 className="heading">focus</h2>
        <Icon name="chevron-down" color="faint" className="chevron" />
      </button>
      <div className="focus-body" ref={bodyRef}>
        {closed ? (
          <p className="focus-summary">{lines.length ? focusSummary(lines) : 'focusを書く'}</p>
        ) : (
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
        )}
      </div>
    </section>
  )
}

type RowProps = { row: TaskRow; everyday?: boolean; onToggle: (el: HTMLElement) => void; onOpen?: () => void }

function Row({ row, everyday, onToggle, onOpen }: RowProps) {
  return (
    <div className={`row${row.done ? ' done' : ''}`} data-key={row.key}>
      <button
        className="check"
        aria-pressed={row.done}
        aria-label={row.title}
        disabled={!row.checkable}
        onClick={(e) => onToggle(e.currentTarget)}
      >
        <Icon name={everyday ? 'check' : 'check-task'} color="onink" className="mark" />
      </button>
      <div
        className="row-text press"
        role={onOpen ? 'button' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (onOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onOpen()
          }
        }}
      >
        <p className="row-title">
          <span>{row.title}</span>
        </p>
        {row.sub && <p className="row-sub">{row.sub}</p>}
      </div>
      {row.date && (
        <div className={`row-date${row.date.warn ? ' warn' : ''}`}>
          <p className="row-date-main">{row.date.main}</p>
          {row.date.extra && <p className="row-date-extra">{row.date.extra}</p>}
        </div>
      )}
    </div>
  )
}

/** onOpen は【仮】。趣味の時間のシートができたら、そのシートを開くものに切り替える */
function Hobbies({ rows, mode, onOpen }: { rows: HobbyRow[]; mode: 'week' | 'day'; onOpen: (id: string) => void }) {
  // 追加した趣味は少し上から落ちてきて止まり、消した趣味の下の行は詰まる
  return (
    <section className="section">
      <h2 className="heading">hobbies</h2>
      <MovingItems className="hobby-items">
        <div className="hobby-cols">
          <p>hobby · category</p>
          <p>{mode === 'day' ? 'added that day' : 'this week / target'}</p>
        </div>
        {rows.map((h) => (
          <div
            key={h.key}
            className="hobby press"
            data-key={h.key}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(h.key.slice('repeat:'.length))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onOpen(h.key.slice('repeat:'.length))
              }
            }}
          >
            <div className="hobby-top">
              <p className="hobby-title">{h.title}</p>
              <p className="hobby-tier">{h.tier}</p>
              {mode === 'day' ? (
                <p className="hobby-now">{h.dayMin ? `+${hours(h.dayMin)}h` : '—'}</p>
              ) : (
                <>
                  <p className="hobby-now">{hours(h.weekMin)}</p>
                  <p className="hobby-target">/{hours(h.targetMin)}h</p>
                </>
              )}
            </div>
            {mode === 'week' && (
              <div className="hobby-bar">
                <div className="hobby-fill" style={{ width: `${h.targetMin ? Math.min(100, (h.weekMin / h.targetMin) * 100) : 0}%` }} />
              </div>
            )}
            {h.goal && <p className="hobby-goal">{h.goal}</p>}
          </div>
        ))}
      </MovingItems>
    </section>
  )
}

const TABS = [
  { name: 'today', icon: 'today' },
  { name: 'all', icon: 'all' },
  { name: 'memo', icon: 'memo' },
] as const

function Tabs({ onToday }: { onToday: () => void }) {
  return (
    <nav className="tabs" aria-label="tabs">
      <p className="logo">
        d<span>.</span>
      </p>
      {TABS.map((t) => (
        <button
          key={t.name}
          className={`tab${t.name === 'today' ? ' current' : ''}`}
          aria-label={t.name}
          data-tip={t.name}
          aria-current={t.name === 'today' ? 'page' : undefined}
          // 同じタブをもう一度押すと一番上までなめらかに戻る。ほかの画面はまだ無い
          onClick={t.name === 'today' ? onToday : undefined}
        >
          <Icon name={t.icon} color={t.name === 'today' ? 'ink' : 'sub'} />
          {t.name === 'today' && <span className="tab-mark" />}
        </button>
      ))}
      <span className="tabs-spacer" />
      <button className="tab" aria-label="settings" data-tip="settings">
        <Icon name="settings" color="sub" />
      </button>
    </nav>
  )
}
