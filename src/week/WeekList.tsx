// week の中身: 今日から7日間と、その下(2列では右)に日の決まっていないもの(no day、たためる)。何をどこに出すかは build.ts が決める。
import { useRef, type ReactNode, type RefObject } from 'react'
import type { EventBook } from '../events/build'
import { DayName, EventRows } from '../events/EventRows'
import { MovingItems } from '../list/Rows'
import { glideTo, openScroll } from '../list/openScroll'
import { useColumns } from '../list/useColumns'
import { useFold } from '../list/useFold'
import type { DateStr } from '../model/types'
import { weekdayWord, type TaskRow } from '../today/sections'
import { toneClass } from '../today/tone'
import { Icon } from '../ui/Icon'
import { COLS, matches } from '../ui/media'
import { sectionName, type WeekDay, type WeekView } from './build'

const NO_DAY_FOLD_KEY = 'daynote.fold.no-day'

type Props = { view: WeekView; book: EventBook; rowOf: (r: TaskRow) => ReactNode; introSeq: number; addRef: RefObject<HTMLButtonElement | null> }

export function WeekList({ view, book, rowOf, introSeq, addRef }: Props) {
  const { leftRef, rightRef, placeNow } = useColumns(introSeq)
  /** no day を押して開いたとき: 中身が + やタブの下に隠れるなら、見出しが画面の上から3分の1に来るまで送る */
  const showNoDay = (section: HTMLElement) => {
    placeNow()
    const { top } = section.querySelector('.period-head')!.getBoundingClientRect()
    // 最後の行の下の端(.period-body の下の余白は数えない)
    const { bottom } = section.querySelector('.items')!.getBoundingClientRect()
    const by = openScroll({ headTop: top, bodyBottom: bottom, limit: addRef.current?.getBoundingClientRect().top ?? innerHeight, height: innerHeight })
    if (by) glideTo(scrollY + by)
  }
  return (
    <div className="cols week-list">
      <div className="col col-left" ref={leftRef}>
        {view.days.map((d) => (
          <Day key={d.date} day={d} today={view.today} book={book} rowOf={rowOf} />
        ))}
      </div>
      <div className="col col-right" ref={rightRef}>
        <NoDay count={view.noDay.length} onOpened={showNoDay}>
          {view.noDay.map(rowOf)}
        </NoDay>
      </div>
    </div>
  )
}

/**
 * 日の決まっていないタスク。件数の1行にたためる。閉じたかは端末ごとに覚え、初めての端末では2列(900px 以上)なら開き、狭ければ閉じている。
 * 0件なら見出しごと出さない。2列のときだけは右の列が空になるので、見出しを残して1行出す(出し分けは week.css)
 */
function NoDay({ count, children, onOpened }: { count: number; children: ReactNode; onOpened: (section: HTMLElement) => void }) {
  const ref = useRef<HTMLElement>(null)
  const fold = useFold(NO_DAY_FOLD_KEY, !matches(COLS), () => ref.current && onOpened(ref.current))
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
      <div className="period-body" ref={fold.bodyRef} data-section={sectionName()}>
        {!fold.closed && <MovingItems className="items">{children}</MovingItems>}
      </div>
    </section>
  )
}

/** 1日。大きい日付と曜日の下に、小さい見出し(deadline・do・progress)を左の列に置いて行を並べ、いちばん下に予定。何も無い日は日付だけを灰色で残す */
function Day({ day, today, book, rowOf }: { day: WeekDay; today: DateStr; book: EventBook; rowOf: (r: TaskRow) => ReactNode }) {
  return (
    <section className={`week-day${day.groups.length || book.busy(day.date) ? '' : ' none'}`}>
      <div className="week-date">
        <h2 className="period-title">
          {day.date.slice(5, 7)}.{day.date.slice(8)}
        </h2>
        <p className={`week-weekday ${toneClass(day.date, book.isHoliday(day.date))}`}>{weekdayWord(day.date)}</p>
        <DayName name={book.dayName(day.date)} />
      </div>
      <DayGroups day={day} rowOf={rowOf} />
      <EventRows rows={book.weekRows(day.date, today)} />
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
