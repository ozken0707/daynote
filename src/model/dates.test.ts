import { describe, expect, it } from 'vitest'
import {
  addDays,
  dayStart,
  dayTone,
  deadlineDate,
  doneMonthForClosed,
  doneMonthsToLoad,
  formatDateTime,
  isOverdue,
  isSameWeek,
  logicalDate,
  makeId,
  weekDates,
  weekStart,
  weekdayOf,
} from './dates'

const at = (s: string) => new Date(s)

describe('日時と id', () => {
  it('日時は秒まで +09:00 付き(端末の時間帯によらない)', () => {
    expect(formatDateTime(at('2026-12-16T12:08:05Z'))).toBe('2026-12-16T21:08:05+09:00')
    expect(formatDateTime(at('2026-12-31T15:00:00Z'))).toBe('2027-01-01T00:00:00+09:00')
  })
  it('id は時計どおりの日時+小文字16進4文字(夜中でも前の日にしない)', () => {
    expect(makeId(at('2026-12-17T17:30:00Z'))).toMatch(/^20261218-0230-[0-9a-f]{4}$/)
  })
})

describe('朝4時で日付が変わる', () => {
  it('0:00〜3:59 は前の日', () => {
    expect(logicalDate(at('2026-12-17T23:59:59+09:00'))).toBe('2026-12-17')
    expect(logicalDate(at('2026-12-18T00:00:00+09:00'))).toBe('2026-12-17')
    expect(logicalDate(at('2026-12-18T02:30:00+09:00'))).toBe('2026-12-17')
    expect(logicalDate(at('2026-12-18T03:59:59+09:00'))).toBe('2026-12-17')
    expect(logicalDate(at('2026-12-18T04:00:00+09:00'))).toBe('2026-12-18')
  })
  it('月またぎ・年またぎの夜中', () => {
    expect(logicalDate(at('2027-01-01T03:00:00+09:00'))).toBe('2026-12-31')
    expect(logicalDate(at('2027-01-01T04:00:00+09:00'))).toBe('2027-01-01')
    expect(logicalDate(at('2027-03-01T01:00:00+09:00'))).toBe('2027-02-28')
    expect(logicalDate(at('2028-03-01T01:00:00+09:00'))).toBe('2028-02-29')
  })
  it('その日の始まりは朝4時', () => {
    expect(dayStart('2026-12-18').toISOString()).toBe('2026-12-17T19:00:00.000Z')
  })
  it('日付の足し引きは月・年をまたぐ', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })
})

describe('週は月曜の朝4時から', () => {
  it('曜日', () => {
    expect(weekdayOf('2026-12-14')).toBe('mon')
    expect(weekdayOf('2026-12-20')).toBe('sun')
  })
  it('月曜の朝4時の前は前の週、4時からは新しい週', () => {
    expect(weekStart(logicalDate(at('2026-12-21T03:59:59+09:00')))).toBe('2026-12-14')
    expect(weekStart(logicalDate(at('2026-12-21T04:00:00+09:00')))).toBe('2026-12-21')
  })
  it('日曜の夜中(月曜0〜4時)は日曜の週', () => {
    const sunNight = logicalDate(at('2026-12-21T01:00:00+09:00'))
    expect(sunNight).toBe('2026-12-20')
    expect(isSameWeek(sunNight, '2026-12-14')).toBe(true)
    expect(isSameWeek(sunNight, '2026-12-21')).toBe(false)
  })
  it('月・年をまたぐ週', () => {
    expect(weekStart('2027-03-01')).toBe('2027-03-01')
  })
})

describe('今日画面の帯は日曜始まり', () => {
  const week = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']
  it('日曜の日はその日が先頭。土曜でも同じ7日', () => {
    expect(weekDates('2026-12-20')).toEqual(week)
    expect(weekDates('2026-12-26')).toEqual(week)
  })
  it('年をまたぐ週', () => {
    expect(weekDates('2027-01-01')).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
  it('日曜 3:59 はまだ前の週、4:00 から次の週', () => {
    const head = (time: string) => weekDates(logicalDate(at(`2026-12-20T${time}:00+09:00`)))[0]
    expect(head('03:59')).toBe('2026-12-13')
    expect(head('04:00')).toBe('2026-12-20')
  })
  it('土日の色', () => {
    expect(week.map((d) => dayTone(d))).toEqual(['sunday', undefined, undefined, undefined, undefined, undefined, 'saturday'])
    // 祝日は日曜と同じ。土曜と重なっても
    expect(week.map((d) => dayTone(d, true))).toEqual(Array(7).fill('sunday'))
  })
})

describe('done/ の月', () => {
  it('開いたときに読むのは論理日の今月と先月', () => {
    expect(doneMonthsToLoad(at('2026-12-17T12:00:00+09:00'))).toEqual(['2026-12', '2026-11'])
    expect(doneMonthsToLoad(at('2027-01-01T03:00:00+09:00'))).toEqual(['2026-12', '2026-11'])
    expect(doneMonthsToLoad(at('2027-01-01T04:00:00+09:00'))).toEqual(['2027-01', '2026-12'])
  })
  it('月初めの夜中に閉じたタスクは前の月のフォルダ', () => {
    expect(doneMonthForClosed('2027-01-01T02:00:00+09:00')).toBe('2026-12')
    expect(doneMonthForClosed('2027-01-01T04:00:00+09:00')).toBe('2027-01')
  })
})

describe('overdue', () => {
  it('締切がなければ overdue にならない', () => {
    expect(isOverdue({}, at('2030-01-01T00:00:00+09:00'))).toBe(false)
  })
  it('日付だけの締切は、次の日の朝4時から overdue', () => {
    const t = { due: '2026-12-17' }
    expect(isOverdue(t, at('2026-12-17T23:00:00+09:00'))).toBe(false)
    expect(isOverdue(t, at('2026-12-18T03:59:59+09:00'))).toBe(false)
    expect(isOverdue(t, at('2026-12-18T04:00:00+09:00'))).toBe(true)
  })
  it('日付だけの締切の月またぎ', () => {
    const t = { due: '2026-12-31' }
    expect(isOverdue(t, at('2027-01-01T03:00:00+09:00'))).toBe(false)
    expect(isOverdue(t, at('2027-01-01T04:00:00+09:00'))).toBe(true)
  })
  it('時刻つきの締切は、その時刻を過ぎたら overdue', () => {
    const t = { due: '2026-12-17', due_time: '23:59' }
    expect(isOverdue(t, at('2026-12-17T23:59:00+09:00'))).toBe(false)
    expect(isOverdue(t, at('2026-12-17T23:59:01+09:00'))).toBe(true)
  })
  it('夜中の時刻つき締切は時計どおり(12/18 01:00 は 12/18 の午前1時)', () => {
    const t = { due: '2026-12-18', due_time: '01:00' }
    expect(isOverdue(t, at('2026-12-18T00:59:59+09:00'))).toBe(false)
    expect(isOverdue(t, at('2026-12-18T01:00:01+09:00'))).toBe(true)
  })
})

describe('deadline に出す日', () => {
  it('日付だけの締切はその日', () => {
    expect(deadlineDate({ due: '2026-12-18' })).toBe('2026-12-18')
    expect(deadlineDate({})).toBeUndefined()
  })
  it('時刻つきは朝4時の決まりで数える', () => {
    expect(deadlineDate({ due: '2026-12-19', due_time: '00:00' })).toBe('2026-12-18')
    expect(deadlineDate({ due: '2026-12-19', due_time: '03:59' })).toBe('2026-12-18')
    expect(deadlineDate({ due: '2026-12-19', due_time: '04:00' })).toBe('2026-12-19')
    expect(deadlineDate({ due: '2027-01-01', due_time: '01:00' })).toBe('2026-12-31')
  })
  it('12/19 00:00 締切は 12/18 の deadline に出るが、overdue は時計どおり', () => {
    const t = { due: '2026-12-19', due_time: '00:00' }
    expect(isOverdue(t, at('2026-12-18T23:59:59+09:00'))).toBe(false)
    expect(isOverdue(t, at('2026-12-19T00:00:01+09:00'))).toBe(true)
  })
})
