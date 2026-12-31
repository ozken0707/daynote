// メモを開いたシート(MemoSheet)と、入力欄に「# 題名」と書いて移ったシート(NewMemoSheet)。題名と本文を直し、save で保存して閉じる(題名も本文も空なら閉じずに理由を出す)。
// × は変更を捨てる(変更があれば聞く)。一番下の delete は窓で確かめてから消す。Figma に決定版がまだ無いので、詳細シートの形を借りている。
import { useLayoutEffect, useRef, useState } from 'react'
import { isCommitEnter } from '../add/form'
import { grow } from '../add/text'
import { parseMemo } from '../model/files'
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
          from={memo.body}
          guardRef={guard}
          onClose={close}
          onSave={(body) => {
            if (body !== null) {
              saveMemo(engine, memo.id, body)
                .then((wrote) => (wrote ? engine.push() : undefined))
                .catch((e) => console.error(e))
            }
            onClose()
          }}
          onDelete={() => {
            onClose()
            onDelete(memo.id)
          }}
        />
      )}
    </Sheet>
  )
}

type NewProps = {
  /** 入力欄に書いた題名。null なら閉じている */
  title: string | null
  onClose: () => void
  /** save を押したとき。メモはここで初めて作る */
  onSave: (body: string) => void
}

/** まだ無いメモ。題名が入った形で開き、本文にカーソルを置く。save するまで作らず、× なら何も残さない */
export function NewMemoSheet({ title, onClose, onSave }: NewProps) {
  // 閉じる間も中身を出しておく。開くたびに作り直す(閉じる途中でもう一度開いても、前の書きかけを出さない)
  const open = title !== null
  const [shown, setShown] = useState({ open, title, seq: 0 })
  if (open !== shown.open) setShown(open ? { open, title, seq: shown.seq + 1 } : { ...shown, open })
  const guard = useRef<(go: () => void) => void>((go) => go())
  const close = () => guard.current(onClose)
  return (
    <Sheet open={open} onRequestClose={close} label="memo">
      {shown.title !== null && <MemoDetail key={shown.seq} from="" title={shown.title} guardRef={guard} onClose={close} onSave={(body) => body !== null && onSave(body)} />}
    </Sheet>
  )
}

type DetailProps = {
  /** 開いたときのメモ全体の字(新しいメモは空) */
  from: string
  /** 新しいメモの題名。あれば本文にカーソルを置いて始める */
  title?: string
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  /** 題名か本文があるときだけ呼ぶ。body はメモ全体の新しい字で、何も変えていなければ null */
  onSave: (body: string | null) => void
  onDelete?: () => void
}

function MemoDetail({ from, title, guardRef, onClose, onSave: save, onDelete }: DetailProps) {
  const [initial] = useState(() => splitMemo(from))
  const [form, setForm] = useState(() => (title === undefined ? initial : { ...initial, title }))
  const [tried, setTried] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => grow(bodyRef.current), [])
  // 描くのと同じ流れで置く(押したあとから置くと、スマホのキーボードが閉じることがある)
  useLayoutEffect(() => {
    if (title !== undefined) bodyRef.current?.focus({ preventScroll: true })
  }, [title])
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
    save(editedMemoBody(from, form.title, form.rest))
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
          onDelete?.()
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

      <SheetFoot onSave={onSave} onDelete={onDelete && (() => setDeleting(true))} bar={!wide && tools.field && bar} more={!wide && more} />
    </div>
  )
}
