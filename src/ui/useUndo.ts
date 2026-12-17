// 「元に戻す」の帯に出すものを持つ。undo が無いものは、理由を知らせるだけの帯(同じ形・同じ5秒)。
import { useCallback, useRef, useState } from 'react'

export type UndoItem = { id: number; text: string; undo?: () => void }

/** 出すものを1つだけ持つ。新しいものを出すと前のものは消える */
export function useUndo() {
  const [item, setItem] = useState<UndoItem | null>(null)
  const seq = useRef(0)
  const show = useCallback((text: string, undo?: () => void) => setItem({ id: ++seq.current, text, undo }), [])
  // 帯の時計が描き直しのたびに戻らないよう、同じ関数を渡す
  const clear = useCallback(() => setItem(null), [])
  return { item, show, clear }
}

