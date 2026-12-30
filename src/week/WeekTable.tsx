// week の時間割(見た目は Figma「week の時間割・カレンダーの帯 実装前」)。7日の予定を縦の時間で見せる。時刻を読むのは一覧で、ここは名前だけ。
// 何をどこに出すかは timetable.ts、上の端を方眼に合わせるのは app/useGridLine.ts。動きは付けない。
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useGridLine } from '../app/useGridLine'
import { useSpace } from '../app/useSpace'
import { layoutOf } from '../calendar/build'
import { rowOf, type EventBook, type PlanEvent } from '../events/build'
import { pageTop } from '../list/useColumns'
import type { DateStr, Task } from '../model/types'
import { weekdayWord } from '../today/sections'
import { toneClass } from '../today/tone'
import { MOUSE, useMatches } from '../ui/media'
import { columnLayout, dayGap, isWideDay, linesOf, timetable } from './timetable'
import './timetable.css'

type Props = {
  days: DateStr[]
  now: Date
  tasks: Task[]
  book: EventBook
  /** 900px 以上: 右の列の中に置く */
  column: boolean
  /** まとめて選んでいる間 */
  off: boolean
  onDay: (date: DateStr) => void
}

/** 小さい見出しの下(右の列では、列の上の端)から、少なくともこれだけあける */
const UNDER_HEAD = 8
const HOVER_MS = 500
/** 札と面の間。札が曜日と日付(48px)にかかるなら下に出す */
const CARD_GAP = 4
const HEAD_PX = 48

/** 右の列は途中で止まる(sticky)ので、止まる前の列の上の端から計る */
const beforeStuck = (el: HTMLElement) => {
  const cols = el.closest<HTMLElement>('.col-right')?.parentElement
  return cols ? pageTop(cols) + parseFloat(getComputedStyle(cols).paddingTop) - pageTop(el) : 0
}

const spoken = (d: DateStr) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`
const px = (vars: Record<string, number>) => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, `${v}px`])) as CSSProperties

/** 札を出している予定。focus はキーボードで移ったとき(移った先を見せるスクロールでは消さない) */
type Shown = { id: string; by: 'press' | 'hover' | 'focus' }

export function WeekTable({ days, now, tasks, book, column, off, onDay }: Props) {
  const ref = useRef<HTMLElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  useGridLine(ref, column ? 0 : UNDER_HEAD, beforeStuck)
  const space = useSpace(ref)
  const { left, day } = column ? columnLayout(space.from, space.to) : layoutOf({ ...space, weeks: 1 })
  const mouse = useMatches(MOUSE)
  const t = timetable({ days, plansOn: book.plansOn, tasks, now })
  const [shown, setShown] = useState<Shown | null>(null)
  const timer = useRef(0)
  const hide = () => {
    clearTimeout(timer.current)
    setShown(null)
  }

  // ほかの所を押す・スクロールする・Esc で消える(別の面を押したら、その面の札に替わる)
  const by = shown?.by
  useEffect(() => {
    if (!by) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.wt-event, .wt-card')) hide()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide()
    const onScroll = () => by !== 'focus' && hide()
    document.addEventListener('pointerdown', onDown)
    addEventListener('keydown', onKey)
    addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      removeEventListener('keydown', onKey)
      removeEventListener('scroll', onScroll)
    }
  }, [by])
  useEffect(() => () => clearTimeout(timer.current), [])

  const eventProps = (e: PlanEvent) => ({
    'data-event': e.id,
    'aria-label': `${spoken(e.first)} ${rowOf(e).time} ${e.title}`,
    ...(mouse
      ? {
          onMouseEnter: () => {
            clearTimeout(timer.current)
            timer.current = window.setTimeout(() => setShown({ id: e.id, by: 'hover' }), HOVER_MS)
          },
          onMouseLeave: hide,
          onFocus: (ev: React.FocusEvent<HTMLElement>) => ev.currentTarget.matches(':focus-visible') && setShown({ id: e.id, by: 'focus' }),
          onBlur: hide,
        }
      : {}),
  })
  /** 指では面を押すと札、カーソルでは面そのものがリンク。リンクの無い予定はどちらも札だけ */
  const face = (e: PlanEvent, className: string, style: CSSProperties, inside: ReactNode) =>
    mouse && e.link ? (
      <a key={e.id} className={`wt-event ${className}`} style={style} href={e.link} target="_blank" rel="noopener noreferrer" {...eventProps(e)}>
        {inside}
      </a>
    ) : (
      <button key={e.id} className={`wt-event ${className}`} style={style} {...eventProps(e)} onClick={() => setShown({ id: e.id, by: 'press' })}>
        {inside}
      </button>
    )

  const card = shown && !off ? [...t.bands, ...t.blocks].find((b) => b.event.id === shown.id)?.event : undefined
  return (
    <section
      ref={ref}
      className={`wt${column ? ' column' : ''}`}
      aria-label="時間割"
      inert={off}
      style={px({ '--wt-left': left - space.from, '--wt-day': day, '--wt-gap': dayGap(day), '--wt-lanes': t.lanes * 24, '--wt-height': t.height })}
    >
      <div className="wt-table" ref={tableRef}>
        <div className={`wt-days${isWideDay(day) ? ' wide' : ''}`}>
          {days.map((d) => {
            const tone = toneClass(d, book.isHoliday(d))
            const name = weekdayWord(d)
            return (
              <button key={d} className={`wt-day ${tone}`} aria-label={`${spoken(d)} ${name}`} onClick={() => onDay(d)}>
                <span className="wt-name">{isWideDay(day) ? name : name.slice(0, 3)}</span>
                <span className="wt-num">{Number(d.slice(8))}</span>
              </button>
            )
          })}
        </div>
        <div className="wt-lanes">
          {t.bands.map((b) =>
            face(
              b.event,
              `wt-band${b.start ? ' start' : ''}${b.end ? ' end' : ''}`,
              { '--col': b.col, '--days': b.days, '--lane': b.lane } as CSSProperties,
              <span className="wt-band-title">{b.event.title}</span>,
            ),
          )}
        </div>
        <div className="wt-hours">
          {t.hours.map((h) => (
            <span key={h.hour} className="wt-hour" style={{ top: h.top }} aria-hidden>
              <span className="wt-hour-num">{h.label}</span>
            </span>
          ))}
          {t.blocks.map((b) => {
            const lines = linesOf(b.height)
            return face(
              b.event,
              `wt-block${b.cut ? ' cut' : ''}${lines > 1 ? '' : ' one'}`,
              { '--col': b.col, '--at': b.at, '--of': b.of, top: b.top, height: b.height } as CSSProperties,
              <span className="wt-block-title" style={lines > 1 ? { maxHeight: lines * 14, marginTop: Math.min(2, b.height - lines * 14) } : undefined}>
                {b.event.title}
              </span>,
            )
          })}
          {t.dues.map((d) => (
            <span key={`${d.col} ${d.top}`} className={`wt-due ${d.color ?? ''}`} style={{ '--col': d.col, top: d.top } as CSSProperties} aria-hidden />
          ))}
          {t.now && <span className="wt-now" style={{ '--col': t.now.col, top: t.now.top } as CSSProperties} aria-hidden />}
        </div>
        {card && <Card key={card.id} event={card} table={tableRef} link={!mouse} />}
      </div>
    </section>
  )
}

/** 名前と時刻の札。面の上に左をそろえ、時間割の幅からはみ出さない。押せるのは指のときだけ */
function Card({ event, table, link }: { event: PlanEvent; table: React.RefObject<HTMLDivElement | null>; link: boolean }) {
  const ref = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const box = table.current
    const face = box?.querySelector<HTMLElement>(`[data-event="${CSS.escape(event.id)}"]`)
    if (!el || !box || !face) return
    // 位置は表の左上から(表ごと動いていても変わらない)
    const [b, f, c] = [box, face, el].map((x) => x.getBoundingClientRect())
    const above = f.top - b.top - CARD_GAP - c.height
    el.style.left = `${Math.max(0, Math.min(f.left - b.left, b.width - c.width))}px`
    el.style.top = `${above < HEAD_PX ? f.bottom - b.top + CARD_GAP : above}px`
  })
  const row = rowOf(event)
  const inside = (
    <>
      <span className="wt-card-title">{row.title}</span>
      <span className="wt-card-time">{row.time}</span>
    </>
  )
  const setRef = (el: HTMLElement | null) => void (ref.current = el)
  return link && row.link ? (
    <a ref={setRef} className="wt-card" href={row.link} target="_blank" rel="noopener noreferrer">
      {inside}
    </a>
  ) : (
    <div ref={setRef} className={`wt-card${link ? '' : ' hint'}`} role="status">
      {inside}
    </div>
  )
}
