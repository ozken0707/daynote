// 書ける形の例(設定の markdown から)。左に打つ字、右にメモ画面での見え方を並べる。
// メモの本文と focus の題名の中身はすべての形が使え、題名と focus の上の行は行の中の飾りだけ(仕様書「focus とメモの形式」)。
import { Markdown } from '../memo/Markdown'
import '../memo/memo.css'
import { Icon } from '../ui/Icon'
import { MD_BLOCKS, MD_INLINE } from './markdownExamples'

type Props = { onBack: () => void; onClose: () => void }

export function MarkdownPane({ onBack, onClose }: Props) {
  return (
    <div className="st">
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>markdown</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="md-guide">
        <p className="md-note">メモの本文と、focus の題名の中身では、下の形がすべて使えます(focus では、チェックのボタンは出ません)。題名と、focus の題名より上の行は「行の中の飾り」だけです。題名のリンクは押せません。タスクのメモでは使えません。</p>
        <Examples label="行の中の飾り(メモ・focus)" list={MD_INLINE} />
        <Examples label="行の形(メモの本文・focus の中身)" list={MD_BLOCKS} />
      </div>
    </div>
  )
}

function Examples({ label, list }: { label: string; list: readonly string[] }) {
  return (
    <section className="st-group">
      <p className="st-label">{label}</p>
      <div className="md-head" aria-hidden>
        <span>打つ字</span>
        <span>見え方</span>
      </div>
      {list.map((src) => (
        <div key={src} className="md-ex">
          <pre className="md-src">{src}</pre>
          <Markdown className="memo-body md-out" text={src} />
        </div>
      ))}
    </section>
  )
}
