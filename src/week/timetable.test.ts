// week の時間割: 出す時間、終日と続く予定の段、面の位置と重なり、締切の線、今の線、置く場所
import { describe, expect, it } from 'vitest'
import { makeBook, type PlanEvent } from '../events/build'
import { addDays, logicalDate } from '../model/dates'
import type { DateStr, Task } from '../model/types'
import { columnLayout, dayGap, dayScroll, linesOf, timetable } from './timetable'

const TODAY = '2026-12-24' // thu
const at = (s: string) => Date.parse(`${s}:00+09:00`)
const NOW = new Date(at('2026-12-24T13:40'))
let n = 0
const task = (p: Partial<Task>): Task => ({ id: `t${++n}`, title: 't', status: 'todo', priority: 'soon', created: '', updated: '', body: '', ...p })
const timed = (id: string, start: string, end: string): PlanEvent => {
  const first = logicalDate(new Date(at(start)))
  return { id, title: id, kind: 'timed', first, last: first, start: at(start), end: at(end) }
}
const allday = (id: string, date: DateStr): PlanEvent => ({ id, title: id, kind: 'allday', first: date, last: date })
const long = (id: string, first: DateStr, last: DateStr): PlanEvent => ({ id, title: id, kind: 'long', first, last })
const see = (events: PlanEvent[] = [], tasks: Task[] = [], now = NOW, cell = 24) => {
  const today = logicalDate(now)
  return timetable({ days: Array.from({ length: 7 }, (_, i) => addDays(today, i)), plansOn: makeBook(events).plansOn, tasks, now, cell })
}
const span = (events: PlanEvent[], tasks: Task[] = []) => {
  const t = see(events, tasks)
  return [t.from, t.to]
}
const D = '2026-12-25'
const N = '2026-12-26'

describe('出す時間', () => {
  it('ふつうの週と予定の無い週は 8〜24時', () => {
    expect([span([]), span([timed('a', `${D}T08:00`, `${D}T10:00`), timed('b', `${D}T20:00`, `${N}T00:00`)])]).toEqual([[8, 24], [8, 24]])
    expect(see().height).toBe(192)
  })
  it('外にある予定と締切の分だけ、2時間ずつ広げる', () => {
    expect(span([timed('a', `${D}T06:00`, `${D}T07:30`)])).toEqual([6, 24])
    expect(span([timed('a', `${D}T05:50`, `${D}T07:30`)])).toEqual([4, 24])
    expect(span([], [task({ due: D, due_time: '07:00' })])).toEqual([6, 24])
    expect(span([timed('a', `${D}T23:00`, `${N}T01:30`)])).toEqual([8, 26])
    expect(span([], [task({ due: N, due_time: '03:30' })])).toEqual([8, 28])
  })
  it('朝4時を越える予定は 28 で切り、下の角を丸めない', () => {
    const t = see([timed('a', `${D}T22:00`, `${N}T06:00`)])
    expect([t.from, t.to]).toEqual([8, 28])
    expect(t.blocks.map((b) => [b.top, b.height, b.cut])).toEqual([[168, 72, true]])
    // ちょうど4時までなら切れていない
    expect(see([timed('a', `${D}T22:00`, `${N}T04:00`)]).blocks[0].cut).toBe(false)
  })
  it('7日の外の予定と締切、終日の予定では広げない', () => {
    expect(span([timed('a', '2026-12-23T05:00', '2026-12-23T06:00'), timed('b', '2026-12-31T23:00', '2027-01-01T02:00'), allday('c', D)], [task({ due: '2026-12-31', due_time: '05:00' })])).toEqual([8, 24])
  })
  it('時の線は4時間ごと。広げた端にも引き、24を越えたら時計の数字', () => {
    const lines = (events: PlanEvent[]) => see(events).hours.map((h) => [h.label, h.top])
    expect(lines([])).toEqual([['8', 0], ['12', 48], ['16', 96], ['20', 144], ['24', 192]])
    expect(lines([timed('a', `${D}T06:00`, `${D}T07:00`), timed('b', `${D}T23:00`, `${N}T01:30`)]).map((l) => l[0])).toEqual(['6', '8', '12', '16', '20', '24', '2'])
    expect(lines([timed('b', `${D}T23:00`, `${N}T03:30`)]).at(-1)).toEqual(['4', 240])
  })
})

describe('面の位置', () => {
  const place = (events: PlanEvent[]) => see(events).blocks.map((b) => [b.event.id, b.col, b.top, b.height, b.at, b.of])
  it('1時間12px。いちばん低くて12px', () => {
    expect(place([timed('a', `${TODAY}T17:00`, `${TODAY}T21:00`), timed('b', `${D}T13:00`, `${D}T13:30`), timed('c', `${N}T09:00`, `${N}T09:00`)])).toEqual([
      ['a', 0, 108, 48, 0, 1],
      ['b', 1, 60, 12, 0, 1],
      ['c', 2, 12, 12, 0, 1],
    ])
  })
  it('下の端からはみ出す分だけ上へずらす', () => {
    expect(place([timed('a', `${D}T23:40`, `${N}T00:00`)])).toEqual([['a', 1, 180, 12, 0, 1]])
  })
  it('0:30 に始まる予定は、前の日の列', () => {
    expect(place([timed('a', `${N}T00:30`, `${N}T01:30`)])).toEqual([['a', 1, 198, 12, 0, 1]])
  })
  it('重なりは等しく分ける(2件・3件)。続けて並ぶ2件は分けない', () => {
    const slots = (...times: [string, string][]) => place(times.map(([s, e], i) => timed(`e${i}`, `${D}T${s}`, `${D}T${e}`))).map((b) => b.slice(4))
    expect(slots(['10:00', '12:00'], ['11:00', '13:00'])).toEqual([[0, 2], [1, 2]])
    expect(slots(['10:00', '13:00'], ['11:00', '13:00'], ['12:00', '14:00'])).toEqual([[0, 3], [1, 3], [2, 3]])
    expect(slots(['10:00', '12:00'], ['12:00', '13:00'])).toEqual([[0, 1], [0, 1]])
    // つながった集まり: 3つ目は1つ目の下の空いた所に入り、幅は2つ分
    expect(slots(['10:00', '12:00'], ['11:00', '14:00'], ['12:00', '13:00'], ['15:00', '16:00'])).toEqual([[0, 2], [1, 2], [0, 2], [0, 1]])
  })
  it('30分の予定が2件続くと、見える高さで重なる', () => {
    expect(place([timed('a', `${D}T13:00`, `${D}T13:30`), timed('b', `${D}T13:30`, `${D}T14:00`)])).toEqual([['a', 1, 60, 12, 0, 2], ['b', 1, 66, 12, 1, 2]])
  })
  it('字は28px から折り返す', () => {
    expect([12, 27, 28, 41, 42, 48].map(linesOf)).toEqual([1, 1, 2, 2, 3, 3])
  })
})

describe('1マスが24px でないとき(スマホ)', () => {
  const EVENTS = [timed('a', `${TODAY}T17:00`, `${TODAY}T21:00`), timed('b', `${D}T15:30`, `${D}T18:00`), timed('c', `${N}T21:00`, `${N}T22:40`)]
  it('25px: 時の線は全部25の倍数。面の上下は整数(Figma の幅390px と同じ)', () => {
    const t = see(EVENTS, [], NOW, 25)
    expect([t.height, t.hours.map((h) => h.top)]).toEqual([200, [0, 50, 100, 150, 200]])
    expect(t.blocks.map((b) => [b.top, b.height])).toEqual([[113, 50], [94, 31], [163, 20]])
  })
  it('20〜28px のどれでも、広げた週も、線は1マスの倍数で、面・締切・今の線は整数で高さの中', () => {
    const wide = [...EVENTS, timed('d', `${D}T05:10`, `${D}T06:20`), timed('e', `${N}T23:10`, '2026-12-27T01:50')]
    const tasks = [task({ due: D, due_time: '11:15' }), task({ due: N, due_time: '23:59' })]
    for (let cell = 20; cell <= 28; cell++)
      for (const events of [EVENTS, wide]) {
        const t = see(events, tasks, NOW, cell)
        expect(t.height).toBe(((t.to - t.from) / 2) * cell)
        expect(t.hours.filter((h) => h.top % cell !== 0)).toEqual([])
        for (const b of t.blocks) {
          expect(Number.isInteger(b.top) && Number.isInteger(b.height)).toBe(true)
          expect(b.top >= 0 && b.height >= 12 && b.top + b.height <= t.height).toBe(true)
        }
        expect([...t.dues.map((d) => d.top), t.now!.top].every(Number.isInteger)).toBe(true)
      }
  })
})

describe('終日と続く予定の段', () => {
  const bands = (events: PlanEvent[]) => see(events).bands.map((b) => [b.event.id, b.lane, b.col, b.days, b.start, b.end])
  it('続く予定が先で、重なったら段を足す。無ければ段ごと無い', () => {
    expect(bands([allday('会', D), long('合宿', D, '2026-12-27'), long('旅', N, '2026-12-28')])).toEqual([
      ['合宿', 0, 1, 3, true, true],
      ['旅', 1, 2, 3, true, true],
      ['会', 1, 1, 1, true, true],
    ])
    expect([see([allday('会', D)]).lanes, see([timed('a', `${D}T10:00`, `${D}T11:00`)]).lanes]).toEqual([1, 0])
  })
  it('空いた段があれば上に詰める', () => {
    expect(bands([long('合宿', TODAY, D), long('旅', N, '2026-12-28')]).map((b) => b[1])).toEqual([0, 0])
  })
  it('7日の前から続く・後へ続く側は丸めない', () => {
    expect(bands([long('前', '2026-12-20', D)])).toEqual([['前', 0, 0, 2, false, true]])
    expect(bands([long('後', '2026-12-29', '2027-01-03')])).toEqual([['後', 0, 5, 2, true, false]])
    expect(bands([long('全部', '2026-12-20', '2027-01-03')])).toEqual([['全部', 0, 0, 7, false, false]])
  })
})

describe('締切の線', () => {
  const dues = (tasks: Task[]) => see([], tasks).dues.map((d) => [d.col, d.top, d.color])
  it('その日の時刻に2px。今日は橙、先は青', () => {
    expect(dues([task({ due: TODAY, due_time: '18:00' }), task({ due: D, due_time: '12:00' })])).toEqual([[0, 119, 'warn'], [1, 47, 'accent']])
  })
  it('時刻なし・完了・7日の外は出ない', () => {
    expect(dues([task({ due: D }), task({ due: D, due_time: '12:00', status: 'done' }), task({ due: '2026-12-31', due_time: '12:00' })])).toEqual([])
  })
  it('23:59 と 24:00(次の日の 00:00)は、いちばん下の線のすぐ上に1本', () => {
    expect(dues([task({ due: D, due_time: '23:59' }), task({ due: N, due_time: '00:00' })])).toEqual([[1, 190, 'accent']])
    expect(see([], [task({ due: N, due_time: '00:00' })]).to).toBe(24)
  })
  it('3:30 の締切は前の日の列。広げた週の 24:00 は時刻どおり', () => {
    const t = see([], [task({ due: N, due_time: '03:30' }), task({ due: N, due_time: '00:00' })])
    expect(t.dues.map((d) => [d.col, d.top])).toEqual([[1, 238], [1, 191]])
  })
})

describe('今の線', () => {
  const now = (time: string, events: PlanEvent[] = []) => see(events, [], new Date(at(time))).now
  it('今日の列に出す。出している時間の外なら無し', () => {
    expect([now('2026-12-24T07:00'), now('2026-12-24T13:40')]).toEqual([undefined, { col: 0, top: 68 }])
  })
  it('0:30 は、24時までの週なら無し、26時までの週なら前の日(今日)の列', () => {
    expect(now('2026-12-25T00:30')).toBeUndefined()
    expect(now('2026-12-25T00:30', [timed('a', `${D}T23:00`, `${N}T01:30`)])).toEqual({ col: 0, top: 198 })
  })
})

describe('置く場所', () => {
  it('右の列: 左の端から24px 以上あけた最初の線から、48px 以上の24の倍数', () => {
    expect(columnLayout(664, 1140)).toEqual({ left: 696, day: 48 })
    expect(columnLayout(534, 860)).toEqual({ left: 576, day: 48 })
    expect(columnLayout(800, 1400)).toEqual({ left: 840, day: 72 })
  })
  it('1日の右のあきは、72px から12px', () => {
    expect([45, 48, 71, 72, 96].map(dayGap)).toEqual([6, 6, 6, 12, 12])
  })
  it('日付を押したら画面の上から8px へ。左の列が止まる所より先へは送らず、もう見えていれば動かさない', () => {
    expect(dayScroll({ date: 900, margin: 8, seen: true })).toBe(892)
    expect(dayScroll({ date: 900, margin: 8, stuckTop: 1000, seen: false })).toBe(892)
    expect(dayScroll({ date: 900, margin: 8, stuckTop: 300, seen: false })).toBe(300)
    expect(dayScroll({ date: 900, margin: 8, stuckTop: 300, seen: true })).toBeUndefined()
  })
})
