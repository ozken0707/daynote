// 今日画面の予定の開閉: 行をいつまで残し、いつ外すか(使うのは useHeadPlans.ts、動きは useHeadMotion.ts)。

/** 開いている日と形(key)。closing は閉じる動きの途中で、行は残すが押せない。null なら行は無い */
export type Head = { key: string; closing: boolean } | null

/** 押したとき。閉じている途中なら、同じ行を開き直す。moves でなければ、すぐ外す */
export function toggleHead(head: Head, key: string, moves: boolean): Head {
  if (!head || head.key !== key || head.closing) return { key, closing: false }
  return moves ? { key, closing: true } : null
}

/** 日か形が変わったとき・開くものが無くなったときは、閉じている途中でもすぐ外す */
export const keepHead = (head: Head, key: string, can: boolean): Head => (head?.key === key && can ? head : null)

/** 閉じ終わった。その間に開き直していたら残す */
export const closedHead = (head: Head): Head => (head?.closing ? null : head)
