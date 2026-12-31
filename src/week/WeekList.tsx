// week の中身: 予定の時間割(WeekTable)、今日から7日間、その下(2列では時間割といっしょに右)に日の決まっていないもの(no day、たためる)。何をどこに出すかは build.ts が決める。
import { useRef, type ReactNode, type RefObject } from 'react'
import type { EventBook } from '../events/build'
import { DayName, EventRows } from '../events/EventRows'
import { FoldBody } from '../list/FoldBody'
import { MovingItems } from '../list/Rows'
import { glideTo, openScroll } from '../list/openScroll'
import { pageTop, useColumns } from '../list/useColumns'
import { useFold, useReportFold, type Glide } from '../list/useFold'
import { HeadDot } from '../pick/SelectParts'
import type { HeadSelect } from '../pick/useSelect'
import type { DateStr, Task } from '../model/types'
import { weekdayWord, type TaskRow } from '../today/sections'
import { toneClass } from '../today/tone'
import { Icon } from '../ui/Icon'
import { COLS, matches, useMatches } from '../ui/media'
import { sectionName, type WeekDay, type WeekView } from './build'
import { dayScroll } from './timetable'
import { WeekTable } from './WeekTable'

const NO_DAY_FOLD_KEY = 'daynote.fold.no-day'
/** たたんだことを知らせるときの、no day の名前 */
export const NO_DAY = 'no day'

type Props = {
  view: WeekView
  book: EventBook
  rowOf: (r: TaskRow) => ReactNode
  introSeq: number
  addRef: RefObject<HTMLButtonElement | null>
  /** まとめて選んでいる間の、日付の左の丸 */
  headOf: (rows: TaskRow[]) => HeadSelect | undefined
  onFold: (name: string, closed: boolean) => void
  /** まとめて選んでいる間(予定を押せなくする) */
  off: boolean
  /** 時間割に要るもの。無ければ時間割を出さない */
  table?: { now: Date; tasks: Task[] }
}

export function WeekList({ view, book, rowOf, introSeq, addRef, headOf, onFold, off, table }: Props) {
  const { leftRef, rightRef, placeNow } = useColumns(introSeq)
  /** no day を押して開いたとき: 中身が + やタブの下に隠れるなら、見出しが画面の上から3分の1に来るまで送る。伸びる動きと同時に始めて同時に終える */
  const showNoDay = (section: HTMLElement) => {
    placeNow()
    const { top } = section.querySelector('.period-head')!.getBoundingClientRect()
    // 最後の行の下の端(.period-body の下の余白は数えない)
    const { bottom } = section.querySelector('.items')!.getBoundingClientRect()
    const by = openScroll({ headTop: top, bodyBottom: bottom, limit: addRef.current?.getBoundingClientRect().top ?? innerHeight, height: innerHeight })
    const to = scrollY + by
    return {
      by,
      start: (ms?: number) => {
        if (by) glideTo(to, ms)
      },
    }
  }
  /** 時間割の日付を押したとき: 一覧のその日の日付が画面の上に来るまで送る */
  const showDay = (date: DateStr) => {
    const col = leftRef.current
    const head = col?.children[view.days.findIndex((d) => d.date === date)]?.querySelector<HTMLElement>('.week-date')
    if (!col || !head) return
    // 2列では左の列が途中で止まるので、止まる前の位置で数える(列は .cols の中の一番上から始まる)
    const cols = col.parentElement!
    const start = pageTop(cols) + parseFloat(getComputedStyle(cols).paddingTop)
    const stick = matches(COLS) ? parseFloat(col.style.top) : NaN
    const margin = parseFloat(getComputedStyle(head).scrollMarginTop)
    const box = head.getBoundingClientRect()
    const to = dayScroll({
      date: start + pageTop(head) - pageTop(col),
      margin,
      stuckTop: Number.isNaN(stick) ? undefined : start - stick,
      seen: box.top >= margin && box.bottom <= innerHeight,
    })
    if (to !== undefined) glideTo(to)
  }
  const wide = useMatches(COLS)
  const timetable = table && <WeekTable days={view.days.map((d) => d.date)} {...table} book={book} column={wide} off={off} onDay={showDay} />
  return (
    <>
      {!wide && timetable}
      <div className="cols week-list">
        <div className="col col-left" ref={leftRef}>
          {view.days.map((d) => (
            <Day key={d.date} day={d} today={view.today} book={book} rowOf={rowOf} select={headOf(d.groups.flatMap((g) => g.rows))} off={off} />
          ))}
        </div>
        <div className="col col-right" ref={rightRef}>
          {wide && timetable}
          <NoDay count={view.noDay.length} onOpened={showNoDay} onFold={onFold}>
            {view.noDay.map(rowOf)}
          </NoDay>
        </div>
      </div>
    </>
  )
}

/**
 * 日の決まっていないタスク。件数の1行にたためる。閉じたかは端末ごとに覚え、初めての端末では2列(900px 以上)なら開き、狭ければ閉じている。
 * 0件なら見出しごと出さない。2列のときだけは右の列が空になるので、見出しを残して1行出す(出し分けは week.css)
 */
function NoDay({ count, children, onOpened, onFold }: { count: number; children: ReactNode; onOpened: (section: HTMLElement) => Glide; onFold: Props['onFold'] }) {
  const ref = useRef<HTMLElement>(null)
  const fold = useFold(NO_DAY_FOLD_KEY, { closedByDefault: !matches(COLS), onOpened: () => (ref.current ? onOpened(ref.current) : undefined), glides: true })
  useReportFold(NO_DAY, fold.closed, onFold)
  if (!count) {
    return (
      <section className="period no-day none">
        <div className="period-head">
          <h2 className="period-title">no day</h2>
        </div>
        <p className="no-day-empty">日の決まっていないタスクはありません</p>
      </section>
    )
  }
  return (
    <section ref={ref} className={`period no-day${fold.closed ? ' closed' : ''}`}>
      <button className="period-head" aria-expanded={!fold.closed} onClick={fold.toggle}>
        <h2 className="period-title">no day</h2>
        <span className="no-day-count">{count}</span>
        <Icon name="chevron-down" color="faint" className="chevron" />
      </button>
      <FoldBody fold={fold} className="period-body" data-section={sectionName()}>
        <MovingItems className="items">{children}</MovingItems>
      </FoldBody>
    </section>
  )
}

/** 1日。大きい日付と曜日の下に、小さい見出し(deadline・do・progress)を左の列に置いて行を並べ、いちばん下に予定。何も無い日は日付だけを灰色で残す */
function Day({ day, today, book, rowOf, select, off }: { day: WeekDay; today: DateStr; book: EventBook; rowOf: (r: TaskRow) => ReactNode; select?: HeadSelect; off: boolean }) {
  const date = `${day.date.slice(5, 7)}.${day.date.slice(8)}`
  return (
    <section className={`week-day${day.groups.length || book.busy(day.date) ? '' : ' none'}`}>
      <div className="week-date">
        <HeadDot title={date} select={select} />
        <h2 className="period-title">{date}</h2>
        <p className={`week-weekday ${toneClass(day.date, book.isHoliday(day.date))}`}>{weekdayWord(day.date)}</p>
        <DayName name={book.dayName(day.date)} />
      </div>
      <DayGroups day={day} rowOf={rowOf} />
      <EventRows rows={book.weekRows(day.date, today)} off={off} />
    </section>
  )
}

/** 小さい見出し(deadline・do・progress)と行。カレンダーの選んだ日の一覧も同じ形 */
export function DayGroups({ day, rowOf }: { day: WeekDay; rowOf: (r: TaskRow) => ReactNode }) {
  return day.groups.map((g) => (
      <div key={g.name} className="week-group" data-section={sectionName(day.date, g.name)}>
        <h3 className="week-label">{g.name}</h3>
        <MovingItems className="items">{g.rows.map(rowOf)}</MovingItems>
      </div>
  ))
}
