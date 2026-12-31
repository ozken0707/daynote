// 親の行と、その下に並ぶ子(今日・ほかの日・すべて)。子があれば、題名の右の ▾ でたためる。
// 子の箱は親の行のすぐ後ろに並べ、高さだけを動かす。下の行と見出しは、その高さと一緒に動く。
import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import type { TaskRow } from '../today/sections'
import { FOLD_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import { FOLDING, rememberAbove } from './folding'
import { foldLabel, kidFoldKey, useKidFold } from './kidFold'
import { MovingItems, type RowFold } from './Rows'

type Props = {
  row: TaskRow
  kids: TaskRow[]
  /** 子を並べる箱の形 */
  className: string
  /** 子の箱に付ける名前(今日画面では、親と一緒にすべらせ、持ち上げるため) */
  box?: { 'data-key': string; 'data-child': string }
  /** 絞り込みで子だけが当てはまる親。絞っている間だけ開いて出す */
  forced?: boolean
  rowOf: (r: TaskRow, fold?: RowFold) => ReactNode
}

export function Family({ row, kids, className, box, forced, rowOf }: Props) {
  const { closed, toggle } = useKidFold(kidFoldKey(row.kind === 'task' ? 'task' : 'repeat', row.id), forced)
  if (!kids.length) return rowOf(row)
  return (
    <>
      {rowOf(row, { closed, onToggle: toggle, ...foldLabel(row, kids) })}
      <KidsFold closed={closed} {...box}>
        <MovingItems className={className}>{kids.map((k) => rowOf(k))}</MovingItems>
      </KidsFold>
    </>
  )
}

/**
 * たたむ・開く動き(0.24秒。画面の半分より長ければ一気に)。途中でもう一度押したら、見えている高さから続ける。
 * 閉じる間と閉じたあとは、Tab キーでも読み上げでも入れない。閉じ終わったら中身を外す
 */
function KidsFold({ closed, children, ...rest }: { closed: boolean; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(!closed)
  if (!closed && !mounted) setMounted(true)
  const was = useRef(closed)
  const anim = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || was.current === closed) return
    was.current = closed
    // 動いている途中なら、見えている高さから
    const from = anim.current || closed ? el.getBoundingClientRect().height : 0
    const stop = () => {
      anim.current?.cancel()
      anim.current = null
      el.classList.remove(FOLDING)
    }
    stop()
    const full = el.getBoundingClientRect().height
    const end = () => {
      // 閉じたときは、中身を外すまで高さ0のまま(外したあとの始末は下の effect)
      if (closed) setMounted(false)
      else {
        stop()
        rememberAbove(el)
      }
    }
    if (!motionOK() || full > innerHeight / 2) return end()
    el.classList.add(FOLDING)
    const a = el.animate([{ height: `${from}px` }, { height: `${closed ? 0 : full}px` }], { duration: FOLD_MS, easing: 'ease', fill: 'forwards' })
    a.onfinish = end
    anim.current = a
  }, [closed])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || mounted) return
    anim.current?.cancel()
    anim.current = null
    el.classList.remove(FOLDING)
    rememberAbove(el)
  }, [mounted])

  useLayoutEffect(() => () => anim.current?.cancel(), [])

  return (
    <div ref={ref} className="kids-fold" inert={closed} {...rest}>
      {mounted && children}
    </div>
  )
}
