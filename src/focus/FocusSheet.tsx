// focus 編集シート(Figma「focus編集シート 決定版」、決まりは仕様書「focus 編集シート」)。全画面、パソコンは真ん中の縦長。
// 行はいつも入力欄。追加の欄は一番上で、足した行も一番上に入る。右の × で消し、左のつまみをドラッグして並べ替える。
// # で始まる行は小見出し。save でまとめて focus.md に書いて閉じる(何も変えなければ書かない。全部消したら空の focus.md)。
// × は変更を捨てる(変更があれば聞く)。必須の欄は無い。
import { useLayoutEffect, useRef, useState } from 'react'
import { isCommitEnter } from '../add/form'
import { makeId } from '../model/dates'
import type { Focus } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { focusOf, saveFocus } from '../sync/ops'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { dropIn, fadeOutGhost, motionOK } from '../ui/motion'
import { fromRows, isHeading, isRowEnter, move, toRows } from './rows'
import { takeSettle, useReorder } from '../list/reorder'
import { useDiscardGuard } from '../ui/discardGuard'
import { MdBar } from '../ui/MdBar'
import { FOCUS_ACTIONS } from '../ui/mdNames'
import { useMdTools } from '../ui/mdTools'
import { SIDE, useMatches } from '../ui/media'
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
  initial: Focus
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
  // 飾りの5つのボタン: 600px 以上は足す欄の上にいつも、スマホは行か足す欄を打つ間だけ下の段の左に
  const rootRef = useRef<HTMLDivElement>(null)
  const tools = useMdTools(rootRef)
  const wide = useMatches(SIDE)
  const bar = <MdBar tools={tools} items={FOCUS_ACTIONS} />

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
    // 行には中身の空の行が出ていないので、変えていないときは書かない
    if (dirty) {
      saveFocus(engine, fromRows(texts()))
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    }
    onSaved()
  }

  // ---- 動き: 足した行は落ちて止まり、ほかの行はすべってよける(並べ替えで離した行は別) ----
  const tops = useRef(new Map<string, number>())
  const dropKey = useRef<string | null>(null)
  const focusGrip = useRef<string | null>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const els = [...list.querySelectorAll<HTMLElement>('.fs-row')]
    // 並べ替えで離したとき: ほかの行はもうよけた位置にいるので、つまんだ行だけ今の場所から収める(今日画面などと同じ部品)
    const s = takeSettle(list)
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

  // ---- つまみで並べ替え: 今日画面・すべて画面と同じ部品(useReorder)。つまみをつかむとすぐ持ち上がる。
  // 行は入力欄なので長押しでは持ち上げない。並びと ↑↓キーはこのシートのまま ----
  const reorder = useReorder()
  const onDrop = (keys: string[]) =>
    setRows((rs) => {
      const at = new Map(rs.map((r) => [r.key, r]))
      return keys.map((k) => at.get(k)).filter((r): r is Row => !!r)
    })

  return (
    <div className="fs" ref={rootRef}>
      <SheetHead className="fs" kicker="focus" onClose={onClose} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <p className="fs-note">今日の一番上に出る、目標・常に意識したいこと。完了はありません。</p>
      {wide && <div className="md-focus">{bar}</div>}

      <div className="fs-add">
        <input
          ref={draftRef}
          className="fs-add-input"
          placeholder="focusを足す(# で見出し)"
          aria-label="add focus"
          data-md="focus"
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
          <div key={r.key} className={`fs-row${isHeading(r.text) ? ' heading' : ''}`} data-key={r.key} data-group="focus">
            <button
              className="fs-grip"
              aria-label="並べ替え(↑↓キーでも動かせる)"
              onPointerDown={reorder('focus', r.key, onDrop).grip?.onPointerDown}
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
      <SheetFoot onSave={onSave} bar={!wide && tools.field && bar} />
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
      data-md="focus"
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
