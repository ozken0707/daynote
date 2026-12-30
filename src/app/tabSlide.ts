// タブの切り替えと、week の中の week・カレンダーの切り替え: 方眼は止めたまま、中身だけを全幅ですべらせる(仕様書「タブの切り替え」)。
// 前の中身は切り替える直前に写し(cloneNode)を取り、画面の上に重ねて抜けさせる。新しい中身は反対側から入る。
// 向きはタブの並び(今日→week→すべて→メモ)。先のタブへは今の中身が左へ(パソコンは上へ)抜ける。
import { MOVE_EASE } from '../today/motion'

/** タブを切り替えたときに中身がすべる時間(帯の黒い印・タブの印と同じ約0.36秒) */
export const TAB_SLIDE_MS = 360

export type Ghost = { el: HTMLElement }

/** 今すべっているもの。次を始める前に終わらせる */
let running: { anims: Animation[]; ghost: Ghost | null } | null = null

/** 途中のすべりを終わらせ、写しを片付ける */
export function finishSlide() {
  const r = running
  running = null
  r?.anims.forEach((a) => a.cancel())
  r?.ghost?.el.remove()
}

/** el の写しを、画面の上の同じ位置に重ねる形で作る。clipTop より上は見せない。outerClass は、画面ごとの決まり(.today など)が効くように */
function ghostOf(el: HTMLElement, outerClass: string, clipTop: number): { wrap: HTMLElement; copy: HTMLElement } {
  const wrap = document.createElement('div')
  wrap.className = 'tab-ghost'
  wrap.style.top = `${clipTop}px`
  wrap.setAttribute('aria-hidden', 'true')
  wrap.inert = true
  const outer = document.createElement('div')
  outer.className = outerClass
  const copy = el.cloneNode(true) as HTMLElement
  // 閉じる動きの途中で残しているものと、時間割の札は写さない(写しには動きが付かず、元の濃さで見えてしまう)
  copy.querySelectorAll('[data-leaving], .wt-card').forEach((x) => x.remove())
  copy.style.position = 'absolute'
  copy.style.top = `${el.getBoundingClientRect().top - clipTop}px`
  outer.append(copy)
  wrap.append(outer)
  return { wrap, copy }
}

/** 切り替える直前の中身の写しを取る(押せない) */
export function captureGhost(page: HTMLElement | null): Ghost | null {
  const root = page?.firstElementChild as HTMLElement | null
  const main = root?.querySelector<HTMLElement>(':scope > .screen-main')
  if (!root || !main) return null
  const { wrap, copy } = ghostOf(main, root.className, 0)
  copy.style.left = '0'
  copy.style.right = '0'
  return { el: wrap }
}

/** 見出しを残して、その下(body)だけを写す。box は見出しの下に置いた、body を入れる箱 */
export function captureBody(box: HTMLElement, body: HTMLElement, outerClass: string): Ghost {
  const { left, width } = body.getBoundingClientRect()
  const { wrap, copy } = ghostOf(body, outerClass, Math.max(0, box.getBoundingClientRect().top))
  copy.style.left = `${left}px`
  copy.style.width = `${width}px`
  return { el: wrap }
}

const at = (px: number, vertical: boolean) => (vertical ? `translateY(${px}px)` : `translateX(${px}px)`)

/** 前の写しを抜けさせ、新しい中身を入れる。dir: 先のタブへ 1、前のタブへ -1。box は、見出しに重ねないよう上を切る箱 */
function slide(page: HTMLElement, el: HTMLElement | null | undefined, ghost: Ghost | null, dir: number, vertical: boolean, box?: HTMLElement) {
  finishSlide()
  const len = vertical ? innerHeight : innerWidth
  const opts: KeyframeAnimationOptions = { duration: TAB_SLIDE_MS, easing: MOVE_EASE }
  const anims: Animation[] = []
  if (ghost) {
    page.after(ghost.el)
    // 外の枠は止めておき(見出しに重ねない)、見えていた分だけを切り出した中の枠を動かす(list.css の .tab-ghost)
    anims.push(ghost.el.firstElementChild!.animate([{ transform: at(0, vertical) }, { transform: at(-dir * len, vertical) }], { ...opts, fill: 'forwards' }))
  }
  if (el) anims.push(el.animate([{ transform: at(dir * len, vertical) }, { transform: 'none' }], opts))
  if (box) {
    const top = { clipPath: 'inset(0 -100vw -300vh)' }
    anims.push(box.animate([top, top], opts))
    // 新しい中身も画面に見える分だけ。下に続く行を、抜けていく中身に重ねない
    if (el) {
      const rest = el.offsetHeight - (innerHeight - box.getBoundingClientRect().top)
      const seen = { clipPath: `inset(0 -100vw ${rest}px)` }
      anims.push(el.animate([seen, seen], opts))
    }
  }
  const mine = { anims, ghost }
  running = mine
  Promise.allSettled(anims.map((a) => a.finished)).then(() => {
    if (running === mine) finishSlide()
  })
}

export const slideTabs = (page: HTMLElement, ghost: Ghost | null, dir: number, vertical: boolean) =>
  slide(page, page.firstElementChild?.querySelector<HTMLElement>(':scope > .screen-main'), ghost, dir, vertical)

/** week とカレンダーの切り替え: 見出しの下だけがすべる */
export function slideBody(box: HTMLElement, body: HTMLElement, ghost: Ghost | null, dir: number, vertical: boolean) {
  const page = box.closest<HTMLElement>('.page')
  if (page) slide(page, body, ghost, dir, vertical, box)
}
