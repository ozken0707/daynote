// チップの中身。選ぶと黒い塗りが左から右へ流れ、白い字は塗りといっしょに現れる。外すと右から左へ戻る(仕様書「チップは塗りが左から右へ流れ…0.35秒」)。
// ふだんの字の上に「塗りと白い字を重ねた層」を置き、clip-path の inset で切り出す(chip.css)。
// CSS の transition なので、動いている途中で押すとその位置から逆向きに動き、別のチップに移すときは戻ると流れるが同時に始まる。
import type { ReactNode } from 'react'

/** face(false) はふだんの字、face(true) は塗りの上の白い字(アイコンの色を変えるため、2回描く) */
export function ChipFace({ face }: { face: (onFill: boolean) => ReactNode }) {
  return (
    <>
      {face(false)}
      <span className="chip-fill" aria-hidden>
        {face(true)}
      </span>
    </>
  )
}
