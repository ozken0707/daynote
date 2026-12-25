// 予定の計算: 出す・出さない、祝日と行事、どの日に出すか、続く予定、行の字(どれも作り物)
import { describe, expect, it } from 'vitest'
import { baseRange, monthRange } from './range'
import { covers, makeBook, rangeTimes, toHoliday, toPlan, type PlanEvent, type RawEvent } from './build'

let n = 0
const at = (s: string) => ({ dateTime: `${s}:00+09:00` })
const timed = (start: string, end: string, p: Partial<RawEvent> = {}): RawEvent => ({ id: `e${++n}`, summary: '見本', eventType: 'default', start: at(start), end: at(end), ...p })
/** end は API と同じ、最後の日の次の日 */
const allday = (start: string, end: string, p: Partial<RawEvent> = {}): RawEvent => ({ id: `e${++n}`, summary: '見本', start: { date: start }, end: { date: end }, ...p })
const plan = (r: RawEvent) => toPlan(r)!
const book = (...raw: RawEvent[]) => makeBook(raw.map(toPlan).filter((e): e is PlanEvent => !!e))
const holiday = (date: string, summary: string, description?: string) => toHoliday({ id: `h${++n}`, summary, description, start: { date } })

describe('出す・出さない', () => {
  const base = () => timed('2026-12-25T17:00', '2026-12-25T21:00')
  it('説明に daynote: がある予定は出さない。説明が空・無いものは出す', () => {
    expect(toPlan({ ...base(), description: '課題\ndaynote:abc' })).toBeNull()
    expect(toPlan({ ...base(), description: '' })).not.toBeNull()
    expect(toPlan(base())).not.toBeNull()
    expect(toPlan({ ...base(), description: 'daynote の話' })).not.toBeNull()
  })
  it('自分が断った予定だけ出さない(ほかの人が断っても出す)', () => {
    expect(toPlan({ ...base(), attendees: [{ self: true, responseStatus: 'declined' }] })).toBeNull()
    expect(toPlan({ ...base(), attendees: [{ responseStatus: 'declined' }, { self: true, responseStatus: 'accepted' }] })).not.toBeNull()
  })
  it('誕生日・勤務場所・取り消された予定は出さない', () => {
    for (const eventType of ['birthday', 'workingLocation']) expect(toPlan({ ...base(), eventType })).toBeNull()
    expect(toPlan({ ...base(), status: 'cancelled' })).toBeNull()
  })
  it('写しに説明と参加者を残さない。開く先は https だけ', () => {
    const p = plan({ ...base(), description: 'ひみつ', attendees: [{ self: true, responseStatus: 'accepted' }], htmlLink: 'https://www.google.com/calendar/event?eid=x' })
    expect(Object.keys(p).sort()).toEqual(['end', 'first', 'id', 'kind', 'last', 'link', 'start', 'title'])
    expect(plan({ ...base(), htmlLink: 'javascript:alert(1)' }).link).toBeUndefined()
    expect(plan({ ...base(), summary: undefined }).title).toBe('(タイトルなし)')
  })
})

describe('祝日と行事', () => {
  it('「祝日」で始まるものは祝日、「祭日」は名前だけ、銀行休業日は出さない', () => {
    for (const name of ['元日', '成人の日', '振替休日']) expect(holiday('2027-01-01', name, '祝日')).toMatchObject({ name, off: true })
    for (const name of ['クリスマス', '大晦日']) expect(holiday('2026-12-25', name, '祭日\n祭日を非表示にするには…')).toMatchObject({ name, off: false })
    expect(holiday('2027-01-02', '銀行休業日', '祭日')).toBeNull()
    expect(holiday('2027-01-02', '銀行休業日', '祝日')).toBeNull()
    expect(holiday('2027-01-02', 'なにか')).toBeNull()
  })
  it('祝日や行事だけの日は、予定のある日に数えない', () => {
    const b = makeBook([], [holiday('2027-01-01', '元日', '祝日')!, holiday('2026-12-25', 'クリスマス', '祭日')!])
    expect([b.dayName('2027-01-01'), b.isHoliday('2027-01-01'), b.busy('2027-01-01'), b.dayRows('2027-01-01')]).toEqual(['元日', true, false, []])
    expect([b.dayName('2026-12-25'), b.isHoliday('2026-12-25')]).toEqual(['クリスマス', false])
    expect(b.dayName('2026-12-26')).toBeUndefined()
  })
  it('同じ日に2つあれば、祝日を先に並べる', () => {
    const b = makeBook([], [holiday('2027-02-03', '節分', '祭日')!, holiday('2027-02-03', '見本の日', '祝日')!])
    expect(b.dayName('2027-02-03')).toBe('見本の日・節分')
  })
})

describe('どの日に出すか', () => {
  const day = (r: RawEvent) => [plan(r).kind, plan(r).first, plan(r).last]
  it('0:00 と 3:59 に始まる予定は前の日、4:00 はその日。時刻は時計どおり', () => {
    expect(day(timed('2026-12-25T00:00', '2026-12-25T01:00'))).toEqual(['timed', '2026-12-24', '2026-12-24'])
    expect(day(timed('2026-12-25T03:59', '2026-12-25T05:00'))).toEqual(['timed', '2026-12-24', '2026-12-24'])
    expect(day(timed('2026-12-25T04:00', '2026-12-25T05:00'))).toEqual(['timed', '2026-12-25', '2026-12-25'])
    expect(book(timed('2026-12-25T00:00', '2026-12-25T01:00')).dayRows('2026-12-24')).toMatchObject([{ time: '00:00–01:00' }])
  })
  it('21:00〜翌2:00 も、翌10:00 までも、始まる日だけ', () => {
    for (const end of ['2026-12-26T02:00', '2026-12-26T10:00']) expect(day(timed('2026-12-25T21:00', end))).toEqual(['timed', '2026-12-25', '2026-12-25'])
  })
  it('24時間以上は続く予定。23:59 なら1日の予定', () => {
    expect(day(timed('2026-12-25T09:00', '2026-12-26T09:00'))).toEqual(['long', '2026-12-25', '2026-12-26'])
    expect(day(timed('2026-12-25T09:00', '2026-12-26T08:59'))).toEqual(['timed', '2026-12-25', '2026-12-25'])
    // 朝4時ちょうどまでなら1日の中に収まる
    expect(day(timed('2026-12-25T04:00', '2026-12-26T04:00'))).toEqual(['timed', '2026-12-25', '2026-12-25'])
  })
  it('終日1日は all day、終日2日から続く予定。終わりの日は1日引く', () => {
    expect(day(allday('2026-12-25', '2026-12-26'))).toEqual(['allday', '2026-12-25', '2026-12-25'])
    expect(day(allday('2026-12-25', '2026-12-27'))).toEqual(['long', '2026-12-25', '2026-12-26'])
    expect(book(allday('2026-12-25', '2026-12-26')).dayRows('2026-12-25').map((r) => r.time)).toEqual(['all day'])
  })
  it('時刻は1行で。終わりが無いか始まりと同じなら、始まりだけ', () => {
    const time = (r: RawEvent) => book(r).dayRows('2026-12-25')[0].time
    expect(time(timed('2026-12-25T17:00', '2026-12-25T21:00'))).toBe('17:00–21:00')
    expect(time(timed('2026-12-25T21:00', '2026-12-26T02:00'))).toBe('21:00–02:00')
    expect(time(timed('2026-12-25T17:00', '2026-12-25T17:00'))).toBe('17:00')
    expect(time(timed('2026-12-25T17:00', '2026-12-25T18:00', { end: undefined }))).toBe('17:00')
  })
})

describe('続く予定(12/27〜1/3)', () => {
  const b = book(allday('2026-12-27', '2027-01-04', { summary: '冬休み' }))
  const days = (from: number, today: string) =>
    Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 11, from + i)).toISOString().slice(0, 10)).filter((d) => b.weekRows(d, today).length)
  it('week では最初の日に1回。もう始まっていれば今日に1回', () => {
    expect(days(25, '2026-12-25')).toEqual(['2026-12-27'])
    expect(days(29, '2026-12-29')).toEqual(['2026-12-29'])
    expect(b.weekRows('2026-12-29', '2026-12-29')).toMatchObject([{ title: '冬休み', time: '–1/3' }])
    expect(days(34, '2027-01-03')).toEqual(['2027-01-03'])
    expect(days(35, '2027-01-04')).toEqual([])
  })
  it('カレンダーの一覧では期間のどの日でも出る', () => {
    expect(['2026-12-26', '2026-12-27', '2026-12-31', '2027-01-03', '2027-01-04'].map((d) => b.dayRows(d).length)).toEqual([0, 1, 1, 1, 0])
  })
  it('朝4時を過ぎたら、行が新しい今日へ移る', () => {
    expect([b.weekRows('2026-12-29', '2026-12-29').length, b.weekRows('2026-12-29', '2026-12-30').length, b.weekRows('2026-12-30', '2026-12-30').length]).toEqual([1, 0, 1])
  })
  it('日付の色: 続く予定だけの日は空き扱い、1日の予定があれば埋まり', () => {
    const both = book(allday('2026-12-27', '2027-01-04'), timed('2026-12-29T10:00', '2026-12-29T11:00'))
    expect([both.busy('2026-12-28'), both.busy('2026-12-29')]).toEqual([false, true])
  })
})

it('並びは、続く予定・終日・時刻の早い順', () => {
  const b = book(
    timed('2026-12-25T17:00', '2026-12-25T18:00', { summary: '夕方' }),
    timed('2026-12-26T01:00', '2026-12-26T02:00', { summary: '夜中' }),
    timed('2026-12-25T09:00', '2026-12-25T10:00', { summary: '朝' }),
    allday('2026-12-25', '2026-12-26', { summary: '終日' }),
    allday('2026-12-24', '2026-12-28', { summary: '合宿' }),
  )
  expect(b.dayRows('2026-12-25').map((r) => r.title)).toEqual(['合宿', '終日', '朝', '夕方', '夜中'])
})

describe('読む範囲', () => {
  it('先月の表の最初の日から、3か月先の表の最後の日まで', () => {
    expect(baseRange('2026-12-25')).toEqual({ from: '2026-11-01', to: '2027-04-03' })
    expect(covers(baseRange('2026-12-25'), monthRange('2027-03'))).toBe(true)
    expect(covers(baseRange('2026-12-25'), monthRange('2027-04'))).toBe(false)
  })
  it('朝4時の決まりで渡す(最後の日の夜中も入る)', () => {
    expect(rangeTimes({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ timeMin: '2026-11-30T19:00:00.000Z', timeMax: '2026-12-31T19:00:00.000Z' })
  })
})
