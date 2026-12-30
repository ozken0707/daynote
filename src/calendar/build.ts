// カレンダー画面の計算(仕様書「カレンダー画面」)。どの月にどの日を並べるか、マスに何を出すか、選ぶ日、印の幅、大きさは、このファイルだけで決める。
// 1日の中身(どの見出しに入るか・並び・時刻・色)は week と同じ dayMaker に聞く。表示はしない。
import { nextLine, type Grid } from '../app/gridLine'
import { EMPTY_BOOK, type EventBook } from '../events/build'
import { placeKey } from '../list/rowKey'
import { addDays, dayTone, dueColor, monthOf, weekDates, type DayTone, type DueColor } from '../model/dates'
import type { DateStr, Task } from '../model/types'
import { beforePick, type HeldDays, type Spot } from '../today/sections'
import { dayMaker, sectionName, type WeekDay, type WeekInput } from '../week/build'

// ---- 月 ----

/** 例 2026-12 */
export type Month = string

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

export function shiftMonth(month: Month, n: number): Month {
  const [y, m] = month.split('-').map(Number)
  const at = y * 12 + (m - 1) + n
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`
}

/** 1日から月末までの週(日曜始まり、4〜6週)。前後の月の日も、その週の分だけ入る */
export function monthWeeks(month: Month): DateStr[][] {
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1)
  const weeks: DateStr[][] = []
  for (let day = `${month}-01`; ; day = addDays(day, 7)) {
    const week = weekDates(day)
    weeks.push(week)
    if (week[6] >= last) return weeks
  }
}

/** 月の見出し。今年以外は年を付ける(january 2027) */
export function monthTitle(month: Month, today: DateStr) {
  const [y, m] = month.split('-')
  const name = MONTHS[Number(m) - 1]
  return { number: String(Number(m)), name: y === today.slice(0, 4) ? name : `${name} ${y}` }
}

// ---- 見ている月と選んだ日 ----

/** today: この形にしたときの今日(朝4時に日が変わったかを見る) */
export type CalendarAt = { month: Month; day: DateStr; today: DateStr }
/** week のタブの中で出している方と、カレンダーの覚え書き(null は、まだ出していないか忘れたあと) */
export type WeekPlace = { view: 'week' | 'calendar'; at: CalendarAt | null }

/** ほかのタブから来たとき・開き直したとき。いつも week から、カレンダーは今月と今日から */
export const freshPlace: WeekPlace = { view: 'week', at: null }

export const openAt = (today: DateStr): CalendarAt => ({ month: monthOf(today), day: today, today })

/** 右上の切り替え。見ていた月と選んだ日は覚えたまま */
export const switchView = (p: WeekPlace, view: WeekPlace['view'], today: DateStr): WeekPlace => ({ view, at: p.at ?? openAt(today) })

/** タブを押したとき。同じタブなら何も変えない(カレンダーのまま一番上へ戻るだけ) */
export const placeAfterTab = (p: WeekPlace, sameTab: boolean): WeekPlace => (sameTab ? p : freshPlace)

/** 朝4時に日が変わった: 今日を選んでいたら新しい今日へ移し、月も合わせる。ほかの日ならそのまま */
export function rollOver(at: CalendarAt, today: DateStr): CalendarAt {
  if (at.today === today) return at
  return at.day === at.today ? openAt(today) : { ...at, today }
}

/** 月を移ったときに選ぶ日: 今月は今日、ほかの月は最初に締切のある日、締切が無ければ1日 */
export function firstDay(month: Month, today: DateStr, dayOf: (date: DateStr) => WeekDay): DateStr {
  if (month === monthOf(today)) return today
  const days = monthWeeks(month)
    .flat()
    .filter((d) => monthOf(d) === month)
  return days.find((d) => dayOf(d).groups[0]?.name === 'deadline') ?? days[0]
}

// ---- マス ----

/** 1つのマスに出す締切の数。これを越えたら1件減らして「+残りの数」を出す */
const DUES_MAX = 3
/** do・progress の四角を並べる数(パソコンの一番狭いマスに収まる数) */
const SQUARES_MAX = 5
/** スマホは、数字の右に2個ずつ2段 */
const SMALL_SQUARES_MAX = 4

export type CellDue = { key: string; id: string; title: string; theme?: string; color?: DueColor }
export type CellSquare = { key: string; kind: 'do' | 'progress' }
export type Cell = {
  date: DateStr
  /** 13 など。頭に0は付けない */
  day: string
  /** ahead: 今日から先 / past: 過ぎた日 / out: 前後の月 */
  when: 'ahead' | 'past' | 'out'
  tone?: DayTone
  isToday: boolean
  /** その日の締切の全部(スマホの横線は全部を並べる) */
  dues: CellDue[]
  /** パソコンで名前を出す数と、「+N」の N(0なら出さない) */
  named: number
  more: number
  squares: CellSquare[]
  /** 読み上げ: 12月25日 締切1件 do 1件 progress 1件 予定1件(祝日と行事は数えない) */
  label: string
}

/** マスの中の名前と印の名前(一覧の行の名前と分ける) */
const cellKey = (id: string, date: DateStr) => placeKey(id, `${date}/cell`)

function squaresOf(dos: CellSquare[], progresses: CellSquare[], max = SQUARES_MAX) {
  // 入りきらないときも、両方あることは分かるように1つずつは残す
  const shownDos = dos.slice(0, max - Math.min(1, progresses.length))
  return [...shownDos, ...progresses.slice(0, max - shownDos.length)]
}

/** スマホのマスに出す四角(マスの四角をさらに減らす) */
export const smallSquares = (squares: CellSquare[]) =>
  squaresOf(
    squares.filter((s) => s.kind === 'do'),
    squares.filter((s) => s.kind === 'progress'),
    SMALL_SQUARES_MAX,
  )

function cellOf(day: WeekDay, month: Month, today: DateStr, byId: ReadonlyMap<string, Task>, book: EventBook): Cell {
  const { date } = day
  const rows = (name: 'deadline' | 'do' | 'progress') => day.groups.find((g) => g.name === name)?.rows ?? []
  const dues = rows('deadline').map((r): CellDue => {
    const t = byId.get(r.id)!
    return { key: cellKey(r.id, date), id: r.id, title: r.title, theme: t.theme, color: dueColor(t, today) }
  })
  const [dos, progresses] = (['do', 'progress'] as const).map((kind) => rows(kind).map((r): CellSquare => ({ key: cellKey(r.id, date), kind })))
  const named = dues.length > DUES_MAX ? DUES_MAX - 1 : dues.length
  const count = (word: string, n: number) => (n ? ` ${word}${n}件` : '')
  return {
    date,
    day: String(Number(date.slice(8))),
    when: monthOf(date) !== month ? 'out' : date < today ? 'past' : 'ahead',
    tone: dayTone(date, book.isHoliday(date)),
    isToday: date === today,
    dues,
    named,
    more: dues.length - named,
    squares: squaresOf(dos, progresses),
    label: `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日${count('締切', dues.length)}${count('do ', dos.length)}${count('progress ', progresses.length)}${count('予定', book.plansOn(date).length)}`,
  }
}

/**
 * 月の表。日を決めてから約0.9秒の間(held)は、マスの名前と印も決める前のまま。
 * 返すのは作る関数で、払っている間の前後の月も同じものから作る
 */
export function monthMaker(input: WeekInput, today: DateStr, held: HeldDays = new Map(), book: EventBook = EMPTY_BOOK): (month: Month) => Cell[][] {
  const tasks = held.size ? beforePick(input.tasks, held) : input.tasks
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const dayOf = dayMaker({ ...input, tasks })
  return (month) => monthWeeks(month).map((week) => week.map((d) => cellOf(dayOf(d), month, today, byId, book)))
}

// ---- 動かすものの名前 ----

/** マスの中のものの data-section */
export const CELL_SECTION = 'cell'

/** 並び直しの前と後で比べるための、一覧の行とマスの中のものの居場所 */
export const calendarSpots = (list: WeekDay, weeks: Cell[][]): Spot[] => [
  ...list.groups.flatMap((g) => g.rows.map((r) => ({ section: sectionName(list.date, g.name), key: r.key }))),
  ...weeks.flat().flatMap((c) => [...c.dues, ...c.squares].map((x) => ({ section: CELL_SECTION, key: x.key }))),
]

// ---- スマホの締切の横線 ----

const BARS_WIDTH = 36
const BAR_MAX = 10

/** 横線の本数・幅・間。1件に1本で、4本からは細くして36pxに収める(18本より多いと線に見えないので、そこで止める) */
export function barsOf(n: number) {
  const count = Math.min(n, 18)
  const gap = count > 12 ? 1 : 2
  const width = count ? Math.min(BAR_MAX, Math.floor(((BARS_WIDTH - gap * (count - 1)) / count) * 100) / 100) : 0
  return { count, width, gap }
}

// ---- 大きさ ----

/** 600px 以上の1マス */
const SIDE_CELL = 24
const snap = (px: number) => Math.floor(px / SIDE_CELL) * SIDE_CELL
/** スマホと同じ印のときの行の高さ(マス) */
const SMALL_ROW = 3
/** これより狭いマスには名前を入れず、スマホと同じ印にする */
const NAMED_DAY = 72

export type Space = {
  /** 中身を置ける左の端(左のタブの列・切り欠きの右)と右の端。画面の左から数える */
  from: number
  to: number
  /** 窓の高さ */
  height: number
  weeks: number
  /** 600px 以上 / 1120px 以上(media.ts の SIDE・ASIDE) */
  side: boolean
  aside: boolean
  grid: Grid
}
export type Layout = { left: number; day: number; row: number; compact: boolean; aside: boolean; cell: number }

/** 表の左の端・1日の幅・行の高さ(仕様書「大きさ」の表) */
export function layoutOf({ from, to, height, weeks, side, aside, grid }: Space): Layout {
  const { cell } = grid
  if (!side) return { left: from + grid.calendar.left, day: grid.calendar.day, row: SMALL_ROW * cell, compact: true, aside: false, cell }
  // 表の左は方眼の線の上(120px)
  const left = nextLine(from + 48, cell)
  const room = to - left
  // 右に残すのは、余白40px。右の列があるときは間48px+一覧300px+余白40px
  const day = Math.max(cell, snap((room - (aside ? 388 : 40)) / 7))
  const compact = day < NAMED_DAY
  const row = compact ? SMALL_ROW * cell : aside ? Math.min(144, Math.max(96, snap((height - 184) / weeks))) : 96
  return { left, day, row, compact, aside, cell }
}

// ---- 予定の帯 ----

/** パソコンのマスの段: 数字の下(26px)から23pxずつ。帯は段の上から3px(締切の左の色の線と同じ高さ) */
const LANES_TOP = 26
const LANE = 23
/** スマホの帯は、1日に2本まで。2本目は1本目の16px下(帯14px+間2px) */
const SMALL_LANES = 2
const SMALL_LANE = 16
/** スマホの、行の上から帯の1本目(band)と締切の横線(due)まで。2本目が次の行に入らず、横線が数字の箱(1マス+1px)とも帯とも重ならない所 */
export function smallTops(cell: number) {
  const band = Math.min(Math.round(1.5 * cell) + 1, SMALL_ROW * cell - 2 * SMALL_LANE)
  return { band, due: Math.max(cell + 3, Math.min(29, band - 5)) }
}
/** 段に入らなかった予定の線の幅と間 */
const MARK = 10 + 2

/** 帯1本。週をまたぐ予定は週ごと、締切で切れた予定は切れた所ごとに分かれる */
export type Band = {
  key: string
  /** 名前(同じ週の続きの帯では空) */
  title?: string
  week: number
  /** 始まりの曜日(日曜が0)と日数 */
  col: number
  days: number
  /** 行の上から帯の上の端まで */
  top: number
  /** 予定の本当の始まり・終わり(角を丸くする) */
  start: boolean
  end: boolean
}
export type Bands = {
  bands: Band[]
  /** 段に入らなかった予定の数(パソコンだけ。右上の短い線の数) */
  left: ReadonlyMap<DateStr, number>
}

/** 締切がふさぐ段の数(「+N」も1段) */
const lanesOfDues = (c: Cell) => c.named + Math.min(1, c.more)

/**
 * 予定の帯の段を決める。締切が先で、予定は残りの段。続く予定は週の中で段を変えない
 * (締切が一番多い日のすぐ下。足りなければ、その上の段で締切のある日だけ切る)
 */
export function bandsOf(weeks: Cell[][], book: EventBook, { day, row, compact, cell }: Pick<Layout, 'day' | 'row' | 'compact' | 'cell'>): Bands {
  const lanes = compact ? SMALL_LANES : Math.floor((row - LANES_TOP) / LANE)
  const topOf = (lane: number) => (compact ? smallTops(cell).band + SMALL_LANE * lane : LANES_TOP + 3 + LANE * lane)
  const bands: Band[] = []
  const left = new Map<DateStr, number>()
  weeks.forEach((cells, week) => {
    const blocked = cells.map((c) => (compact ? 0 : lanesOfDues(c)))
    /** その日の、予定が入った段 */
    const taken = cells.map(() => new Set<number>())
    const open = (col: number, lane: number) => lane >= blocked[col] && !taken[col].has(lane)
    const missed = (col: number) => left.set(cells[col].date, (left.get(cells[col].date) ?? 0) + 1)
    const plans = cells.map((c) => book.plansOn(c.date))

    for (const e of new Set(plans.flat().filter((p) => p.kind === 'long'))) {
      const cols = cells.flatMap((c, i) => (e.first <= c.date && c.date <= e.last ? [i] : []))
      const under = Math.max(...cols.map((i) => blocked[i]))
      const below = Array.from({ length: Math.max(0, lanes - under) }, (_, i) => under + i)
      const above = Array.from({ length: Math.min(under, lanes) }, (_, i) => Math.min(under, lanes) - 1 - i)
      // ほかの続く予定と重ならない段。締切のある日は切るので、1日でも出せればよい
      const lane = [...below, ...above].find((l) => cols.every((i) => !taken[i].has(l)) && cols.some((i) => open(i, l)))
      let named = false
      let band: Band | undefined
      for (const i of cols) {
        if (lane === undefined || !open(i, lane)) {
          band = undefined
          missed(i)
          continue
        }
        taken[i].add(lane)
        if (band) band.days++
        else {
          band = { key: `${e.id} ${cells[i].date}`, title: named ? undefined : e.title, week, col: i, days: 1, top: topOf(lane), start: cells[i].date === e.first, end: false }
          named = true
          bands.push(band)
        }
        band.end = cells[i].date === e.last
      }
    }
    plans.forEach((list, i) => {
      for (const e of list.filter((p) => p.kind !== 'long')) {
        const lane = Array.from({ length: lanes }, (_, l) => l).find((l) => open(i, l))
        if (lane === undefined) {
          missed(i)
          continue
        }
        taken[i].add(lane)
        bands.push({ key: e.id, title: e.title, week, col: i, days: 1, top: topOf(lane), start: true, end: true })
      }
    })
    // 線は、数字と do・progress の四角の間に入る数まで(四角は減らさない)
    for (const c of cells) {
      const n = left.get(c.date)
      if (!n) continue
      const room = day - 12 - 24 - 2 - (c.squares.length ? c.squares.length * 7 : 0)
      const fits = compact ? 0 : Math.min(n, Math.max(0, Math.floor((room + 2) / MARK)))
      if (fits) left.set(c.date, fits)
      else left.delete(c.date)
    }
  })
  return { bands, left }
}

// ---- 払い ----

/** 横にこれだけ動いて、縦より横が大きいときに表を動かし始める */
const DRAG_START_PX = 10
/** 表の幅のこの割合を越えて引いていたら、離したときに移る */
const DRAG_RATIO = 0.25
/** これより速く払ったら、短くても移る(px/ms) */
const DRAG_FLICK = 0.3

export function dragStart(dx: number, dy: number): 'wait' | 'drag' | 'none' {
  if (Math.abs(dx) >= DRAG_START_PX && Math.abs(dx) > Math.abs(dy)) return 'drag'
  return Math.abs(dy) >= DRAG_START_PX ? 'none' : 'wait'
}

/** 離したときに移る月の向き(次の月 1、前の月 -1、戻る 0)。speed は離す直前の速さ(右が正) */
export function dragEnd(dx: number, speed: number, width: number): -1 | 0 | 1 {
  if (Math.abs(speed) > DRAG_FLICK) return Math.sign(speed) === Math.sign(dx) ? (dx < 0 ? 1 : -1) : 0
  return Math.abs(dx) >= width * DRAG_RATIO ? (dx < 0 ? 1 : -1) : 0
}
