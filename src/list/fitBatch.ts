// 親が並んでいない子の2行目を、何行分もまとめて幅に収める。
// 幅を読むのは全部の行で先に、字を書くのは後でまとめる。1行ごとに読む・書くをくり返すと、行の数だけレイアウトの計算が走るため。
import { fitSub, subText, type SubParts } from './subFit'

/** 1行分。width は前に測ったときの幅(まだなら -1) */
export type Fit<E extends { clientWidth: number; textContent: string | null }> = { el: E; parts: SubParts; width: number }

/**
 * fits の字を、今の幅に収まる形にする。幅が前と同じ行は飛ばし(force なら測り直す)、字が今と同じなら書かない。
 * measurerOf は、その行の字の幅を測る関数を返す(測れなければ null で、縮めずに全部出す)
 */
export function fitAll<E extends { clientWidth: number; textContent: string | null }>(fits: readonly Fit<E>[], measurerOf: (el: E) => ((s: string) => number) | null, force = false) {
  const writes: { el: E; text: string }[] = []
  for (const f of fits) {
    const w = f.el.clientWidth
    if (!force && w === f.width) continue
    f.width = w
    const measure = w > 0 ? measurerOf(f.el) : null
    const text = subText(measure ? fitSub(f.parts, w, measure) : f.parts)
    if (text !== f.el.textContent) writes.push({ el: f.el, text })
  }
  for (const { el, text } of writes) el.textContent = text
}
