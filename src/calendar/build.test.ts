// カレンダー画面の計算: 月の表、マスの中身、印の幅、選ぶ日、覚え方、朝4時、大きさ、払い
import { describe, expect, it } from 'vitest'
import { gridOf } from '../app/gridLine'
import { makeBook, type PlanEvent } from '../events/build'
import { logicalDate } from '../model/dates'
import type { DateStr, Task } from '../model/types'
import { movedSpots } from '../today/sections'
import { buildWeek, dayMaker } from '../week/build'
import {
  bandsOf,
  barsOf,
  calendarSpots,
  dragEnd,
  dragStart,
  firstDay,
  freshPlace,
  layoutOf,
  monthMaker,
  monthTitle,
  monthWeeks,
  openAt,
  placeAfterTab,
  rollOver,
  shiftMonth,
  smallSquares,
  smallTops,
  switchView,
  type Cell,
} from './build'

const NOW = new Date('2026-12-25T12:00:00+09:00')
const TODAY = '2026-12-25'
let n = 0
const task = (title: string, p: Partial<Task> = {}): Task => {
  n++
  return { id: `t${n}`, title, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const dues = (count: number, date: DateStr) => Array.from({ length: count }, (_, i) => task(`d${i + 1}`, { due: date }))
const cellsOf = (tasks: Task[], month = '2026-12', now = NOW) => monthMaker({ now, tasks }, logicalDate(now))(month).flat()
const cell = (cells: Cell[], date: DateStr) => cells.find((c) => c.date === date)!
const titles = (cells: Cell[]) => Object.fromEntries(cells.filter((c) => c.dues.length).map((c) => [c.date, c.dues.map((d) => d.title)]))

describe('月の表', () => {
  it('2026年12月は5週。前後の月の日も、その週の分だけ入る', () => {
    const w = monthWeeks('2026-12')
    expect(w).toHaveLength(5)
    expect([w[0][0], w[0][2], w[4][4], w[4][6]]).toEqual(['2026-11-29', '2026-12-01', '2026-12-31', '2027-01-02'])
  })
  it('2027年1月は6週、2026年2月は4週(前後の月の日が無い)', () => {
    const jan = monthWeeks('2027-01')
    expect([jan.length, jan[0][0], jan[5][6]]).toEqual([6, '2026-12-27', '2027-02-06'])
    const feb = monthWeeks('2026-02')
    expect([feb.length, feb[0][0], feb[3][6]]).toEqual([4, '2026-02-01', '2026-02-28'])
  })
  it('月を送ると年をまたぐ', () => {
    expect([shiftMonth('2026-12', 1), shiftMonth('2027-01', -1), shiftMonth('2026-12', -12), shiftMonth('2026-12', 25)]).toEqual(['2027-01', '2026-12', '2025-12', '2029-01'])
  })
  it('見出しは今年以外だけ年を付ける', () => {
    expect(monthTitle('2026-12', TODAY)).toEqual({ number: '12', name: 'december' })
    expect(monthTitle('2027-01', TODAY)).toEqual({ number: '1', name: 'january 2027' })
    expect(monthTitle('2027-01', '2027-01-01').name).toBe('january')
  })
  it('過ぎた日・これからの日・前後の月と、土日', () => {
    const c = cellsOf([])
    const of = (d: DateStr) => [cell(c, d).when, cell(c, d).tone, cell(c, d).isToday]
    expect(of('2026-11-29')).toEqual(['out', 'sunday', false])
    expect(of('2026-12-24')).toEqual(['past', undefined, false])
    expect(of(TODAY)).toEqual(['ahead', undefined, true])
    expect(of('2026-12-26')).toEqual(['ahead', 'saturday', false])
    expect(of('2027-01-02')).toEqual(['out', 'saturday', false])
  })
})

describe('締切の日', () => {
  it('0:00 と 3:59 は前の日のマス、4:00 からその日のマス。一覧の時刻は 24:00・03:59', () => {
    const tasks = [task('zero', { due: '2027-01-04', due_time: '00:00' }), task('late', { due: '2027-01-04', due_time: '03:59' }), task('four', { due: '2027-01-04', due_time: '04:00' })]
    expect(titles(cellsOf(tasks, '2027-01'))).toEqual({ '2027-01-03': ['zero', 'late'], '2027-01-04': ['four'] })
    const rows = (d: DateStr) => dayMaker({ now: NOW, tasks })(d).groups[0].rows.map((r) => r.date?.main)
    expect(rows('2027-01-03')).toEqual(['24:00', '03:59'])
    expect(rows('2027-01-04')).toEqual(['04:00'])
  })
  it('過ぎた締切と今日は橙、先は青', () => {
    const c = cellsOf([task('a', { due: '2026-12-22' }), task('b', { due: TODAY }), task('c', { due: '2026-12-26' })])
    expect(['2026-12-22', TODAY, '2026-12-26'].map((d) => cell(c, d).dues[0].color)).toEqual(['warn', 'warn', 'accent'])
  })
})

describe('マスの中身', () => {
  it('3件までは全部、4件からは2件と +N', () => {
    const of = (count: number) => {
      const c = cell(cellsOf(dues(count, '2026-12-28')), '2026-12-28')
      return [c.named, c.more, c.dues.length]
    }
    expect([1, 3, 4, 7].map(of)).toEqual([[1, 0, 1], [3, 0, 3], [2, 2, 4], [2, 5, 7]])
  })
  it('テーマが無ければテーマは空(エリアは入れない)', () => {
    const c = cell(cellsOf([task('a', { due: TODAY, area: 'life' }), task('b', { due: TODAY, theme: '複素解析' })]), TODAY)
    expect(c.dues.map((d) => d.theme)).toEqual([undefined, '複素解析'])
  })
  it('1つのタスクは1日に1回だけ。締切と do が同じ日なら締切に数える', () => {
    const c = cell(cellsOf([task('a', { due: TODAY, do: TODAY }), task('b', { do: TODAY }), task('c', { progress: [TODAY] })]), TODAY)
    expect([c.dues.length, c.squares.map((s) => s.kind)]).toEqual([1, ['do', 'progress']])
  })
  it('完了・やめたと、今日の分を進めた progress は出ない', () => {
    const c = cell(cellsOf([task('a', { due: TODAY, status: 'done' }), task('b', { do: TODAY, status: 'dropped' }), task('c', { progress: [TODAY], progressed: [TODAY] })]), TODAY)
    expect([c.dues, c.squares, c.label]).toEqual([[], [], '12月25日'])
  })
  it('四角は5個まで。両方あれば1つずつは残す', () => {
    const many = (dos: number, progress: number) => {
      const tasks = [...Array.from({ length: dos }, () => task('a', { do: TODAY })), ...Array.from({ length: progress }, () => task('b', { progress: [TODAY] }))]
      const kinds = cell(cellsOf(tasks), TODAY).squares.map((s) => s.kind)
      return [kinds.filter((k) => k === 'do').length, kinds.filter((k) => k === 'progress').length]
    }
    expect([many(7, 0), many(7, 1), many(2, 7), many(0, 7), many(2, 2)]).toEqual([[5, 0], [4, 1], [2, 3], [0, 5], [2, 2]])
  })
  it('スマホの四角は4個まで。両方あれば1つずつは残す', () => {
    const small = (dos: number, progress: number) => {
      const tasks = [...Array.from({ length: dos }, () => task('a', { do: TODAY })), ...Array.from({ length: progress }, () => task('b', { progress: [TODAY] }))]
      const kinds = smallSquares(cell(cellsOf(tasks), TODAY).squares).map((s) => s.kind)
      return [kinds.filter((k) => k === 'do').length, kinds.filter((k) => k === 'progress').length]
    }
    expect([small(7, 0), small(7, 1), small(3, 3), small(1, 7), small(0, 7), small(2, 2), small(1, 1)]).toEqual([[4, 0], [3, 1], [3, 1], [1, 3], [0, 4], [2, 2], [1, 1]])
  })
  it('読み上げは件数。0件の分は読まない', () => {
    const c = cellsOf([task('a', { due: TODAY }), task('b', { do: TODAY }), task('c', { progress: [TODAY] }), task('d', { do: '2027-01-02' })])
    expect([cell(c, TODAY).label, cell(c, '2027-01-02').label]).toEqual(['12月25日 締切1件 do 1件 progress 1件', '1月2日 do 1件'])
  })
  it('一覧は week の同じ日と同じ', () => {
    const tasks = [task('a', { due: '2026-12-29', due_time: '18:00' }), task('b', { due: '2026-12-29', do: '2026-12-28' }), task('c', { do: '2026-12-29' }), task('d', { progress: ['2026-12-29'], due: '2027-01-08' })]
    const week = buildWeek({ now: NOW, tasks }).days.find((d) => d.date === '2026-12-29')
    expect(dayMaker({ now: NOW, tasks })('2026-12-29')).toEqual(week)
  })
})

describe('日を決めてから約0.9秒', () => {
  it('マスも決める前のまま。並び直すと、前のマスから外れて行き先のマスに出る', () => {
    const before = task('a', { do: TODAY })
    const tasks = [{ ...before, do: '2026-12-28' }]
    const held = new Map([[before.id, { do: before.do, progress: before.progress }]])
    const make = (h: typeof held) => {
      const weeks = monthMaker({ now: NOW, tasks }, TODAY, h)('2026-12')
      return { weeks, spots: calendarSpots(dayMaker({ now: NOW, tasks }, h)(TODAY), weeks) }
    }
    const [hold, next] = [make(held), make(new Map())]
    expect(hold.weeks.flat().filter((c) => c.squares.length).map((c) => c.date)).toEqual([TODAY])
    expect(next.weeks.flat().filter((c) => c.squares.length).map((c) => c.date)).toEqual(['2026-12-28'])
    const { gone, added } = movedSpots(hold.spots, next.spots)
    expect(gone.map((s) => s.section)).toEqual([`${TODAY} do`, 'cell'])
    expect(added).toEqual([{ section: 'cell', key: `task:${before.id}@2026-12-28/cell` }])
  })
})

describe('スマホの締切の横線', () => {
  it('3本までは10px、4本からは細くして36pxに収める', () => {
    expect([1, 3, 4, 7].map((c) => barsOf(c).width)).toEqual([10, 10, 7.5, 3.42])
    for (const c of [0, 1, 3, 4, 7, 12, 13, 18, 40]) {
      const b = barsOf(c)
      expect(b.count * b.width + Math.max(0, b.count - 1) * b.gap).toBeLessThanOrEqual(36)
      expect(b.count === 0 || b.width >= 1).toBe(true)
    }
  })
})

describe('スマホのマスの中の場所', () => {
  it('24px なら 帯37px・締切29px。ほかの1マスは式のとおり', () => {
    expect([20, 21, 24, 25, 26, 28].map((c) => [c, smallTops(c).band, smallTops(c).due])).toEqual([[20, 28, 23], [21, 31, 26], [24, 37, 29], [25, 39, 29], [26, 40, 29], [28, 43, 31]])
  })
  it('どの1マスでも、2本目の帯は次の行に入らず、締切の横線(3px)は数字の箱とも帯とも重ならない', () => {
    for (let cell = 20; cell <= 28; cell++) {
      const { band, due } = smallTops(cell)
      expect(band + 16 + 14, `${cell}px`).toBeLessThanOrEqual(3 * cell)
      expect(due, `${cell}px`).toBeGreaterThanOrEqual(cell + 1)
      expect(due + 3, `${cell}px`).toBeLessThanOrEqual(band)
    }
  })
})

describe('選ぶ日と覚え方', () => {
  const first = (month: string, tasks: Task[] = []) => firstDay(month, TODAY, dayMaker({ now: NOW, tasks }))
  it('今月は今日。ほかの月は最初に締切のある日、無ければ1日(前後の月の締切は見ない)', () => {
    const tasks = [task('out', { due: '2026-12-30' }), task('do', { do: '2027-01-02' }), task('b', { due: '2027-01-08' }), task('a', { due: '2027-01-06', due_time: '02:00' })]
    expect([first('2026-12', tasks), first('2027-01', tasks), first('2027-02', tasks), first('2026-11')]).toEqual([TODAY, '2027-01-05', '2027-02-01', '2026-11-01'])
  })
  it('week と切り替えても月と日が残る。ほかのタブへ行くと忘れて、week・今月・今日から', () => {
    let p = switchView(freshPlace, 'calendar', TODAY)
    expect(p).toEqual({ view: 'calendar', at: openAt(TODAY) })
    p = { ...p, at: { month: '2027-01', day: '2027-01-05', today: TODAY } }
    const back = switchView(switchView(p, 'week', TODAY), 'calendar', TODAY)
    expect(back).toEqual(p)
    expect(placeAfterTab(back, false)).toEqual(freshPlace)
    expect(switchView(placeAfterTab(back, false), 'calendar', TODAY).at).toEqual({ month: '2026-12', day: TODAY, today: TODAY })
  })
  it('カレンダーで week のタブか Control+W を押しても、カレンダーのまま', () => {
    const p = { view: 'calendar' as const, at: { month: '2027-01', day: '2027-01-05', today: TODAY } }
    expect(placeAfterTab(p, true)).toBe(p)
  })
})

describe('朝4時', () => {
  it('今日を選んでいたら新しい今日へ。ほかの日はそのまま', () => {
    expect(rollOver(openAt(TODAY), '2026-12-26')).toEqual(openAt('2026-12-26'))
    expect(rollOver({ month: '2026-12', day: '2026-12-28', today: TODAY }, '2026-12-26')).toEqual({ month: '2026-12', day: '2026-12-28', today: '2026-12-26' })
  })
  it('先に選んでいた日が今日になったあとは、次の朝に新しい今日へ移る', () => {
    const at = rollOver({ month: '2026-12', day: '2026-12-26', today: TODAY }, '2026-12-26')
    expect(rollOver(at, '2026-12-27').day).toBe('2026-12-27')
  })
  it('12/31 から 1/1 へは月も移る。変わるのは4:00(3:59 はまだ 12/31)', () => {
    const at = openAt('2026-12-31')
    expect(rollOver(at, logicalDate(new Date('2027-01-01T03:59:00+09:00')))).toBe(at)
    expect(rollOver(at, logicalDate(new Date('2027-01-01T04:00:00+09:00')))).toEqual({ month: '2027-01', day: '2027-01-01', today: '2027-01-01' })
  })
})

describe('大きさ', () => {
  const at = (width: number, height = 900, weeks = 5) => {
    const side = width >= 600
    const { left, day, row, compact, aside } = layoutOf({ from: side ? 72 : 0, to: width, height, weeks, side, aside: width >= 1120, grid: gridOf({ width, side, cols: width >= 900, aside: width >= 1120 }) })
    return [left, +day.toFixed(2), row, compact, aside]
  }
  it('スマホは1日2マス、行3マス', () => {
    expect([320, 360, 384, 390, 412, 599].map((w) => at(w))).toEqual([
      [20, 40, 60, true, false],
      [26, 44, 66, true, false],
      [24, 48, 72, true, false],
      [20, 50, 75, true, false],
      [24, 52, 78, true, false],
      [103, 56, 84, true, false],
    ])
  })
  it('600px 以上は24の倍数。72pxに満たない幅ではスマホと同じ印と行', () => {
    expect([at(600), at(663), at(664), at(735), at(1119)]).toEqual([[120, 48, 72, true, false], [120, 48, 72, true, false], [120, 72, 96, false, false], [120, 72, 96, false, false], [120, 120, 96, false, false]])
  })
  it('1120px からは右に一覧。行は窓の高さに合わせて 96〜144px', () => {
    expect([at(1120), at(1180), at(1440)]).toEqual([[120, 72, 120, false, true], [120, 96, 120, false, true], [120, 120, 120, false, true]])
    expect([at(1180, 600)[2], at(1180, 900, 6)[2], at(1180, 1400)[2]]).toEqual([96, 96, 144])
  })
  it('左の切り欠きの分だけ右へ寄っても、表の左は方眼の線の上', () => {
    expect(layoutOf({ from: 72 + 59, to: 785, height: 393, weeks: 5, side: true, aside: false, grid: gridOf({ width: 785, side: true, cols: false, aside: false }) }).left).toBe(192)
  })
})

describe('払い', () => {
  it('横に10px以上で、縦より横が大きいときだけ始める', () => {
    expect([dragStart(9, 0), dragStart(-10, 9), dragStart(10, 10), dragStart(3, -10)]).toEqual(['wait', 'drag', 'none', 'none'])
  })
  it('4分の1を越えたら移る。短くても速ければ移り、戻す向きに払ったら戻る', () => {
    expect([dragEnd(-83, 0, 336), dragEnd(-84, 0, 336), dragEnd(100, 0, 336)]).toEqual([0, 1, -1])
    expect([dragEnd(-30, -0.5, 336), dragEnd(30, 0.5, 336), dragEnd(-150, 0.5, 336)]).toEqual([1, -1, 0])
  })
})

describe('予定の帯', () => {
  const long = (id: string, first: DateStr, last: DateStr): PlanEvent => ({ id, title: id, kind: 'long', first, last })
  const one = (id: string, date: DateStr): PlanEvent => ({ id, title: id, kind: 'allday', first: date, last: date })
  /** 段の番号(0から)で見る。1段目の上の端は29px、段は23pxずつ */
  const see = (events: PlanEvent[], tasks: Task[] = [], row = 96, month = '2026-12', day = 96) => {
    const book = makeBook(events)
    const weeks = monthMaker({ now: NOW, tasks }, TODAY, undefined, book)(month)
    const { bands, left } = bandsOf(weeks, book, { day, row, compact: false, cell: 24 })
    const list = bands.map((b) => ({ id: b.key.split(' ')[0], week: b.week, col: b.col, days: b.days, lane: (b.top - 29) / 23, start: b.start, end: b.end, title: b.title }))
    return { list, left: Object.fromEntries(left), lanes: (id: string) => list.filter((b) => b.id === id).map((b) => b.lane) }
  }
  const D = '2026-12-16' // wed

  it('締切0〜4件と予定0〜2件: 予定は残りの段に入り、入らない分は線になる', () => {
    const of = (row: number, due: number, plans: number) => {
      const r = see(['a', 'b'].slice(0, plans).map((id) => one(id, D)), dues(due, D), row)
      return [r.list.map((b) => b.lane), r.left[D] ?? 0]
    }
    expect([0, 1, 2, 3, 4].map((n) => of(96, n, 0))).toEqual(Array(5).fill([[], 0]))
    expect([0, 1, 2, 3, 4].map((n) => of(96, n, 1))).toEqual([[[0], 0], [[1], 0], [[2], 0], [[], 1], [[], 1]])
    expect([0, 1, 2, 3, 4].map((n) => of(96, n, 2))).toEqual([[[0, 1], 0], [[1, 2], 0], [[2], 1], [[], 2], [[], 2]])
    expect([0, 1, 2, 3, 4].map((n) => of(120, n, 2))).toEqual([[[0, 1], 0], [[1, 2], 0], [[2, 3], 0], [[3], 1], [[3], 1]])
    expect([0, 1, 2, 3, 4].map((n) => of(144, n, 2))).toEqual([[[0, 1], 0], [[1, 2], 0], [[2, 3], 0], [[3, 4], 0], [[3, 4], 0]])
  })
  it('続く予定は週の中で同じ段。締切が一番多い日のすぐ下で、1日の予定は空いた段に入る', () => {
    const r = see([long('休み', '2026-12-27', '2027-01-03'), one('用事', '2026-12-28'), one('部活', '2026-12-29')], dues(2, '2026-12-29'), 120)
    expect([r.lanes('休み'), r.lanes('用事'), r.lanes('部活')]).toEqual([[2], [0], [3]])
  })
  it('角は本当の始まりと終わりだけ。名前は始まりの日と、次の週の最初の日', () => {
    const { list } = see([long('休み', '2026-12-10', '2026-12-22')])
    expect(list.map(({ week, col, days, start, end, title }) => [week, col, days, start, end, title])).toEqual([
      [1, 4, 3, true, false, '休み'],
      [2, 0, 7, false, false, '休み'],
      [3, 0, 3, false, true, '休み'],
    ])
    // 月をまたぐ所(表の端)も四角いまま
    const [dec, jan] = ['2026-12', '2027-01'].map((m) => see([long('休み', '2026-12-27', '2027-01-03')], [], 96, m).list)
    expect(dec.map((b) => [b.days, b.start, b.end])).toEqual([[7, true, false]])
    expect(jan.map((b) => [b.week, b.days, b.start, b.end])).toEqual([[0, 7, true, false], [1, 1, false, true]])
  })
  it('段が足りない週は一番下の段で、締切が3件ある日だけ切れる。切れた所は四角く、名前は1回', () => {
    const r = see([long('休み', '2026-12-13', '2026-12-19')], dues(3, D))
    expect(r.list.map(({ lane, col, days, start, end, title }) => [lane, col, days, start, end, title])).toEqual([
      [2, 0, 3, true, false, '休み'],
      [2, 4, 3, false, true, undefined],
    ])
    expect(r.left).toEqual({ [D]: 1 })
  })
  it('続く予定が2つ重なる週は、別の段に入る。段が無ければ線になる', () => {
    const two = [long('休み', '2026-12-13', '2026-12-19'), long('合宿', '2026-12-15', '2026-12-17')]
    const free = see(two)
    expect([free.lanes('休み'), free.lanes('合宿')]).toEqual([[0], [1]])
    const full = see([...two, long('三つ目', D, '2026-12-17'), long('四つ目', D, '2026-12-17')])
    expect(full.lanes('四つ目')).toEqual([])
    expect(full.left).toEqual({ [D]: 1, '2026-12-17': 1 })
  })
  it('線は、数字と四角の間に入る数まで', () => {
    const many = Array.from({ length: 9 }, (_, i) => one(`e${i}`, D))
    expect(see(many).left[D]).toBe(5)
    expect(see(many, [task('a', { do: D })], 96, '2026-12', 72).left[D]).toBe(2)
  })
  it('スマホは1日2本まで。続く予定が先で、名前があり、線は無い', () => {
    const book = makeBook([one('a', D), one('b', D), long('休み', '2026-12-15', '2026-12-17')])
    const weeks = monthMaker({ now: NOW, tasks: dues(5, D) }, TODAY, undefined, book)('2026-12')
    const { bands, left } = bandsOf(weeks, book, { day: 48, row: 72, compact: true, cell: 24 })
    expect(bands.map((b) => [b.key.split(' ')[0], b.top, b.days, b.title])).toEqual([['休み', 37, 3, '休み'], ['a', 53, 1, 'a']])
    expect(left.size).toBe(0)
  })
  it('スマホでも、週をまたぐ予定の名前は週ごとに最初の日に出る', () => {
    const book = makeBook([long('休み', '2026-12-10', '2026-12-22')])
    const weeks = monthMaker({ now: NOW, tasks: [] }, TODAY, undefined, book)('2026-12')
    const { bands } = bandsOf(weeks, book, { day: 48, row: 72, compact: true, cell: 24 })
    expect(bands.map((b) => [b.week, b.col, b.title])).toEqual([[1, 4, '休み'], [2, 0, '休み'], [3, 0, '休み']])
  })
  it('祝日と行事は帯にも件数にも入れず、祝日だけ赤い(土曜と重なっても)', () => {
    const book = makeBook([one('a', '2026-12-25')], [{ date: '2026-12-25', name: 'クリスマス', off: false }, { date: '2026-12-26', name: '見本の日', off: true }])
    const weeks = monthMaker({ now: NOW, tasks: [] }, TODAY, undefined, book)('2026-12')
    const of = (d: DateStr) => [cell(weeks.flat(), d).tone, cell(weeks.flat(), d).label]
    expect([of('2026-12-25'), of('2026-12-26')]).toEqual([[undefined, '12月25日 予定1件'], ['sunday', '12月26日']])
    expect(bandsOf(weeks, book, { day: 96, row: 96, compact: false, cell: 24 }).bands).toHaveLength(1)
  })
})
