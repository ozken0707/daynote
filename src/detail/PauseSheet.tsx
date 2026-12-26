// 繰り返しを休むときに、再開の日を聞く小さいシート(仕様書「繰り返しの休止」)。詳細シートの上に重なる半分のシート。
// 日は選ばなくてよい(決めずに休む)。選べるのは明日から先の1日だけで、もう一度押すと外れる。× ・外・Esc はこのシートだけを閉じる。
import { useState } from 'react'
import { Calendar } from '../add/parts'
import type { DateStr } from '../model/types'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { pauseNote } from './pauseText'
import '../add/add.css'
import '../ui/sheet-parts.css'
import '../pick/day-sheet.css'

/** kind: これから休む(pause)か、休んでいる間に再開の日を変える(resume day)か。to は今の再開の日 */
export type PauseAsk = { kind: 'pause' | 'resume day'; title: string; to?: DateStr }

type Props = {
  /** null なら閉じている */
  ask: PauseAsk | null
  today: DateStr
  onClose: () => void
  onDecide: (to?: DateStr) => void
}

export function PauseSheet({ ask, today, onClose, onDecide }: Props) {
  // 閉じる間も中身を出しておく。開くたびに選び直しから始める
  const [shown, setShown] = useState(ask)
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(!!ask)
  if (!!ask !== wasOpen) {
    setWasOpen(!!ask)
    if (ask) {
      setSession((n) => n + 1)
      setShown(ask)
    }
  }
  return (
    <HalfSheet open={!!ask} onRequestClose={onClose} label={shown?.kind ?? 'pause'}>
      {shown && <Body key={session} ask={shown} today={today} onClose={onClose} onDecide={onDecide} />}
    </HalfSheet>
  )
}

function Body({ ask, today, onClose, onDecide }: Omit<Props, 'ask'> & { ask: PauseAsk }) {
  const [picked, setPicked] = useState(ask.to)
  // 開いたまま朝4時を過ぎて、選んだ日が今日になったら外す
  const to = picked && picked > today ? picked : undefined
  return (
    <div className="ds">
      <div className="ds-head">
        <div className="ds-name">
          <p className="ds-kind">{ask.kind}</p>
          <p className="ds-title">{ask.title}</p>
        </div>
        <button className="ds-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <Calendar today={today} values={to ? [to] : []} locked={[today]} onPick={(d) => setPicked(d === to ? undefined : d)} />
      <div className="ds-foot">
        <p className="ds-note" aria-live="polite">
          {pauseNote(to)}
        </p>
        <button className="sheet-save" data-save onClick={() => onDecide(to)}>
          {ask.kind === 'pause' ? 'pause' : 'save'}
        </button>
      </div>
    </div>
  )
}
