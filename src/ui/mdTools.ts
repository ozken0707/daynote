// Markdown のボタンとキーを、字を打つ欄につなぐ。欄には data-md を付け、欄をふくむ箱の ref を渡す。
// 書き換える中身は mdEdit が決め、ここでは「今の字を読む・書く・効いているボタンを覚える」だけをする。
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { composing as composingKey, mdKey } from '../app/keys'
import { activeActions, enterLine, inTitleLine, runAction, shiftLines, type Edit, type Field, type MdAction } from './mdEdit'
import { revealCaret } from './caret'
import { watchKeyboard } from './keyboard'
import { matches, SIDE } from './media'

/** memo: 開いたメモの本文、memo-new: 新しいメモ(1行目が # で始まれば題名)、focus: 1行ずつの欄(Enter と Tab は続けない) */
export type MdField = 'memo' | 'memo-new' | 'focus'
type FieldEl = HTMLTextAreaElement | HTMLInputElement

const isMac = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform)

const read = (el: FieldEl): Field => ({ text: el.value, start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 })

/** 欄を書き換える。⌘Z で1回で戻せるよう、打ったのと同じ形(execCommand)で1回で書く */
function write(el: FieldEl, e: Edit) {
  if (e.from !== e.to || e.insert) {
    el.setSelectionRange(e.from, e.to)
    const done = e.insert ? document.execCommand('insertText', false, e.insert) : document.execCommand('delete')
    if (!done) {
      el.setRangeText(e.insert, e.from, e.to, 'end')
      el.dispatchEvent(new InputEvent('input', { bubbles: true }))
    }
  }
  el.setSelectionRange(e.start, e.end)
  // 欄の高さが決まってから(描き直しのあと)
  if (el instanceof HTMLTextAreaElement) requestAnimationFrame(() => el.isConnected && revealCaret(el))
}

type Shown = { field: MdField | null; title: boolean; active: readonly MdAction[] }
const NONE: Shown = { field: null, title: false, active: [] }

export type MdTools = Shown & {
  /** 押せるか(欄にカーソルがあり、題名の行でない) */
  usable: boolean
  /** ⋯ の一覧が開いているか */
  more: boolean
  setMore: (open: boolean) => void
  run: (a: MdAction) => void
}

export function useMdTools(root: RefObject<HTMLElement | null>): MdTools {
  const [shown, setShown] = useState<Shown>(NONE)
  const [more, setMoreState] = useState(false)
  const moreRef = useRef(false)
  const composing = useRef(false)

  const setMore = useCallback((open: boolean) => {
    moreRef.current = open
    setMoreState(open)
  }, [])

  /** 今カーソルのある欄 */
  const current = useCallback((): FieldEl | null => {
    const el = document.activeElement
    return el instanceof HTMLElement && el.dataset.md && root.current?.contains(el) ? (el as FieldEl) : null
  }, [root])

  /** 出ている物を、今の欄とカーソルに合わせる */
  const sync = useCallback(() => {
    const el = current()
    let next = NONE
    if (el) {
      const f = read(el)
      const title = el.dataset.md === 'memo-new' && inTitleLine(f)
      next = { field: el.dataset.md as MdField, title, active: title ? [] : activeActions(f) }
    }
    if (next.field === null || next.title) setMore(false)
    setShown((s) => (s.field === next.field && s.title === next.title && s.active.join() === next.active.join() ? s : next))
  }, [current, setMore])

  const run = useCallback(
    (action: MdAction) => {
      const el = current()
      if (!el) return
      // 変換の途中なら、先に確定させてから書く(途中の字が消えたり二重になったりしないように)
      if (composing.current) {
        el.blur()
        el.focus({ preventScroll: true })
      }
      const f = read(el)
      if (el.dataset.md === 'memo-new' && inTitleLine(f)) return
      const e = runAction(f, action)
      if (e) write(el, e)
      sync()
    },
    [current, sync],
  )

  // 字が変わって描き直したあと。input では受けない(React が字を受け取る前に描き直すと、打った字が元に戻る)
  useEffect(() => {
    const id = requestAnimationFrame(sync)
    return () => cancelAnimationFrame(id)
  })

  useEffect(() => {
    const box = root.current
    if (!box) return
    /** 押している途中か。外を押して欄からカーソルが外れたとき、離すまで待つ(先に列が消えると、下の物がずれて押せない) */
    let pressing = false
    let shiftEnter = false
    const onPress = () => {
      pressing = true
    }
    const onRelease = () => {
      pressing = false
      setTimeout(sync)
    }
    const onLeave = () => {
      if (!pressing) sync()
    }
    const onSelection = () => {
      if (current()) sync()
    }
    const listField = () => {
      const el = current()
      return el && el.dataset.md !== 'focus' && !(el.dataset.md === 'memo-new' && inTitleLine(read(el))) ? el : null
    }

    const onKeyDown = (e: KeyboardEvent) => {
      shiftEnter = e.key === 'Enter' && e.shiftKey
      if (composingKey(e)) return
      if (e.key === 'Escape' && moreRef.current) {
        // 一覧だけを閉じる(シートは window で受けているので、伝えない)
        e.preventDefault()
        e.stopPropagation()
        return setMore(false)
      }
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const el = listField()
        const edit = el && shiftLines(read(el), e.shiftKey ? -1 : 1)
        if (!edit) return
        e.preventDefault()
        if (edit !== 'stop') write(el, edit)
        return
      }
      const action = current() && mdKey(e, isMac())
      if (!action) return
      e.preventDefault()
      run(action)
    }

    // Enter。Android では keydown に Enter が来ないことがあるので、改行が入る直前に受ける
    const onBeforeInput = (e: InputEvent) => {
      if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return
      if (e.isComposing || shiftEnter || !e.cancelable) return
      const el = listField()
      const edit = el && enterLine(read(el))
      if (!edit) return
      e.preventDefault()
      write(el, edit)
    }
    const onCompose = (e: Event) => {
      composing.current = e.type === 'compositionstart'
    }

    // キーボードだけを閉じたとき(スマホ)は、打つのをやめたとみなす
    let keyboard = 0
    const unwatch = watchKeyboard((px) => {
      if (keyboard > 0 && px === 0 && !matches(SIDE)) current()?.blur()
      keyboard = px
    })

    const presses = ['pointerdown', 'mousedown']
    const releases = ['pointerup', 'pointercancel', 'mouseup']
    for (const t of presses) addEventListener(t, onPress, true)
    for (const t of releases) addEventListener(t, onRelease, true)
    document.addEventListener('selectionchange', onSelection)
    box.addEventListener('focusin', sync)
    box.addEventListener('focusout', onLeave)
    box.addEventListener('keydown', onKeyDown)
    box.addEventListener('beforeinput', onBeforeInput)
    box.addEventListener('compositionstart', onCompose)
    box.addEventListener('compositionend', onCompose)
    return () => {
      unwatch()
      for (const t of presses) removeEventListener(t, onPress, true)
      for (const t of releases) removeEventListener(t, onRelease, true)
      document.removeEventListener('selectionchange', onSelection)
      box.removeEventListener('focusin', sync)
      box.removeEventListener('focusout', onLeave)
        box.removeEventListener('keydown', onKeyDown)
      box.removeEventListener('beforeinput', onBeforeInput)
      box.removeEventListener('compositionstart', onCompose)
      box.removeEventListener('compositionend', onCompose)
    }
  }, [root, current, sync, run, setMore])

  return { ...shown, usable: shown.field !== null && !shown.title, more, setMore, run }
}
