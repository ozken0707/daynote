// 保存ボタンのシート(詳細・編集・メモ・focus)の共通の部品。形は Figma に無いので仮。
// - 上の行: 左に種類、右上に ×(Figma 決定版どおり)
// - 一番下の段(画面の下に固定): 左端に delete、右端に save(黒い四角)。間に done・dropped・pause
// - 必須の欄が足りないときは、その欄のすぐ下に赤い字で理由
// - 変更があるのに閉じようとしたら「変更を捨てますか」
import { useEffect, type ReactNode } from 'react'
import { Icon } from './Icon'
import './sheet-parts.css'

export function SheetHead({ kicker, onClose, className = 'add' }: { kicker: string; onClose: () => void; className?: string }) {
  return (
    <div className={`${className}-head`}>
      <p className={`${className}-kicker`}>{kicker}</p>
      <button className={`${className}-close`} aria-label="close" onClick={onClose}>
        <Icon name="x" color="sub" />
      </button>
    </div>
  )
}

/**
 * 一番下の段。中身が長くてもいつも見えるよう画面の下に固定する(キーボードが出ている間はそのすぐ上)。
 * delete は左端に置いて save から離す。children(done・dropped・pause)は delete の右に並ぶ。
 * save は ⌘(Ctrl)+Enter でも押せる(Sheet.tsx)
 */
export function SheetFoot({ onSave, onDelete, canSave = true, children }: { onSave: () => void; onDelete?: () => void; canSave?: boolean; children?: ReactNode }) {
  return (
    <div className="sheet-foot">
      <div className="sheet-foot-left">
        {onDelete && (
          <button className="detail-state" onClick={onDelete}>
            <Icon name="trash" color="sub" />
            <span>delete</span>
          </button>
        )}
        {children}
      </div>
      {/* canSave が false(必須の欄が欠けている)なら、押せば理由を出すが ⌘(Ctrl)+Enter では何もしない */}
      <button className="sheet-save" data-save={canSave ? '' : 'blocked'} onClick={onSave}>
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

export function DiscardConfirm({ open, onCancel, onDiscard }: { open: boolean; onCancel: () => void; onDiscard: () => void }) {
  // 開いたら「cancel」に手を置く(Enter でうっかり捨てない)
  useEffect(() => {
    if (open) document.querySelector<HTMLButtonElement>('.discard-cancel')?.focus()
  }, [open])
  if (!open) return null
  return (
    <div className="discard-root">
      <div className="discard-dim" onClick={onCancel} aria-hidden />
      <div className="discard" role="alertdialog" aria-modal="true" aria-label="変更を捨てますか">
        <p className="discard-text">変更を捨てますか</p>
        <div className="discard-buttons">
          <button className="discard-cancel" onClick={onCancel}>
            cancel
          </button>
          <button className="discard-ok" onClick={onDiscard}>
            discard
          </button>
        </div>
      </div>
    </div>
  )
}
