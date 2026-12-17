// 完了した行は、ペンの線を引き終わってから少しあとに一番下へ移す。その間は見出しの中の並びを止めておく。
import { useCallback, useRef, useState } from 'react'
import { motionOK, PEN_MS, SINK_AFTER_PEN_MS } from '../today/motion'

export function useHold() {
  const [held, setHeld] = useState<Record<string, string[]>>({})
  const timers = useRef<Record<string, number>>({})
  const release = useCallback((name: string) => {
    clearTimeout(timers.current[name])
    setHeld((h) => {
      if (!(name in h)) return h
      const n = { ...h }
      delete n[name]
      return n
    })
  }, [])
  const hold = useCallback(
    (name: string, keys: string[]) => {
      if (!motionOK()) return
      setHeld((h) => (h[name] ? h : { ...h, [name]: keys }))
      clearTimeout(timers.current[name])
      timers.current[name] = window.setTimeout(() => release(name), PEN_MS + SINK_AFTER_PEN_MS)
    },
    [release],
  )
  /** 止めている間は、止めたときの並びのまま返す */
  const order = useCallback(
    <T,>(name: string, list: T[], keyOf: (x: T) => string): T[] => {
      const keys = held[name]
      if (!keys) return list
      const at = (x: T) => {
        const i = keys.indexOf(keyOf(x))
        return i < 0 ? keys.length : i
      }
      return [...list].sort((a, b) => at(a) - at(b))
    },
    [held],
  )
  return { hold, release, order }
}
