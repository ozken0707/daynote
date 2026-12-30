// 表を方眼の線に合わせるために、ずらす量
import { describe, expect, it } from 'vitest'
import { gridOf, lineShift } from './gridLine'
import { firstLine } from './placeGrid'

describe('線に合わせる計算', () => {
  /** カレンダーの表は -5 から1マス分、時間割は小さい見出しの下から8px から1マス分、右の列は0から1マス分 */
  const CALENDAR = -5
  it('元の位置がもう線の上なら動かさない。1px 上・下なら1pxだけ', () => {
    expect([144, 143, 145].map((at) => lineShift(at, CALENDAR, 24))).toEqual([0, 1, -1])
    expect([150, 149, 151].map((at) => lineShift(at, CALENDAR, 25))).toEqual([0, 1, -1])
  })
  it('範囲の端: 5px までは戻し、それより多ければ次の線へ下げる', () => {
    expect([149, 150].map((at) => lineShift(at, CALENDAR, 24))).toEqual([-5, 18])
    expect([155, 156].map((at) => lineShift(at, CALENDAR, 25))).toEqual([-5, 19])
  })
  it('どの1マスでも、どの位置からでも、線に乗り、範囲の中に収まる', () => {
    for (let cell = 20; cell <= 28; cell++)
      for (const min of [CALENDAR, 8, 0])
        for (let at = 0; at < 3 * cell; at++) {
          const by = lineShift(at, min, cell)
          expect((at + by) % cell).toBe(0)
          expect(by).toBeGreaterThanOrEqual(min)
          expect(by).toBeLessThan(min + cell)
        }
  })
  it('時間割: 切り欠きの無いスマホは画面の上から3マス(27・28px では8px あけた最初の線が2マス目)、600px 以上と右の列は96px', () => {
    expect([20, 22, 23, 24, 25, 26, 27, 28].map((cell) => (46 + lineShift(46, 8, cell)) / cell)).toEqual([3, 3, 3, 3, 3, 3, 2, 2])
    expect([80 + lineShift(80, 8, 24), 84 + lineShift(84, 0, 24)]).toEqual([96, 96])
    // Figma(上の切り欠き44px): 390px は100px
    expect(90 + lineShift(90, 8, 25)).toBe(100)
  })
  it('帯(34px)が出ても線に乗る', () => {
    expect([46, 80].map((top) => top + 34 + lineShift(top + 34, 8, 24))).toEqual([96, 144])
    expect(84 + 34 + lineShift(84 + 34, 0, 24)).toBe(120)
    expect([112, 144].map((top) => top + 34 + lineShift(top + 34, CALENDAR, 24))).toEqual([144, 192])
  })
})

describe('方眼と表の置き方', () => {
  /** 切り欠きの無い画面 */
  const at = (width: number) => gridOf({ width, side: width >= 600, cols: width >= 900, aside: width >= 1120 })
  const widths = Array.from({ length: 2560 - 320 + 1 }, (_, i) => 320 + i)
  /** 整数で、縦の線の上 */
  const onLine = (g: ReturnType<typeof at>, x: number) => Number.isInteger(x) && (x - g.line) % g.cell === 0

  it('320〜2560px のどの幅でも、表の左の端とタブの境の線が方眼の線の上', () => {
    const off = widths.filter((w) => {
      const g = at(w)
      const xs = [g.calendar.left, g.week.left, ...(w >= 600 ? [g.tab, w] : []), ...(g.week.columns ? [g.week.left + g.week.columns.left + g.week.columns.gap] : [])]
      return g.line < 0 || g.line >= g.cell || !xs.every((x) => onLine(g, x)) || g.calendar.day % g.cell !== 0 || g.week.day % g.cell !== 0
    })
    expect(off).toEqual([])
  })
  it('左右のあきの差は、スマホ1px以内、600px 以上は0px', () => {
    for (const w of widths) {
      const g = at(w)
      for (const p of [g.calendar, g.week]) {
        const diff = p.right - (p.left - g.tab)
        expect(diff === 0 || (w < 600 && diff === 1), `${w}px`).toBe(true)
      }
    }
  })
  it('表・列・一覧が、左右のあきの中にちょうど収まる。1120px 以上の一覧は288px 以上', () => {
    for (const w of widths) {
      const { tab, calendar, week } = at(w)
      const room = w - calendar.left - calendar.right
      if (w < 1120) expect(calendar.day * 7, `${w}px`).toBe(room)
      else expect(room - calendar.day * 7 - 48, `${w}px`).toBeGreaterThanOrEqual(288)
      if (w >= 600) expect(tab >= 60 && tab <= (w < 1120 ? 107 : 83), `${w}px`).toBe(true)
      if (!week.columns) continue
      const { left, gap, right } = week.columns
      expect(week.left + left + gap + right + week.right, `${w}px`).toBe(w)
      expect(right, `${w}px`).toBe(week.day * 7)
    }
  })
  it('スマホの表(1マス、左 / 右、1日の幅)', () => {
    const of = (w: number) => {
      const { cell, calendar, week } = at(w)
      expect(week).toEqual(calendar)
      return [w, cell, calendar.left, calendar.right, calendar.day]
    }
    const table = [
      [320, 20, 20, 20, 40],
      [360, 22, 26, 26, 44],
      [375, 23, 26, 27, 46],
      [384, 24, 24, 24, 48],
      [390, 25, 20, 20, 50],
      [393, 25, 21, 22, 50],
      [412, 26, 24, 24, 52],
      [430, 27, 26, 26, 54],
      [440, 28, 24, 24, 56],
      [599, 28, 103, 104, 56],
    ]
    expect(table.map(([w]) => of(w))).toEqual(table)
  })
  it('パソコンの表(タブ、week とカレンダーの左右、1日の幅、week の左の列 / 右の列)', () => {
    const of = (w: number) => {
      const { tab, calendar, week } = at(w)
      return [w, tab, week.right, calendar.right, calendar.day, week.day, ...(week.columns ? [week.columns.left, week.columns.right] : [])]
    }
    const table = [
      [600, 72, 96, 96, 48, 48],
      [720, 72, 72, 72, 72, 72],
      [735, 87, 72, 72, 72, 72],
      [768, 72, 96, 96, 72, 72],
      [900, 84, 48, 72, 96, 48, 336, 336],
      [1024, 88, 48, 48, 120, 48, 456, 336],
      [1119, 87, 48, 96, 120, 72, 384, 504],
      [1120, 64, 48, 48, 72, 72, 408, 504],
      [1180, 76, 48, 48, 96, 72, 456, 504],
      [1440, 72, 48, 48, 120, 96, 552, 672],
      [1470, 78, 48, 48, 120, 96, 576, 672],
      [1920, 72, 48, 48, 192, 120, 864, 840],
    ]
    expect(table.map(([w]) => of(w))).toEqual(table)
  })
  it('横向きの切り欠き(幅844px、左右47px): 区切りは画面の幅、位置は切り欠きの内側から', () => {
    const g = gridOf({ width: 844 - 94, side: true, cols: false, aside: false })
    expect([g.tab, g.calendar.left - g.tab, g.calendar.right]).toEqual([102, 72, 72])
    // 画面の左の端から数えても、タブの境(47+102)と表の左(47+174)が線の上
    const first = firstLine(47, g)
    expect([first, (47 + 102 - first) % 24, (47 + 174 - first) % 24]).toEqual([5, 0, 0])
  })
})
