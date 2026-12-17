// パソコンの2列: 短い列を画面に止め、長い列と同時に終わるようにする(今日・すべてで同じ)。
import { useLayoutEffect, useRef } from 'react'

const PC_QUERY = '(min-width: 900px)'

export function useColumns(dep: unknown) {
  const leftRef = useRef<HTMLDivElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const cols = [leftRef.current, rightRef.current].filter((c): c is HTMLDivElement => !!c)
    const pc = matchMedia(PC_QUERY)
    // 列の下の端が画面の下(余白48px)に来たら止める。最後は長い列と下の端がそろう。
    // 最初の位置より下へは押し下げない
    const place = () => {
      for (const c of cols) {
        if (!pc.matches) {
          c.style.top = ''
          continue
        }
        const listTop = (c.parentElement?.getBoundingClientRect().top ?? 0) + scrollY
        c.style.top = `${Math.min(listTop, innerHeight - c.offsetHeight - 48)}px`
      }
    }
    place()
    const ro = new ResizeObserver(place)
    cols.forEach((c) => ro.observe(c))
    addEventListener('resize', place)
    return () => {
      ro.disconnect()
      removeEventListener('resize', place)
    }
  }, [dep])
  return { leftRef, rightRef }
}
