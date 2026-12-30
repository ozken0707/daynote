// 保存ボタンのシート(詳細・編集・メモ・focus)の共通の部品。形は Figma に無いので仮。
// - 上の行: 左に種類、右上に ×(Figma 決定版どおり)
// - 一番下の段(画面の下に固定): 左端に delete、右端に save(黒い四角)。間に done・dropped・pause
// - 必須の欄が足りないときは、その欄のすぐ下に赤い字で理由
// - 変更があるのに閉じようとしたら「変更を捨てますか」、delete を押したら「…を消しますか」(同じ窓)
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { confirmKey } from '../app/keys'
import { Icon } from './Icon'
import './sheet-parts.css'

/** beforeClose: × のすぐ左に置くもの(繰り返しの記録の印) */
export function SheetHead({ kicker, onClose, className = 'add', beforeClose }: { kicker: string; onClose: () => void; className?: string; beforeClose?: ReactNode }) {
  return (
    <div className={`${className}-head`}>
      <p className={`${className}-kicker`}>{kicker}</p>
      {beforeClose}
      <button className={`${className}-close`} aria-label="close" onClick={onClose}>
        <Icon name="x" color="sub" />
      </button>
    </div>
  )
}

/**
 * 一番下の段。中身が長くてもいつも見えるよう画面の下に固定する(キーボードが出ている間はそのすぐ上)。
 * delete はゴミ箱の印だけで、左端に置いて save から離す(押したら呼ぶ側が窓で聞く)。children(done・dropped・pause)は delete の右に並ぶ。
 * save は ⌘(Ctrl)+Enter でも押せる(Sheet.tsx)。
 * bar: 打つ間だけ、左を Markdown のボタンの列に替える(スマホ)。more: その ⋯ の一覧で、段のすぐ上に開く
 */
type FootProps = { onSave: () => void; onDelete?: () => void; children?: ReactNode; bar?: ReactNode; more?: ReactNode }
export function SheetFoot({ onSave, onDelete, children, bar, more }: FootProps) {
  return (
    <div className="sheet-foot">
      {more}
      {bar ? (
        <div className="sheet-foot-left md">{bar}</div>
      ) : (
        <div className="sheet-foot-left">
          {onDelete && (
            <button className="detail-state sheet-delete" aria-label="delete" data-tip="delete" onClick={onDelete}>
              <Icon name="trash" color="sub" />
            </button>
          )}
          {children}
        </div>
      )}
      <button className="sheet-save" data-save onClick={onSave}>
        save
      </button>
    </div>
  )
}

export function FieldError({ text }: { text?: string }) {
  if (!text) return null
  return (
    <p className="field-error" role="alert">
      {text}
    </p>
  )
}

type ConfirmProps = {
  open: boolean
  title: string
  /** 題の下の小さい文(無ければ出さない) */
  note?: string
  /** 赤いボタンの字(delete・discard) */
  action: string
  onCancel: () => void
  onOk: () => void
  /** 半分のシートの上に出すとき。シートの translate で窓の位置がずれないよう、画面の一番外に置く */
  outside?: boolean
}

/**
 * シートの上に出す小さい窓。Esc と外を押すのは cancel と同じ。出ている間のキーは、下のシートより先にここで受ける
 * (Esc で窓だけが閉じ、⌘(Ctrl)+Enter は効かない)
 */
export function Confirm({ open, title, note, action, onCancel, onOk, outside = false }: ConfirmProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  // 開いたら「cancel」に手を置く(Enter でうっかり消さない)
  useEffect(() => {
    if (open) cancelRef.current?.focus()
  }, [open])
  const cancel = useRef(onCancel)
  useLayoutEffect(() => {
    cancel.current = onCancel
  })
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const act = confirmKey(e)
      if (!act) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (act === 'cancel') cancel.current()
    }
    // 下のシートは window で受けているので、その前(capture)に受ける
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  }, [open])
  if (!open) return null
  const body = (
    <div className="discard-root">
      <div className="discard-dim" onClick={onCancel} aria-hidden />
      <div className="discard" role="alertdialog" aria-modal="true" aria-label={title} aria-description={note}>
        <p className="discard-text">{title}</p>
        {note && <p className="discard-note">{note}</p>}
        <div className="discard-buttons">
          <button className="discard-cancel" ref={cancelRef} onClick={onCancel}>
            cancel
          </button>
          <button className="discard-ok" onClick={onOk}>
            {action}
          </button>
        </div>
      </div>
    </div>
  )
  return outside ? createPortal(body, document.body) : body
}

export function DiscardConfirm({ open, onCancel, onDiscard }: { open: boolean; onCancel: () => void; onDiscard: () => void }) {
  return <Confirm open={open} title="変更を捨てますか" action="discard" onCancel={onCancel} onOk={onDiscard} />
}

/** 消してよいか聞く窓。文は deleteText.ts */
export function DeleteConfirm({ text, ...rest }: { text: { title: string; note?: string } } & Pick<ConfirmProps, 'open' | 'onCancel' | 'onOk' | 'outside'>) {
  return <Confirm {...rest} title={text.title} note={text.note} action="delete" />
}
