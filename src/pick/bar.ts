// まとめて選ぶときの下の段: いつまで残し、いつ外すか(動きは SelectParts.tsx の SelectBar)。

/** 出ている段。closing は下がる動きの途中で、件数は閉じる前のまま止め、押せない。null なら段は無い */
export type Bar = { count: number; closing: boolean } | null

/** 選んでいるか(active)と件数から、次の段を決める。moves でなければ、終えたらすぐ外す */
export function nextBar(bar: Bar, active: boolean, count: number, moves: boolean): Bar {
  if (active) return bar && !bar.closing && bar.count === count ? bar : { count, closing: false }
  if (!bar || bar.closing) return bar
  return moves ? { count: bar.count, closing: true } : null
}

/** 下がり終わった。その間にもう一度選び始めていたら残す */
export const closedBar = (bar: Bar): Bar => (bar?.closing ? null : bar)
