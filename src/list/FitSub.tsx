// 親が並んでいない子の2行目。表示の幅を測り、はみ出すときは親の名前、次にテーマを「…」で縮める(種類は残す)。
// 測り直すのは、2行目の幅が変わったときと字が変わったときだけ(とフォントを読み終えたとき)
import { useLayoutEffect, useRef } from 'react'
import { fitSub, subText, type SubParts } from './subFit'

let canvas: CanvasRenderingContext2D | null = null
function measurer(el: HTMLElement) {
  canvas ??= document.createElement('canvas').getContext('2d')
  const ctx = canvas
  if (!ctx) return null
  const cs = getComputedStyle(el)
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const spacing = parseFloat(cs.letterSpacing) || 0
  return (s: string) => ctx.measureText(s).width + spacing * Array.from(s).length
}

export function FitSub({ parts }: { parts: SubParts }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const full = subText(parts)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let width = -1
    const fit = (force = false) => {
      const w = el.clientWidth
      if (!force && w === width) return
      width = w
      const measure = measurer(el)
      // 字は React に任せず、ここで書き換える(字が変われば作り直されてまた測る)
      el.textContent = measure && w > 0 ? subText(fitSub(parts, w, measure)) : full
    }
    fit()
    const ro = new ResizeObserver(() => fit())
    ro.observe(el)
    let live = true
    document.fonts?.ready.then(() => live && fit(true))
    return () => {
      live = false
      ro.disconnect()
    }
    // parts の中身(字)が変わったときだけ測り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts.lead, parts.mid, parts.tail])
  return (
    <p className="row-sub fit" ref={ref} title={full}>
      {full}
    </p>
  )
}
