// メモ本文を Markdown で出す。HTML として埋め込まず、React の要素で組むので、本文に書いたタグは字のまま出る。
import { Fragment, type ReactNode } from 'react'
import { parseInline, parseMarkdown, type Inline } from './mdParse'

function inline(list: Inline[]): ReactNode {
  return list.map((n, k) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={k}>{n.v}</Fragment>
      case 'code':
        return <code key={k}>{n.v}</code>
      case 'b':
        return <strong key={k}>{inline(n.c)}</strong>
      case 'i':
        return <em key={k}>{inline(n.c)}</em>
      case 's':
        return <s key={k}>{inline(n.c)}</s>
      case 'a':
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

export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {parseMarkdown(text).map((b, k) => {
        switch (b.type) {
          case 'p':
            return <p key={k}>{lines(b.lines)}</p>
          case 'h':
            return (
              <p key={k} className="md-h">
                {inline(b.inl)}
              </p>
            )
          case 'ul':
            return (
              <ul key={k}>
                {b.items.map((it, j) => (
                  <li key={j} className={it.checked === undefined ? undefined : it.checked ? 'md-task md-done' : 'md-task'}>
                    {/* チェックは表示だけ。押せる四角に見えないよう、字の [ ] / [x] で出す */}
                    {it.checked !== undefined && <span className="md-mark">{it.checked ? '[x]' : '[ ]'}</span>}
                    {it.checked !== undefined ? <span>{inline(it.inl)}</span> : inline(it.inl)}
                  </li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={k} start={b.start}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it)}</li>
                ))}
              </ol>
            )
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

/** 1行の中の飾りだけ(focus の行など)。太字・斜体・取り消し線・コード・リンク */
export function InlineMarkdown({ text }: { text: string }) {
  return <>{inline(parseInline(text))}</>
}
