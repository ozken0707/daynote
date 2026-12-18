// 「元に戻す」の帯に出すものを持つ。undo が無いものは、理由を知らせるだけの帯(同じ形・同じ5秒)。
import { useCallback, useEffect, useRef, useState } from 'react'
import { onNotice } from './notice'

export type UndoItem = { id: number; text: string; undo?: () => void }

/** 帯を消すとき: id を渡したら、その帯がまだ出ているときだけ消す(前の帯が消え終わったときに、あとから出した帯を消さない) */
export function afterClear(cur: UndoItem | null, id?: number): UndoItem | null {
  return id === undefined || cur?.id === id ? null : cur
}

/** 出すものを1つだけ持つ。新しいものを出すと前のものは消える */
export function useUndo() {
  const [item, setItem] = useState<UndoItem | null>(null)
  const seq = useRef(0)
  const show = useCallback((text: string, undo?: () => void) => setItem({ id: ++seq.current, text, undo }), [])
  // 帯の時計が描き直しのたびに戻らないよう、同じ関数を渡す。
  // id を渡したら、その帯がまだ出ているときだけ消す(前の帯が薄く消え終わったときに、あとから出した帯を消さない)
  const clear = useCallback((id?: number) => setItem((cur) => afterClear(cur, id)), [])
  // 画面をまたぐ知らせ(同期で置き換わったとき・設定の中で消したときなど)も同じ帯に出す
  useEffect(() => onNotice((text, undo) => show(text, undo)), [show])
  return { item, show, clear }
}

