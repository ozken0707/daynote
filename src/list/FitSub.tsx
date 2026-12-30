// 親が並んでいない子の2行目。表示の幅を測り、はみ出すときは親の名前、次にテーマを「…」で縮める(種類は残す)。
// 測り直すのは、2行目の幅が変わったときと字が変わったときだけ(とフォントを読み終えたとき)。測るのも書くのも、出ている行をまとめて1回で(fitBatch.ts)
import { useLayoutEffect, useRef } from 'react'
import { fitAll, type Fit } from './fitBatch'
import { subText, type SubParts } from './subFit'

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

type RowFit = Fit<HTMLElement>
/** 今出ている行 */
const shown = new Map<Element, RowFit>()
/** 出たばかりか字が変わって、まだ測っていない行 */
const fresh = new Set<RowFit>()
let resize: ResizeObserver | null = null

/** 同じ描き直しで出た行を、描く前にまとめて測る(React が画面を書き終えたあとの microtask。まだ描かれていない) */
function fitFresh() {
  const fits = [...fresh]
  fresh.clear()
  if (!fits.length) return
  fitAll(fits, measurer)
  // 読み終えていないフォントがあれば(測ったことで読み始めたものも)、読み終えてから測り直す
  if (document.fonts?.status === 'loading') document.fonts.ready.then(() => fitAll(fits.filter((f) => shown.get(f.el) === f), measurer, true))
}

function watch(fit: RowFit) {
  resize ??= new ResizeObserver((entries) => fitAll(entries.flatMap((e) => shown.get(e.target) ?? []), measurer))
  shown.set(fit.el, fit)
  resize.observe(fit.el)
  if (!fresh.size) queueMicrotask(fitFresh)
  fresh.add(fit)
  return () => {
    shown.delete(fit.el)
    fresh.delete(fit)
    resize?.unobserve(fit.el)
  }
}

export function FitSub({ parts }: { parts: SubParts }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const full = subText(parts)
  useLayoutEffect(() => {
    // 字は React に任せず、測ったあとに書き換える(字が変われば作り直されてまた測る)
    if (ref.current) return watch({ el: ref.current, parts, width: -1 })
    // parts の中身(字)が変わったときだけ測り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts.lead, parts.mid, parts.tail])
  return (
    <p className="row-sub fit" ref={ref} title={full}>
      {full}
    </p>
  )
}
