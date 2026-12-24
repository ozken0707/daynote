// タブの切り替え: 方眼は止めたまま、中身(.screen-main)だけを全幅ですべらせる(仕様書「タブの切り替え」)。
// 前の中身は切り替える直前に写し(cloneNode)を取り、画面の上に重ねて抜けさせる。新しい中身は反対側から入る。
// 向きはタブの並び(今日→week→すべて→メモ)。先のタブへは今の中身が左へ(パソコンは上へ)抜ける。
import { MOVE_EASE } from '../today/motion'

/** タブを切り替えたときに中身がすべる時間(帯の黒い印・タブの印と同じ約0.36秒) */
export const TAB_SLIDE_MS = 360

export type Ghost = { el: HTMLElement }

/** 切り替える直前の中身の写しを取る(画面の上の同じ位置に重ねる。押せない) */
export function captureGhost(page: HTMLElement | null): Ghost | null {
  const root = page?.firstElementChild as HTMLElement | null
  const main = root?.querySelector<HTMLElement>(':scope > .screen-main')
  if (!root || !main) return null
  const top = main.getBoundingClientRect().top
  const wrap = document.createElement('div')
  wrap.className = 'tab-ghost'
  wrap.setAttribute('aria-hidden', 'true')
  wrap.inert = true
  // 画面ごとの決まり(.today など)が効くように、外側の名前も付けておく
  const outer = document.createElement('div')
  outer.className = root.className
  const copy = main.cloneNode(true) as HTMLElement
  copy.style.position = 'absolute'
  copy.style.top = `${top}px`
  copy.style.left = '0'
  copy.style.right = '0'
  outer.append(copy)
  wrap.append(outer)
  return { el: wrap }
}

/** 前の写しを抜けさせ、新しい中身を入れる。dir: 先のタブへ 1、前のタブへ -1 */
export function slideTabs(page: HTMLElement, ghost: Ghost | null, dir: number, vertical: boolean): Animation[] {
  const main = page.firstElementChild?.querySelector<HTMLElement>(':scope > .screen-main')
  const len = vertical ? innerHeight : innerWidth
  const at = (px: number) => (vertical ? `translateY(${px}px)` : `translateX(${px}px)`)
  const opts: KeyframeAnimationOptions = { duration: TAB_SLIDE_MS, easing: MOVE_EASE }
  const anims: Animation[] = []
  if (ghost) {
    page.after(ghost.el)
    const a = ghost.el.animate([{ transform: at(0) }, { transform: at(-dir * len) }], { ...opts, fill: 'forwards' })
    a.finished.then(() => ghost.el.remove(), () => ghost.el.remove())
    anims.push(a)
  }
  if (main) anims.push(main.animate([{ transform: at(dir * len) }, { transform: 'none' }], opts))
  return anims
}
