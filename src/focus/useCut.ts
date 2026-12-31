// focus の中身を10行で切る。折り返したあとの行は描かないと分からないので、描く前(layout effect)に測り、その場で高さと「あとN行」を決める。
// 「あとN行」と「短く戻す」の動きもここ。題名の列のほうが長いと欄全体の高さは変わらないので、中身の箱を動かす。
// 状態にして描き直すと、たたむ・開くの動きが切る前の高さを測ってしまうので、要素に直接書く。
import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { motionOK } from '../ui/motion'
import { boxOf, foldMs, pinPage, seenSpan } from '../ui/seen'
import { cutOf, textLines, type Glyphs } from './view'

/** onCut: 切るかどうかと高さが決まった直後(中身の箱を動かし始める前)に呼ぶ。欄全体も一緒に動くなら、その時間を返す(同時に終える) */
export function useCut(body: string, openAll: boolean, onCut: () => number | undefined) {
  const cutRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  /** 押した瞬間に見えていた、中身の箱(ボタンまで)の高さ */
  const from = useRef<number | null>(null)
  const running = useRef<Animation | null>(null)
  const cutDone = useEffectEvent(onCut)

  useLayoutEffect(() => {
    const el = cutRef.current
    const more = moreRef.current
    const inner = el?.firstElementChild
    if (!el || !more || !inner) return
    const apply = () => {
      const top = inner.getBoundingClientRect().top
      const cut = cutOf(textLines(glyphsIn(inner, top), parseFloat(getComputedStyle(inner).lineHeight)))
      const height = cut && !openAll ? cut.height : null
      el.style.height = height === null ? '' : `${height}px`
      more.hidden = !cut
      more.textContent = !cut ? '' : openAll ? '短く戻す' : `あと${cut.rest}行`
      // 切った下のリンクと四角には、Tab で移らない
      for (const x of inner.querySelectorAll<HTMLElement>('a, button')) {
        if (height !== null && x.getBoundingClientRect().top - top >= height) x.tabIndex = -1
        else x.removeAttribute('tabindex')
      }
    }
    const before = from.current
    from.current = null
    if (before !== null) running.current?.cancel()
    apply()
    const ms = cutDone()
    if (before !== null && motionOK()) running.current = slide(rightRef.current!, el, before, openAll, ms)
    // 幅が変わったとき・フォントが読めたとき(中身が変わったときは、この effect がやり直される)
    const ro = new ResizeObserver(apply)
    ro.observe(inner)
    document.fonts.addEventListener('loadingdone', apply)
    return () => {
      ro.disconnect()
      document.fonts.removeEventListener('loadingdone', apply)
    }
  }, [body, openAll])

  /** 押した直後、形を変える前に呼ぶ */
  const press = () => {
    from.current = rightRef.current && boxOf(rightRef.current).height
    pinPage()
  }
  return { cutRef, moreRef, rightRef, press }
}

/**
 * 開く: 箱の下の端が下りて、行とボタンが見えてくる。短く戻す: 切る所が上がり、ボタンも一緒に上がる(切った行は縮み終わるまで見える)。
 * from は見えていた箱の高さ。形はもう終わりのものになっている
 */
function slide(right: HTMLElement, cut: HTMLElement, from: number, openAll: boolean, ms?: number): Animation | null {
  const all = boxOf(right)
  const part = boxOf(cut)
  const [a, b] = openAll
    ? seenSpan({ from, to: all.height, top: all.top, screen: innerHeight })
    : seenSpan({ from: Math.max(part.height, from - (all.height - part.height)), to: part.height, top: part.top, screen: innerHeight })
  if (a === b) return null
  const el = openAll ? right : cut
  return el.animate([{ height: `${a}px`, overflow: 'hidden' }, { height: `${b}px`, overflow: 'hidden' }], { duration: ms ?? foldMs(a, b), easing: 'ease' })
}

/** 中の字が置かれた四角(top からの位置)。幅の無いもの(折り返しの空白・改行)は数えない */
function glyphsIn(root: Element, top: number): Glyphs[] {
  const out: Glyphs[] = []
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walk.nextNode()) {
    range.selectNodeContents(walk.currentNode)
    for (const r of range.getClientRects()) if (r.width > 0) out.push({ top: r.top - top, bottom: r.bottom - top })
  }
  return out
}
