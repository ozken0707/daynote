// week のタブの画面(決まりは仕様書「week 画面」「カレンダー画面」)。先の日を決めるための画面で、完了と進めたは今日画面でする。
// 右上の印で、7日の一覧(WeekList)とカレンダー(calendar/CalendarView)を切り替える。見出し・+・シート・日を決める流れはここで持ち、両方で使う。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AddSheet } from '../add/AddSheet'
import { defaultDo } from '../add/form'
import { useOpenOnSeq } from '../add/useOpenOnSeq'
import { events, useEvents } from '../app/events'
import { useEngine } from '../app/sync'
import { captureBody, finishSlide, slideBody, type Ghost } from '../app/tabSlide'
import { calendarSpots, monthMaker, openAt, rollOver, switchView, type CalendarAt, type WeekPlace } from '../calendar/build'
import { CalendarView } from '../calendar/CalendarView'
import { finishCalendarMotion } from '../calendar/motion'
import { DetailSheet } from '../detail/DetailSheet'
import { removeTask } from '../detail/removeTask'
import { EventsMissing } from '../events/EventRows'
import { Row } from '../list/Rows'
import { taskReorderOf, useReorder } from '../list/reorder'
import { placeKey } from '../list/rowKey'
import { watchSlide } from '../list/slide'
import { useFoldedNames } from '../list/useFold'
import { useNow } from '../list/useNow'
import { logicalDate } from '../model/dates'
import { DaySheet } from '../pick/DaySheet'
import { visibleOf } from '../pick/select'
import { SelectBar } from '../pick/SelectParts'
import { useDayPick, type Held } from '../pick/useDayPick'
import { useSelect } from '../pick/useSelect'
import { closeTask, reopenTask, restoreTask, switchClosed, taskOrderOf, tasksOf } from '../sync/ops'
import { RollText } from '../today/RollText'
import { movedSpots, type TaskRow } from '../today/sections'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { shownAll } from '../ui/leaving'
import { matches, SIDE } from '../ui/media'
import { expectDrop, fadeOutGhost, motionOK } from '../ui/motion'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { dayMaker, weekSpots, withPicked } from './build'
import { ViewSwitch } from './ViewSwitch'
import { NO_DAY, WeekList } from './WeekList'
// 時期の見出し(26px)とたたむ形は、すべて画面と同じ
import '../all/all.css'
import './week.css'

const STATUS_TEXT = { done: '完了にしました', dropped: '取りやめにしました' } as const

const fadeOut = (selector: string) => shownAll(selector).forEach(fadeOutGhost)

type Props = {
  /** 増えたら追加シートを開く(Control+N) */
  addSeq?: number
  /** week とカレンダーのどちらを出しているか、見ている月と選んだ日。ほかのタブへ移ったら忘れるので外枠(App)が持つ */
  place: WeekPlace
  onPlace: (p: WeekPlace) => void
}

export default function WeekScreen({ addSeq = 0, place, onPlace }: Props) {
  const { engine, introSeq } = useEngine()
  // 予定はタスクの並びにも、並び直しの動きにも混ぜない
  const plans = useEvents()
  const now = useNow()
  const today = logicalDate(now)
  const undo = useUndo()
  const picking = useDayPick(engine, undo.show)
  const input = { now, tasks: tasksOf(engine), taskOrder: taskOrderOf(engine) }
  const { view } = place
  // 朝4時に日が変わったら、選んでいる今日も移す。覚えている方も直しておく(次の朝も続けて移れるように)
  const at = rollOver(place.at ?? openAt(today), today)
  useEffect(() => {
    if (place.at && place.at.today !== today) onPlace({ ...place, at: rollOver(place.at, today) })
  }, [place, onPlace, today])
  // 読む範囲の外の月を開いたら、その月の予定を読む
  const month = view === 'calendar' ? at.month : null
  useEffect(() => events.view(month), [month])
  const setAt = (next: CalendarAt) => onPlace({ view, at: next })
  // 日を決めてから約0.9秒は、決める前の並びのまま(held)
  const calendarOf = (held: Held) => ({ dayOf: dayMaker(input, held, picking.picked), monthOf: monthMaker(input, today, held, plans.book) })
  /** 並び直しの前と後で比べる、行(とマスの印)の居場所 */
  const spotsOf = (held: Held) => {
    if (view === 'week') return weekSpots(withPicked(input, held))
    const c = calendarOf(held)
    return calendarSpots(c.dayOf(at.day), c.monthOf(at.month))
  }
  const weekView = view === 'week' ? withPicked(input, picking.held, picking.picked) : null
  // まとめて日を変えるために選んでいるもの(week だけ。カレンダーからは選ばない)。たたんだ no day の中は見えていない
  const { folded, report } = useFoldedNames()
  const seen = weekView ? [...weekView.days.flatMap((d) => d.groups.flatMap((g) => g.rows)), ...(folded.has(NO_DAY) ? [] : weekView.noDay)] : []
  const selecting = useSelect(visibleOf(seen, input.tasks))
  // 長押しの並べ替えはしない(範囲を渡さない)。左スライドだけを受ける
  const slideOf = taskReorderOf(engine, useReorder())
  useEffect(() => watchSlide(), [])
  useEffect(() => () => events.view(null), [])
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  useOpenOnSeq(addSeq, () => setAdding(true))
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))

  /** 日を決めたあとの並び直し: 外れる行は0.2秒で薄くなり、新しく出る行は少し上から落ちて止まる。画面は動かさない */
  const spotsRef = useRef({ now: picking.held, spotsOf })
  useLayoutEffect(() => {
    spotsRef.current = { now: picking.held, spotsOf }
  })
  const settleRows = (next: Held) => {
    const { gone, added } = movedSpots(spotsRef.current.spotsOf(spotsRef.current.now), spotsRef.current.spotsOf(next))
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
        const files = switchClosed(engine, id, status)
        run(files)
        undo.show(STATUS_TEXT[status], () => run(files.then((f) => restoreTask(engine, f))))
      }
      return
    }
    setTimeout(
      () => {
        for (const t of tasksOf(engine)) if (t.id === id || t.parent === id) fadeOut(`.wk-body [data-key^="${placeKey(t.id, '')}"]`)
        run(closeTask(engine, id, status))
        undo.show(STATUS_TEXT[status], () => run(reopenTask(engine, id)))
      },
      motionOK() ? SHEET_CLOSE_MS : 0,
    )
  }

  const addRef = useRef<HTMLButtonElement>(null)

  // ---- 右上の印: 見出しの下だけが全幅ですべる(スマホは横、パソコンは縦)。向きは week → calendar が先のタブへ行くときと同じ ----
  const boxRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<Ghost | null>(null)
  const shownView = useRef(view)
  const switchTo = (to: WeekPlace['view']) => {
    if (to === view) return
    // 途中の動きは終わらせてから、今の中身の写しを取る
    finishSlide()
    finishCalendarMotion()
    ghostRef.current = motionOK() && boxRef.current && bodyRef.current ? captureBody(boxRef.current, bodyRef.current, 'week') : null
    onPlace(switchView(place, to, today))
  }
  useLayoutEffect(() => {
    if (shownView.current === view) return
    shownView.current = view
    const ghost = ghostRef.current
    ghostRef.current = null
    scrollTo({ top: 0 })
    if (motionOK() && boxRef.current && bodyRef.current) slideBody(boxRef.current, bodyRef.current, ghost, view === 'calendar' ? 1 : -1, matches(SIDE))
  }, [view])

  /** week とカレンダーの行。カレンダーでは右へ引いても何も起きない */
  const rowOf = (r: TaskRow, onSelect?: () => void) => (
    <Row
      key={r.key}
      row={r}
      reorder={slideOf(undefined, r.key, { slide: r.pickable, onSelect })}
      select={selecting.row(r)}
      onPickDay={(kind) => picking.start(r.id, kind)}
      onOpen={() => setDetailId(r.id)}
    />
  )

  return (
    <div className={`week${selecting.active ? ' selecting' : ''}`}>
      <main className="screen-main">
        <header className="small-header">
          <RollText className={`small-title ${view}`} text={view} order={view === 'calendar' ? '1' : '0'} by="word" />
          {/* カレンダーでは、見ている月の分 */}
          <EventsMissing show={plans.missing(view === 'calendar' ? at.month : undefined)} />
          <ViewSwitch view={view} onSwitch={switchTo} off={selecting.active} />
        </header>
        <div className="wk-box" ref={boxRef}>
          <div className="wk-body" ref={bodyRef}>
            {introSeq > 0 &&
              (weekView ? (
                <WeekList
                  view={weekView}
                  book={plans.book}
                  rowOf={(r) => rowOf(r, () => selecting.start(r.id))}
                  introSeq={introSeq}
                  addRef={addRef}
                  headOf={selecting.head}
                  onFold={report}
                  off={selecting.active}
                  // 予定を出さない端末と、読めていないときは、空いている週と間違えるので時間割ごと出さない
                  table={plans.on && !plans.missing() ? { now, tasks: input.tasks } : undefined}
                />
              ) : (
                <CalendarView at={at} today={today} onAt={setAt} {...calendarOf(picking.held)} book={plans.book} rowOf={(r) => rowOf(r)} onOpen={setDetailId} />
              ))}
          </div>
        </div>
      </main>
      <button ref={addRef} className="add-button" inert={selecting.active} aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <SelectBar active={selecting.active} count={selecting.ids.length} onPick={(kind) => picking.startMany(selecting.ids, kind)} onClose={selecting.end} />
      <UndoBar item={undo.item} onDone={undo.clear} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo(view, at.day, today)} eventDate={view === 'calendar' ? at.day : undefined} />
      <DaySheet pick={picking.pick} today={today} onClose={picking.close} onDecide={(p) => picking.decide(p, settleRows)} onSelect={weekView ? (id) => picking.leave(() => selecting.start(id)) : undefined} onDecideMany={(p) => picking.decideMany(p, selecting.end, settleRows)} />
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onDetailStatus} onDelete={(id) => removeTask(engine, id, undo.show)} show={undo.show} />
    </div>
  )
}
