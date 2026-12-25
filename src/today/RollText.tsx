// 字を1つずつ並べ、変わった字だけを上下で入れ替える(roll.ts)。視差効果を減らす設定のときはすぐ切り替える。
import { useLayoutEffect, useRef } from 'react'
import { motionOK, MOVE_EASE } from './motion'
import { ROLL_MS, rollCells, rollDir } from './roll'

/** tone: 字の色の class(曜日の土日の色)。抜けていく前の字は、前の色のまま。
 * text が変わったら、変わった字だけを入れ替える。order(日付)が先へ進んだら古い字が上へ抜け、戻ったら下へ抜ける */
export function RollText({ text, order, className, by = 'char', tone = '' }: { text: string; order: string; className?: string; tone?: string; by?: 'char' | 'word' }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const shown = useRef({ text, order, tone })
  useLayoutEffect(() => {
    const prev = shown.current.text
    const prevTone = shown.current.tone
    const dir = rollDir(shown.current.order, order)
    shown.current = { text, order, tone }
    const root = ref.current
    if (!root) return
    // 前の入れ替えがまだ動いていたら、途中の古い字を片付けてから始める
    for (const old of root.querySelectorAll('.roll-old, .roll-old-cell')) old.remove()
    for (const a of root.getAnimations({ subtree: true })) a.cancel()
    if (prev === text || !dir || !motionOK()) return
    const cells = root.querySelectorAll<HTMLElement>('.roll-cell')
    const opts: KeyframeAnimationOptions = { duration: ROLL_MS, easing: MOVE_EASE }
    rollCells(prev, text, by).forEach((c, i) => {
      if (!c.changed) return
      let cell = cells[i]
      if (!cell) {
        // 新しい字が短く、前の字だけがある位置: 抜けていく間だけ箱を足す
        cell = document.createElement('span')
        cell.className = 'roll-cell roll-old-cell'
        root.append(cell)
      }
      const now = cell.querySelector<HTMLElement>('.roll-ch')
      const old = document.createElement('span')
      old.className = `roll-ch roll-old ${prevTone}`
      old.textContent = c.from
      cell.append(old)
      cell.classList.add('rolling')
      old.animate([{ transform: 'none' }, { transform: `translateY(${-dir * 100}%)` }], { ...opts, fill: 'forwards' })
      const anim = now?.animate([{ transform: `translateY(${dir * 100}%)` }, { transform: 'none' }], opts)
      const box = cell
      const done = () => {
        old.remove()
        // 途中でもう一度替わったときは、次の入れ替えがもう動いている。上下を切ったままにする
        if (box.querySelector('.roll-old')) return
        box.classList.remove('rolling')
        if (box.classList.contains('roll-old-cell')) box.remove()
      }
      if (anim) anim.finished.then(done, done)
      else setTimeout(done, ROLL_MS)
    })
  }, [text, order, by, tone])
  return (
    <p className={className} ref={ref} aria-label={text}>
      {(by === 'word' ? [text] : [...text]).map((ch, i) => (
        <span className="roll-cell" key={i} aria-hidden>
          <span className={`roll-ch ${tone}`}>{ch}</span>
        </span>
      ))}
    </p>
  )
}
