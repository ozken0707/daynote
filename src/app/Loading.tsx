// 読み込み中の画面(Figma「状態表示 決定版」の読み込み中)。写しが1つもなく、ドライブから最初に読み終えるまでだけ出す。
// 方眼の上に DM Mono Regular の daynote。青い点は字の約0.23倍で字の下の線にそろえ、字の右に外す(真ん中にそろえるのは字だけ)。
// 下の3つの点は順に明滅する(試作「daynote 状態表示の案」)。
import './status.css'

export function Loading() {
  return (
    <div className="loading" role="status" aria-label="読み込み中">
      <p className="loading-name">
        daynote
        <span className="loading-dot" aria-hidden />
      </p>
      <span className="loading-dots" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}
