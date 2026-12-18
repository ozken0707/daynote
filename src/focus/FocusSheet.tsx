// focus 編集シート(Figma「focus編集シート 決定版」、決まりは仕様書「focus 編集シート」)。全画面、パソコンは真ん中の縦長。
// 行はいつも入力欄。追加の欄は一番上で、足した行も一番上に入る。右の × で消し、左のつまみをドラッグして並べ替える。
// # で始まる行は小見出し。save でまとめて focus.md に書いて閉じる(何も変えなければ書かない。全部消したら空の focus.md)。
// × は変更を捨てる(変更があれば聞く)。必須の欄は無い。
import { useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { isCommitEnter } from '../add/form'
import { makeId } from '../model/dates'
import type { FocusLine } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { focusOf, saveFocus } from '../sync/ops'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { dropIn, fadeOutGhost, motionOK } from '../ui/motion'
import { dropIndex, fromRows, isHeading, isRowEnter, move, toRows } from './rows'
import { useDiscardGuard } from '../ui/discardGuard'
import { DiscardConfirm, SheetFoot, SheetHead } from '../ui/SheetParts'
import '../add/add.css'
import './focus-sheet.css'

type Props = {
  open: boolean
  engine: SyncEngine
  onClose: () => void
}

export function FocusSheet({ open, engine, onClose }: Props) {
  const guard = useRef<(go: () => void) => void>((go) => go())
  // 開くたびに今の focus.md から作り直す
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((n) => n + 1)
  }
  // × ・Esc は変更を捨てて閉じる(変更があれば聞く)
  const close = () => guard.current(onClose)
  return (
    <Sheet open={open} onRequestClose={close} label="focus">
      <FocusEditor key={session} initial={focusOf(engine)} engine={engine} guardRef={guard} onClose={close} onSaved={onClose} />
    </Sheet>
  )
}

type Row = { key: string; text: string }
let seq = 0
const newKey = () => `f${++seq}-${makeId(new Date())}`

type EditorProps = {
  initial: FocusLine[]
  engine: SyncEngine
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  onSaved: () => void
}

function FocusEditor({ initial, engine, guardRef, onClose, onSaved }: EditorProps) {
  const [first] = useState(() => toRows(initial))
  const [rows, setRows] = useState<Row[]>(() => first.map((text) => ({ key: newKey(), text })))
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const draftRef = useRef<HTMLInputElement>(null)

  // 書く行。足す欄に打ったままの字も一番上の行として残す
  const texts = () => {
    const t = rows.map((r) => r.text)
    if (draft.trim()) t.unshift(draft)
    return t
  }
  const dirty = draft.trim() !== '' || rows.length !== first.length || rows.some((r, i) => r.text !== first[i])
  const discard = useDiscardGuard(dirty)
  useLayoutEffect(() => {
    guardRef.current = discard.request
  })

  // まとめて書いて閉じる(何も変えていなければ書かない)
  const onSave = () => {
    saveFocus(engine, fromRows(texts()))
      .then((wrote) => (wrote ? engine.push() : undefined))
      .catch((e) => console.error(e))
    onSaved()
  }

  // ---- 動き: 足した行は落ちて止まり、ほかの行はすべってよける(並べ替えで離した行は別) ----
  const tops = useRef(new Map<string, number>())
  const dropKey = useRef<string | null>(null)
  const settle = useRef<{ key: string; fromTop: number } | null>(null)
  const focusGrip = useRef<string | null>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const els = [...list.querySelectorAll<HTMLElement>('.fs-row')]
    // 並べ替えで離したとき: ほかの行はもうよけた位置にいるので、つまんだ行だけ今の場所から収める
    const s = settle.current
    settle.current = null
    if (s) {
      for (const el of els) {
        el.style.transition = 'none'
        el.style.transform = ''
        el.classList.remove('dragging')
      }
      const el = els.find((e) => e.dataset.key === s.key)
      if (el && motionOK()) {
        const delta = s.fromTop - el.getBoundingClientRect().top
        el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: MOVE_EASE })
      }
    }
    const next = new Map<string, number>()
    for (const el of els) {
      const key = el.dataset.key!
      next.set(key, el.offsetTop)
      if (s) continue
      const before = tops.current.get(key)
      if (before === undefined && dropKey.current === key) {
        dropKey.current = null
        dropIn(el, 0)
      } else if (before !== undefined && before !== el.offsetTop && motionOK()) {
        el.animate([{ transform: `translateY(${before - el.offsetTop}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: MOVE_EASE })
      }
    }
    tops.current = next
    if (focusGrip.current) {
      list.querySelector<HTMLElement>(`.fs-row[data-key="${focusGrip.current}"] .fs-grip`)?.focus()
      focusGrip.current = null
    }
  })

  const add = () => {
    if (!draft.trim()) return
    const key = newKey()
    dropKey.current = key
    setRows((rs) => [{ key, text: draft }, ...rs])
    setDraft('')
    draftRef.current?.focus()
  }

  const remove = (key: string) => {
    const el = listRef.current?.querySelector<HTMLElement>(`.fs-row[data-key="${key}"]`)
    if (el) fadeOutGhost(el)
    setRows((rs) => rs.filter((r) => r.key !== key))
  }

  // ---- つまみで並べ替え: つまんだ行は少し浮き、ほかの行がよける。離すとその場に収まる ----
  const drag = useRef<{ key: string; from: number; to: number; y0: number; els: HTMLElement[]; tops: number[]; heights: number[] } | null>(null)

  const onGripDown = (e: RPointerEvent<HTMLButtonElement>, index: number) => {
    if (e.button !== 0) return
    const list = listRef.current
    if (!list) return
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 追えなくても動かせる */
    }
    const els = [...list.querySelectorAll<HTMLElement>('.fs-row')]
    drag.current = {
      key: rows[index].key,
      from: index,
      to: index,
      y0: e.clientY,
      els,
      tops: els.map((el) => el.offsetTop),
      heights: els.map((el) => el.offsetHeight),
    }
    els.forEach((el, i) => {
      el.style.transition = i === index ? 'none' : `transform ${MOVE_MS}ms ${MOVE_EASE}`
    })
    els[index].classList.add('dragging')
  }

  const onGripMove = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    const n = d.els.length
    // 一覧の外までは動かさない
    const min = d.tops[0] - d.tops[d.from]
    const max = d.tops[n - 1] + d.heights[n - 1] - (d.tops[d.from] + d.heights[d.from])
    const dy = Math.max(min, Math.min(max, e.clientY - d.y0))
    d.els[d.from].style.transform = `translateY(${dy}px)`
    d.to = dropIndex(d.tops, d.heights, d.from, dy)
    const h = d.heights[d.from]
    d.els.forEach((el, i) => {
      if (i === d.from) return
      const shift = d.from < d.to && i > d.from && i <= d.to ? -h : d.to < d.from && i >= d.to && i < d.from ? h : 0
      el.style.transform = shift ? `translateY(${shift}px)` : ''
    })
  }

  const onGripUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    const el = d.els[d.from]
    if (d.to === d.from) {
      // 元の場所へ戻す
      settle.current = { key: d.key, fromTop: el.getBoundingClientRect().top }
      setRows((rs) => [...rs])
      return
    }
    settle.current = { key: d.key, fromTop: el.getBoundingClientRect().top }
    setRows((rs) => move(rs, d.from, d.to))
  }

  return (
    <div className="fs">
      <SheetHead className="fs" kicker="focus" onClose={onClose} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <p className="fs-note">今日の一番上に出る、目標・常に意識したいこと。完了はありません。</p>

      <div className="fs-add">
        <input
          ref={draftRef}
          className="fs-add-input"
          placeholder="focusを足す(# で見出し)"
          aria-label="add focus"
          enterKeyHint="done"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // 変換を確定する Enter では足さない
            if (isCommitEnter(e)) {
              e.preventDefault()
              add()
            }
          }}
        />
        <button className="fs-send" aria-label="add" disabled={!draft.trim()} onClick={add}>
          <span className="fs-send-box">
            <Icon name="up" color={draft.trim() ? 'onink' : 'faint'} />
          </span>
        </button>
      </div>

      <div className="fs-list" ref={listRef}>
        {rows.map((r, i) => (
          <div key={r.key} className={`fs-row${isHeading(r.text) ? ' heading' : ''}`} data-key={r.key}>
            <button
              className="fs-grip"
              aria-label="並べ替え(↑↓キーでも動かせる)"
              onPointerDown={(e) => onGripDown(e, i)}
              onPointerMove={onGripMove}
              onPointerUp={onGripUp}
              onPointerCancel={onGripUp}
              onKeyDown={(e) => {
                const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
                if (to < 0 || to >= rows.length) return
                e.preventDefault()
                focusGrip.current = r.key
                setRows((rs) => move(rs, i, to))
              }}
            >
              <Icon name="grip" color="faint" />
            </button>
            <RowText
              value={r.text}
              onChange={(text) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, text } : x)))}
            />
            <button className="fs-remove" aria-label="消す" onClick={() => remove(r.key)}>
              <Icon name="x-small" color="sub" />
            </button>
          </div>
        ))}
      </div>
      <SheetFoot onSave={onSave} />
    </div>
  )
}

/** 行の字。いつも入力欄で、長いと折り返して高くなる。Enter では改行しない */
function RowText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  })
  return (
    <textarea
      ref={ref}
      className="fs-text"
      rows={1}
      aria-label="focus"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (isRowEnter(e)) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}
