// 数字が数え上がる(趣味の時間を足したとき、一覧の行で)。変わったときだけ動き、最初は動かない。
import { useLayoutEffect, useRef, useState } from 'react'
import { COUNT_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'

export function CountUp({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const shown = useRef(value)
  // 中の字は動かすときに書き換えるので、描くのは最初の値だけ
  const [first] = useState(() => format(value))
  useLayoutEffect(() => {
    const el = ref.current
    const from = shown.current
    if (!el || from === value) return
    if (!motionOK()) {
      shown.current = value
      el.textContent = format(value)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / COUNT_MS)
      const eased = 1 - (1 - p) ** 3
      shown.current = from + (value - from) * eased
      el.textContent = format(p < 1 ? shown.current : value)
      if (p < 1) raf = requestAnimationFrame(step)
      else shown.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, format])
  return (
    <p className={className} ref={ref}>
      {first}
    </p>
  )
}
