// 子をたたむ動き(KidsFold)と、行がすべる動き(MovingItems)を二重に動かさないための約束。
// たたむ間の行の位置は高さの変わりが決めるので、MovingItems は位置を覚え直すだけにする。

/** 並びの箱 → 今の位置を覚え直す関数(MovingItems が登録する) */
const boxes = new WeakMap<Element, () => void>()

export const watchBox = (box: Element, remember: () => void) => void boxes.set(box, remember)

/** el を囲む並びの箱に、今の位置を覚え直させる(次に描き直したときに、開閉の分をすべらせない) */
export function rememberAbove(el: Element) {
  for (let p = el.parentElement; p; p = p.parentElement) boxes.get(p)?.()
}

/** 高さを動かしている間、箱に付ける印 */
export const FOLDING = 'folding'

/** 中で子をたたむ・開く動きの途中か */
export const isFolding = (box: Element) => !!box.querySelector(`.${FOLDING}`)
