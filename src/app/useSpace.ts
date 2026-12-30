// 表(カレンダーと week の時間割)の大きさを決めるもと: 方眼と表の置き方(placeGrid.ts)と、窓の高さ。変わったら描き直す。
import { useLayoutEffect, useState } from 'react'
import { ASIDE, matches, SIDE } from '../ui/media'
import { gridNow } from './placeGrid'

const read = () => ({ grid: gridNow(), height: innerHeight, side: matches(SIDE), aside: matches(ASIDE) })

export function useSpace() {
  const [space, setSpace] = useState(read)
  useLayoutEffect(() => {
    const update = () =>
      setSpace((s) => {
        const next = read()
        return next.grid === s.grid && next.height === s.height && next.side === s.side && next.aside === s.aside ? s : next
      })
    update()
    // 置き方は、ここより先に決め直してある(main.tsx の startGrid)
    addEventListener('resize', update)
    return () => removeEventListener('resize', update)
  }, [])
  return space
}
