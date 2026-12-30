// メモのボタンに出す4つを選ぶページ(設定の markdown の「ボタンに出す4つ」から)。替えたい枠を押してから、入れる記法を押す。
// 押したらすぐ変わる(save は無い)。もうほかの枠に入っている記法を押すと、2つの場所が入れ替わる
import { useState } from 'react'
import { MD_NAMES } from '../ui/mdNames'
import { MD_ACTIONS, type MdAction } from '../ui/mdEdit'
import { Icon } from '../ui/Icon'
import { FOUR, isFirstFour, putInSlot, setFour, useMdFour } from './mdButtons'

type Props = { onBack: () => void; onClose: () => void }

export function ButtonsPane({ onBack, onClose }: Props) {
  const four = useMdFour()
  const [slot, setSlot] = useState<number | null>(null)
  const change = (next: readonly MdAction[]) => {
    setFour(next)
    setSlot(null)
  }
  return (
    <div className="st">
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>buttons</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="bt">
        <p className="md-note" aria-live="polite">
          {slot === null ? '替えたい枠を押します。' : `${slot + 1}番目に入れる記法を押します。`}
        </p>
        <div className="bt-slots">
          {four.map((a, k) => (
            <button
              key={k}
              className={k === slot ? 'bt-slot on' : 'bt-slot'}
              aria-pressed={k === slot}
              aria-label={`${k + 1}番目 ${MD_NAMES[a].name}`}
              onClick={() => setSlot(k === slot ? null : k)}
            >
              <Icon name={MD_NAMES[a].icon} color="ink" />
              <span>{MD_NAMES[a].name}</span>
            </button>
          ))}
          <span className="bt-more">
            <Icon name="ellipsis" color="faint" />
          </span>
        </div>
        <div className="bt-list">
          {MD_ACTIONS.map((a) => {
            const faint = slot === null || four.includes(a)
            return (
              <button key={a} className={faint ? 'bt-item faint' : 'bt-item'} disabled={slot === null} onClick={() => slot !== null && change(putInSlot(four, slot, a))}>
                <Icon name={MD_NAMES[a].icon} color={faint ? 'faint' : 'ink'} />
                <span>{MD_NAMES[a].name}</span>
              </button>
            )
          })}
        </div>
        {!isFirstFour(four) && (
          <button className="bt-reset" onClick={() => change(FOUR)}>
            元の4つに戻す
          </button>
        )}
      </div>
    </div>
  )
}
