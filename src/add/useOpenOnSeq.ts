import { useState } from 'react'

/**
 * 合図(数)が増えたら開く。Control+N・アイコンの add で、今出ている画面の追加シートを開く。
 * 画面を切り替えて新しく出たときは、その時の数から数える(前の合図で開き直さない)
 */
export function useOpenOnSeq(seq: number, open: () => void) {
  const [seen, setSeen] = useState(seq)
  if (seq !== seen) {
    setSeen(seq)
    open()
  }
}
