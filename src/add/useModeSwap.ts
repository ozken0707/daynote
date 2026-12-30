// 追加シートの task と repeat を替えたときの動き(仕様書「押したときに開く・閉じる」)。
// 残る area & theme と memo は、前に見えていた場所から新しい場所へすべる。消える項目は写しを同じ所に重ねて薄くし、新しい項目は少し待って濃くする。
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { MOVE_EASE } from '../today/motion'
import { SHEET_CLOSE_EASE, SWAP_IN_DELAY_MS, SWAP_IN_MS, SWAP_MOVE_MS, SWAP_OUT_MS } from '../ui/durations'
import { motionOK } from '../ui/motion'
import type { Mode } from './form'

/** 残る欄。1つずつ測る(task でだけ kind の行が出るので、動く量が違う) */
const STAY = ':scope > .add-line'
/** 替わる項目。欄の並びの上の分と、area & theme の中の kind */
const SWAP = '.add-swap:not(.add-ghost)'
const GHOST = '.add-ghost'

const opacityOf = (el: Element) => Number(getComputedStyle(el).opacity)
const topOf = (el: Element) => el.getBoundingClientRect().top

/** 押した瞬間に見えているもの。項目は置いてある親ごとに覚える */
type Look = {
  mode: Mode
  tops: Map<Element, number>
  gone: { parent: HTMLElement; copy: HTMLElement; opacity: number; top: number }[]
  /** 前に替えたときの、まだ消えている途中の写しの濃さ。戻ってくる項目はここから続ける */
  fading: Map<Element, number>
}

/** 動かして替えるか。押していないとき(from が無い)・同じ形のまま・動かさない設定のときは、すぐ替える */
export const swaps = (from: Mode | undefined, to: Mode, moves: boolean) => moves && from !== undefined && from !== to

/** 返す関数は、押した直後、形を替える前に呼ぶ */
export function useModeSwap(rowsRef: RefObject<HTMLDivElement | null>, mode: Mode) {
  const look = useRef<Look | null>(null)
  const running = useRef<Animation[]>([])

  const press = () => {
    const rows = rowsRef.current
    if (!rows) return
    look.current = {
      mode,
      tops: new Map([...rows.querySelectorAll(STAY)].map((el) => [el, topOf(el)])),
      gone: [...rows.querySelectorAll<HTMLElement>(SWAP)].map((el) => ({ parent: el.parentElement!, copy: el.cloneNode(true) as HTMLElement, opacity: opacityOf(el), top: el.offsetTop })),
      fading: new Map([...rows.querySelectorAll(GHOST)].map((el) => [el.parentElement!, opacityOf(el)])),
    }
  }

  useLayoutEffect(() => {
    const from = look.current
    look.current = null
    const rows = rowsRef.current
    if (!rows || !from || !swaps(from.mode, mode, motionOK())) return
    for (const a of running.current) a.cancel()
    rows.querySelectorAll(GHOST).forEach((el) => el.remove())
    rows.querySelectorAll('.sliding').forEach((el) => el.classList.remove('sliding'))
    const anims: Animation[] = []
    running.current = anims

    for (const el of rows.querySelectorAll<HTMLElement>(STAY)) {
      const by = (from.tops.get(el) ?? topOf(el)) - topOf(el)
      if (!by) continue
      // 動いている間だけ地の色で塗り、下の項目を隠す(形は add.css)
      el.classList.add('sliding')
      const a = el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: SWAP_MOVE_MS, easing: MOVE_EASE })
      const done = () => {
        if (running.current === anims) el.classList.remove('sliding')
      }
      a.finished.then(done, done)
      anims.push(a)
    }
    for (const el of rows.querySelectorAll(SWAP)) {
      const seen = from.fading.get(el.parentElement!)
      anims.push(el.animate([{ opacity: seen ?? 0 }, { opacity: 1 }], { duration: SWAP_IN_MS, delay: seen === undefined ? SWAP_IN_DELAY_MS : 0, easing: MOVE_EASE, fill: 'backwards' }))
    }
    for (const { parent, copy, opacity, top } of from.gone) {
      copy.classList.add('add-ghost')
      copy.inert = true
      copy.setAttribute('aria-hidden', 'true')
      copy.style.top = `${top}px`
      parent.prepend(copy)
      const a = copy.animate([{ opacity }, { opacity: 0 }], { duration: SWAP_OUT_MS, easing: SHEET_CLOSE_EASE, fill: 'forwards' })
      a.onfinish = () => copy.remove()
      anims.push(a)
    }
  }, [mode, rowsRef])

  return press
}
