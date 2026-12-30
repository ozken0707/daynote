// 画面の幅から方眼と表の置き方を決め(計算は gridLine.ts の gridOf)、:root の変数に入れる。JS で要る所は gridNow() を読む。
// 最初に描く前に1回と、幅が変わったときだけ動く(main.tsx)。動きは付けない。
import { ASIDE, COLS, matches, SIDE } from '../ui/media'
import { gridOf, type Grid } from './gridLine'

export type Placed = Grid & {
  /** 左右の切り欠きを引いた幅と、左の切り欠き(画面の左の端から数えるときに足す) */
  width: number
  safeLeft: number
}

function measure(): Placed {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const safe = (name: string) => parseFloat(style.getPropertyValue(name)) || 0
  const safeLeft = safe('--safe-l')
  const width = Math.floor(root.clientWidth - safeLeft - safe('--safe-r'))
  return { ...gridOf({ width, side: matches(SIDE), cols: matches(COLS), aside: matches(ASIDE) }), width, safeLeft }
}

/** 画面の左の端から数えた、最初の縦の線 */
export const firstLine = ({ safeLeft, line, cell }: Pick<Placed, 'safeLeft' | 'line' | 'cell'>) => (safeLeft + line) % cell

let now: Placed | null = null

/** いまの置き方。幅が変わるまで同じものを返す */
export const gridNow = (): Placed => (now ??= measure())

function place() {
  const next = measure()
  if (JSON.stringify(next) !== JSON.stringify(now)) now = next
  const { style } = document.documentElement
  const set = (name: string, value: number) => {
    if (style.getPropertyValue(name) !== `${value}px`) style.setProperty(name, `${value}px`)
  }
  set('--grid-size', next.cell)
  set('--grid-line', firstLine(next))
}

/** 描く前に呼ぶ。タブの幅や位置を測るほかの所より先に、幅が変わったことを受ける */
export function startGrid() {
  place()
  addEventListener('resize', place)
}
