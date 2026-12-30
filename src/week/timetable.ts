// week の時間割の計算(仕様書「week の時間割」)。出す時間・段・面・線の位置は、このファイルだけで決める。表示はしない。
// 位置は時間の面(いちばん上の時の線から、いちばん下の時の線まで)の上の端から数えた px。
import { nextLine } from '../app/gridLine'
import type { PlanEvent } from '../events/build'
import { DAY_START_HOUR, dayStart, deadlineDate, dueColor, dueInstant, logicalDate, type DueColor } from '../model/dates'
import type { DateStr, Task } from '../model/types'

/** 縦は方眼の1マスが2時間 */
const CELL_HOURS = 2
/** ふつうに出す時間 */
const OPEN = { from: 8, to: 24 }
/** 広げられる端(その日の朝4時から次の朝4時まで)と、広げる刻み */
const EDGE = { from: DAY_START_HOUR, to: DAY_START_HOUR + 24 }
const STEP = 2
/** 時の線は4時間ごと */
const LINE_EVERY = 4
/** 面のいちばん低い高さ */
const MIN_PX = 12
/** 締切の線の太さと、いちばん下の線にこれより近ければ、そのすぐ上に置く距離 */
const DUE_PX = 2
const DUE_NEAR_PX = 6

/** 1日の幅のうち右のあき。広い日は12px */
const WIDE_DAY = 72
export const isWideDay = (day: number) => day >= WIDE_DAY
export const dayGap = (day: number) => (isWideDay(day) ? 12 : 6)

/** 900px 以上: 右の列の中の、表の左の端と1日の幅。from・to は列の左右の端(画面の左から) */
export function columnLayout(from: number, to: number) {
  const left = nextLine(from + 24, 24)
  return { left, day: Math.max(48, Math.floor((to - left) / 7 / 24) * 24) }
}

/** 終日と続く予定の帯。start・end は、本当の始まり・終わりがこの7日の中にあるか(角を丸くする) */
export type LaneBand = { event: PlanEvent; lane: number; col: number; days: number; start: boolean; end: boolean }
/** 時刻のある予定の面。重なる集まりを横に of 個に分けた at 番目。cut は、次の朝4時で切れた */
export type Block = { event: PlanEvent; col: number; top: number; height: number; at: number; of: number; cut: boolean }
export type DueLine = { col: number; top: number; color?: DueColor }
export type HourLine = { hour: number; label: string; top: number }
export type Timetable = {
  from: number
  to: number
  height: number
  lanes: number
  bands: LaneBand[]
  blocks: Block[]
  dues: DueLine[]
  now?: { col: number; top: number }
  hours: HourLine[]
}

type Input = {
  /** 今日から7日 */
  days: DateStr[]
  plansOn: (date: DateStr) => PlanEvent[]
  tasks: readonly Task[]
  now: Date
  /** 方眼の1マス。奇数なら1時間が半端になるので、面と線の上下は四捨五入して整数に置く(時の線は4時間ごとなので、いつも方眼の線の上) */
  cell: number
}

/** その日の何時か。夜中の0:00〜3:59 は24〜28時 */
const hourOf = (at: number, date: DateStr) => DAY_START_HOUR + (at - dayStart(date).getTime()) / 3600_000

/** 7日の中の予定と締切が全部入る時間 */
function spanOf(hours: { start: number; end: number }[]) {
  const first = Math.min(OPEN.from, ...hours.map((h) => h.start))
  const last = Math.max(OPEN.to, ...hours.map((h) => h.end))
  return { from: Math.max(EDGE.from, Math.floor(first / STEP) * STEP), to: Math.min(EDGE.to, Math.ceil(last / STEP) * STEP) }
}

/** 続く予定を先に、上の段から詰める */
function lanesOf(days: DateStr[], plans: PlanEvent[][]): LaneBand[] {
  const all = [...new Set(plans.flat())]
  const taken: Set<number>[] = days.map(() => new Set())
  return [...all.filter((e) => e.kind === 'long'), ...all.filter((e) => e.kind === 'allday')].map((event) => {
    const cols = days.flatMap((d, i) => (event.first <= d && d <= event.last ? [i] : []))
    let lane = 0
    while (cols.some((i) => taken[i].has(lane))) lane++
    for (const i of cols) taken[i].add(lane)
    return { event, lane, col: cols[0], days: cols.length, start: event.first === days[cols[0]], end: event.last === days[cols[cols.length - 1]] }
  })
}

/** 画面に出る高さで重なる集まりごとに、横へ等しく分ける */
function spread(list: Omit<Block, 'at' | 'of'>[]): Block[] {
  const sorted = [...list].sort((a, b) => a.top - b.top || b.height - a.height)
  const out: Block[] = []
  let group: Block[] = []
  /** 分けた列ごとの、いま埋まっている下の端 */
  let ends: number[] = []
  const close = () => {
    out.push(...group.map((b) => ({ ...b, of: ends.length })))
    group = []
    ends = []
  }
  for (const b of sorted) {
    if (group.length && b.top >= Math.max(...ends)) close()
    const free = ends.findIndex((end) => end <= b.top)
    const at = free < 0 ? ends.length : free
    ends[at] = b.top + b.height
    group.push({ ...b, at, of: 1 })
  }
  close()
  return out
}

export function timetable({ days, plansOn, tasks, now, cell }: Input): Timetable {
  const plans = days.map(plansOn)
  const timed = plans.flatMap((list, col) =>
    list.filter((e) => e.kind === 'timed').map((event) => ({ event, col, start: hourOf(event.start!, days[col]), end: hourOf(event.end ?? event.start!, days[col]) })),
  )
  const today = logicalDate(now)
  const dues = tasks.flatMap((t) => {
    const col = t.status === 'todo' && t.due && t.due_time ? days.indexOf(deadlineDate(t)!) : -1
    return col < 0 ? [] : [{ col, hour: hourOf(dueInstant(t.due!, t.due_time!).getTime(), days[col]), color: dueColor(t, today) }]
  })
  const { from, to } = spanOf([...timed, ...dues.map((d) => ({ start: d.hour, end: d.hour }))])
  const y = (hour: number) => Math.round(((hour - from) * cell) / CELL_HOURS)
  const height = y(to)

  const blocks = days.flatMap((_, col) =>
    spread(
      timed
        .filter((e) => e.col === col)
        .map(({ event, start, end }) => {
          const tall = Math.max(MIN_PX, y(Math.min(end, to)) - y(start))
          // 下の端からはみ出す分だけ、上へずらす
          return { event, col, top: Math.min(y(start), height - tall), height: tall, cut: end > to }
        }),
    ),
  )
  const lines = new Map<string, DueLine>()
  for (const d of dues) {
    const at = y(d.hour)
    const top = height - at <= DUE_NEAR_PX ? height - DUE_PX : at - DUE_PX / 2
    lines.set(`${d.col} ${top}`, { col: d.col, top, color: d.color })
  }
  const nowCol = days.indexOf(today)
  const nowHour = nowCol < 0 ? 0 : hourOf(now.getTime(), today)
  const bands = lanesOf(days, plans)
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((h) => h % LINE_EVERY === 0 || h === from || h === to)
  return {
    from,
    to,
    height,
    lanes: Math.max(0, ...bands.map((b) => b.lane + 1)),
    bands,
    blocks,
    dues: [...lines.values()],
    now: nowCol >= 0 && from <= nowHour && nowHour <= to ? { col: nowCol, top: y(nowHour) } : undefined,
    hours: hours.map((hour) => ({ hour, label: String(hour > 24 ? hour - 24 : hour), top: y(hour) })),
  }
}

// ---- 面の字 ----

const TEXT_LINE = 14
/** これより低い面は1行 */
const WRAP_PX = 28
/** 面に入る行数 */
export const linesOf = (height: number) => (height < WRAP_PX ? 1 : Math.floor(height / TEXT_LINE))

// ---- 日付を押したとき ----

/**
 * 日付を押したときの、スクロールの行き先(動かさないなら undefined)。date はページの上から数えた日付の位置、margin は画面の上にあける長さ、seen はもう全部見えているか。
 * 左の列が短くて途中で止まるときは、止まる所(stuckTop)より先へ送っても日付は動かないので、そこまでにする
 */
export function dayScroll(p: { date: number; margin: number; stuckTop?: number; seen: boolean }): number | undefined {
  const want = Math.max(0, p.date - p.margin)
  if (p.stuckTop === undefined || want <= p.stuckTop) return want
  return p.seen ? undefined : Math.max(0, p.stuckTop)
}
