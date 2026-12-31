// 2列(900px 以上)のとき: 短い列を画面に止め、長い列と同時に終わるようにする(今日・week・すべてで同じ)。
import { useCallback, useLayoutEffect, useRef } from 'react'
import { COLS } from '../ui/media'

/** ページの一番上から見た本来の位置。タブを切り替えてすべっている途中でも、動き(transform)の分を含まない */
export function pageTop(el: HTMLElement | null) {
  let top = 0
  for (let e = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop
  return top
}

/** 今の画面の列の、止める位置を決め直す関数 */
const placers = new Set<() => void>()
/** 列の高さを変えた直後に、終わりの場所を測るために呼ぶ(ふつうは次の描画の前に自動で決まる) */
export const placeColumns = () => placers.forEach((place) => place())

/** placeNow: 列の高さが変わった直後に、止める位置をその場で決め直す(ふつうは次の描画の前に自動で決まる) */
export function useColumns(dep: unknown) {
  const leftRef = useRef<HTMLDivElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  const placeRef = useRef(() => {})
  useLayoutEffect(() => {
    const cols = [leftRef.current, rightRef.current].filter((c): c is HTMLDivElement => !!c)
    const pc = matchMedia(COLS)
    // 列の下の端が画面の下(余白48px)に来たら止める。最後は長い列と下の端がそろう。
    // 最初の位置より下へは押し下げない
    const place = () => {
      for (const c of cols) {
        if (!pc.matches) {
          c.style.top = ''
          continue
        }
        const listTop = pageTop(c.parentElement)
        c.style.top = `${Math.min(listTop, innerHeight - c.offsetHeight - 48)}px`
      }
    }
    placeRef.current = place
    placers.add(place)
    place()
    const ro = new ResizeObserver(place)
    cols.forEach((c) => ro.observe(c))
    addEventListener('resize', place)
    return () => {
      placers.delete(place)
      ro.disconnect()
      removeEventListener('resize', place)
    }
  }, [dep])
  const placeNow = useCallback(() => placeRef.current(), [])
  return { leftRef, rightRef, placeNow }
}
