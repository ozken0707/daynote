// キー操作の一覧(設定の keys から。パソコンだけ)。themes・markdown と同じく設定の中で右から入り、‹ で戻る。
// lists は一覧の画面(今日・week・すべて・メモ)で、sheets はシートの中、writing はメモと focus を打つ欄で効くキー。行は themes のページに合わせる
import { KEY_GUIDE } from '../app/keys'
import { Icon } from '../ui/Icon'

type Props = { onBack: () => void; onClose: () => void }

export function KeysPane({ onBack, onClose }: Props) {
  return (
    <div className="st">
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>keys</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="tm-list">
        {KEY_GUIDE.map((g) => (
          <section key={g.heading} aria-label={g.heading}>
            <div className="tm-area-head">
              <p>{g.heading}</p>
            </div>
            {g.keys.map((k) => (
              <div key={k.keys} className="tm-item">
                <div className="tm-row ky-row">
                  <span className="tm-name ky-name">{k.name}</span>
                  <kbd className="ky-keys">{k.keys}</kbd>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
