// まとめて日を変えるために選んでいる間の部品: 選ぶ丸・見出しの丸・下の段(Figma「まとめて日を変える 実装前」の部品)。
import { Icon } from '../ui/Icon'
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

/** 下のタブの所(600px 以上は左のタブの右)に出す段。0件のときは do と progress を押せない */
export function SelectBar({ count, onPick, onClose }: { count: number; onPick: (kind: DayKind) => void; onClose: () => void }) {
  return (
    <div className="select-bar" role="toolbar" aria-label="select">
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
