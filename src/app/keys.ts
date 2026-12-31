// パソコンのキー操作(仕様書の決まりは本人の依頼 2026-12-21)。
// 一覧の画面: Control+N で追加シート、Control+T・W・A・M で今日・week・すべて・メモ(タブを押したときと同じ)。
// シート: ⌘(Ctrl)+Enter で save を押したのと同じ(必須の欄が欠けていれば赤い字)。
// メモと focus を打つ欄: ⌘B・⌘I・⌘K で太字・斜体・リンク(mdTools)。
// どれも日本語の変換中は反応しない。一覧のキーは、字を打てる所にカーソルがあるとき・シートが開いているとき・押しっぱなしの2回目以降も反応しない。
import type { Tab } from '../list/tabOrder'

export type KeyLike = {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat?: boolean
  isComposing?: boolean
  keyCode?: number
}

export type ListKey = 'add' | Tab

const LIST_KEYS: Record<string, ListKey> = { n: 'add', t: 'today', w: 'week', a: 'all', m: 'memo' }

/** 押した字(日本語入力がオンでも、キーの場所 KeyN などから読む) */
function letterOf(e: KeyLike) {
  const m = e.code?.match(/^Key([A-Z])$/)
  return m ? m[1].toLowerCase() : e.key.toLowerCase()
}

/** 日本語の変換中か(変換を確定する Enter は Safari だと isComposing が false で keyCode 229) */
export const composing = (e: KeyLike) => !!e.isComposing || e.keyCode === 229

/**
 * 一覧の画面のキー。Control だけを押しながら N・T・W・A・M(⌘・option・shift が一緒なら反応しない)。
 * typing: 字を打てる所にカーソルがある(Mac の入力欄の中の Control+A などはそのまま)。sheetOpen: シートが開いている
 */
export function listKey(e: KeyLike, ctx: { typing: boolean; sheetOpen: boolean }): ListKey | null {
  if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null
  if (e.repeat || e.isComposing || ctx.typing || ctx.sheetOpen) return null
  return LIST_KEYS[letterOf(e)] ?? null
}

/**
 * メモと focus を打つ欄の、行の中の記法のキー。Mac は ⌘ だけで受け、Control では受けない
 * (Control+B・K は Mac の入力欄で前から、カーソルを戻す・行の残りを消す働きがある)。Mac 以外は Ctrl
 */
export function mdKey(e: KeyLike, mac: boolean): 'bold' | 'italic' | 'link' | null {
  const [on, other] = mac ? [e.metaKey, e.ctrlKey] : [e.ctrlKey, e.metaKey]
  if (!on || other || e.altKey || e.shiftKey || e.repeat || composing(e)) return null
  return ({ b: 'bold', i: 'italic', k: 'link' } as const)[letterOf(e)] ?? null
}

/** シートの save: ⌘ か Control を押しながら Enter(メモ欄と同じ)。変換中と押しっぱなしの2回目以降は反応しない */
export function isSaveKey(e: KeyLike) {
  return e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.repeat && !composing(e)
}

/**
 * ⌘(Ctrl)+Enter で save を押すか。押せないボタン(追加シートの題名が空など)と、捨てるかを聞いている間は押さない。
 * 必須の欄が欠けているときは押す(save を押したときと同じく赤い字で理由が出る)
 */
export function saveKeyPresses(s: { hasButton: boolean; disabled: boolean; confirming: boolean }) {
  return s.hasButton && !s.disabled && !s.confirming
}

/**
 * 「消しますか」「変更を捨てますか」の窓が、下のシートより先に受けるキー。Esc は cancel と同じ、⌘(Ctrl)+Enter は何もしない
 * (押しっぱなしの2回目以降も下のシートへ渡さない)。ほかのキーは null(そのまま)
 */
export function confirmKey(e: KeyLike): 'cancel' | 'ignore' | null {
  if (e.key === 'Escape') return 'cancel'
  return e.key === 'Enter' && (e.metaKey || e.ctrlKey) ? 'ignore' : null
}

/** 字を打てる所か(入力欄・メモ欄・選ぶ欄・字を直せる所) */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type)
  }
  return (el as HTMLElement).isContentEditable === true
}

/** 設定の keys のページに並べる(パソコンだけ)。lists は一覧の画面、sheets はシートの中、writing はメモと focus を打つ欄で効く(字下げはメモと、focus の題名の中身だけ) */
export const KEY_GUIDE: { heading: string; keys: { keys: string; name: string }[] }[] = [
  {
    heading: 'lists',
    keys: [
      { keys: '⌃N', name: 'add' },
      { keys: '⌃T', name: 'today' },
      { keys: '⌃W', name: 'week' },
      { keys: '⌃A', name: 'all' },
      { keys: '⌃M', name: 'memo' },
    ],
  },
  {
    heading: 'sheets',
    keys: [
      { keys: '⌘↩', name: 'save' },
      { keys: 'esc', name: 'close' },
    ],
  },
  {
    heading: 'writing',
    keys: [
      { keys: '⌘B', name: 'bold' },
      { keys: '⌘I', name: 'italic' },
      { keys: '⌘K', name: 'link' },
      { keys: '⇥', name: 'indent' },
      { keys: '⇧⇥', name: 'outdent' },
    ],
  },
]
