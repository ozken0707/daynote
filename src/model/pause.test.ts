import { describe, expect, it } from 'vitest'
import { logicalDate } from './dates'
import { endPause, movePauseEnd, pauseOn, startPause, tidyPauses } from './pause'

const on = (pauses: { from: string; to?: string }[], date: string) => !!pauseOn({ pauses }, date)

describe('休止中かどうか', () => {
  it('from の日から、to の前の日まで。to の日からまた出る', () => {
    const p = [{ from: '2026-12-15', to: '2026-12-20' }]
    expect(['2026-12-14', '2026-12-15', '2026-12-19', '2026-12-20'].map((d) => on(p, d))).toEqual([false, true, true, false])
  })
  it('to が無ければずっと。期間が2つ。年をまたぐ', () => {
    expect(on([{ from: '2026-12-15' }], '2030-01-01')).toBe(true)
    const two = [{ from: '2026-10-01', to: '2026-10-05' }, { from: '2026-12-30', to: '2027-01-03' }]
    expect(['2026-10-04', '2026-10-05', '2026-12-29', '2026-12-31', '2027-01-02', '2027-01-03'].map((d) => on(two, d))).toEqual([true, false, false, true, true, false])
    expect(pauseOn({}, '2026-12-15')).toBeUndefined()
  })
  it('再開の日の朝4時に戻る', () => {
    const p = [{ from: '2026-12-15', to: '2026-12-20' }]
    expect(on(p, logicalDate(new Date('2026-12-20T03:59:00+09:00')))).toBe(true)
    expect(on(p, logicalDate(new Date('2026-12-20T04:00:00+09:00')))).toBe(false)
  })
})

describe('期間を変える', () => {
  it('休む・日を変える・外す・再開する', () => {
    const a = startPause({}, '2026-12-15')
    expect(a).toEqual([{ from: '2026-12-15' }])
    const b = movePauseEnd({ pauses: a }, '2026-12-16', '2027-02-08')
    expect(b).toEqual([{ from: '2026-12-15', to: '2027-02-08' }])
    expect(movePauseEnd({ pauses: b }, '2026-12-16')).toEqual(a)
    expect(endPause({ pauses: b }, '2026-12-18')).toEqual([{ from: '2026-12-15', to: '2026-12-18' }])
  })
  it('休み始めた日に再開したら、その期間は残らない。前の期間は残る', () => {
    expect(endPause({ pauses: [{ from: '2026-12-15' }] }, '2026-12-15')).toBeUndefined()
    const old = { from: '2026-10-01', to: '2026-10-05' }
    expect(endPause({ pauses: [old, { from: '2026-12-15' }] }, '2026-12-15')).toEqual([old])
  })
  it('もう一度休むと期間が増える。休んでいるときに休む・休んでいないときに変えるのは何もしない', () => {
    const once = [{ from: '2026-12-01', to: '2026-12-05' }]
    expect(startPause({ pauses: once }, '2026-12-15', '2026-12-20')).toEqual([...once, { from: '2026-12-15', to: '2026-12-20' }])
    expect(startPause({ pauses: once }, '2026-12-03')).toBe(once)
    expect(movePauseEnd({ pauses: once }, '2026-12-15', '2026-12-20')).toBe(once)
  })
  it('書く形: from の順。to が from と同じか前なら残さない。空なら無し', () => {
    expect(tidyPauses([{ from: '2026-12-15' }, { from: '2026-10-01', to: '2026-10-05' }, { from: '2026-11-02', to: '2026-11-01' }])).toEqual([{ from: '2026-10-01', to: '2026-10-05' }, { from: '2026-12-15' }])
    expect(tidyPauses([])).toBeUndefined()
  })
})
