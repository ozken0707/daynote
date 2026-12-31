// メモの本文と focus の中身を Markdown で出す(形は md.css)。HTML として埋め込まず、React の要素で組むので、本文に書いたタグは字のまま出る。
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { MEMO_CHECK_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import { isMarked, pressCheck, type CheckMark } from './checkMark'
import { inlineText, parseInline, parseMarkdown, type Inline, type ListBlock, type ListItem } from './mdParse'
import './md.css'

/** plain: リンクを押せない字にする(行全体が押せる題名の中) */
function inline(list: Inline[], plain = false): ReactNode {
  return list.map((n, k) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={k}>{n.v}</Fragment>
      case 'code':
        return <code key={k}>{n.v}</code>
      case 'b':
        return <strong key={k}>{inline(n.c, plain)}</strong>
      case 'i':
        return <em key={k}>{inline(n.c, plain)}</em>
      case 's':
        return <s key={k}>{inline(n.c, plain)}</s>
      case 'a':
        if (plain) return <Fragment key={k}>{inline(n.c, plain)}</Fragment>
        return (
          <a key={k} href={n.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            {inline(n.c)}
          </a>
        )
    }
  })
}

const lines = (ls: Inline[][]) =>
  ls.map((l, k) => (
    <Fragment key={k}>
      {k > 0 && <br />}
      {inline(l)}
    </Fragment>
  ))

/** チェックの四角を押したとき。line は text の中の行の番号、task はその行の字 */
export type OnCheck = (line: number, task: string) => void

/** チェックの四角(13px)。押せる範囲は、縦が行いっぱい、横が字の手前まで。onCheck が無ければ見た目だけ */
function CheckBox({ item, onCheck }: { item: ListItem; onCheck?: OnCheck }) {
  const box = (
    <span className={item.checked ? 'md-box on' : 'md-box'}>
      {/* まだのときも描いておき、線をずらして隠す(memo.css) */}
      <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
        <path d="M3.2 6.8L5.6 9.2L9.9 3.9" pathLength={1} />
      </svg>
    </span>
  )
  if (!onCheck)
    return (
      <span className="md-check" role="img" aria-label={item.checked ? '済み' : 'まだ'}>
        {box}
      </span>
    )
  return (
    <button
      className="md-check"
      aria-pressed={item.checked}
      aria-label={inlineText(item.inl) || 'check'}
      // メモの行全体も押せるので、四角を押したことは行へ伝えない(伝わるとメモが開く)
      onClick={(e) => {
        e.stopPropagation()
        onCheck(item.line, item.text)
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {box}
    </button>
  )
}

/** チェックの行。四角を押したら、動き終わるまで印(moving)を付ける */
function TaskItem({ item, onCheck, kids }: { item: ListItem; onCheck?: OnCheck; kids: ReactNode }) {
  const [mark, setMark] = useState<CheckMark>(null)
  // 保存してから済みに替わるので、替わった所から数え直す。描き始めが遅れても切れないように、少し長く残す
  useEffect(() => {
    if (!mark) return
    const id = setTimeout(() => setMark(null), MEMO_CHECK_MS + 100)
    return () => clearTimeout(id)
  }, [mark, item.checked])
  const press: OnCheck | undefined =
    onCheck &&
    ((line, task) => {
      setMark(pressCheck(task, motionOK()))
      onCheck(line, task)
    })
  return (
    <li className={`md-task${item.checked ? ' md-done' : ''}${isMarked(mark, item.text) ? ' moving' : ''}`}>
      <div className="md-task-row">
        <CheckBox item={item} onCheck={press} />
        <span className="md-task-text">
          {/* 線は inline の箱の背景に引く(折り返しても1行目から順に伸びる) */}
          <span className="md-task-ink">{inline(item.inl)}</span>
        </span>
      </div>
      {kids}
    </li>
  )
}

function List({ list, onCheck }: { list: ListBlock; onCheck?: OnCheck }) {
  const items = list.items.map((it) => {
    const kids = it.kids?.map((k, j) => <List key={j} list={k} onCheck={onCheck} />)
    if (it.checked === undefined)
      return (
        <li key={it.line}>
          {inline(it.inl)}
          {kids}
        </li>
      )
    return <TaskItem key={it.line} item={it} onCheck={onCheck} kids={kids} />
  })
  return list.type === 'ul' ? <ul>{items}</ul> : <ol start={list.start}>{items}</ol>
}

export function Markdown({ text, className, onCheck }: { text: string; className?: string; onCheck?: OnCheck }) {
  return (
    <div className={className ? `md-body ${className}` : 'md-body'}>
      {parseMarkdown(text).map((b, k) => {
        switch (b.type) {
          case 'p':
            return <p key={k}>{lines(b.lines)}</p>
          case 'h':
            return (
              <p key={k} className={b.level === 1 ? 'md-h big' : 'md-h'}>
                {inline(b.inl)}
              </p>
            )
          case 'ul':
          case 'ol':
            return <List key={k} list={b} onCheck={onCheck} />
          case 'quote':
            return <blockquote key={k}>{lines(b.lines)}</blockquote>
          case 'code':
            return <pre key={k}>{b.text}</pre>
          case 'hr':
            return <hr key={k} />
        }
      })}
    </div>
  )
}

/** 1行の中の飾りだけ(focus の行・題名など)。太字・斜体・取り消し線・コード・リンク。plainLinks ならリンクは押せない字 */
export function InlineMarkdown({ text, plainLinks }: { text: string; plainLinks?: boolean }) {
  return <>{inline(parseInline(text), plainLinks)}</>
}
