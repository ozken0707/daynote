// まとめて日を変えるために選んでいる間の部品: 選ぶ丸・見出しの丸・下の段(Figma「まとめて日を変える 実装前」の部品)。
import { useEffectEvent, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { MOVE_EASE } from '../today/motion'
import { SELECT_CLOSE_MS, SELECT_OPEN_MS, SHEET_CLOSE_EASE } from '../ui/durations'
import { Icon } from '../ui/Icon'
import { motionOK } from '../ui/motion'
import { closedBar, nextBar, type Bar } from './bar'
import type { DayKind } from './days'
import { CHECK_PATH } from './pickDot'
import type { HeadSelect } from './useSelect'
import './select.css'

/** 選ぶ丸。18px だが、四角と同じ14px の場所に置く(題名の位置を動かさない) */
export function PickDot({ on }: { on: boolean }) {
  return (
    <span className={`pick-dot${on ? ' on' : ''}`} aria-hidden>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d={CHECK_PATH} />
      </svg>
    </span>
  )
}

/** 見出しの左の丸。全部選ばれているときだけ黒い */
export function HeadDot({ title, select }: { title: string; select: HeadSelect | undefined }) {
  if (!select) return null
  return (
    <button className="head-dot" role="checkbox" aria-checked={select.on} aria-label={`${title} を全部選ぶ`} onClick={select.press}>
      <PickDot on={select.on} />
    </button>
  )
}

type BarProps = { count: number; onPick: (kind: DayKind) => void; onClose: () => void }

/** 下のタブの所(600px 以上は左のタブの右)に出す段。選び始めると下から上がり、終えると下がる。どの画面でも、いつも置いておく */
export function SelectBar({ active, ...props }: BarProps & { active: boolean }) {
  const [stored, setBar] = useState<Bar>(null)
  const bar = nextBar(stored, active, props.count, motionOK())
  if (bar !== stored) setBar(bar)
  const ref = useRef<HTMLDivElement>(null)
  const closed = useEffectEvent(() => setBar(closedBar))
  const out = !!bar && !bar.closing
  const opened = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !motionOK()) {
      opened.current = false
      return
    }
    const below = { transform: 'translateY(100%)' }
    // 途中で替わったら、いま見えている位置から
    const from = opened.current ? { transform: getComputedStyle(el).transform } : below
    for (const a of el.getAnimations()) a.cancel()
    opened.current = true
    if (out) {
      el.animate([from, { transform: 'none' }], { duration: SELECT_OPEN_MS, easing: MOVE_EASE })
      return
    }
    const a = el.animate([from, below], { duration: SELECT_CLOSE_MS, easing: SHEET_CLOSE_EASE, fill: 'forwards' })
    a.onfinish = () => {
      opened.current = false
      closed()
    }
    return () => void (a.onfinish = null)
  }, [out])
  return bar && <BarFace ref={ref} {...props} {...bar} />
}

/** 段の形。0件のときは do と progress を押せない。closing の間はどれも押せず、読み上げもしない */
export function BarFace({ ref, count, closing, onPick, onClose }: BarProps & { ref?: Ref<HTMLDivElement>; closing: boolean }) {
  return (
    <div ref={ref} className="select-bar" inert={closing} aria-hidden={closing || undefined} role="toolbar" aria-label="select">
      <button className="select-close" aria-label="close" data-tip="close" onClick={onClose}>
        <Icon name="x" color="sub" />
      </button>
      <p className="select-count" role="status">
        {count}件
      </p>
      {(['do', 'progress'] as const).map((kind) => (
        <button key={kind} className={`select-act ${kind}`} disabled={!count} onClick={() => onPick(kind)}>
          {kind}
        </button>
      ))}
    </div>
  )
}
