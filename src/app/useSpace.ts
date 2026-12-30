// 表(カレンダーと week の時間割)を置ける幅と窓の高さ。タブを切り替えてすべっている途中でも、動きの分を含まない。
import { useLayoutEffect, useState, type RefObject } from 'react'
import { ASIDE, matches, SIDE } from '../ui/media'
import { gridNow } from './placeGrid'

/** ページの左の端から見た本来の位置(動きの分を含まない) */
function pageLeft(el: HTMLElement) {
  let left = 0
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) left += e.offsetLeft
  return left
}

const measure = (el: HTMLElement | null) => {
  const side = matches(SIDE)
  const from = el ? pageLeft(el) : side ? 72 : 0
  return { from, to: el ? from + el.clientWidth : innerWidth, height: innerHeight, side, aside: matches(ASIDE), grid: gridNow() }
}

export function useSpace(ref: RefObject<HTMLElement | null>) {
  const [space, setSpace] = useState(() => measure(null))
  useLayoutEffect(() => {
    const update = () =>
      setSpace((s) => {
        const next = measure(ref.current)
        return JSON.stringify(s) === JSON.stringify(next) ? s : next
      })
    update()
    const ro = new ResizeObserver(update)
    if (ref.current) ro.observe(ref.current)
    addEventListener('resize', update)
    return () => {
      ro.disconnect()
      removeEventListener('resize', update)
    }
  }, [ref])
  return space
}
