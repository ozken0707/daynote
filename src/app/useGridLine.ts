// 表(カレンダーと week の時間割)の上の端を、止まった方眼の横線に合わせる。ずらす量を --line-shift に入れ、形は CSS が決める。
// 計るのは、開いたとき・窓の幅が変わったとき・帯(電波なしなど)が出た/消えたとき。スクロールでは計らない。
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { pageTop } from '../list/useColumns'
import { lineShift } from './gridLine'
import { gridNow } from './placeGrid'

const bandHeight = () => parseFloat(document.documentElement.style.getPropertyValue('--band-h')) || 0

/** 一番上にいるときの、画面の上の端からの位置。すべっている途中の動き(transform)を含まず、帯は動き終わったあとの高さで数える */
const settledTop = (el: HTMLElement) => pageTop(el) - pageTop(el.closest<HTMLElement>('.screen')) + bandHeight()

/** offset: ref の上の端から、合わせる線までの、ずらす前の長さ。min: ずらしてよい一番小さい量(gridLine.ts の lineShift) */
export function useGridLine(ref: RefObject<HTMLElement | null>, min: number, offset: (el: HTMLElement) => number = () => 0) {
  const offsetRef = useRef(offset)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let band = bandHeight()
    const place = (smooth: boolean) => {
      // 帯が出る・消えるときだけ、帯と同じ0.2秒で動かす(status.css の body と同じ動き方)
      el.style.transition = smooth ? '--line-shift 0.2s ease' : 'none'
      el.style.setProperty('--line-shift', `${lineShift(settledTop(el) + offsetRef.current(el), min, gridNow().cell)}px`)
    }
    const onResize = () => place(false)
    const onBand = () => {
      if (bandHeight() === band) return
      band = bandHeight()
      place(true)
    }
    place(false)
    addEventListener('resize', onResize)
    const watch = new MutationObserver(onBand)
    watch.observe(document.documentElement, { attributeFilter: ['style'] })
    return () => {
      removeEventListener('resize', onResize)
      watch.disconnect()
    }
  }, [ref, min])
}
