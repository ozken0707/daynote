// メモを開いたシート。題名と本文を直せて、閉じると保存する(詳細シートと同じく、何も変えなければ書かない)。
// 一番下の delete で消す。Figma に決定版がまだ無いので、詳細シートの形を借りている。
import { useLayoutEffect, useRef, useState } from 'react'
import { isCommitEnter } from '../add/form'
import { grow } from '../add/text'
import { parseMemo } from '../model/files'
import type { Memo } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { saveMemo } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { editedBody, KEPT_TEXT, splitMemo } from './build'
import '../add/add.css'
import '../detail/detail.css'
import './memo.css'

type Props = {
  /** 開いているメモ。null なら閉じている */
  memoId: string | null
  engine: SyncEngine
  onClose: () => void
  /** delete を押したとき。シートは閉じ、消す動きと書き込みは一覧の側でする */
  onDelete: (id: string) => void
  /** 下の帯に出す知らせ(元に戻すは付けない) */
  onNotice: (text: string) => void
}

export function MemoSheet({ memoId, engine, onClose, onDelete, onNotice }: Props) {
  // 閉じる間も中身を出しておく
  const [shown, setShown] = useState(memoId)
  if (memoId && memoId !== shown) setShown(memoId)
  const save = useRef<() => void>(() => {})
  const close = () => {
    save.current()
    onClose()
  }
  const text = shown ? engine.getDoc(`memo:${shown}`)?.text : null
  const memo = text ? parseMemo(text) : null

  return (
    <Sheet open={!!memoId} onRequestClose={close} label="memo">
      {memo && (
        <MemoDetail
          key={memo.id}
          memo={memo}
          engine={engine}
          saveRef={save}
          onClose={close}
          onNotice={onNotice}
          onDelete={() => {
            // 消すときは直した中身を残さない
            save.current = () => {}
            onClose()
            onDelete(memo.id)
          }}
        />
      )}
    </Sheet>
  )
}

type DetailProps = {
  memo: Memo
  engine: SyncEngine
  saveRef: React.RefObject<() => void>
  onClose: () => void
  onDelete: () => void
  onNotice: (text: string) => void
}

function MemoDetail({ memo, engine, saveRef, onClose, onDelete, onNotice }: DetailProps) {
  const [form, setForm] = useState(() => splitMemo(memo.body))
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => grow(bodyRef.current), [])

  // 閉じるときに今の中身を残す(変えていなければ書かない)
  useLayoutEffect(() => {
    saveRef.current = () => {
      // 空にした所は前のまま残し、帯で知らせる
      const { body, kept } = editedBody(memo.body, form.title, form.rest)
      if (kept) onNotice(KEPT_TEXT)
      if (body === null) return
      saveMemo(engine, memo.id, body)
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    }
  })

  return (
    <div className="add detail">
      <div className="add-head">
        <p className="add-kicker">memo</p>
        <button className="add-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>

      <div className="add-title">
        <input
          className="add-title-input"
          value={form.title}
          aria-label="title"
          enterKeyHint="next"
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          onKeyDown={(e) => {
            // Enter で本文へ移る(変換を確定する Enter では移らない)
            if (isCommitEnter(e)) {
              e.preventDefault()
              bodyRef.current?.focus()
            }
          }}
        />
      </div>

      <textarea
        ref={bodyRef}
        className="add-memo memo-sheet-body"
        aria-label="body"
        placeholder="本文"
        value={form.rest}
        onChange={(e) => {
          setForm((f) => ({ ...f, rest: e.target.value }))
          grow(e.currentTarget)
        }}
      />

      <div className="detail-status">
        <button className="detail-state" onClick={onDelete}>
          <Icon name="trash" color="sub" />
          <span>delete</span>
        </button>
      </div>
    </div>
  )
}
