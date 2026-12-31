// 今日の画面(Figma「今日画面 決定版」、動きは仕様書「今日画面の動きと色」)。
// focus 欄を押すと focus 編集シート。設定のシートはまだ無い。タブ・方眼・方眼が光る所は外枠の App が持つ。
// 趣味の行を押すと時間のシート。繰り返しの詳細へは、時間のシートの edit hobby から行く。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AddSheet } from '../add/AddSheet'
import { useOpenOnSeq } from '../add/useOpenOnSeq'
import { defaultDo } from '../add/form'
import { DetailSheet } from '../detail/DetailSheet'
import { removeTask } from '../detail/removeTask'
import { runRepeatAction } from '../detail/repeatAction'
import { RepeatSheet } from '../detail/RepeatSheet'
import { useEvents } from '../app/events'
import { columnRest, nextTimed } from '../events/build'
import { loginAndSync, useEngine } from '../app/sync'
import { dayTone, logicalDate, weekDates, weekdayOf } from '../model/dates'
import { SECTIONS, type DateStr, type Focus, type Section as RepeatSection } from '../model/types'
import {
  addHobbyTime,
  checkRepeat,
  closeTask,
  focusOf,
  repeatOrderOf,
  saveKidOrder,
  saveRepeatOrder,
  taskOrderOf,
  removeHobbyTime,
  reopenTask,
  restoreTask,
  repeatDonesOf,
  repeatPartialsOf,
  repeatsOf,
  setProgressed,
  switchClosed,
  tasksOf,
  toggleKid,
  uncheckRepeat,
} from '../sync/ops'
import { COUNT_MS, SHEET_CLOSE_MS } from '../ui/durations'
import { CountUp } from '../hobby/CountUp'
import { HobbySheet } from '../hobby/HobbySheet'
import { FocusSheet } from '../focus/FocusSheet'
import { InlineMarkdown } from '../memo/Markdown'
import { addedText, reachedGoal } from '../hobby/time'
import { Icon } from '../ui/Icon'
import { expectDrop, fadeOutGhost } from '../ui/motion'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { Family } from '../list/Family'
import { MovingItems, ReorderGrip, Row, Section } from '../list/Rows'
import { DaySheet } from '../pick/DaySheet'
import { visibleOf } from '../pick/select'
import { SelectBar } from '../pick/SelectParts'
import { useDayPick, type Held } from '../pick/useDayPick'
import { useSelect } from '../pick/useSelect'
import { useReorder, taskReorderOf, type ReorderBind } from '../list/reorder'
import { taskIdOfKey } from '../list/rowKey'
import { pressable } from '../list/pressable'
import { watchSlide } from '../list/slide'
import { pageTop, useColumns } from '../list/useColumns'
import { useFold } from '../list/useFold'
import { useHold } from '../list/useHold'
import { useNow } from '../list/useNow'
import { HeadPlans, HeadRows, MiniPlan, type HeadPlansProps } from './HeadPlans'
import { useHeadForm, useHeadOpen } from './useHeadPlans'
import { useHeadMotion } from './useHeadMotion'
import { RollText } from './RollText'
import { toneClass } from './tone'
import { coverIntroActive } from '../app/opening'
import { DAY_SWITCH_MS, glow, motionOK, MOVE_EASE, PEN_MS, SINK_AFTER_PEN_MS } from './motion'
import { familiesOf, focusLines, focusSummary, glowOf, groupsOf, movedRows, placesOf, restsOn, selectedDay, splitKidRowId, hours, withLinger, withPicked, type HobbyRow, type Linger, type Place, type TaskRow, type TodayView } from './sections'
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
/** 開いたときの並ぶ動きを出し終えた読み込みの回 */
let playedIntro = 0

type Toggle = (row: TaskRow, el: HTMLElement) => void

/** 一覧のどこにその行があるか(写しがあれば、上の見出しの行) */
function findRow(v: TodayView, key: string): Place | null {
  for (const [section, rows] of groupsOf(v)) {
    const row = rows.find((r) => r.key === key)
    if (row) return { section, rows, row }
  }
  return null
}

const STATUS_TEXT = { done: '完了にしました', dropped: '取りやめにしました' } as const

type Props = {
  /** 選んだ曜日。タブを切り替えても覚えておくので外枠(App)が持つ。開き直したら null(今日) */
  picked: DateStr | null
  onPick: (d: DateStr) => void
  /** すべて画面へ移る(essential の「あとN件」) */
  onAll: () => void
  /** すべて画面の repeats へ移る(「休止中 N件」) */
  onPaused: () => void
  /** 増えたら追加シートを開く(Control+N・アイコンの add) */
  addSeq?: number
}

export default function TodayScreen({ picked, onPick, onAll, onPaused, addSeq = 0 }: Props) {
  const { engine, needLogin, introSeq } = useEngine()
  const now = useNow()
  const today = logicalDate(now)
  const selected = selectedDay(today, picked)
  // やめたにした行は一覧から消えるので、ペンの線と輪を見せる間だけ完了の形で残す(ファイルはすぐ書く)
  const [lingering, setLingering] = useState<{ date: DateStr; item: Linger }[]>([])
  const undo = useUndo()
  const picking = useDayPick(engine, undo.show)
  const build = (held: Held) =>
    withLinger(
      withPicked(
        {
          now,
          tasks: tasksOf(engine),
          repeats: repeatsOf(engine),
          repeatDones: repeatDonesOf(engine),
          repeatPartials: repeatPartialsOf(engine),
          focus: focusOf(engine),
          repeatOrder: repeatOrderOf(engine),
          taskOrder: taskOrderOf(engine),
        },
        selected,
        held,
      ),
      lingering.filter((l) => l.date === selected).map((l) => l.item),
    )
  const view = build(picking.held)
  // まとめて日を変えるために選んでいるもの。親の ▾ でたたんだ子は、見えていなくても選べる(親を選ぶと一緒に選ばれ、たたんでも外れない)
  const selecting = useSelect(visibleOf(view.tasks.flatMap((s) => s.rows), tasksOf(engine)))
  // 大きな日付の右の予定。タスクの並び・件数・光り方には混ぜない
  const plans = useEvents()
  const plansMissing = plans.missing()
  const planEvents = plansMissing ? [] : plans.book.todayEvents(selected, today, now)
  const { form, ends } = useHeadForm()
  const head = useHeadOpen(selected, form, planEvents)
  const { hold, release, order } = useHold()
  const reorder = useReorder()
  useEffect(() => watchSlide(), [])
  /** 繰り返しの見出し(everyday・weekly・hobbies・other)だけ、長押しで並べ替えられる。並びは repeat-order.yaml に書く */
  const reorderOf = (section: RepeatSection, group: string, key: string) =>
    reorder(group, key, (keys) => {
      saveRepeatOrder(
        engine,
        section,
        keys.map((k) => k.slice('repeat:'.length)),
      )
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    })
  /** 繰り返しの子は、同じ親の中だけ。並びは repeats/ のファイルの kids に書く */
  const reorderKid = (row: TaskRow) =>
    row.range
      ? reorder(row.range, row.key, (keys) => {
          const ids = keys.map((k) => splitKidRowId(k.slice('repeatKid:'.length)))
          saveKidOrder(engine, ids[0].repeatId, ids.map((x) => x.kidId))
            .then((wrote) => (wrote ? engine.push() : undefined))
            .catch((e) => console.error(e))
        })
      : undefined
  /** タスクは締切とやる日が同じ行(range)の中だけ、長押しで並べ替えられる。並びは task-order.yaml に書く(全部の画面に効く) */
  const taskReorder = taskReorderOf(engine, reorder)
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  useOpenOnSeq(addSeq, () => setAdding(true))
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const [repeatId, setRepeatId] = useState<string | null>(null)
  const closeRepeat = useCallback(() => setRepeatId(null), [])
  const [focusOpen, setFocusOpen] = useState(false)
  const closeFocus = useCallback(() => setFocusOpen(false), [])
  // 趣味の時間のシート。行が一覧から消えたら(休止など)閉じる
  const [hobbyKey, setHobbyKey] = useState<string | null>(null)
  const closeHobby = useCallback(() => setHobbyKey(null), [])
  const unlinger = (id: string) => setLingering((list) => list.filter((l) => l.item.row.kind !== 'task' || l.item.row.id !== id))
  /** その行(写しも)の見出しの並びを止めるのをやめる */
  const releaseAll = (v: TodayView, row: TaskRow) => placesOf(v, row).forEach((p) => release(`${v.date}:${p.section}`))

  /**
   * 完了にした・進めたときの光り方を決め、見出しの並びを止める。輪は押した行(el)から。
   * 同じタスクの写しがあれば、両方の見出しの並びを止め(完了の形になってから、それぞれ一番下へ)、
   * どちらかの見出しが全部終わったら見出しの波。その日の最後の1件はタスクとして数える(写しを二重に数えない)
   */
  const celebrate = (v: TodayView, row: TaskRow, el: HTMLElement, how: 'done' | 'progress' = 'done') => {
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    glow(glowOf(v, row, how), x, y)
    for (const p of placesOf(v, row)) hold(`${v.date}:${p.section}`, p.rows.map((o) => o.key))
  }

  // 詳細シートの done / dropped は、シートが下りてから一覧の行で動かす。そのとき一覧は直したあとの形
  const viewRef = useRef(view)
  const buildRef = useRef(build)
  useLayoutEffect(() => {
    viewRef.current = view
    buildRef.current = build
  })
  /** 日を決めたあとの並び直し: 外れる行は0.2秒で薄くなり、別の見出しへ移る行は落ちてきて止まる */
  const settleRows = (next: Held) => {
    const { gone, added } = movedRows(viewRef.current, buildRef.current(next))
    for (const g of gone) {
      const el = document.querySelector<HTMLElement>(`[data-section="${g.section}"] [data-key="${g.key}"]`)
      if (el) fadeOutGhost(el)
    }
    // 2か所に出るタスクは、上の1つだけを落とす
    const first = added.filter((a, i) => added.findIndex((b) => taskIdOfKey(b.key) === taskIdOfKey(a.key)) === i)
    if (first.length) expectDrop(first.map((a) => a.key))
  }
  const onDetailStatus = (id: string, status: 'done' | 'dropped') => {
    const before = tasksOf(engine).find((t) => t.id === id)?.status
    if (!before) return
    const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
    // 閉じたものをもう一度押したら戻す。閉じたものを別の状態にするときは書き換えるだけ
    if (before !== 'todo') {
      if (before === status) {
        const f = findRow(viewRef.current, `task:${id}`)
        if (f) releaseAll(viewRef.current, f.row)
        run(reopenTask(engine, id))
      } else {
        const files = switchClosed(engine, id, status)
        run(files)
        undo.show(STATUS_TEXT[status], () => run(files.then((f) => restoreTask(engine, f))))
      }
      return
    }
    setTimeout(() => {
      const v = viewRef.current
      const key = `task:${id}`
      const found = findRow(v, key)
      const el = document.querySelector<HTMLElement>(`[data-key="${key}"] .check`)
      const animate = !!found && !!el && found.row.checkable && !found.row.done && motionOK()
      if (animate) celebrate(v, found.row, el)
      if (status === 'dropped' && animate) {
        // 写しがあれば、両方の行を完了の形で少し残す
        const items = placesOf(v, found.row).map((p): Linger => ({ section: p.section as Linger['section'], row: p.row, index: p.rows.findIndex((r) => r.key === p.row.key) }))
        const keys = new Set(items.map((i) => i.row.key))
        setLingering((list) => [...list.filter((l) => !keys.has(l.item.row.key)), ...items.map((item) => ({ date: v.date, item }))])
        window.setTimeout(() => unlinger(id), PEN_MS + SINK_AFTER_PEN_MS)
      }
      run(closeTask(engine, id, status))
      undo.show(STATUS_TEXT[status], () => {
        if (found) releaseAll(v, found.row)
        unlinger(id)
        run(reopenTask(engine, id))
      })
    }, motionOK() ? SHEET_CLOSE_MS : 0)
  }

  // ---- 趣味の時間を足す: シートが先に閉じ、一覧の行で数字が数え上がり棒が伸びる ----
  // 足すのは見ている日(過ぎた日は付け忘れの分)。先の日を見ているときは今日
  const hobbyDate = selected <= today ? selected : today
  const hobbyRow = view.hobbies.find((h) => h.key === hobbyKey) ?? null
  const onHobbyAdd = (row: HobbyRow, min: number) => {
    const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
    setHobbyKey(null)
    const id = row.key.slice('repeat:'.length)
    setTimeout(
      () => {
        const added = addHobbyTime(engine, { id, title: row.title }, hobbyDate, min)
        run(added)
        // 今週の目標に届いたときだけ、数え上がったあとに棒の先から輪が広がる(完了と同じ扱い)
        if (reachedGoal(row.weekMin, row.weekMin + min, row.targetMin)) {
          window.setTimeout(() => {
            const fill = document.querySelector<HTMLElement>(`[data-key="${row.key}"] .hobby-fill`)
            if (!fill || !motionOK()) return
            const r = fill.getBoundingClientRect()
            glow('check', r.right, r.top + r.height / 2)
          }, COUNT_MS)
        }
        undo.show(addedText(min), () => run(added.then((entry) => removeHobbyTime(engine, id, hobbyDate, entry))))
      },
      motionOK() ? SHEET_CLOSE_MS : 0,
    )
  }
  const onHobbyEdit = (id: string) => {
    setHobbyKey(null)
    setRepeatId(id)
  }

  const toggle: Toggle = (row, el) => {
    if (!row.checkable) return
    // 進める行の四角は「今日の分は進めた」。本体は完了にせず、もう一度押すと進める前に戻る
    if (row.kind === 'task' && row.progress && !row.done) {
      const on = row.progress === 'todo'
      if (on) celebrate(view, row, el, 'progress')
      else releaseAll(view, row)
      setProgressed(engine, row.id, view.date, on)
        .then(() => engine.push())
        .catch((e) => console.error(e))
      return
    }
    const willDone = !row.done
    if (willDone) {
      celebrate(view, row, el)
    } else {
      releaseAll(view, row)
    }
    const op =
      row.kind === 'task'
        ? willDone
          ? closeTask(engine, row.id, 'done')
          : reopenTask(engine, row.id)
        : row.kind === 'repeatKid'
          ? toggleKid(engine, splitKidRowId(row.id).repeatId, splitKidRowId(row.id).kidId, view.date)
          : willDone
            ? checkRepeat(engine, row, view.date)
            : uncheckRepeat(engine, row.id, view.date)
    op.then(() => engine.push()).catch((e) => console.error(e))
  }

  const rowsOf = (section: string, rows: TaskRow[]) => order(`${view.date}:${section}`, rows, (r) => r.key)

  /** essential の一番下: essential の見出しに出ていない、未完了の essential の数。押すとすべて画面へ */
  const more = view.moreEssential > 0 && (
    <button className="more-essential" onClick={onAll} inert={selecting.active}>
      あと{view.moreEssential}件
    </button>
  )
  const sectionOfRows = (name: string, rows: TaskRow[], everyday = false) => (
    <Section key={name} title={name} rowsKey={view.date} foot={name === 'essential' && more} select={name === 'carried over' ? undefined : selecting.head(rows)}>
      {familiesOf(rowsOf(name, rows)).map(({ row, kids }) => (
        <Family
          key={row.key}
          row={row}
          kids={kids}
          className="items"
          box={{ 'data-key': `kids:${row.key}`, 'data-child': '' }}
          rowOf={(r, fold) => (
            <Row
              key={r.key}
              row={r}
              fold={fold}
              everyday={everyday}
              // 未完了どうし・完了どうしの中だけで動かす
              reorder={
                r.kind === 'repeatKid'
                  ? reorderKid(r)
                  : r.kind === 'repeat'
                  ? isSection(name)
                    ? reorderOf(name, r.done ? 'done' : 'todo', r.key)
                    : undefined
                  : taskReorder(r.range, r.key, { slide: r.pickable, onSelect: () => selecting.start(r.id) })
              }
              onPickDay={(kind) => picking.start(r.id, kind)}
              select={selecting.row(r)}
              onToggle={(el) => toggle(r, el)}
              onOpen={() => (r.kind === 'task' ? setDetailId(r.id) : setRepeatId(r.kind === 'repeat' ? r.id : splitKidRowId(r.id).repeatId))}
            />
          )}
        />
      ))}
    </Section>
  )

  const left = (
    <>
      {view.focus && <FocusSection focus={view.focus} onOpen={() => setFocusOpen(true)} off={selecting.active} />}
      {view.empty && (
        <div className="section" data-section="empty">
          <p className="empty">{view.isToday ? '今日のタスクはありません' : 'この日のタスクはありません'}</p>
        </div>
      )}
      {/* essential に出すものが無くても、「あとN件」があれば見出しとこの行だけを出す */}
      {more && !view.tasks.some((s) => s.name === 'essential') && sectionOfRows('essential', [])}
      {view.tasks.map((s) => sectionOfRows(s.name, s.rows))}
    </>
  )
  const right = (
    <>
      {view.everyday.length > 0 && sectionOfRows('everyday', view.everyday, true)}
      {view.weekly.length > 0 && sectionOfRows('weekly', view.weekly)}
      {view.hobbies.length > 0 && <Hobbies
          rows={view.hobbies}
          mode={view.hobbyMode}
          date={view.date}
          onOpen={setHobbyKey}
          off={selecting.active}
          reorderOf={(h) => reorderOf('hobbies', h.tier ?? 'main', h.key)}
        />}
      {view.other.length > 0 && sectionOfRows('other', view.other)}
      {view.pausedCount > 0 && (
        <button className="paused-count" onClick={onPaused} inert={selecting.active}>
          休止中 {view.pausedCount}件
        </button>
      )}
    </>
  )

  // ---- スクロール: 上の日付と帯が縮み、下まで行くと細い帯に日付が残る ----
  const dateRef = useRef<HTMLDivElement>(null)
  const weekRef = useRef<HTMLDivElement>(null)
  const miniRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let ticking = false
    const apply = () => {
      ticking = false
      const y = Math.max(0, scrollY)
      const p = Math.min(1, y / 190)
      const date = dateRef.current
      const week = weekRef.current
      const mini = miniRef.current
      if (!date || !week || !mini) return
      if (!motionOK()) {
        date.style.transform = week.style.transform = ''
        date.style.opacity = week.style.opacity = ''
        mini.style.opacity = y > 190 ? '1' : '0'
        return
      }
      date.style.transform = `translateY(${p * 44}px) scale(${1 - 0.38 * p})`
      date.style.opacity = String(1 - 0.75 * p)
      week.style.transform = `translateY(${p * 30}px)`
      week.style.opacity = String(1 - p)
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
    // タブを切り替えて戻ってきたときは並べ直さない(読み込みのあとの1回だけ)
    if (!introSeq || introSeq <= playedIntro || !motionOK() || !rootRef.current) return
    playedIntro = introSeq
    // 表紙をめくって出したときは並ぶ動きを出さない(今日画面は表紙の下に最初から並べておく)
    if (coverIntroActive()) return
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

  // ---- パソコン: 短い列を画面に止め、長い列と同時に終わるようにする(一覧は写しを読み終えてから出る) ----
  const { leftRef, rightRef, placeNow } = useColumns(introSeq)
  // 予定を開くと一覧の始まる高さが変わるので、止める位置を決め直し、下にあるものを前の位置から動かす
  const pressPlans = useHeadMotion(rootRef, { open: head.open, closing: head.closing, count: planEvents.length, placeNow, onClosed: head.closed })

  // ---- 日付を切り替えたとき: 位置が変わった見出しは、行と一緒に前の位置からすべらせる ----
  useSectionSlide(rootRef, view.date)

  return (
    <div className={`today${selecting.active ? ' selecting' : ''}`} ref={rootRef}>
      <div className="mini" ref={miniRef} aria-hidden>
        <div>
          {/* 細い帯の日付も、選んだ日に合わせる(入れ替えの動きは付けない) */}
          <b>
            {selected.slice(5, 7)}.{selected.slice(8)}
          </b>
          <span>{weekdayOf(selected)}</span>
          <MiniPlan event={nextTimed(planEvents)} />
        </div>
      </div>
      <main className="screen-main">
        {needLogin && (
          // 仮: ログイン画面は別に作る
          <button className="temp-login" onClick={loginAndSync}>
            ログイン(仮)
          </button>
        )}
        <Header today={today} selected={selected} onPick={onPick} dateRef={dateRef} weekRef={weekRef} off={selecting.active} plans={{ events: planEvents, form, ends, open: head.open, closing: head.closing, onToggle: () => head.toggle(pressPlans()), missing: plansMissing }} />
        {form === 'two' && (head.open || head.closing) && <HeadRows events={planEvents} off={selecting.active} closing={head.closing} />}
        {introSeq > 0 && (
          <div className="today-list cols">
            <div className="col col-left" ref={leftRef}>
              {left}
            </div>
            <div className="col col-right" ref={rightRef}>
              {right}
            </div>
          </div>
        )}
      </main>
      <button className="add-button" inert={selecting.active} aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <SelectBar active={selecting.active} count={selecting.ids.length} onPick={(kind) => picking.startMany(selecting.ids, kind)} onClose={selecting.end} />
      <UndoBar item={undo.item} onDone={undo.clear} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo('today', selected)} />
      <FocusSheet open={focusOpen} engine={engine} onClose={closeFocus} />
      <HobbySheet row={hobbyRow} engine={engine} date={hobbyDate} today={today} onClose={closeHobby} onAdd={onHobbyAdd} onEdit={onHobbyEdit} />
      <RepeatSheet repeatId={repeatId} engine={engine} onClose={closeRepeat} onAction={(id, a) => runRepeatAction(engine, id, a, { show: undo.show, hides: (r) => restsOn(r, viewRef.current.date, repeatDonesOf(engine), repeatPartialsOf(engine)) })} show={undo.show} />
      <DaySheet pick={picking.pick} today={today} onClose={picking.close} onDecide={(p) => picking.decide(p, settleRows)} onSelect={(id) => picking.leave(() => selecting.start(id))} onDecideMany={(p) => picking.decideMany(p, selecting.end, settleRows)} />
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onDetailStatus} onDelete={(id) => removeTask(engine, id, undo.show)} show={undo.show} />
    </div>
  )
}

/**
 * 見出しの本来の位置(すべっている途中の動きを含まない)。2列では列の中、1列では中身の中で測る。
 * 予定を開く動きの間は列が offsetTop の基準になるので、基準を決めて測る
 */
const topIn = (el: HTMLElement) => {
  const col = el.closest<HTMLElement>('.col')!
  const base = getComputedStyle(col).position === 'static' ? col.closest<HTMLElement>('.screen-main') : col
  return pageTop(el) - pageTop(base)
}

/**
 * 日付を切り替えて見出しの位置が変わったら、見出しと中の行をひとかたまりで前の位置からすべらせる。
 * 新しく出た見出しは動かさずそのまま出す。日付が同じまま並びが変わったとき(行を足した・完了にした)は、行の側(MovingItems)で動かす
 */
function useSectionSlide(rootRef: React.RefObject<HTMLDivElement | null>, date: DateStr) {
  const tops = useRef(new Map<string, number>())
  const shownDate = useRef(date)
  const slides = useRef(new WeakMap<HTMLElement, Animation>())
  useLayoutEffect(() => {
    const list = rootRef.current?.querySelector('.today-list')
    if (!list) return
    const switched = shownDate.current !== date
    shownDate.current = date
    const next = new Map<string, number>()
    for (const el of list.querySelectorAll<HTMLElement>('.section[data-section]')) {
      const top = topIn(el)
      const name = el.dataset.section!
      next.set(name, top)
      const before = tops.current.get(name)
      if (!switched || before === undefined || before === top || !motionOK()) continue
      slides.current.get(el)?.cancel()
      slides.current.set(
        el,
        // 帯の黒い印・大きな日付と同じ時間と速さの変化で、同時に始めて同時に終える
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], { duration: DAY_SWITCH_MS, easing: MOVE_EASE }),
      )
    }
    tops.current = next
  })
}

/** その日の最後の1件かを見るための、完了にできる行すべて(趣味は除く) */
type HeaderProps = {
  today: DateStr
  selected: DateStr
  onPick: (d: DateStr) => void
  dateRef: React.RefObject<HTMLDivElement | null>
  weekRef: React.RefObject<HTMLDivElement | null>
  /** まとめて選んでいる間は、日を選べない */
  off: boolean
  plans: Omit<HeadPlansProps, 'off'>
}

function Header({ today, selected, onPick, dateRef, weekRef, off, plans }: HeaderProps) {
  // 祝日は曜日の色だけ。名前は今日画面には出さない(予定は日付の右に出す)
  const { isHoliday } = useEvents().book
  const [, m, d] = selected.split('-')
  const selRef = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)

  // 黒い印を選んだ日へすべらせる(約0.36秒)
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const box = selRef.current
      const day = weekRef.current?.querySelector<HTMLElement>('.day.selected')
      if (!box || !day) return
      box.style.transition = animate && motionOK() ? `transform ${DAY_SWITCH_MS}ms ${MOVE_EASE}` : 'none'
      box.style.width = `${day.offsetWidth}px`
      box.style.transform = `translateX(${day.offsetLeft}px)`
    }
    place(placed.current)
    placed.current = true
    const onResize = () => place(false)
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [selected, weekRef])

  // 列を開いたとき、4段より下へ増えた段の数(その分だけ下げる)
  const below = plans.form === 'column' && plans.open ? columnRest(plans.events) : 0

  return (
    <header className="today-header" style={below ? ({ '--plans-below': below } as React.CSSProperties) : undefined}>
      {/* 曜日を選ぶと、大きな日付と曜日も選んだ日に変わる。変わった字だけが上下で入れ替わり、帯の印と同時に動く */}
      <div className="date-row" ref={dateRef}>
        <RollText className="big-date" text={`${m}.${d}`} order={selected} />
        {/* 予定は曜日を基準に、並びから外して置く(何件でも、日付・曜日・帯・一覧の位置は変わらない) */}
        <div className="weekday-slot">
          <RollText className="weekday-name" text={WEEKDAY_FULL[weekdayOf(selected)]} order={selected} by="word" tone={toneClass(selected, isHoliday(selected))} />
          <div className="plans-slot">
            <HeadPlans {...plans} off={off} />
          </div>
        </div>
      </div>
      <div className="week-strip" ref={weekRef} inert={off}>
        <span className="wsel" ref={selRef} aria-hidden />
        {weekDates(today).map((date) => {
          const wd = weekdayOf(date)
          const isSel = date === selected
          const tone = dayTone(date, isHoliday(date))
          return (
            <button
              key={date}
              className={`day${isSel ? ' selected' : ''}${tone ? ` ${tone}` : ''}`}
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

/** focus 欄。見出しの ▾ でたたみ、中身(0件の「focusを書く」も)を押すと編集シート。押せる印は付けない。off: まとめて選んでいる間は、たたむだけ */
function FocusSection({ focus, onOpen, off }: { focus: Focus; onOpen: () => void; off: boolean }) {
  const lines = focusLines(focus)
  const { closed, toggle, bodyRef } = useFold(FOCUS_CLOSED_KEY)

  return (
    <section className={`section focus${closed ? ' closed' : ''}`} data-section="focus">
      <button className="heading-row" aria-expanded={!closed} onClick={toggle}>
        <h2 className="heading">focus</h2>
        <Icon name="chevron-down" color="faint" className="chevron" />
      </button>
      <div className="focus-body" ref={bodyRef} inert={off} {...pressable(onOpen)}>
        {closed ? (
          <p className="focus-summary">{lines.length ? focusSummary(focus) : 'focusを書く'}</p>
        ) : (
          <div className="focus-items">
            {lines.length === 0 && <p className="focus-empty">focusを書く</p>}
            {lines.map((l, i) =>
              l.heading ? (
                <p key={i} className={`focus-sub${i === 0 ? ' first' : ''}`}>
                  <InlineMarkdown text={l.text} />
                </p>
              ) : (
                <p key={i} className="focus-item">
                  <InlineMarkdown text={l.text} />
                </p>
              ),
            )}
          </div>
        )}
      </div>
    </section>
  )
}

/** 一覧の行の数字の形 */
const weekText = (v: number) => hours(v)
const dayText = (v: number) => (v > 0 ? `+${hours(v)}h` : '—')

/** 趣味の行。押すと時間のシート(onOpen には行の key) */
function Hobbies({
  rows,
  mode,
  date,
  onOpen,
  off,
  reorderOf,
}: {
  rows: HobbyRow[]
  mode: 'week' | 'day'
  date: string
  onOpen: (key: string) => void
  off: boolean
  /** 同じ区分(main・sub・training)の中だけで動かす */
  reorderOf: (h: HobbyRow) => ReorderBind
}) {
  // 追加した趣味は少し上から落ちてきて止まり、消した趣味の下の行は詰まる
  return (
    <section className="section" data-section="hobbies">
      <h2 className="heading">hobbies</h2>
      <MovingItems className="hobby-items">
        <div className="hobby-cols">
          <p>hobby · category</p>
          <p>{mode === 'day' ? 'added that day' : 'this week / target'}</p>
        </div>
        {rows.map((h) => {
          const r = reorderOf(h)
          return (
          <div
            key={h.key}
            className="hobby press reorderable"
            data-key={h.key}
            inert={off}
            {...pressable(() => onOpen(h.key))}
            {...r.row}
          >
            {r.grip && <ReorderGrip {...r.grip} />}
            <div className="hobby-top">
              <p className="hobby-title">{h.title}</p>
              <p className="hobby-tier">{h.tier}</p>
              {mode === 'day' ? (
                // 日を変えたときは数え上げない(作り直す)
                <CountUp key={date} className="hobby-now" value={h.dayMin ?? 0} format={dayText} />
              ) : (
                <>
                  <CountUp className="hobby-now" value={h.weekMin} format={weekText} />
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
          )
        })}
      </MovingItems>
    </section>
  )
}

const isSection = (name: string): name is RepeatSection => (SECTIONS as readonly string[]).includes(name)
