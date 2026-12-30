// メモを開いたシート。題名と本文を直し、save で保存して閉じる(題名も本文も空なら閉じずに理由を出す)。
// × は変更を捨てる(変更があれば聞く)。一番下の delete は窓で確かめてから消す。Figma に決定版がまだ無いので、詳細シートの形を借りている。
import { useLayoutEffect, useRef, useState } from 'react'
import { isCommitEnter } from '../add/form'
import { grow } from '../add/text'
import { parseMemo } from '../model/files'
import type { Memo } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { saveMemo } from '../sync/ops'
import { Sheet } from '../ui/Sheet'
import { editedMemoBody, memoError, splitMemo } from './build'
import { useDiscardGuard } from '../ui/discardGuard'
import { MEMO_DELETE } from '../ui/deleteText'
import { keepScroll } from '../ui/caret'
import { MdBar, MdMore } from '../ui/MdBar'
import { useMdTools } from '../ui/mdTools'
import { SIDE, useMatches } from '../ui/media'
import { useMdFour } from '../settings/mdButtons'
import { DeleteConfirm, DiscardConfirm, FieldError, SheetFoot, SheetHead } from '../ui/SheetParts'
import '../add/add.css'
import '../detail/detail.css'
import './memo.css'

type Props = {
  /** 開いているメモ。null なら閉じている */
  memoId: string | null
  engine: SyncEngine
  onClose: () => void
  /** delete を押したとき。シートは閉じ、消す動きと書き込みは一覧の側でする(直した中身は捨てる) */
  onDelete: (id: string) => void
}

export function MemoSheet({ memoId, engine, onClose, onDelete }: Props) {
  // 閉じる間も中身を出しておく
  const [shown, setShown] = useState(memoId)
  if (memoId && memoId !== shown) setShown(memoId)
  const guard = useRef<(go: () => void) => void>((go) => go())
  // × ・Esc は変更を捨てて閉じる(変更があれば聞く)
  const close = () => guard.current(onClose)
  const text = shown ? engine.getDoc(`memo:${shown}`)?.text : null
  const memo = text ? parseMemo(text) : null

  return (
    <Sheet open={!!memoId} onRequestClose={close} label="memo">
      {memo && (
        <MemoDetail
          key={memo.id}
          memo={memo}
          engine={engine}
          guardRef={guard}
          onClose={close}
          onSaved={onClose}
          onDelete={() => {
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
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  onSaved: () => void
  onDelete: () => void
}

function MemoDetail({ memo, engine, guardRef, onClose, onSaved, onDelete }: DetailProps) {
  const [initial] = useState(() => splitMemo(memo.body))
  const [form, setForm] = useState(initial)
  const [tried, setTried] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => grow(bodyRef.current), [])
  const rootRef = useRef<HTMLDivElement>(null)
  const tools = useMdTools(rootRef)
  const four = useMdFour()
  const wide = useMatches(SIDE)
  const bar = <MdBar tools={tools} items={four} more />
  const more = <MdMore tools={tools} items={four} />
  const error = memoError(form.title, form.rest)
  const discard = useDiscardGuard(form.title !== initial.title || form.rest !== initial.rest)
  const [deleting, setDeleting] = useState(false)
  useLayoutEffect(() => {
    guardRef.current = discard.request
  })

  // 題名か本文があれば残して閉じる(変えていなければ書かない)
  const onSave = () => {
    if (error) return setTried(true)
    const body = editedMemoBody(memo.body, form.title, form.rest)
    if (body !== null) {
      saveMemo(engine, memo.id, body)
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    }
    onSaved()
  }

  return (
    <div className="add detail" ref={rootRef}>
      <SheetHead kicker="memo" onClose={onClose} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <DeleteConfirm
        open={deleting}
        text={MEMO_DELETE}
        onCancel={() => setDeleting(false)}
        onOk={() => {
          setDeleting(false)
          onDelete()
        }}
      />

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
      <FieldError text={tried ? error : undefined} />

      {/* 記法のボタン: 600px 以上は欄のすぐ上にいつも。スマホは本文を打つ間だけ、下の段の左をゴミ箱から替える */}
      <div>
        {wide && (
          <div className="md-top">
            {bar}
            {more}
          </div>
        )}
        <textarea
          ref={bodyRef}
          className="add-memo memo-sheet-body"
          aria-label="body"
          placeholder="本文"
          data-md="memo"
          value={form.rest}
          onChange={(e) => {
            setForm((f) => ({ ...f, rest: e.target.value }))
            const el = e.currentTarget
            keepScroll(el, () => grow(el))
          }}
        />
      </div>

      <SheetFoot onSave={onSave} onDelete={() => setDeleting(true)} bar={!wide && tools.field && bar} more={!wide && more} />
    </div>
  )
}
