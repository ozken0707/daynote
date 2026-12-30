// 画面の幅から方眼と表の置き方を決め(計算は gridLine.ts の gridOf)、:root の変数に入れる。JS で要る所は gridNow() を読む。
// 最初に描く前に1回と、幅が変わったときだけ動く(main.tsx)。動きは付けない。
import { ASIDE, COLS, matches, SIDE } from '../ui/media'
import { gridOf, type Grid } from './gridLine'

export type Placed = Grid & {
  /** 左右の切り欠きを引いた幅 */
  width: number
  /** 画面の左の端から数えた、最初の縦の線 */
  first: number
}

function measure(): Placed {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const safe = (name: string) => parseFloat(style.getPropertyValue(name)) || 0
  const safeLeft = safe('--safe-l')
  const width = Math.floor(root.clientWidth - safeLeft - safe('--safe-r'))
  const grid = gridOf({ width, side: matches(SIDE), cols: matches(COLS), aside: matches(ASIDE) })
  return { ...grid, width, first: firstLine(safeLeft, grid) }
}

export const firstLine = (safeLeft: number, { line, cell }: Pick<Grid, 'line' | 'cell'>) => (safeLeft + line) % cell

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
  set('--grid-line', next.first)
  if (next.tab) {
    set('--tab-w', next.tab)
    set('--tab-odd', next.tab % 2)
  }
  set('--week-l', next.week.left - next.tab)
  set('--week-r', next.week.right)
  set('--cal-l', next.calendar.left - next.tab)
  set('--cal-r', next.calendar.right)
  const { columns } = next.week
  if (columns) {
    set('--week-col-l', columns.left)
    set('--week-col-gap', columns.gap)
    set('--week-col-r', columns.right)
  }
}

/** 描く前に呼ぶ。タブの幅や位置を測るほかの所より先に、幅が変わったことを受ける */
export function startGrid() {
  place()
  addEventListener('resize', place)
}
