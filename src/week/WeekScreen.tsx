// week の画面(決まりは仕様書「week 画面」。Figma にはまだ無い)。先の日を決めるための画面で、完了と進めたは今日画面でする。
// 今日から7日間の下(2列では右)に、日の決まっていないもの(no day、たためる)。何をどこに出すかは build.ts が決める。
// 行・日を選ぶシート・たたむ部品・2列の決まりは今日・すべてと同じものを使う。
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddSheet } from '../add/AddSheet'
import { defaultDo } from '../add/form'
import { useOpenOnSeq } from '../add/useOpenOnSeq'
import { useEngine } from '../app/sync'
import { DetailSheet } from '../detail/DetailSheet'
import { MovingItems, Row } from '../list/Rows'
import { taskReorderOf, useReorder } from '../list/reorder'
import { placeKey } from '../list/rowKey'
import { watchSlide } from '../list/slide'
import { useColumns } from '../list/useColumns'
import { useFold } from '../list/useFold'
import { useNow } from '../list/useNow'
import { glideTo, openScroll } from '../list/openScroll'
import { logicalDate } from '../model/dates'
import { DaySheet } from '../pick/DaySheet'
import { useDayPick, type Held } from '../pick/useDayPick'
import { closeTask, reopenTask, setTaskStatus, taskOrderOf, tasksOf } from '../sync/ops'
import { weekdayWord, type TaskRow } from '../today/sections'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { COLS, matches } from '../ui/media'
import { expectDrop, fadeOutGhost, motionOK } from '../ui/motion'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { movedWeekRows, sectionName, withPicked, type WeekDay } from './build'
// 時期の見出し(26px)とたたむ形は、すべて画面と同じ
import '../all/all.css'
import './week.css'

const STATUS_TEXT = { done: '完了にしました', dropped: '取りやめにしました' } as const
const NO_DAY_FOLD_KEY = 'daynote.fold.no-day'

const fadeOut = (selector: string) => document.querySelectorAll<HTMLElement>(selector).forEach(fadeOutGhost)

/** addSeq: 増えたら追加シートを開く(Control+N) */
export default function WeekScreen({ addSeq = 0 }: { addSeq?: number }) {
  const { engine, introSeq } = useEngine()
  const now = useNow()
  const today = logicalDate(now)
  const picking = useDayPick(engine)
  const build = (held: Held) => withPicked({ now, tasks: tasksOf(engine), taskOrder: taskOrderOf(engine) }, held, picking.picked)
  const view = build(picking.held)
  // 長押しの並べ替えはしない(範囲を渡さない)。左スライドだけを受ける
  const slideOf = taskReorderOf(engine, useReorder())
  useEffect(() => watchSlide(), [])
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  useOpenOnSeq(addSeq, () => setAdding(true))
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const undo = useUndo()
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))

  /** 日を決めたあとの並び直し: 外れる行は0.2秒で薄くなり、新しく出る行は少し上から落ちて止まる。画面は動かさない */
  const viewRef = useRef(view)
  const buildRef = useRef(build)
  useLayoutEffect(() => {
    viewRef.current = view
    buildRef.current = build
  })
  const settleRows = (next: Held) => {
    const { gone, added } = movedWeekRows(viewRef.current, buildRef.current(next))
    for (const g of gone) fadeOut(`[data-section="${g.section}"] [data-key="${g.key}"]`)
    if (added.length) expectDrop(added.map((a) => a.key))
  }

  // 詳細シートの done / dropped: シートが下りてから、そのタスク(いっしょに終わる子も)の行が全部0.2秒で薄くなって消える。
  // 四角が無いので、ペンの線と方眼の光は出さない
  const onDetailStatus = (id: string, status: 'done' | 'dropped') => {
    const before = tasksOf(engine).find((t) => t.id === id)?.status
    if (!before) return
    if (before !== 'todo') {
      // 閉じたものをもう一度押したら戻す。閉じたものを別の状態にするときは書き換えるだけ(今日・すべてと同じ)
      if (before === status) {
        run(reopenTask(engine, id))
      } else {
        run(setTaskStatus(engine, id, status))
        undo.show(STATUS_TEXT[status], () => run(setTaskStatus(engine, id, before)))
      }
      return
    }
    setTimeout(
      () => {
        for (const t of tasksOf(engine)) if (t.id === id || t.parent === id) fadeOut(`.week-list [data-key^="${placeKey(t.id, '')}"]`)
        run(closeTask(engine, id, status))
        undo.show(STATUS_TEXT[status], () => run(reopenTask(engine, id)))
      },
      motionOK() ? SHEET_CLOSE_MS : 0,
    )
  }

  const { leftRef, rightRef, placeNow } = useColumns(introSeq)
  const addRef = useRef<HTMLButtonElement>(null)
  /** no day を押して開いたとき: 中身が + やタブの下に隠れるなら、見出しが画面の上から3分の1に来るまで送る */
  const showNoDay = (section: HTMLElement) => {
    placeNow()
    const { top } = section.querySelector('.period-head')!.getBoundingClientRect()
    // 最後の行の下の端(.period-body の下の余白は数えない)
    const { bottom } = section.querySelector('.items')!.getBoundingClientRect()
    const by = openScroll({ headTop: top, bodyBottom: bottom, limit: addRef.current?.getBoundingClientRect().top ?? innerHeight, height: innerHeight })
    if (by) glideTo(scrollY + by)
  }

  const rowOf = (r: TaskRow) => (
    <Row
      key={r.key}
      row={r}
      reorder={slideOf(undefined, r.key, { slide: r.pickable })}
      onPickDay={(kind) => picking.start(r.id, kind)}
      onOpen={() => setDetailId(r.id)}
    />
  )

  return (
    <div className="week">
      <main className="screen-main">
        <header className="small-header">
          <p className="small-title">week</p>
        </header>
        {introSeq > 0 && (
          <div className="cols week-list">
            <div className="col col-left" ref={leftRef}>
              {view.days.map((d) => (
                <Day key={d.date} day={d} isToday={d.date === view.today} rowOf={rowOf} />
              ))}
            </div>
            <div className="col col-right" ref={rightRef}>
              <NoDay count={view.noDay.length} onOpened={showNoDay}>
                {view.noDay.map(rowOf)}
              </NoDay>
            </div>
          </div>
        )}
      </main>
      <button ref={addRef} className="add-button" aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <UndoBar item={undo.item} onDone={undo.clear} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo('week')} />
      <DaySheet pick={picking.pick} today={today} onClose={picking.close} onDecide={(p) => picking.decide(p, settleRows)} />
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onDetailStatus} />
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

/** 1日。大きい日付と曜日の下に、小さい見出し(deadline・do・progress)を左の列に置いて行を並べる。何も無い日は日付だけを灰色で残す */
function Day({ day, isToday, rowOf }: { day: WeekDay; isToday: boolean; rowOf: (r: TaskRow) => ReactNode }) {
  return (
    <section className={`week-day${day.groups.length ? '' : ' none'}`}>
      <div className="week-date">
        <h2 className="period-title">
          {day.date.slice(5, 7)}.{day.date.slice(8)}
        </h2>
        <p className="week-weekday">{weekdayWord(day.date)}</p>
        {isToday && <span className="week-today" />}
      </div>
      {day.groups.map((g) => (
        <div key={g.name} className="week-group" data-section={sectionName(day.date, g.name)}>
          <h3 className="week-label">{g.name}</h3>
          <MovingItems className="items">{g.rows.map(rowOf)}</MovingItems>
        </div>
      ))}
    </section>
  )
}
