// 今日画面で見ている focus の題名。端末ごとに覚える。書く画面で save したときも、ここへ知らせる。
import { useSyncExternalStore } from 'react'
import { readRef, type TopicRef } from './view'

const KEY = 'daynote.focusTopic'
const listeners = new Set<() => void>()
/** 端末に残せないときも、開いている間は覚えておく */
let raw: string | null | undefined

function read(): string | null {
  if (raw === undefined) {
    try {
      raw = localStorage.getItem(KEY)
    } catch {
      raw = null
    }
  }
  return raw
}

export function rememberTopic(ref: TopicRef) {
  const next = JSON.stringify(ref)
  if (read() === next) return
  raw = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // 残せなければ、次に開いたときは一番上の題名
  }
  listeners.forEach((fn) => fn())
}

export function useSeenTopic(): TopicRef | null {
  return readRef(
    useSyncExternalStore((fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    }, read),
  )
}
