// まとめて日を変えるための、選ぶ状態。画面ごとに持ち、端末には書かない(別の画面へ移ると消える)。決まりは select.ts。
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { TaskRow } from '../today/sections'
import { allSelected, idsOf, keepVisible, pressAll, pressOne, selectable, type Selected, type Visible } from './select'
import { holdSelecting } from './selecting'

/** 選んでいる間の行。'off' は選べない行(薄くして押せない) */
export type RowSelect = { on: boolean; press: () => void } | 'off'
/** 選んでいる間の見出しの丸 */
export type HeadSelect = { on: boolean; press: () => void }

/** 2行に折り返すかが、丸の分だけ狭くなって変わらないよう、選び始める前の行数を覚えておく(使うのは week だけ。select.css) */
function keepLines() {
  for (const el of document.querySelectorAll<HTMLElement>('.page :is(.row-title, .row-sub)')) {
    el.style.setProperty('--lines', String(Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight))))
  }
}

/** visible: 今その画面に見えている選べるもの */
export function useSelect(visible: Visible) {
  const [stored, setSelected] = useState<Selected | null>(null)
  // 見えなくなったもの(たたんだ・別の端末で終わった・消えた)は、選びからも外す
  const selected = stored && keepVisible(stored, visible)
  if (selected !== stored) setSelected(selected)
  const active = selected !== null

  const seen = useRef(visible)
  useLayoutEffect(() => {
    seen.current = visible
  })
  const press = (change: (s: Selected) => Selected) => setSelected((s) => s && change(s))
  /** そのタスク(親なら見えている子も)を選んで始める。もう見えていなければ始めない */
  const start = (id: string) => {
    if (!seen.current.ids.includes(id)) return
    keepLines()
    // 行の中身が戻る動き(slide.ts)は、丸に変わったあとの形から続ける
    flushSync(() => setSelected(pressOne(new Set(), seen.current, id)))
  }
  const end = () => setSelected(null)

  useLayoutEffect(() => {
    if (!active) return
    // タブを移る前の写しに丸を残さないよう、すぐ描き直す
    return holdSelecting(() => flushSync(() => setSelected(null)))
  }, [active])
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      // シートが開いている(閉じる動きの間も)ときの Esc は、シートだけを閉じる。シートより先に見る(capture)
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('.sheet, .half-root')) return
      setSelected(null)
    }
    addEventListener('keydown', onKey, { capture: true })
    return () => removeEventListener('keydown', onKey, { capture: true })
  }, [active])

  return {
    active,
    /** 選んでいるもの(画面に出ている順) */
    ids: selected ? visible.ids.filter((id) => selected.has(id)) : [],
    start,
    end,
    /** 行に渡すもの。選んでいないときは無し */
    row: (r: TaskRow): RowSelect | undefined =>
      !selected ? undefined : selectable(r) ? { on: selected.has(r.id), press: () => press((s) => pressOne(s, seen.current, r.id)) } : 'off',
    /** 見出しに渡すもの。選んでいないとき・選べる行が無いときは無し */
    head: (rows: readonly TaskRow[]): HeadSelect | undefined => {
      const ids = selected ? idsOf(rows) : []
      if (!selected || !ids.length) return undefined
      return { on: allSelected(selected, ids), press: () => press((s) => pressAll(s, seen.current, ids)) }
    },
  }
}

export type Selecting = ReturnType<typeof useSelect>
