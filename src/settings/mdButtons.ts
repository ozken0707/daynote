// メモのボタンに出す4つ。端末ごとに持つ(見た目 appearance.ts と同じ持ち方)。元の4つのときは何も書かない
import { useSyncExternalStore } from 'react'
import { MD_ACTIONS, type MdAction } from '../ui/mdEdit'

const KEY = 'daynote.mdButtons'
export const FOUR: readonly MdAction[] = ['list', 'numbers', 'bold', 'link']

/** 端末に書いてある字を読む。読めない・知らない名前・同じものが2つ・4つでないときは、元の4つ */
export function parseFour(raw: string | null): readonly MdAction[] {
  const names = raw?.split(',') ?? []
  const ok = names.length === FOUR.length && new Set(names).size === names.length && names.every((n) => (MD_ACTIONS as readonly string[]).includes(n))
  return ok ? (names as MdAction[]) : FOUR
}

/** slot 番目(0から)に入れる。もうほかの枠に入っていれば、2つの場所を入れ替える */
export function putInSlot(four: readonly MdAction[], slot: number, action: MdAction): MdAction[] {
  return four.map((a, k) => (k === slot ? action : a === action ? four[slot] : a))
}

export const isFirstFour = (four: readonly MdAction[]) => four.join() === FOUR.join()

const listeners = new Set<() => void>()
let shown: { raw: string | null; four: readonly MdAction[] } | null = null

export function getFour(): readonly MdAction[] {
  const raw = localStorage.getItem(KEY)
  if (shown?.raw !== raw || !shown) shown = { raw, four: parseFour(raw) }
  return shown.four
}

export function setFour(four: readonly MdAction[]) {
  if (isFirstFour(four)) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, four.join())
  listeners.forEach((fn) => fn())
}

/** 今の4つ。設定で替えたら描き直す */
export function useMdFour(): readonly MdAction[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    getFour,
    () => FOUR,
  )
}
