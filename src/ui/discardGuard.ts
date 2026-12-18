// 保存ボタンのシート(詳細・編集・メモ・focus)の × と、それと同じ閉じ方(Esc)。
// 変更があるときだけ「変更を捨てますか」と聞き、捨てるならその先(閉じる・親や子へ移る)へ進む。変更がなければすぐ進む。
import { useState } from 'react'

export function useDiscardGuard(dirty: boolean) {
  const [next, setNext] = useState<(() => void) | null>(null)
  return {
    asking: next !== null,
    /** 変更を捨ててよいか確かめてから go する */
    request: (go: () => void) => {
      if (next) return setNext(null) // 聞いている間にもう一度(Esc など)は、聞くのをやめる
      if (dirty) setNext(() => go)
      else go()
    },
    cancel: () => setNext(null),
    discard: () => {
      const go = next
      setNext(null)
      go?.()
    },
  }
}
