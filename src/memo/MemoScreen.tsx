// メモ画面(Figma「メモ画面 決定版」、決まりは仕様書「メモ画面」)。
// 一番上に入力欄(1行目が題名)。一覧は新しい順で日付で区切り、全文を出す。パソコンは3列。
// メモを押すと開いて、題名と本文を直す・消す(MemoSheet)。
import { COLS, matches, SIDE, useMatches } from '../ui/media'
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AddSheet } from '../add/AddSheet'
import { useOpenOnSeq } from '../add/useOpenOnSeq'
import { defaultDo } from '../add/form'
import { useEngine } from '../app/sync'
import { MovingItems } from '../list/Rows'
import { useNow } from '../list/useNow'
import { logicalDate } from '../model/dates'
import { parseMemo } from '../model/files'
import type { Memo } from '../model/types'
import { addMemo, deleteMemo, memosOf, restoreMemo, saveMemo } from '../sync/ops'
import { pressable } from '../list/pressable'
import { motionOK } from '../today/motion'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { UndoBar } from '../ui/Undo'
import { useUndo } from '../ui/useUndo'
import { MemoSheet } from './MemoSheet'
import { Icon } from '../ui/Icon'
import { keepScroll } from '../ui/caret'
import { MdBar, MdDock, MdMore } from '../ui/MdBar'
import { useMdTools } from '../ui/mdTools'
import { useMdFour } from '../settings/mdButtons'
import { expectDrop, fadeOutGhost } from '../ui/motion'
import { groupMemos, memoBody, packColumns, splitMemo, toggledCheck } from './build'
import { InlineMarkdown, Markdown } from './Markdown'
import './memo.css'

const DELETE_TEXT = 'メモを消しました'

type Props = {
  /** 同じタブをもう一度押すたびに増える。一番上へ戻り、入力欄にカーソルを置く */
  focusSeq: number
  /** 増えたら追加シートを開く(Control+N) */
  addSeq?: number
}

export default function MemoScreen({ focusSeq, addSeq = 0 }: Props) {
  const { engine, introSeq } = useEngine()
  const now = useNow()
  const today = logicalDate(now)
  const groups = groupMemos(memosOf(engine), today)
  const columns = useColumnCount()
  const [openId, setOpenId] = useState<string | null>(null)
  const closeMemo = useCallback(() => setOpenId(null), [])
  const undo = useUndo()
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [setAdding])
  useOpenOnSeq(addSeq, () => setAdding(true))

  return (
    <div className="memo">
      <main className="screen-main">
        <header className="small-header">
          <p className="small-title">memo</p>
        </header>
        {introSeq > 0 && (
          <div className="memo-list">
            <MemoInput focusSeq={focusSeq} onSend={(body) => send(body)} />
            {groups.map((g) => (
              <section key={g.date} className="memo-day">
                <h2 className="heading">{g.label}</h2>
                {/* 日が変わったら作り直す(前の日の並びからすべらせない) */}
                <MemoColumns key={`${g.date}:${today}`} memos={g.memos} columns={columns} onOpen={setOpenId} onCheck={onCheck} />
              </section>
            ))}
          </div>
        )}
      </main>
      <button className="add-button" aria-label="add" data-tip="add" onClick={() => setAdding(true)}>
        <Icon name="plus" color="onink" />
      </button>
      <UndoBar item={undo.item} onDone={undo.clear} />
      <MemoSheet memoId={openId} engine={engine} onClose={closeMemo} onDelete={onDelete} />
      <AddSheet open={adding} onClose={closeAdd} engine={engine} today={today} initialDo={defaultDo('memo')} />
    </div>
  )

  /** 四角を押した: 今の中身を読み直し、その行が画面に出ていたままのチェックなら、済みとまだを入れ替えて保存する */
  function onCheck(memo: Memo, line: number, task: string) {
    const text = engine.getDoc(`memo:${memo.id}`)?.text
    const body = text ? toggledCheck(memo.body, parseMemo(text).body, line, task) : null
    if (body !== null) run(saveMemo(engine, memo.id, body))
  }

  /** 開いて消した: シートが下りてから、0.2秒で薄くなり下の行が詰まる。元に戻すを出す */
  function onDelete(id: string) {
    setTimeout(
      () => {
        const el = document.querySelector<HTMLElement>(`[data-key="memo:${id}"]`)
        if (el) fadeOutGhost(el)
        const removed = deleteMemo(engine, id)
        run(removed)
        undo.show(DELETE_TEXT, () => run(removed.then((text) => restoreMemo(engine, id, text))))
      },
      motionOK() ? SHEET_CLOSE_MS : 0,
    )
  }

  function send(body: string) {
    const memo = addMemo(engine, body)
    memo
      .then((m) => {
        // 追加したタスクと同じく、少し上から落ちて止まる
        expectDrop(`memo:${m.id}`, 0)
        return engine.push()
      })
      .catch((e) => console.error(e))
  }
}

/** スマホは1列。パソコンは3列で、新しい順にいちばん短い列へ足す(横の行の高さはそろえない) */
type MemoCheck = (memo: Memo, line: number, task: string) => void
type ColumnsProps = { memos: Memo[]; columns: number; onOpen: (id: string) => void; onCheck: MemoCheck }
function MemoColumns({ memos, columns, onOpen, onCheck }: ColumnsProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map())
  const ids = memos.map((m) => m.id)
  const cols = packColumns(ids, heights, columns)
  const byId = new Map(memos.map((m) => [m.id, m]))

  // メモの高さを見張り、変わったら並べ直す。幅が変わって折り返しが変わったときも同じ。
  // ResizeObserver は描く前に知らせるので、並べ直す途中は見えない
  const ro = useRef<ResizeObserver | null>(null)
  useLayoutEffect(() => {
    if (columns === 1) return
    const obs = new ResizeObserver(() => {
      const el = ref.current
      if (!el) return
      const next = new Map<string, number>()
      for (const item of el.querySelectorAll<HTMLElement>('.memo-item')) next.set(item.dataset.id!, item.offsetHeight)
      setHeights((prev) => (next.size === prev.size && [...next].every(([k, v]) => prev.get(k) === v) ? prev : next))
    })
    ro.current = obs
    return () => {
      obs.disconnect()
      ro.current = null
    }
  }, [columns])
  // 新しく出たメモも見張る(同じものを2回見張っても1回分)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && ro.current) for (const item of el.querySelectorAll('.memo-item')) ro.current.observe(item)
  })

  return (
    <div ref={ref} className="memo-cols">
      {cols.map((col, k) => (
        <MovingItems key={k} className="memo-items">
          {col.map((id) => (
            <MemoItem key={id} memo={byId.get(id)!} onOpen={() => onOpen(id)} onCheck={onCheck} />
          ))}
        </MovingItems>
      ))}
    </div>
  )
}

function useColumnCount() {
  return useSyncExternalStore(
    (cb) => {
      const qs = [matchMedia(COLS), matchMedia(SIDE)]
      qs.forEach((q) => q.addEventListener('change', cb))
      return () => qs.forEach((q) => q.removeEventListener('change', cb))
    },
    // 900px 以上は3列、600〜899px は2列、スマホは1列
    () => (matches(COLS) ? 3 : matches(SIDE) ? 2 : 1),
  )
}

/** メモ1件(全文)。左の横棒は余白に置き、題名と本文の頭をそろえる。押すと開いて直す・消す */
function MemoItem({ memo, onOpen, onCheck }: { memo: Memo; onOpen: () => void; onCheck: MemoCheck }) {
  const { title, rest } = splitMemo(memo.body)
  return (
    <article className="memo-item" data-key={`memo:${memo.id}`} data-id={memo.id} {...pressable(onOpen)}>
      <span className="memo-dash" aria-hidden>
        —
      </span>
      {/* 題名を空にして本文だけ残したメモは、題名の行を出さない */}
      {title.trim() && (
        <p className="memo-title md-title">
          <InlineMarkdown text={title} plainLinks />
        </p>
      )}
      {rest && <Markdown className="memo-body" text={rest} onCheck={(line, task) => onCheck(memo, line, task)} />}
    </article>
  )
}

/** 入力欄。1行目が題名で、本文は複数行。↑ で送る。打つ間だけ記法のボタンを出す(スマホはキーボードのすぐ上、600px 以上は欄のすぐ下) */
function MemoInput({ focusSeq, onSend }: { focusSeq: number; onSend: (body: string) => void }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const body = memoBody(text)
  const rootRef = useRef<HTMLDivElement>(null)
  const tools = useMdTools(rootRef)
  const four = useMdFour()
  const wide = useMatches(SIDE)

  // 打った分だけ高くなる
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    keepScroll(el, () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight}px`
    })
  }, [text])

  // 同じタブをもう一度押したとき: 一番上へなめらかに戻り、入力欄にカーソル
  useLayoutEffect(() => {
    if (!focusSeq) return
    ref.current?.focus({ preventScroll: true })
  }, [focusSeq])

  const send = () => {
    if (body === null) return
    onSend(body)
    setText('')
    ref.current?.focus({ preventScroll: true })
  }

  const input = (
    <div className="memo-input" ref={rootRef}>
      <textarea
        ref={ref}
        className="memo-field"
        data-md="memo-new"
        rows={1}
        placeholder="メモを書く（1行目が題名）"
        aria-label="memo"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Enter は改行。⌘/Ctrl+Enter は幅に関係なくいつでも送れる(変換を確定する Enter では送らない)
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
      />
      <button className="memo-send" aria-label="add memo" disabled={body === null} onClick={send}>
        <span className="memo-send-box">
          <Icon name="up" color={body === null ? 'faint' : 'onink'} />
        </span>
      </button>
    </div>
  )
  const bar = <MdBar tools={tools} items={four} more />
  const more = <MdMore tools={tools} items={four} />
  return (
    <>
      {input}
      {tools.field &&
        (wide ? (
          <div className="md-under">
            {bar}
            {more}
          </div>
        ) : (
          <MdDock>
            {more}
            {bar}
          </MdDock>
        ))}
    </>
  )
}
