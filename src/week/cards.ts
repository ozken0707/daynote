// week の時間割の札: どれを残し、どれを外すか(動きは WeekTable.tsx)。閉じる動きの間だけ、前の札を closing で残す。

/** by: 札を出したもの。focus はキーボードで移ったとき(移った先を見せるスクロールでは消さない) */
export type Shown = { id: string; by: 'press' | 'hover' | 'focus' }
/** 出ている札。closing は閉じる動きの途中で、押せない。closing でないものは、いつも1枚まで */
export type Card = Shown & { closing: boolean }

export const openCard = (cards: readonly Card[]) => cards.find((c) => !c.closing)

/** 出ている札を閉じる。moves でなければ(視差効果を減らす)、すぐ外す */
export function closeCard(cards: readonly Card[], moves: boolean): readonly Card[] {
  if (!moves) return cards.length ? [] : cards
  return openCard(cards) ? cards.map((c) => (c.closing ? c : { ...c, closing: true })) : cards
}

/** その札を出し、ほかは閉じる。閉じている途中の同じ札は、作り直さずに開き直す(いまの位置から続けるため) */
export function showCard(cards: readonly Card[], next: Shown, moves: boolean): readonly Card[] {
  const card = { ...next, closing: false }
  const others = closeCard(cards, moves)
  return others.some((c) => c.id === next.id) ? others.map((c) => (c.id === next.id ? card : c)) : [...others, card]
}

/** 閉じ終わった札を外す。その間に開き直していたら残す */
export const dropCard = (cards: readonly Card[], id: string) => cards.filter((c) => c.id !== id || !c.closing)

/** 予定が消えた札は、動かさずに外す */
export function keepCards(cards: readonly Card[], has: (id: string) => boolean): readonly Card[] {
  return cards.every((c) => has(c.id)) ? cards : cards.filter((c) => has(c.id))
}
