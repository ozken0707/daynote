// 今日・week・すべてで使う行と見出し(Figma「今日画面 決定版」のタスク行・見出し)。
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { RowDate, TaskRow } from '../today/sections'
import { motionOK, MOVE_EASE, MOVE_MS } from '../today/motion'
import { Icon } from '../ui/Icon'
import { dropIn, takeDrop } from '../ui/motion'
import { FitSub } from './FitSub'
import type { DayKind } from '../pick/days'
import { HeadDot, PickDot } from '../pick/SelectParts'
import type { HeadSelect, RowSelect } from '../pick/useSelect'
import { checkable, pressable } from './pressable'
import { baseKey } from './rowKey'
import { closeSlide } from './slide'
import { takeSettle, type ReorderBind } from './reorder'

/**
 * 並びが変わったら、行を前の位置から今の位置へすべらせる。
 * 動かす単位は data-move(無ければ data-key)を持つ子。親と子のまとまりは data-move でまとめて動かす
 */
export function MovingItems({ children, className }: { children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const prev = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // 長押しで並べ替えて離した直後は、ほかの行はもうよけた位置にいるので、すべらせずに位置だけ覚える
    const settled = takeSettle(el)
    const next = new Map<string, number>()
    for (const c of el.children) {
      const item = c as HTMLElement
      const key = item.dataset.move ?? item.dataset.key
      if (!key) continue
      next.set(key, item.offsetTop)
      if (settled) continue
      const before = prev.current.get(key)
      // 追加した行は少し上から落ちてきて止まる
      // (追加シートはタスクの名前だけを知っているので、week 画面の行は日付を外した名前でも見る)
      const drop = before === undefined ? (takeDrop(key) ?? takeDrop(baseKey(key))) : null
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

/** 見出し(細く大きく、区切り線と件数なし)と行の並び。foot は行の下に置く、タスクではない行。select はまとめて選んでいる間の見出しの丸 */
export function Section({ title, rowsKey, children, foot, select }: { title: string; rowsKey: string; children: ReactNode; foot?: ReactNode; select?: HeadSelect }) {
  return (
    <section className="section" data-section={title}>
      <h2 className="heading">
        <HeadDot title={title} select={select} />
        {title}
      </h2>
      {/* rowsKey が変わったら作り直す(すべらせない) */}
      <MovingItems key={rowsKey} className="items">
        {children}
      </MovingItems>
      {foot}
    </section>
  )
}

type RowProps = { row: TaskRow; everyday?: boolean; onToggle?: (el: HTMLElement) => void; onOpen?: () => void; reorder?: ReorderBind; onPickDay?: (kind: DayKind) => void; select?: RowSelect }

/** やる日・進める日の前の、小さく薄い do・progress */
function DateWord({ date, at }: { date: RowDate; at: 'main' | 'extra' }) {
  const word = date.doAt === at ? 'do' : date.progressAt === at ? 'progress' : null
  // 語だけの段(week 画面の deadline)は、右端にそろえる
  return word && <span className={`row-date-do${date[at] ? '' : ' alone'}`}>{word}</span>
}

/** 締切の段だけに付ける色(橙・青)。やる日・進める日の段は灰色のまま */
const dueClass = (date: RowDate, at: 'main' | 'extra') => (date.color && date.doAt !== at && date.progressAt !== at ? ` due-${date.color}` : '')

/** 四角の中のチェック。左から右へ書く動きを付けるので、Icon(形を切り抜いて塗る)ではなく線で描く。色と動きは list.css */
function CheckMark({ everyday }: { everyday?: boolean }) {
  return (
    <svg className={everyday ? 'mark round' : 'mark'} width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path pathLength={1} d={everyday ? 'M2.33333 7L5.25 9.91667L11.6667 3.5' : 'M3.3 7.2L5.7 9.6L10.7 4.6'} />
    </svg>
  )
}

/** 選んでいる間: 完了・詳細・長押し・grip・スライド・行に出るボタンは全部止める(並びのまとまりの名前だけ残す) */
const stillOf = ({ row, everyday, reorder }: Omit<RowProps, 'select'>): Omit<RowProps, 'select'> => ({ row, everyday, reorder: reorder && { row: { 'data-group': reorder.row['data-group'] } } })

/** タスクの行(2行の形)。左の四角を押すと完了(進める行では今日の分を進めた)、名前を押すと詳細。onToggle が無ければ四角なし(week 画面)。reorder があれば長押し・grip で並べ替えられる。onPickDay があれば左へスライドして日を選べる。select はまとめて選んでいる間だけ */
export function Row({ select, ...props }: RowProps) {
  const { row, everyday, onToggle, onOpen, reorder, onPickDay } = select ? { ...stillOf(props), onToggle: props.onToggle } : props
  const picking = select && select !== 'off' ? select : undefined
  // 今日の分を進めた行: 塗らずに灰色の枠と灰色のチェック。題名に線は引かない
  const progressed = !row.done && row.progress === 'done'
  return (
    <div
      className={`row${picking ? ' selectable' : select ? ' off' : ''}${row.done ? ' done' : ''}${progressed ? ' progressed' : ''}${row.child ? ' child' : ''}${reorder?.grip ? ' reorderable' : ''}${row.pickable && onPickDay ? ' slidable' : ''}`}
      data-key={row.key}
      data-child={row.child ? '' : undefined}
      inert={select === 'off'}
      {...reorder?.row}
      {...(picking && checkable(row.title, picking))}
    >
      {reorder?.grip && <ReorderGrip {...reorder.grip} />}
      <div className="row-slide">
        {picking && <PickDot on={picking.on} />}
        {onToggle && !picking && (
          <button
            className="check"
            aria-pressed={row.done || progressed}
            aria-label={!row.done && row.progress ? `${row.title}(今日の分)` : row.title}
            disabled={!row.checkable}
            onClick={(e) => onToggle(e.currentTarget)}
          >
            <CheckMark everyday={everyday} />
          </button>
        )}
        <div className="row-text press" {...pressable(onOpen)}>
          <p className="row-title">
            <span>{row.title}</span>
          </p>
          {row.sub && (row.subParts ? <FitSub parts={row.subParts} /> : <p className="row-sub">{row.sub}</p>)}
        </div>
        {row.date && (
          <div className="row-date">
            <p className={`row-date-main${dueClass(row.date, 'main')}`}>
              <DateWord date={row.date} at="main" />
              {row.date.main}
            </p>
            {row.date.extra !== undefined && (
              <p className={`row-date-extra${dueClass(row.date, 'extra')}`}>
                <DateWord date={row.date} at="extra" />
                {row.date.extra}
              </p>
            )}
          </div>
        )}
        {row.pickable && onPickDay && (
          <div className="row-acts">
            {(['do', 'progress'] as const).map((kind) => (
              <button
                key={kind}
                className={`row-act ${kind}`}
                aria-label={`${row.title}: ${kind} の日を選ぶ`}
                onClick={() => {
                  closeSlide()
                  onPickDay(kind)
                }}
              >
                {kind}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** パソコンで行の左の余白に出るつまみ(カーソルを置いたときだけ見える。指の端末では出さない) */
export function ReorderGrip(props: NonNullable<ReorderBind['grip']>) {
  return (
    <button className="reorder-grip" aria-label="並べ替え(↑↓キーでも動かせる)" tabIndex={0} {...props}>
      <Icon name="grip" color="faint" />
    </button>
  )
}
