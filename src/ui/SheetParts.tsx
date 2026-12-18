// 保存ボタンのシート(詳細・編集・メモ・focus)の共通の部品。形は Figma に無いので仮。
// - 上の行: 左上に ×、その右に種類、右上に save(× はいつも左上、決める操作は右上)
// - 必須の欄が足りないときは、その欄のすぐ下に赤い字で理由
// - 変更があるのに閉じようとしたら「変更を捨てますか」
import { useEffect } from 'react'
import { Icon } from './Icon'
import './sheet-parts.css'

export function SheetHead({ kicker, onSave, onClose, className = 'add' }: { kicker: string; onSave: () => void; onClose: () => void; className?: string }) {
  return (
    <div className={`${className}-head sheet-head sheet-top`}>
      <button className={`${className}-close sheet-x`} aria-label="close" onClick={onClose}>
        <Icon name="x" color="sub" />
      </button>
      <p className={`${className}-kicker sheet-kicker`}>{kicker}</p>
      <button className="sheet-save" onClick={onSave}>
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
