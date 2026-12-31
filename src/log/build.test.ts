import { describe, expect, it } from 'vitest'
import { addDays, logicalDate } from '../model/dates'
import type { Repeat } from '../model/types'
import { barsOf, dayLabel, hasLegend, hasTime, kindText, monthLog, unreadableText, weekLabel, weekMonths, weekTotals, type DayState, type DoneDays, type LogDay, type MonthInput } from './build'

const everyday = { section: 'everyday' } as const
const days = (...list: (string | [string, number])[]): DoneDays => new Map(list.map((d) => (typeof d === 'string' ? [d, 0] : d)))
const cells = (input: Partial<MonthInput>) =>
  monthLog({ repeat: everyday, month: '2026-12', today: '2026-12-26', done: days(), doneBefore: false, ...input }).flat().filter((c): c is LogDay => !!c)
/** その状態の日(数字だけ) */
const on = (list: LogDay[], state: DayState) => list.filter((c) => c.state === state).map((c) => c.day)
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

describe('月の表の枠', () => {
  it('everyday: 前の月にやっていれば1日から、昨日まで', () => {
    const c = cells({ done: days('2026-12-03', '2026-12-25'), doneBefore: true })
    expect(on(c, 'done')).toEqual([3, 25])
    expect(on(c, 'missed')).toEqual([1, 2, ...range(4, 24)])
    expect(on(c, 'today')).toEqual([26])
    expect(on(c, 'future')).toEqual(range(27, 31))
  })
  it('everyday: 前の月にやっていなければ、その月で最初にやった日から', () => {
    const c = cells({ done: days('2026-12-20', '2026-12-22') })
    expect(on(c, 'none')).toEqual(range(1, 19))
    expect(on(c, 'missed')).toEqual([21, 23, 24, 25])
  })
  it('その月が0件でも、前の月にやっていれば枠を出す。2つとも0件なら出さない', () => {
    expect(on(cells({ doneBefore: true }), 'missed')).toEqual(range(1, 25))
    expect(on(cells({}), 'missed')).toEqual([])
    expect(on(cells({}), 'none')).toEqual(range(1, 25))
  })
  it('weekly: 決めた曜日だけ。ほかの曜日にやった日も出す', () => {
    const repeat = { section: 'weekly', days: ['mon', 'thu'] } satisfies Partial<Repeat>
    const c = cells({ repeat, done: days('2026-12-05', '2026-12-10'), doneBefore: false })
    // 12/5 は土曜。枠はそのあとの月曜と木曜
    expect(on(c, 'done')).toEqual([5, 10])
    expect(on(c, 'missed')).toEqual([7, 14, 17, 21, 24])
  })
  it('hobbies と other は枠を出さない。hobbies はその日の分も返す', () => {
    for (const section of ['hobbies', 'other'] as const) {
      const c = cells({ repeat: { section }, done: days(['2026-12-02', 90]), doneBefore: true })
      expect(on(c, 'missed')).toEqual([])
      expect(c[1]).toMatchObject({ state: 'done', min: 90 })
    }
  })
  it('今日: やれば done、まだなら today。どちらも isToday', () => {
    expect(cells({ done: days('2026-12-26') })[25]).toMatchObject({ state: 'done', isToday: true })
    expect(cells({})[25]).toMatchObject({ state: 'today', isToday: true })
  })
  it('まだ分からない月は、前の月にやっていても日付だけ', () => {
    const c = cells({ month: '2026-10', done: null, doneBefore: true })
    expect(on(c, 'none')).toEqual(range(1, 31))
  })
  it('朝4時の前は前の日が今日。4時を過ぎたら、その日は枠になる', () => {
    const at = (time: string) => cells({ month: '2026-12', today: logicalDate(new Date(`2027-01-01T${time}:00+09:00`)), doneBefore: true })
    expect(at('03:59')[30].state).toBe('today')
    expect(at('04:00')[30]).toMatchObject({ state: 'missed', isToday: false })
  })
  it('前後の月の日は空のマス。4週の月、6週の月、年をまたぐ月', () => {
    const shape = (month: string) => monthLog({ repeat: everyday, month, today: '2027-06-01', done: days(), doneBefore: false }).map((w) => w.filter(Boolean).length)
    expect(shape('2026-02')).toEqual([7, 7, 7, 7])
    expect(shape('2026-08')).toEqual([1, 7, 7, 7, 7, 2])
    expect(shape('2027-01')).toEqual([2, 7, 7, 7, 7, 1])
  })
})

describe('休んだ日', () => {
  const rest = (section: Repeat['section'], ...pauses: { from: string; to?: string }[]) => ({ section, days: section === 'weekly' ? ['mon' as const] : undefined, pauses })
  const lines = (list: LogDay[]) => list.filter((c) => c.line).map((c) => [c.day, c.line!.left, c.line!.right])
  it('4種類とも、曜日に関係なく休んだ日全部。先の日には引かず、今日も休み', () => {
    for (const section of ['everyday', 'weekly', 'hobbies', 'other'] as const) {
      const c = cells({ repeat: rest(section, { from: '2026-12-22' }), doneBefore: true })
      expect(on(c, 'rest')).toEqual([22, 23, 24, 25, 26])
      expect(c[25]).toMatchObject({ state: 'rest', isToday: true })
      expect(on(c, 'future')).toEqual(range(27, 31))
      expect(lines(c)).toEqual([[22, false, true], [23, true, true], [24, true, true], [25, true, true], [26, true, false]])
    }
  })
  it('1日だけの休み。再開の日からは今までどおり。チェックがある日はやった日で、線が切れる', () => {
    const one = cells({ repeat: rest('everyday', { from: '2026-12-10', to: '2026-12-11' }), doneBefore: true })
    expect(lines(one)).toEqual([[10, false, false]])
    expect(one[10].state).toBe('missed')
    const c = cells({ repeat: rest('everyday', { from: '2026-12-08', to: '2026-12-13' }), done: days('2026-12-10'), doneBefore: true })
    expect(on(c, 'done')).toEqual([10])
    expect(lines(c)).toEqual([[8, false, true], [9, true, false], [11, false, true], [12, true, false]])
    expect(dayLabel(c[7], false)).toBe('12/8 休止')
  })
  it('月の始まりと終わりをまたぐ休みは、マスの端まで。隣の月の日にやっていれば切る', () => {
    const repeat = rest('everyday', { from: '2026-10-30', to: '2026-12-02' })
    const nov = cells({ repeat, month: '2026-11' })
    expect(on(nov, 'rest')).toEqual(range(1, 30))
    expect([nov[0].line, nov[29].line]).toEqual([{ left: true, right: true }, { left: true, right: true }])
    expect(cells({ repeat, month: '2026-11', doneOutside: (d) => d === '2026-12-01' })[29].line).toEqual({ left: true, right: false })
  })
  it('枠を出し始める日は変わらない。まだ読めていない月は日付だけ', () => {
    const repeat = rest('everyday', { from: '2026-12-05', to: '2026-12-08' })
    const c = cells({ repeat, done: days('2026-12-20') })
    expect(on(c, 'rest')).toEqual([5, 6, 7])
    expect(on(c, 'none')).toEqual([...range(1, 4), ...range(8, 19)])
    expect(on(cells({ repeat, done: null }), 'rest')).toEqual([])
  })
  it('8週間: 7日とも休みで0時間の週だけ rest', () => {
    const w = (pauses: { from: string; to?: string }[], done = days()) => weekTotals('2026-12-26', (m) => new Map([...done].filter(([d]) => d.startsWith(m))), { pauses }).filter((x) => x.rest).map((x) => x.start)
    expect(w([{ from: '2026-12-07', to: '2026-12-14' }])).toEqual(['2026-12-07'])
    expect(w([{ from: '2026-12-08', to: '2026-12-14' }])).toEqual([])
    expect(w([{ from: '2026-12-07', to: '2026-12-13' }])).toEqual([])
    expect(w([{ from: '2026-12-07', to: '2026-12-14' }], days(['2026-12-09', 10]))).toEqual([])
    // 決めずに休んでいれば今週も。2つの期間でつながっていてもよい
    expect(w([{ from: '2026-12-14', to: '2026-12-17' }, { from: '2026-12-17' }])).toEqual(['2026-12-14', '2026-12-21'])
    expect(weekLabel({ start: '2026-12-07', min: 0, rest: true })).toBe('12/7 の週 休止')
  })
})

describe('字', () => {
  it('読み上げ', () => {
    const c = cells({ done: days(['2026-12-02', 90]), doneBefore: true })
    expect(dayLabel(c[23], false)).toBe('12/24 チェック無し')
    expect(dayLabel(c[1], false)).toBe('12/2 やった')
    expect(dayLabel(c[1], true)).toBe('12/2 1.5h')
    expect(dayLabel(c[25], false)).toBe('12/26 今日')
    expect(dayLabel(c[30], false)).toBe('12/31')
  })
  it('種類', () => {
    expect(kindText({ section: 'everyday' })).toBe('everyday')
    expect(kindText({ section: 'weekly', days: ['mon', 'thu'] })).toBe('weekly · mon thu')
    expect(kindText({ section: 'hobbies', tier: 'main', target_min: 240 })).toBe('main · 4.0h/week')
    expect(kindText({ section: 'other' })).toBe('other')
  })
  it('読めないとき', () => {
    expect(unreadableText('2026-10', true)).toBe('電波がないので、10月の記録は読めません。')
    expect(unreadableText('2026-09', false)).toBe('9月の記録を読めませんでした。')
  })
})

describe('週ごとの合計', () => {
  const totals = (today: string, done: DoneDays, unread: string[] = []) =>
    weekTotals(today, (m) => (unread.includes(m) ? null : new Map([...done].filter(([d]) => d.startsWith(m)))))

  it('月曜から日曜。左が古く右が今週', () => {
    // 12/20 は日曜、12/21 は月曜
    const w = totals('2026-12-26', days(['2026-11-01', 5], ['2026-11-02', 10], ['2026-12-20', 30], ['2026-12-21', 60], ['2026-12-26', 15]))
    expect(w.map((x) => x.start)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'])
    expect(w.map((x) => x.min)).toEqual([10, 0, 0, 0, 0, 0, 30, 75])
  })
  it('年をまたぐ週は、2つの年の分を足す', () => {
    const w = totals('2027-01-06', days(['2026-12-28', 10], ['2027-01-03', 20], ['2027-01-04', 40]))
    expect(w.slice(-2)).toEqual([{ start: '2026-12-28', min: 30 }, { start: '2027-01-04', min: 40 }])
  })
  it('読めていない日が入る週は null。月をまたぐ週も', () => {
    expect(weekMonths('2026-12-15')).toEqual(['2026-10', '2026-11', '2026-12'])
    const w = totals('2026-12-15', days(['2026-11-01', 30], ['2026-11-02', 20]), ['2026-10'])
    // 10/26 の週は 10/31 までが読めていない
    expect(w.slice(0, 2)).toEqual([{ start: '2026-10-26', min: null }, { start: '2026-11-02', min: 20 }])
  })
  it('8週とも0なら出さない。読めて1つでもあれば出す', () => {
    expect(hasTime(totals('2026-12-15', days()))).toBe(false)
    expect(hasTime(totals('2026-12-15', days(), ['2026-10']))).toBe(false)
    expect(hasTime(totals('2026-12-15', days(['2026-10-28', 5])))).toBe(true)
  })
  it('棒: 目標にちょうど届いた週は reached。上の端は一番高い週か目標の1.4倍', () => {
    const weeks = [100, 99, 0, null].map((min, i) => ({ start: addDays('2026-12-07', 7 * i), min }))
    const low = barsOf(weeks, 100)
    expect(low.target).toBeCloseTo(1 / 1.4)
    expect(low.bars.map((b) => b.reached)).toEqual([true, false, false, false])
    expect(low.bars[2].height).toBe(0)
    expect(low.bars[3].height).toBeNull()
    expect(barsOf([{ start: '2026-12-07', min: 400 }], 100)).toMatchObject({ target: 0.25, bars: [{ height: 1 }] })
    expect(barsOf([{ start: '2026-12-07', min: 0 }], 0)).toMatchObject({ target: null, bars: [{ height: 0, reached: false }] })
  })
})

describe('途中まで', () => {
  const partials = (...d: string[]) => new Set(d)
  it('完了 → 途中まで → 休んだ日 の順。途中までの日は休みの線を切る。今日も出す', () => {
    const c = cells({
      repeat: { ...everyday, pauses: [{ from: '2026-12-10', to: '2026-12-15' }] },
      done: days('2026-12-09', '2026-12-11'),
      partials: partials('2026-12-08', '2026-12-11', '2026-12-13', '2026-12-26'),
    })
    expect(on(c, 'done')).toEqual([9, 11])
    expect(on(c, 'partial')).toEqual([8, 13, 26])
    expect(on(c, 'rest')).toEqual([10, 12, 14])
    expect(c[11].line).toEqual({ left: false, right: false })
    expect(c[25]).toMatchObject({ state: 'partial', isToday: true })
  })
  it('途中までの日しか無い月でも、その日から枠を出す', () => {
    const c = cells({ partials: partials('2026-12-20') })
    expect(on(c, 'none')).toEqual(range(1, 19))
    expect(on(c, 'partial')).toEqual([20])
    expect(on(c, 'missed')).toEqual(range(21, 25))
  })
  it('weekly の曜日でない日も、other も出す。まだ読めていない月には出さない', () => {
    const weekly = { section: 'weekly', days: ['mon'] } satisfies Partial<Repeat>
    expect(on(cells({ repeat: weekly, partials: partials('2026-12-05') }), 'partial')).toEqual([5])
    expect(on(cells({ repeat: { section: 'other' }, partials: partials('2026-12-05') }), 'partial')).toEqual([5])
    expect(on(cells({ done: null, partials: partials('2026-12-05') }), 'partial')).toEqual([])
  })
  it('読み上げと、印の説明を出す繰り返し', () => {
    expect(dayLabel(cells({ partials: partials('2026-12-10') })[9], false)).toBe('12/10 途中まで')
    const kids = [{ id: '0a01', title: 'a' }]
    expect(hasLegend({ section: 'everyday', kids }, partials())).toBe(true)
    expect(hasLegend(everyday, partials('2026-12-10'))).toBe(true)
    expect(hasLegend(everyday, partials())).toBe(false)
    expect(hasLegend({ section: 'hobbies', kids }, partials())).toBe(false)
  })
})
