// focus 編集シートの一覧: 足す欄、上の行(いつも入力欄)、題名の行(押すと中身の画面)。
import { useEffect, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { isCommitEnter } from '../add/form'
import { takeSettle, useReorder } from '../list/reorder'
import { InlineMarkdown } from '../memo/Markdown'
import { subHeading } from '../model/focus'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { Icon } from '../ui/Icon'
import { dropIn, fadeOutGhost, motionOK } from '../ui/motion'
import { SheetHead } from '../ui/SheetParts'
import { addTyped, firstLine, inOrder, isRowEnter, move, settleRow, type Draft } from './rows'

type Props = {
  draft: Draft
  setDraft: (change: (d: Draft) => Draft) => void
  newKey: () => string
  onClose: () => void
  /** 題名の中身の画面へ。write: 中身の欄にカーソルを入れる */
  onTopic: (key: string, write?: boolean) => void
  /** ボタンの列(600px 以上) */
  bar?: React.ReactNode
}

export function FocusList({ draft, setDraft, newKey, onClose, onTopic, bar }: Props) {
  const listRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLInputElement>(null)

  // ---- 動き: 足した行は落ちて止まり、ほかの行と、題名へ移った行はすべって動く(並べ替えで離した行は別) ----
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

  const canAdd = addTyped(draft, '') !== null
  const add = () => {
    const key = newKey()
    const next = addTyped(draft, key)
    if (!next) return
    if (next.topic) {
      // 押した流れの中で中身の欄へ移る(あとから移ると、スマホのキーボードが閉じることがある)
      flushSync(() => {
        setDraft(() => next.draft)
        onTopic(key, true)
      })
      return
    }
    dropKey.current = key
    setDraft(() => next.draft)
    addRef.current?.focus()
  }

  const remove = (key: string) => {
    const el = listRef.current?.querySelector<HTMLElement>(`.fs-row[data-key="${key}"]`)
    if (el) fadeOutGhost(el)
    setDraft((d) => ({ ...d, top: d.top.filter((r) => r.key !== key) }))
  }

  const leave = useLeave((key) => setDraft((d) => settleRow(d, key)))

  // ---- つまみで並べ替え: 今日画面・すべて画面と同じ部品(useReorder)。上の行どうし、題名どうしだけで動く。
  // 行は入力欄なので長押しでは持ち上げない。並びと ↑↓キーはこのシートのまま ----
  const reorder = useReorder()
  const grip = (group: 'top' | 'topics', key: string, i: number) => (
    <button
      className="fs-grip"
      aria-label="並べ替え(↑↓キーでも動かせる)"
      onPointerDown={reorder(`focus-${group}`, key, (keys) => setDraft((d) => ({ ...d, [group]: inOrder<{ key: string }>(d[group], keys) }))).grip?.onPointerDown}
      onKeyDown={(e) => {
        const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
        if (to < 0 || to >= draft[group].length) return
        e.preventDefault()
        focusGrip.current = key
        setDraft((d) => ({ ...d, [group]: move<{ key: string }>(d[group], i, to) }))
      }}
    >
      <Icon name="grip" color="faint" />
    </button>
  )

  return (
    <>
      <SheetHead className="fs" kicker="focus" onClose={onClose} />
      <p className="fs-note">今日の一番上に出る、目標・常に意識したいこと。# を付けると題名になり、中身を長く書けます。</p>
      {bar && <div className="md-focus">{bar}</div>}

      <div className="fs-add">
        <input
          ref={addRef}
          className="fs-add-input"
          placeholder="focusを足す(# で題名)"
          aria-label="add focus"
          data-md="focus"
          enterKeyHint="done"
          value={draft.add}
          onChange={(e) => {
            const { value } = e.target
            setDraft((d) => ({ ...d, add: value }))
          }}
          onKeyDown={(e) => {
            // 変換を確定する Enter では足さない
            if (isCommitEnter(e)) {
              e.preventDefault()
              add()
            }
          }}
        />
        <button className="fs-send" aria-label="add" disabled={!canAdd} onClick={add}>
          <span className="fs-send-box">
            <Icon name="up" color={canAdd ? 'onink' : 'faint'} />
          </span>
        </button>
      </div>

      <div className="fs-list" ref={listRef}>
        {draft.top.map((r, i) => (
          <div key={r.key} className={`fs-row${subHeading(r.text) === null ? '' : ' heading'}`} data-key={r.key} data-group="focus-top">
            {grip('top', r.key, i)}
            <RowText
              value={r.text}
              onChange={(text) => setDraft((d) => ({ ...d, top: d.top.map((x) => (x.key === r.key ? { ...x, text } : x)) }))}
              onLeave={(el) => leave(el, r.key)}
            />
            <button className="fs-remove" aria-label="消す" onClick={() => remove(r.key)}>
              <Icon name="x-small" color="sub" />
            </button>
          </div>
        ))}
        {draft.topics.map((t, i) => {
          const line = firstLine(t.body)
          return (
            <div key={t.key} className="fs-row topic" data-key={t.key} data-group="focus-topics">
              {grip('topics', t.key, i)}
              <button className="fs-topic" onClick={() => onTopic(t.key)}>
                <span className="fs-topic-text">
                  {t.title.trim() ? (
                    <span className="fs-topic-title md-title">
                      <InlineMarkdown text={t.title} plainLinks />
                    </span>
                  ) : (
                    <span className="fs-topic-title none">題名なし</span>
                  )}
                  <span className="fs-topic-line">{line || '中身なし'}</span>
                </span>
                <span className="fs-open">
                  <Icon name="chevron-right-thin" color="faint" size={16} />
                </span>
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

/**
 * 上の行の欄を離れたことを知らせる。外を押して離れたときは、指を離して押し終えるまで待つ
 * (先に行が動くと、押した物がずれて押せない)。すぐ同じ欄に戻ったとき(変換を確定するため・ほかのアプリへ移ったとき)は離れたとみなさない
 */
function useLeave(onLeave: (key: string) => void) {
  const live = useRef(onLeave)
  useLayoutEffect(() => {
    live.current = onLeave
  })
  const pressing = useRef(false)
  const waiting = useRef<(() => void) | null>(null)
  useEffect(() => {
    const press = () => {
      pressing.current = true
    }
    const release = () => {
      pressing.current = false
      waiting.current?.()
      waiting.current = null
    }
    const presses = ['pointerdown', 'mousedown']
    const releases = ['pointerup', 'pointercancel', 'mouseup']
    for (const t of presses) addEventListener(t, press, true)
    for (const t of releases) addEventListener(t, release, true)
    return () => {
      for (const t of presses) removeEventListener(t, press, true)
      for (const t of releases) removeEventListener(t, release, true)
    }
  }, [])
  return (el: HTMLElement, key: string) => {
    const check = () => setTimeout(() => document.activeElement !== el && live.current(key))
    if (pressing.current) waiting.current = check
    else check()
  }
}

/** 行の字。いつも入力欄で、長いと折り返して高くなる。Enter では改行しない */
function RowText({ value, onChange, onLeave }: { value: string; onChange: (v: string) => void; onLeave: (el: HTMLElement) => void }) {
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
      onBlur={(e) => onLeave(e.currentTarget)}
      onKeyDown={(e) => {
        if (isRowEnter(e)) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
    />
  )
}
