// カレンダー(仕様書「カレンダー画面」、見た目は Figma「カレンダー画面 決定版」)。月の表と、選んだ日の一覧。
// どの日に何を出すか・大きさは build.ts、動きを1つずつにするのは motion.ts、方眼を表に合わせるのは app/grid.ts。
// 表の重なりは下から、線と数字 → 予定の帯 → 黒い四角(上に乗る数字の写しを中に持つ)→ 日を選ぶボタン → 名前と印。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { anchorGrid, placeGrid } from '../app/grid'
import type { EventBook } from '../events/build'
import { DayName, EventRows } from '../events/EventRows'
import { clearOfEdge } from '../list/gesture'
import { baseKey } from '../list/rowKey'
import { swallowClick } from '../list/slide'
import { monthOf } from '../model/dates'
import type { DateStr } from '../model/types'
import { DAY_SWITCH_MS, MOVE_EASE } from '../today/motion'
import { RollText } from '../today/RollText'
import { weekdayWord, type TaskRow } from '../today/sections'
import { toneClass } from '../today/tone'
import { FOLD_MS } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { ASIDE, matches, SIDE } from '../ui/media'
import { dropIn, motionOK, takeDrop } from '../ui/motion'
import type { WeekDay } from '../week/build'
import { DayGroups } from '../week/WeekList'
import { bandsOf, barsOf, CELL_SECTION, dragEnd, dragStart, firstDay, layoutOf, monthTitle, openAt, shiftMonth, type Bands, type CalendarAt, type Cell, type CellDue, type CellSquare, type Month } from './build'
import { finishCalendarMotion, runCalendarMotion } from './motion'
import './calendar.css'

/** マスの名前と印が落ちてくる高さ(行は16px) */
const CELL_DROP_PX = 8
const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

type Props = {
  at: CalendarAt
  today: DateStr
  onAt: (at: CalendarAt) => void
  dayOf: (date: DateStr) => WeekDay
  monthOf: (month: Month) => Cell[][]
  book: EventBook
  rowOf: (r: TaskRow) => ReactNode
  onOpen: (id: string) => void
}

const tx = (px: number) => ({ transform: `translateX(${px}px)` })
const MOVE: KeyframeAnimationOptions = { duration: DAY_SWITCH_MS, easing: MOVE_EASE }

/** 中身を置ける幅と窓の高さ。タブを切り替えてすべっている途中でも、動きの分を含まない */
const measure = (el: HTMLElement | null) => {
  const side = matches(SIDE)
  const from = el ? pageLeft(el) : side ? 72 : 0
  return { from, to: el ? from + el.clientWidth : innerWidth, height: innerHeight, side, aside: matches(ASIDE) }
}

function useSpace(ref: React.RefObject<HTMLDivElement | null>) {
  const [space, setSpace] = useState(() => measure(null))
  useLayoutEffect(() => {
    const update = () =>
      setSpace((s) => {
        const next = measure(ref.current)
        return JSON.stringify(s) === JSON.stringify(next) ? s : next
      })
    update()
    const ro = new ResizeObserver(update)
    if (ref.current) ro.observe(ref.current)
    addEventListener('resize', update)
    return () => {
      ro.disconnect()
      removeEventListener('resize', update)
    }
  }, [ref])
  return space
}

/** ページの左の端から見た本来の位置(動きの分を含まない) */
function pageLeft(el: HTMLElement) {
  let left = 0
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) left += e.offsetLeft
  return left
}

export function CalendarView({ at, today, onAt, dayOf, monthOf: weeksOf, book, rowOf, onOpen }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const clipRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLElement>(null)
  const space = useSpace(rootRef)
  const weeks = weeksOf(at.month)
  const layout = useMemo(() => layoutOf({ ...space, weeks: weeks.length }), [space, weeks.length])
  const { day, row, compact, aside } = layout
  const tableWidth = day * 7
  /** 月を移るときにすべる幅。スマホは画面の幅、パソコンは表の幅 */
  const distance = space.side ? tableWidth : space.to - space.from
  const table = () => trackRef.current!.querySelector<HTMLElement>('.mc-table.current')!

  // 一番上にいるときの方眼の横線を、表の上の線に合わせる
  useLayoutEffect(() => anchorGrid(() => clipRef.current), [])
  useLayoutEffect(() => placeGrid(), [layout])
  useEffect(() => finishCalendarMotion, [])

  // ---- 月を移る: 古い表の写しと新しい表が、同時に横へすべる ----
  const leaving = useRef<{ ghost: HTMLElement; dir: number; from: number; height: number; listTop: number } | null>(null)
  /** from: 指で引いてあった分(そこから続けてすべる) */
  const go = (month: Month, to: DateStr, from = 0) => {
    finishCalendarMotion()
    trackRef.current!.style.transform = ''
    setPeek(false)
    if (month !== at.month && motionOK()) {
      const ghost = table().cloneNode(true) as HTMLElement
      ghost.classList.replace('current', 'ghost')
      ghost.removeAttribute('data-section')
      ghost.setAttribute('aria-hidden', 'true')
      ghost.inert = true
      // 行の高さは月の週の数で変わるので、前のまま止めておく
      ghost.style.setProperty('--mc-row', `${row}px`)
      leaving.current = { ghost, dir: month > at.month ? 1 : -1, from, height: clipRef.current!.offsetHeight, listTop: listRef.current!.offsetTop }
    }
    onAt({ month, day: to, today })
  }
  const step = (n: number, from = 0) => {
    const month = shiftMonth(at.month, n)
    go(month, firstDay(month, today, dayOf), from)
  }
  useLayoutEffect(() => {
    const l = leaving.current
    leaving.current = null
    const clip = clipRef.current
    const list = listRef.current
    if (!l || !clip || !list) return
    clip.append(l.ghost)
    // 週の数が変わったら、表の下の端と一覧も同じ時間で動かす
    const x = space.side ? '0px' : '-100vw'
    const cut = (bottom: number) => ({ clipPath: `inset(0px ${x} ${bottom}px ${x})` })
    const by = aside ? 0 : l.listTop - list.offsetTop
    runCalendarMotion(
      [
        l.ghost.animate([tx(l.from), tx(-l.dir * distance)], { ...MOVE, fill: 'forwards' }),
        table().animate([tx(l.from + l.dir * distance), tx(0)], MOVE),
        clip.animate([cut(clip.offsetHeight - l.height), cut(0)], MOVE),
        ...(by ? [list.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], MOVE)] : []),
      ],
      () => l.ghost.remove(),
    )
    // 動かすのは月が変わったときだけ
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [at.month])

  // ---- 日を選ぶ: 黒い四角が選んだ日へすべる ----
  const spotOf = (date: DateStr) => {
    const i = weeks.flat().findIndex((c) => c.date === date)
    return i < 0 ? null : { x: (i % 7) * day, y: Math.floor(i / 7) * row }
  }
  const selFrom = useRef<{ x: number; y: number } | null>(null)
  const pickDay = (date: DateStr) => {
    finishCalendarMotion()
    if (date === at.day) return
    selFrom.current = motionOK() ? spotOf(at.day) : null
    onAt({ ...at, day: date, today })
  }
  useLayoutEffect(() => {
    const from = selFrom.current
    selFrom.current = null
    const to = spotOf(at.day)
    const t = trackRef.current && table()
    const box = t?.querySelector<HTMLElement>('.mc-sel')
    if (!from || !to || !t || !box) return
    const move = (el: Element, sign: 1 | -1) =>
      el.animate(
        [from, to].map((p) => ({ transform: `translate(${sign * p.x}px, ${sign * p.y}px)` })),
        MOVE,
      )
    // すべっている間は、線をどの日も左の端から引く
    t.setAttribute('data-moving', '')
    runCalendarMotion([move(box, 1), move(box.firstElementChild!, -1)], () => t.removeAttribute('data-moving'))
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [at.day])

  // ---- 表を左右に払う(指だけ。マウスでは払わない) ----
  const [peek, setPeek] = useState(false)
  const live = useRef({ step, distance })
  useLayoutEffect(() => {
    live.current = { step, distance }
  })
  const stopDrag = useRef(() => {})
  useEffect(() => () => stopDrag.current(), [])
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'touch' || !e.isPrimary || !clearOfEdge(e.clientX, innerWidth)) return
    stopDrag.current()
    const id = e.pointerId
    const [x0, y0] = [e.clientX, e.clientY]
    let origin: number | null = null
    let dx = 0
    let trail: { x: number; t: number }[] = []
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      if (origin === null) {
        const how = dragStart(ev.clientX - x0, ev.clientY - y0)
        if (how === 'none') off()
        if (how !== 'drag') return
        origin = ev.clientX
        finishCalendarMotion()
        // 前後の月の表を横に置く
        if (motionOK()) setPeek(true)
      }
      const t = performance.now()
      trail = [...trail.filter((p) => t - p.t < 80), { x: ev.clientX, t }]
      dx = ev.clientX - origin
      // 「視差効果を減らす」では付いてこない(離したら替わるだけ)
      if (motionOK() && trackRef.current) trackRef.current.style.transform = `translateX(${dx}px)`
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      off()
      if (origin === null) return
      const [a, b] = [trail[0], trail[trail.length - 1]]
      // 止めてから離したときは、払ったことにしない
      const speed = performance.now() - b.t > 80 ? 0 : (b.x - a.x) / Math.max(1, b.t - a.t)
      const canceled = ev.type === 'pointercancel'
      if (!canceled) swallowClick()()
      const dir = canceled ? 0 : dragEnd(dx, speed, live.current.distance)
      if (dir) live.current.step(dir, dx)
      else back()
    }
    const back = () => {
      const track = trackRef.current
      if (!track || !motionOK()) return
      track.style.transform = ''
      runCalendarMotion([track.animate([tx(dx), tx(0)], { duration: FOLD_MS, easing: MOVE_EASE })], () => setPeek(false))
    }
    const off = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
      stopDrag.current = () => {}
    }
    stopDrag.current = off
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
  }

  const tableOf = (month: Month, side?: -1 | 1) => {
    const shown = side ? weeksOf(month) : weeks
    return (
      <Table
        key={side ?? 0}
        weeks={shown}
        plans={bandsOf(shown, book, layout)}
        selected={side ? firstDay(month, today, dayOf) : at.day}
        compact={compact}
        shift={side && side * distance}
        onPick={pickDay}
        onOpen={onOpen}
      />
    )
  }
  const title = monthTitle(at.month, today)
  const list = dayOf(at.day)
  const events = book.dayRows(at.day)
  return (
    <div
      ref={rootRef}
      className={`mc${compact ? ' compact' : ''}${aside ? ' aside' : ''}`}
      style={{ '--mc-left': `${layout.left - space.from}px`, '--mc-day': `${day}px`, '--mc-row': `${row}px`, '--mc-table': `${tableWidth}px` } as CSSProperties}
    >
      {/* 朝4時に今日が変わったときは、字を入れ替える動きを出さない(key で作り直す) */}
      <div className="mc-title" key={`month ${today}`}>
        <RollText className="period-title" text={title.number} order={at.month} />
        <RollText className="week-weekday" text={title.name} order={at.month} by="word" />
      </div>
      <div className="mc-nav">
        {at.month !== monthOf(today) && (
          <button className="mc-today" onClick={() => go(openAt(today).month, today)}>
            today
          </button>
        )}
        <button className="mc-step" aria-label="previous month" onClick={() => step(-1)}>
          <Icon name="chevron-left" color="sub" />
        </button>
        <button className="mc-step" aria-label="next month" onClick={() => step(1)}>
          <Icon name="chevron-right" color="sub" />
        </button>
      </div>
      <div className="mc-names" aria-hidden>
        {WEEKDAY_NAMES.map((name) => (
          <span key={name} className={name === 'sun' ? 'tone-sunday' : name === 'sat' ? 'tone-saturday' : ''}>
            {name}
          </span>
        ))}
      </div>
      <div className="mc-clip" ref={clipRef} data-peek={peek ? '' : undefined} onPointerDown={onPointerDown}>
        <div className="mc-track" ref={trackRef}>
          {tableOf(at.month)}
          {peek && ([-1, 1] as const).map((n) => tableOf(shiftMonth(at.month, n), n))}
        </div>
      </div>
      <section className="mc-list" ref={listRef}>
        <div className="week-date" key={`day ${today}`}>
          <RollText className="period-title" text={`${at.day.slice(5, 7)}.${at.day.slice(8)}`} order={at.day} />
          <RollText className="week-weekday" text={weekdayWord(at.day)} order={at.day} by="word" tone={toneClass(at.day, book.isHoliday(at.day))} />
          <DayName name={book.dayName(at.day)} />
        </div>
        {/* 行は動かさず、すぐ替える */}
        <div key={at.day}>
          <DayGroups day={list} rowOf={rowOf} />
          <EventRows rows={events} />
          {!list.groups.length && !events.length && <p className="mc-empty">この日のタスクはありません</p>}
        </div>
      </section>
    </div>
  )
}

type TableProps = {
  weeks: Cell[][]
  plans: Bands
  selected: DateStr
  compact: boolean
  /** 払っている間に横に置く、前後の月の表のずれ */
  shift?: number
  onPick: (date: DateStr) => void
  onOpen: (id: string) => void
}

const numberClass = (c: Cell) => `mc-num ${c.when}${c.tone ? ` ${c.tone}` : ''}`

function Table({ weeks, plans, selected, compact, shift, onPick, onOpen }: TableProps) {
  const cells = weeks.flat()
  const i = cells.findIndex((c) => c.date === selected)
  const move = (sign: string) => `translate(calc(var(--mc-day) * ${sign}${i % 7}), calc(var(--mc-row) * ${sign}${Math.floor(i / 7)}))`
  const aside = shift !== undefined
  return (
    <div
      className={`mc-table${aside ? ' peek' : ' current'}`}
      data-section={aside ? undefined : CELL_SECTION}
      style={aside ? { left: shift } : undefined}
      aria-hidden={aside || undefined}
      inert={aside}
    >
      {cells.map((c) => (
        <div key={c.date} className={`mc-cell ${c.when}${c.date === selected ? ' selected' : ''}`}>
          <span className="mc-line" />
          <span className={numberClass(c)} aria-hidden>
            {c.day}
            {c.isToday && <i className="mc-dot" />}
          </span>
          <button className="mc-pick" aria-label={c.label} aria-pressed={c.date === selected} aria-current={c.isToday ? 'date' : undefined} onClick={() => onPick(c.date)} />
          {compact ? <Bars dues={c.dues} /> : c.dues.slice(0, c.named).map((d) => <Due key={d.key} due={d} onOpen={onOpen} />)}
          {!compact && c.more > 0 && (
            <span className="mc-more" aria-hidden>
              +{c.more}
            </span>
          )}
          {(c.squares.length > 0 || plans.left.has(c.date)) && (
            <span className="mc-squares" aria-hidden>
              {Array.from({ length: plans.left.get(c.date) ?? 0 }, (_, n) => (
                <i key={n} className="mc-left" />
              ))}
              {c.squares.map((s) => (
                <Square key={`${s.kind} ${s.key}`} square={s} />
              ))}
            </span>
          )}
        </div>
      ))}
      {/* 予定の帯。押すのは受けない(その日を選ぶボタンが上にある) */}
      {plans.bands.map((b) => (
        <span
          key={b.key}
          className={`mc-band${b.start ? ' start' : ''}${b.end ? ' end' : ''}`}
          style={{ '--col': b.col, '--week': b.week, '--days': b.days, '--top': `${b.top}px` } as CSSProperties}
          aria-hidden
        >
          {b.title && <span className="mc-band-title">{b.title}</span>}
        </span>
      ))}
      {i >= 0 && (
        // 中に数字の写しを敷き、四角と逆に動かす。四角が重なった所だけ、数字の色が替わる
        <div className="mc-sel" style={{ transform: move('') }} aria-hidden>
          <div className="mc-sel-in" style={{ transform: move('-') }}>
            {cells.map((c) => (
              <span key={c.date} className={numberClass(c)}>
                {c.day}
                {c.isToday && <i className="mc-dot" />}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** 日を決めたとき・足したとき、行き先のマスでは少し上から落ちて止まる */
function useCellDrop<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const delay = takeDrop(key) ?? takeDrop(baseKey(key))
    if (delay !== null && ref.current) dropIn(ref.current, delay, CELL_DROP_PX)
  }, [key])
  return ref
}

/** パソコンの締切: 左に色の線、名前とテーマ。押すと詳細 */
function Due({ due, onOpen }: { due: CellDue; onOpen: (id: string) => void }) {
  const ref = useCellDrop<HTMLButtonElement>(due.key)
  return (
    <button ref={ref} className={`mc-due ${due.color ?? ''}`} data-key={due.key} onClick={() => onOpen(due.id)}>
      <span className="mc-due-title">{due.title}</span>
      {due.theme && <span className="mc-due-theme">{due.theme}</span>}
    </button>
  )
}

/** スマホの締切: 1件に1本の横線 */
function Bars({ dues }: { dues: CellDue[] }) {
  const { count, width, gap } = barsOf(dues.length)
  return (
    count > 0 && (
      <span className="mc-bars" style={{ gap }} aria-hidden>
        {dues.slice(0, count).map((d) => (
          <Bar key={d.key} due={d} width={width} />
        ))}
      </span>
    )
  )
}

function Bar({ due, width }: { due: CellDue; width: number }) {
  const ref = useCellDrop<HTMLSpanElement>(due.key)
  return <span ref={ref} className={`mc-bar ${due.color ?? ''}`} data-key={due.key} style={{ width }} />
}

function Square({ square }: { square: CellSquare }) {
  const ref = useCellDrop<HTMLSpanElement>(square.key)
  return <span ref={ref} className={`mc-square ${square.kind}`} data-key={square.key} />
}
