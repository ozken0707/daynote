// 背景の方眼と、それに合わせる表(カレンダーと week の時間割)の計算(仕様書「方眼と表の置き方」)。表示はしない。
// 1マスの大きさと横の置き方は gridOf(画面に入れるのは placeGrid.ts)、縦に合わせる量は lineShift(計る所は useGridLine.ts)。

/** at より後ろで(ちょうどでもよい)最初の線。線は端から1マス(cell)ごと */
export const nextLine = (at: number, cell: number) => Math.ceil(at / cell) * cell

/**
 * 線に合わせるためにずらす量。at は元の位置(画面の上の端から)、min はずらしてよい一番小さい量。
 * 許すのは min から1マス分(min 以上 min+cell 未満)なので、答えはいつも1つに決まる
 */
export const lineShift = (at: number, min: number, cell: number) => nextLine(at + min, cell) - at

// ---- 1マスの大きさと、表の左右(仕様書「方眼と表の置き方」) ----

export type GridInput = {
  /** 画面の幅から、左右の切り欠きを引いた長さ(整数) */
  width: number
  /** 600px 以上 / 900px 以上 / 1120px 以上(media.ts の SIDE・COLS・ASIDE。切り欠きを引く前の画面の幅で決まる) */
  side: boolean
  cols: boolean
  aside: boolean
}
/** 中身の左の端(左の切り欠きの内側から)・右のあき・表の1日の幅 */
export type Place = { left: number; right: number; day: number }
export type Grid = {
  /** 1マス */
  cell: number
  /** 左のタブの列の幅(スマホは0) */
  tab: number
  /** 縦の線の始まり(左の切り欠きの内側から。1マスより小さい) */
  line: number
  calendar: Place
  /** columns は2列(900px 以上)のときの、左の列・間・右の列の幅 */
  week: Place & { columns?: { left: number; gap: number; right: number } }
}

const PHONE_CELL_MAX = 28
/** 表は14マス(1日2マス) */
const PHONE_CELLS = 14
/** 左右に少なくともあける長さの合計 */
const PHONE_SPACE = 40
const SIDE_CELL = 24
/** タブの列のいちばん狭い幅 */
const TAB_MIN = 60
/** 2列の week と、一覧を右に置くカレンダーの、左右のあきと間(マス) */
const EDGE = 2
const GAP = 2
/** 1120px 以上のカレンダーで、間と一覧のために残すマス(間48px+一覧288px) */
const LIST_CELLS = 14

const mod = (a: number, b: number) => ((a % b) + b) % b

/** 位置と大きさはここだけで決める。どれも整数で、表の左の端とタブの列の右の端は必ず縦の線の上に来る */
export function gridOf({ width, side, cols, aside }: GridInput): Grid {
  if (!side) {
    const cell = Math.min(PHONE_CELL_MAX, Math.floor((width - PHONE_SPACE) / PHONE_CELLS))
    const left = Math.floor((width - PHONE_CELLS * cell) / 2)
    const same = { left, right: width - left - PHONE_CELLS * cell, day: 2 * cell }
    return { cell, tab: 0, line: left % cell, calendar: same, week: same }
  }
  const cell = SIDE_CELL
  const edge = EDGE * cell
  /** 1120px 未満のカレンダーの幅(マス) */
  const table = 7 * Math.max(1, Math.floor((width - 152) / (7 * cell)))
  // 左右のあきが同じ長さで線に乗るよう、残りが割り切れる幅にする
  const tab = TAB_MIN + (aside ? mod(width - TAB_MIN, cell) : mod(width - cell * table - TAB_MIN, 2 * cell))
  /** タブの右のマスの数と、左右を48pxずつあけた中身のマスの数 */
  const all = (width - tab) / cell
  const inner = all - 2 * EDGE
  const space = aside ? edge : ((all - table) / 2) * cell
  const calendar = { left: tab + space, right: space, day: (aside ? Math.floor((inner - LIST_CELLS) / 7) : table / 7) * cell }
  const line = tab % cell
  if (!cols) return { cell, tab, line, calendar, week: calendar }
  // 右の列は7の倍数のマス。左の列に4割以上が残る、いちばん大きい1日にする
  let day = 2
  while (inner - GAP - 7 * (day + 1) >= inner * 0.4) day++
  const columns = { left: (inner - GAP - 7 * day) * cell, gap: GAP * cell, right: 7 * day * cell }
  return { cell, tab, line, calendar, week: { left: tab + edge, right: edge, day: day * cell, columns } }
}
