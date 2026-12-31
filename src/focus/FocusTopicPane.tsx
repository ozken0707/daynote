// focus 編集シートの、1つの題名の中身を書く画面。形はメモを開いたシートと同じ。
import { useLayoutEffect, useRef } from 'react'
import { isCommitEnter } from '../add/form'
import { grow } from '../add/text'
import { keepScroll, revealCaret } from '../ui/caret'
import { Icon } from '../ui/Icon'
import { FieldError } from '../ui/SheetParts'
import type { TopicRow } from './rows'
import '../memo/memo.css'

type Props = {
  topic: TopicRow
  onChange: (change: Partial<Pick<TopicRow, 'title' | 'body'>>) => void
  /** 中身の欄にカーソルを入れて始める */
  write: boolean
  /** 題名が空のまま save を押した */
  error?: string
  onBack: () => void
  onClose: () => void
  /** ボタンの列と ⋯ の一覧(600px 以上) */
  bar?: React.ReactNode
}

export function FocusTopicPane({ topic, onChange, write, error, onBack, onClose, bar }: Props) {
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    grow(bodyRef.current)
    if (write) bodyRef.current?.focus({ preventScroll: true })
  }, [write])
  return (
    <>
      <div className="fs-head">
        <button className="fs-back" aria-label="focus の一覧へ戻る" onClick={onBack}>
          <Icon name="back" color="sub" size={16} />
          <span className="fs-kicker">focus</span>
        </button>
        <button className="fs-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="add-title">
        <input
          className="add-title-input"
          value={topic.title}
          aria-label="title"
          enterKeyHint="next"
          onChange={(e) => onChange({ title: e.target.value })}
          onKeyDown={(e) => {
            // Enter で中身へ移る(変換を確定する Enter では移らない)
            if (isCommitEnter(e)) {
              e.preventDefault()
              bodyRef.current?.focus()
            }
          }}
        />
      </div>
      <FieldError text={error} />
      <div>
        {bar && <div className="md-top">{bar}</div>}
        <textarea
          ref={bodyRef}
          className="add-memo memo-sheet-body fs-topic-body"
          aria-label="body"
          placeholder="中身"
          data-md="memo"
          value={topic.body}
          onChange={(e) => {
            onChange({ body: e.target.value })
            const el = e.currentTarget
            keepScroll(el, () => grow(el))
            // 打っている行が、下の段(キーボードが出ている間はそのすぐ上)に隠れないようにする
            requestAnimationFrame(() => el.isConnected && revealCaret(el))
          }}
        />
      </div>
    </>
  )
}
