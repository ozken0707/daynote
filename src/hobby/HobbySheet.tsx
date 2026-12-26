// 趣味の時間のシート(Figma「趣味の時間・設定・ログイン 決定版」の趣味の時間)。画面の半分、パソコンは真ん中の小窓。
// 今週の合計と目標・過去8週間の棒・その日の分と取り消し・分の入力と ↑・edit hobby を置く。
import { matches, MOUSE } from '../ui/media'
import { useState } from 'react'
import { useLogWeeks } from '../log/useDoneMonths'
import { WeekBars } from '../log/WeekBars'
import type { DateStr } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { hobbyLogsOn, MAX_HOBBY_MIN, removeHobbyTime, repeatsOf } from '../sync/ops'
import { hours, md, type HobbyRow } from '../today/sections'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { atText, logText, parseMinutes, previewText } from './time'
import './hobby-sheet.css'

type Props = {
  /** 開いている趣味の行。null なら閉じている */
  row: HobbyRow | null
  engine: SyncEngine
  /** 足す日(今日、または付け忘れを足す過ぎた日) */
  date: DateStr
  today: DateStr
  onClose: () => void
  /** ↑ で足したとき。シートを先に閉じてから、一覧の行で数字を数え上げる */
  onAdd: (row: HobbyRow, min: number) => void
  /** edit hobby。繰り返しの詳細を開く */
  onEdit: (id: string) => void
}


export function HobbySheet({ row, engine, date, today, onClose, onAdd, onEdit }: Props) {
  // 閉じる間も中身を出しておく
  const [shown, setShown] = useState(row)
  const [session, setSession] = useState(0)
  if (row && row !== shown) {
    if (!shown || shown.key !== row.key) setSession((n) => n + 1)
    setShown(row)
  }
  return (
    <HalfSheet open={!!row} onRequestClose={onClose} label="hobby time">
      {shown && <Body key={session} row={shown} engine={engine} date={date} today={today} onClose={onClose} onAdd={onAdd} onEdit={onEdit} />}
    </HalfSheet>
  )
}

function Body({ row, engine, date, today, onClose, onAdd, onEdit }: Omit<Props, 'row'> & { row: HobbyRow }) {
  const id = row.key.slice('repeat:'.length)
  const [text, setText] = useState('')
  const min = parseMinutes(text, MAX_HOBBY_MIN)
  const logs = hobbyLogsOn(engine, id, date)
  // 過ぎた日を開いたときも、今週までの8週
  const weeks = useLogWeeks(engine, repeatsOf(engine).find((r) => r.id === id) ?? { id }, today)
  const sub = [row.tier, row.goal].filter(Boolean).join(' · ')
  const fill = row.targetMin ? Math.min(100, (row.weekMin / row.targetMin) * 100) : 0

  const add = () => {
    if (min === null) return
    onAdd(row, min)
  }

  return (
    <div className="hs">
      <div className="hs-head">
        <div className="hs-name">
          <p className="hs-title">{row.title}</p>
          {sub && <p className="hs-sub">{sub}</p>}
        </div>
        <button className="hs-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="hs-week">
        <p className="hs-now">{hours(row.weekMin)}</p>
        <p className="hs-target">/ {hours(row.targetMin)}h</p>
        <span className="hs-gap" />
        <p className="hs-label">this week</p>
      </div>
      <div className="hs-bar">
        <div className="hs-fill" style={{ width: `${fill}%` }} />
      </div>
      <WeekBars weeks={weeks} target={row.targetMin} />
      {logs.length > 0 && (
        <>
          <p className="hs-heading">{date === today ? 'today' : md(date)}</p>
          <div className="hs-logs">
            {logs.map((l) => (
              <div key={`${l.at}|${l.min}`} className="hs-log">
                <p className="hs-log-min">{logText(l.min)}</p>
                <p className="hs-log-at">{atText(l.at)}</p>
                {/* 1回ずつ取り消す。全部消したらファイルを消す */}
                <button
                  className="hs-undo"
                  aria-label={`${logText(l.min)} を取り消す`}
                  onClick={() => removeHobbyTime(engine, id, date, l).then(() => engine.push()).catch((e) => console.error(e))}
                >
                  <Icon name="x-small" color="sub" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="hs-heading">add time</p>
      <div className="hs-add">
        <input
          className="hs-input"
          inputMode="numeric"
          enterKeyHint="send"
          aria-label="minutes"
          placeholder="分"
          autoFocus={matches(MOUSE)}
          value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
          onKeyDown={(e) => {
            // 変換を確定する Enter では足さない
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add()
          }}
        />
        <p className="hs-min">min</p>
        <button className="hs-send" aria-label="add time" disabled={min === null} onClick={add}>
          <span className="hs-send-box">
            <Icon name="up" color={min === null ? 'faint' : 'onink'} />
          </span>
        </button>
      </div>
      {/* 打っている間だけ、足したあとの今週の合計を出す */}
      {min !== null && (
        <p className="hs-preview">
          {previewText(row.weekMin, min)}
        </p>
      )}
      <button className="hs-edit" onClick={() => onEdit(id)}>
        edit hobby
      </button>
    </div>
  )
}
