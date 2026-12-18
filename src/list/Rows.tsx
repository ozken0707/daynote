// 今日・すべてで使う行と見出し(Figma「今日画面 決定版」のタスク行・見出し)。
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { TaskRow } from '../today/sections'
import { motionOK, MOVE_EASE, MOVE_MS } from '../today/motion'
import { Icon } from '../ui/Icon'
import { dropIn, takeDrop } from '../ui/motion'
import { pressable } from './pressable'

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
    const next = new Map<string, number>()
    for (const c of el.children) {
      const item = c as HTMLElement
      const key = item.dataset.move ?? item.dataset.key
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

/** 見出し(細く大きく、区切り線と件数なし)と行の並び */
export function Section({ title, rowsKey, children }: { title: string; rowsKey: string; children: ReactNode }) {
  return (
    <section className="section" data-section={title}>
      <h2 className="heading">{title}</h2>
      {/* rowsKey が変わったら作り直す(すべらせない) */}
      <MovingItems key={rowsKey} className="items">
        {children}
      </MovingItems>
    </section>
  )
}

type RowProps = { row: TaskRow; everyday?: boolean; onToggle: (el: HTMLElement) => void; onOpen?: () => void }

/** タスクの行(2行の形)。左の四角を押すと完了、名前を押すと詳細 */
export function Row({ row, everyday, onToggle, onOpen }: RowProps) {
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
      <div className="row-text press" {...pressable(onOpen)}>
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
