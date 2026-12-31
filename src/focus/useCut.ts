// focus の中身を10行で切る。折り返したあとの行は描かないと分からないので、描く前(layout effect)に測り、その場で高さと「あとN行」を決める。
// 状態にして描き直すと、たたむ・開くの動きが切る前の高さを測ってしまうので、要素に直接書く。
import { useLayoutEffect, useRef } from 'react'
import { cutOf, textLines, type Glyphs } from './view'

export function useCut(body: string, openAll: boolean) {
  const cutRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)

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
    apply()
    // 幅が変わったとき・フォントが読めたとき(中身が変わったときは、この effect がやり直される)
    const ro = new ResizeObserver(apply)
    ro.observe(inner)
    document.fonts.addEventListener('loadingdone', apply)
    return () => {
      ro.disconnect()
      document.fonts.removeEventListener('loadingdone', apply)
    }
  }, [body, openAll])

  return { cutRef, moreRef }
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
