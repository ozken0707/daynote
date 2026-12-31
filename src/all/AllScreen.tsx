// すべての画面(Figma「すべて画面 決定版」、決まりは仕様書「すべて画面」)。
// 時期(essential / soon / someday)で分け、その中をエリアごとにまとめる。一番下に repeats。
// 行・見出し・たたむ部品・2列の決まりは今日画面と同じものを使う。
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddSheet } from '../add/AddSheet'
import { useOpenOnSeq } from '../add/useOpenOnSeq'
import { defaultDo } from '../add/form'
import { useEngine } from '../app/sync'
import { DetailSheet } from '../detail/DetailSheet'
import { removeTask } from '../detail/removeTask'
import { runRepeatAction } from '../detail/repeatAction'
import { RepeatSheet } from '../detail/RepeatSheet'
import { Family } from '../list/Family'
import { FoldBody } from '../list/FoldBody'
import { MovingItems, ReorderGrip, Row, type RowFold } from '../list/Rows'
import { taskReorderOf, useReorder, type ReorderBind } from '../list/reorder'
import { pressable } from '../list/pressable'
import { watchSlide } from '../list/slide'
import { useColumns } from '../list/useColumns'
import { useFold, useFoldedNames, useReportFold } from '../list/useFold'
import { useHold } from '../list/useHold'
import { useNow } from '../list/useNow'
import { logicalDate, monthOf } from '../model/dates'
import type { Priority, Section as RepeatSection } from '../model/types'
import { DaySheet } from '../pick/DaySheet'
import { visibleOf } from '../pick/select'
import { HeadDot, SelectBar } from '../pick/SelectParts'
import { useDayPick } from '../pick/useDayPick'
import { useSelect } from '../pick/useSelect'
import {
  closedTogether,
  closeTask,
  reopenTask,
  restoreTask,
  repeatOrderOf,
  repeatsOf,
  saveRepeatOrder,
  setProgressed,
  switchClosed,
  taskOrderOf,
  tasksOf,
  themesOf,
} from '../sync/ops'
import type { TaskRow } from '../today/sections'
import { glow, motionOK } from '../today/motion'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { shownOne } from '../ui/leaving'
import { fadeOutGhost } from '../ui/motion'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { DoneList } from './DoneList'
import { doneCount, firstMonth } from './done'
import { FilterSheet, type ListMode } from './FilterSheet'
import { FilterButton, FilterTags } from './FilterTags'
import { countTodo, isFiltered, matchedBy, NOTHING_LEFT, prefillOf, tagsOf, type Filter } from './filter'
import { filterAll, FOLD_DEFAULT_CLOSED, foldKey, glowOf, rowsOfGroup, withPicked, type AllGroup, type AllView, type RepeatGroup } from './build'
import './all.css'

const STATUS_TEXT = { done: '完了にしました', dropped: '取りやめにしました' } as const

/** 行のいる所。完了したとき、その並び(hold)を止めて、光り方を決める */
type Place = { group: AllGroup; hold: string; keys: string[] }

function findPlace(v: AllView, key: string): (Place & { row: TaskRow }) | null {
  for (const p of v.periods) {
    for (const g of p.groups) {
      const name = `${p.name}:${g.name}`
      for (const item of g.items) {
        if (item.row.key === key) return { group: g, hold: name, keys: g.items.map((i) => i.row.key), row: item.row }
        const kid = item.kids.find((k) => k.key === key)
        if (kid) return { group: g, hold: `${name}:${item.row.key}`, keys: item.kids.map((k) => k.key), row: kid }
      }
    }
  }
  return null
}

type Props = {
  /** 増えたら追加シートを開く(Control+N) */
  addSeq?: number
  /** 選んでいる絞り。タブを移っても残すので App が持つ */
  filter: Filter
  onFilter: (f: Filter) => void
}

export default function AllScreen({ addSeq = 0, filter, onFilter }: Props) {
  const { engine, introSeq } = useEngine()
  const now = useNow()
  const today = logicalDate(now)
  const undo = useUndo()
  const picking = useDayPick(engine, undo.show)
  const themes = themesOf(engine)
  const input = {
    now,
    tasks: tasksOf(engine),
    repeats: repeatsOf(engine),
    repeatOrder: repeatOrderOf(engine),
    taskOrder: taskOrderOf(engine),
    areaOrder: themes.order,
  }
  // 光り方と並びの止め方は、絞る前の一覧(view)で決める。画面に出すのは絞ったあと(shown)
  const view = withPicked(input, picking.held)
  const shown = filterAll(view, input, filter, picking.held)
  const tags = tagsOf(filter, themes, today)
  const [filtering, setFiltering] = useState(false)
  const openFilter = useCallback(() => setFiltering(true), [])
  const closeFilter = useCallback(() => setFiltering(false), [])
  const changeFilter = (f: Filter) => {
    onFilter(f)
    // 選ぶたびに一覧が変わるので、いつも一番上から見せる
    scrollTo({ top: 0 })
  }
  // 終えたタスクの一覧で開いている月。null はいつもの一覧。ここで持つので、ほかのタブへ移って戻るといつもの一覧に戻る
  const [doneMonth, setDoneMonth] = useState<string | null>(null)
  const done = doneMonth ? { month: doneMonth, tasks: engine.doneTasks(doneMonth) } : null
  const changeMode = (m: ListMode) => {
    if ((m === 'done') === !!done) return
    const thisMonth = monthOf(today)
    setDoneMonth(m === 'done' ? firstMonth(thisMonth, engine.doneTasks(thisMonth).tasks.length, engine.oldestDoneMonth()) : null)
    scrollTo({ top: 0 })
  }
  // まとめて日を変えるために選んでいるもの。たたんだ時期の中と、絞って出ていない行は、見えていない
  const { folded, report } = useFoldedNames()
  const seen = done ? [] : shown.periods.filter((p) => !folded.has(p.name)).flatMap((p) => p.groups.flatMap(rowsOfGroup))
  const selecting = useSelect(visibleOf(seen, input.tasks))
  const openDone = (id: string) => {
    // 目次に無いまま直すと、ドライブに同じタスクが2つできる。手元にはすぐ入るので、待たずに開いてよい
    engine.adoptDoneTask(id).catch((e) => console.error(e))
    setDetailId(id)
  }
  const reorder = useReorder()
  useEffect(() => watchSlide(), [])
  /** エリアの中のタスク・親の下の子は、締切とやる日が同じ行(range)の中だけ長押しで並べ替えられる(今日画面と同じ並び) */
  const taskReorder = taskReorderOf(engine, reorder)
  /** repeats は今日画面と同じ repeat-order.yaml の並び。hobbies は区分をまたがない */
  const repeatReorder = (section: RepeatSection, range: string, key: string) =>
    reorder(range, key, (keys) => {
      saveRepeatOrder(
        engine,
        section,
        keys.map((k) => k.slice('repeat:'.length)),
      )
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    })
  const { hold, release, order } = useHold()
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  useOpenOnSeq(addSeq, () => setAdding(true))
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const [repeatId, setRepeatId] = useState<string | null>(null)
  const closeRepeat = useCallback(() => setRepeatId(null), [])
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))

  /**
   * 完了にしたときの光り方(今日画面と同じ): 輪。そのエリアの行が全部終われば波、
   * 一覧のタスクが全部終われば青い波。親を終えると残りの子もいっしょに終わる
   */
  const celebrate = (v: AllView, row: TaskRow, place: Place, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    glow(glowOf(v, place.group, row.key), x, y)
    hold(place.hold, place.keys)
  }

  const toggle = (row: TaskRow, el: HTMLElement) => {
    const place = findPlace(view, row.key)
    if (!place) return
    // progress today と出ている行の四角は「今日の分は進めた」(今日画面と同じ)。本体は残るので、輪だけで波は出さない
    if (!row.done && row.progress) {
      const on = row.progress === 'todo'
      if (on) {
        const r = el.getBoundingClientRect()
        glow('progress', r.left + r.width / 2, r.top + r.height / 2)
      }
      run(setProgressed(engine, row.id, today, on))
      return
    }
    if (row.done) {
      // 完了・やめたにしたものの四角を押すと未完了に戻す
      release(place.hold)
      run(reopenTask(engine, row.id))
      return
    }
    celebrate(view, row, place, el)
    run(closeTask(engine, row.id, 'done'))
  }

  // 詳細シートの done / dropped は、シートが下りてから一覧の行で動かす(今日画面と同じ)
  const viewRef = useRef(view)
  useLayoutEffect(() => {
    viewRef.current = view
  })
  const onDetailStatus = (id: string, status: 'done' | 'dropped') => {
    const before = tasksOf(engine).find((t) => t.id === id)?.status
    if (!before) return
    const key = `task:${id}`
    if (done && before === status) {
      // 終えたタスクの一覧では戻すと行が消えるので、シートが下りてから薄くして消し、undo を出す(ほかの画面は帯を出さない)
      setTimeout(
        () => {
          const t = tasksOf(engine).find((x) => x.id === id)
          // 閉じる間に別の端末で戻っていたら何もしない
          if (!t || t.status === 'todo') return
          for (const x of closedTogether(engine, t)) {
            const el = document.querySelector<HTMLElement>(`.dn [data-key="task:${x.id}"]`)
            if (el) fadeOutGhost(el)
          }
          const files = reopenTask(engine, id)
          run(files)
          undo.show('未完了に戻しました', () => run(files.then((f) => restoreTask(engine, f))))
        },
        motionOK() ? SHEET_CLOSE_MS : 0,
      )
      return
    }
    if (before !== 'todo') {
      // 閉じたものをもう一度押したら戻す。閉じたものを別の状態にするときは書き換えるだけ
      if (before === status) {
        const f = findPlace(viewRef.current, key)
        if (f) release(f.hold)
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
        const v = viewRef.current
        const found = findPlace(v, key)
        const el = shownOne(`[data-key="${key}"] .check`)
        if (found && el && !found.row.done && motionOK()) celebrate(v, found.row, found, el)
        run(closeTask(engine, id, status))
        undo.show(STATUS_TEXT[status], () => {
          if (found) release(found.hold)
          run(reopenTask(engine, id))
        })
      },
      motionOK() ? SHEET_CLOSE_MS : 0,
    )
  }

  const { leftRef, rightRef } = useColumns(`${introSeq}:${tags.length}:${!!done}`)

  const rowOf = (r: TaskRow, fold?: RowFold) => (
    <Row
      key={r.key}
      row={r}
      fold={fold}
      reorder={taskReorder(r.range, r.key, { slide: r.pickable, onSelect: () => selecting.start(r.id) })}
      select={selecting.row(r)}
      onPickDay={(kind) => picking.start(r.id, kind)}
      onToggle={(el) => toggle(r, el)}
      onOpen={() => setDetailId(r.id)}
    />
  )

  const period = (name: Priority) => {
    const p = shown.periods.find((x) => x.name === name)
    if (!p) return null
    // someday を選んでいる間だけ、たたんであっても開いて出す(端末の覚えは変えない)
    const forced = name === 'someday' && filter.priority.includes('someday')
    return (
      <Period key={forced ? `${name}:open` : name} name={name} summary={p.summary} forced={forced} onFold={report}>
        {p.groups.map((g) => {
          const hold = `${name}:${g.name}`
          return (
            <section key={g.name} className="section">
              <h2 className="heading">
                <HeadDot title={g.name} select={selecting.head(rowsOfGroup(g))} />
                {g.name}
              </h2>
              <MovingItems className="items">
                {order(hold, g.items, (i) => i.row.key).map((item) => (
                  <div key={item.row.key} data-move={item.row.key}>
                    {/* 子は親の下に字下げして出す */}
                    <Family row={item.row} kids={order(`${hold}:${item.row.key}`, item.kids, (k) => k.key)} className="kids" forced={item.kidHit} rowOf={rowOf} />
                  </div>
                ))}
              </MovingItems>
            </section>
          )
        })}
      </Period>
    )
  }

  return (
    <div className={`all${selecting.active ? ' selecting' : ''}`}>
      <main className="screen-main">
        <header className="small-header">
          <p className="small-title">{done ? 'done' : 'all'}</p>
          <FilterButton on={!!done || isFiltered(filter)} onOpen={openFilter} off={selecting.active} />
        </header>
        <FilterTags tags={tags} onChange={changeFilter} onOpen={openFilter} off={selecting.active} />
        {introSeq > 0 && done && (
          <DoneList engine={engine} month={done.month} onMonth={setDoneMonth} tasks={done.tasks} today={today} filter={filter} tags={tags} onOpen={openDone} />
        )}
        {introSeq > 0 && !done && (
          <div className="cols all-list">
            <div className="col col-left" ref={leftRef}>
              {tags.length > 0 && !shown.periods.length && <p className="flt-none">{matchedBy(tags) + NOTHING_LEFT}</p>}
              {period('essential')}
              {period('soon')}
            </div>
            <div className="col col-right" ref={rightRef}>
              {period('someday')}
              {shown.repeats.length > 0 && <Repeats groups={shown.repeats} onOpen={setRepeatId} reorderOf={repeatReorder} off={selecting.active} />}
            </div>
          </div>
        )}
      </main>
      <button className="add-button" inert={selecting.active} aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <SelectBar active={selecting.active} count={selecting.ids.length} onPick={(kind) => picking.startMany(selecting.ids, kind)} onClose={selecting.end} />
      <UndoBar item={undo.item} onDone={undo.clear} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo('all')} prefill={done ? undefined : prefillOf(filter, today)} />
      <FilterSheet
        open={filtering}
        onClose={closeFilter}
        filter={filter}
        onChange={changeFilter}
        themes={themes}
        today={today}
        mode={done ? 'done' : 'todo'}
        onMode={changeMode}
        count={!done ? `${countTodo(input.tasks, filter)}件` : done.tasks.state === 'read' ? doneCount(done.month, done.tasks.tasks, filter) : undefined}
      />
      <RepeatSheet repeatId={repeatId} engine={engine} onClose={closeRepeat} onAction={(id, a) => runRepeatAction(engine, id, a, { show: undo.show })} show={undo.show} />
      <DaySheet pick={picking.pick} today={today} onClose={picking.close} onDecide={(p) => picking.decide(p)} onSelect={(id) => picking.leave(() => selecting.start(id))} onDecideMany={(p) => picking.decideMany(p, selecting.end)} />
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onDetailStatus} onDelete={(id) => removeTask(engine, id, undo.show)} show={undo.show} />
    </div>
  )
}

/** 時期の見出し。essential は固定、ほかは ▾ でたためる */
function PeriodHeading({ name, closed, onToggle }: { name: string; closed?: boolean; onToggle?: () => void }) {
  if (!onToggle) {
    return (
      <div className="period-head">
        <h2 className="period-title">{name}</h2>
      </div>
    )
  }
  return (
    <button className="period-head" aria-expanded={!closed} onClick={onToggle}>
      <h2 className="period-title">{name}</h2>
      <Icon name="chevron-down" color="faint" className="chevron" />
    </button>
  )
}


/**
 * 時期のまとまり。soon・someday はたためて、たたんだら中のタスク名を1行に収める(はみ出す分は …)。
 * 閉じたかは端末ごとに覚える。forced: 覚えにかかわらず開いて始め、覚えも変えない
 */
function Period({ name, summary, forced = false, onFold, children }: { name: Priority; summary: string; forced?: boolean; onFold: (name: string, closed: boolean) => void; children: ReactNode }) {
  const foldable = name !== 'essential'
  const fold = useFold(foldKey(name === 'essential' ? 'soon' : name), { closedByDefault: name === 'essential' ? false : FOLD_DEFAULT_CLOSED[name], temporary: forced })
  const closed = foldable && fold.closed
  useReportFold(name, closed, onFold)
  return (
    <section className={`period${closed ? ' closed' : ''}`}>
      <PeriodHeading name={name} closed={closed} onToggle={foldable ? fold.toggle : undefined} />
      {foldable ? (
        <FoldBody fold={fold} className="period-body" line={<p className="period-summary">{summary}</p>}>
          {children}
        </FoldBody>
      ) : (
        <div className="period-body">{children}</div>
      )}
    </section>
  )
}

/** 一番下の繰り返しの一覧。開いた状態で始まり、たためる。休止中は小見出しの一番下に、paused と日付を添えて薄く出す */
type RepeatsProps = {
  groups: RepeatGroup[]
  onOpen: (id: string) => void
  reorderOf: (section: RepeatSection, range: string, key: string) => ReorderBind
  /** まとめて選んでいる間は、たたむだけ */
  off: boolean
}

function Repeats({ groups, onOpen, reorderOf, off }: RepeatsProps) {
  const fold = useFold(foldKey('repeats'), { closedByDefault: FOLD_DEFAULT_CLOSED.repeats })
  return (
    <section className={`period${fold.closed ? ' closed' : ''}`} data-period="repeats">
      <PeriodHeading name="repeats" closed={fold.closed} onToggle={fold.toggle} />
      <FoldBody fold={fold} className="period-body" line={<p className="period-summary">{groups.flatMap((g) => g.lines.map((l) => l.title)).join(' · ')}</p>}>
        {groups.map((g) => (
            <section key={g.name} className="section">
              <h2 className="heading">{g.name}</h2>
              <MovingItems className="repeat-items">
                {g.lines.map((l) => {
                  const r = l.range ? reorderOf(g.name, l.range, l.key) : undefined
                  return (
                  <div
                    key={l.key}
                    className={`repeat-line press${l.paused ? ' paused' : ''}${r ? ' reorderable' : ''}`}
                    data-key={l.key}
                    inert={off}
                    {...pressable(() => onOpen(l.id))}
                    {...r?.row}
                  >
                    {r?.grip && <ReorderGrip {...r.grip} />}
                    <Icon name="repeat" color="faint" />
                    <div className="repeat-text">
                      <p className="repeat-title">{l.title}</p>
                      {l.sub && <p className="repeat-sub">{l.sub}</p>}
                    </div>
                    {l.paused && (
                      <div className="repeat-state">
                        <p>paused</p>
                        <p className="repeat-state-day">{l.paused}</p>
                      </div>
                    )}
                  </div>
                  )
                })}
              </MovingItems>
            </section>
        ))}
      </FoldBody>
    </section>
  )
}
