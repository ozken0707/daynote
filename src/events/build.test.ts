// 予定の計算: 出す・出さない、祝日と行事、どの日に出すか、続く予定、行の字(どれも作り物)
import { describe, expect, it } from 'vitest'
import { baseRange, monthRange } from './range'
import { columnRest, covers, headLines, makeBook, nextTimed, rangeTimes, toHoliday, toPlan, type PlanEvent, type RawEvent } from './build'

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

describe('今日画面の予定', () => {
  const D = '2026-12-25'
  const now = (s: string) => new Date(`${s}:00+09:00`)
  /** D が今日のとき、その時刻に残っている予定の名前 */
  const left = (b: ReturnType<typeof book>, time: string, today = D) => b.todayEvents(D, today, now(time)).map((e) => e.title)
  const one = (start: string, end: string) => book(timed(start, end, { summary: 'a' }))

  it('終わった予定は外し、途中とこれからの予定は残す。終わりの時刻ちょうどで外す', () => {
    const b = book(timed(`${D}T10:00`, `${D}T11:00`, { summary: '朝' }), timed(`${D}T13:00`, `${D}T15:00`, { summary: '昼' }), timed(`${D}T19:00`, `${D}T21:00`, { summary: '夜' }))
    expect(left(b, `${D}T09:00`)).toEqual(['朝', '昼', '夜'])
    expect(left(b, `${D}T14:00`)).toEqual(['昼', '夜'])
    expect(left(b, `${D}T14:59`)).toEqual(['昼', '夜'])
    expect(left(b, `${D}T15:00`)).toEqual(['夜'])
    expect(left(b, `${D}T21:00`)).toEqual([])
  })
  it('終わりの無い予定・始まりと同じ予定は、始まりを過ぎたら外す', () => {
    for (const b of [one(`${D}T13:00`, `${D}T13:00`), book(timed(`${D}T13:00`, '', { summary: 'a', end: undefined }))]) {
      expect(left(b, `${D}T12:59`)).toEqual(['a'])
      expect(left(b, `${D}T13:01`)).toEqual([])
    }
  })
  it('日をまたぐ予定(23:00–1:00)は、0:30 にはまだ残り、1:00 で外れる', () => {
    const b = one(`${D}T23:00`, '2026-12-26T01:00')
    expect(left(b, '2026-12-26T00:30')).toEqual(['a'])
    expect(left(b, '2026-12-26T01:00')).toEqual([])
  })
  it('朝4時まで前の日を今日とする。4時を過ぎると前の日は今日ではないので、終わった予定も出る', () => {
    const b = one('2026-12-26T01:00', '2026-12-26T03:59')
    expect(left(b, '2026-12-26T03:58')).toEqual(['a'])
    expect(left(b, '2026-12-26T03:59')).toEqual([])
    expect(left(b, '2026-12-26T04:00', '2026-12-26')).toEqual(['a'])
  })
  it('続く予定と終日は夜でも残る。24時間以上の予定も、終わりの時刻では外さない', () => {
    const b = book(allday('2026-12-24', '2026-12-28', { summary: '合宿' }), allday(D, '2026-12-26', { summary: '大掃除' }), timed('2026-12-24T09:00', `${D}T12:00`, { summary: '長い' }))
    expect(left(b, '2026-12-26T03:00')).toEqual(['合宿', '長い', '大掃除'])
  })
  it('今日以外の日は何も外さない', () => {
    const b = one(`${D}T10:00`, `${D}T11:00`)
    expect(left(b, '2026-12-27T12:00', '2026-12-27')).toEqual(['a'])
    expect(left(b, '2026-12-24T12:00', '2026-12-24')).toEqual(['a'])
  })

  // ---- 日付の右の形 ----
  const T = (n: number) => Array.from({ length: n }, (_, i) => timed(`${D}T${13 + i}:00`, `${D}T${14 + i}:00`, { summary: `t${i + 1}` }))
  const long = () => allday('2026-12-24', '2027-01-04', { summary: '冬休み' })
  const day = (summary: string) => allday(D, '2026-12-26', { summary })
  const events = (...raw: RawEvent[]) => book(...raw).todayEvents(D, D, now(`${D}T09:00`))
  const lines = (...raw: RawEvent[]) => headLines(events(...raw)).map((l) => [l.parts.map((p) => [p.title, p.time].filter(Boolean).join(' ')).join('・'), l.rest])

  it('時刻は、終わりまでの字と始まりだけの字', () => {
    expect(events(long(), day('大掃除'), ...T(1)).map((e) => [e.time, e.short])).toEqual([['–1/3', '–1/3'], ['all day', 'all day'], ['13:00–14:00', '13:00']])
  })
  it('時刻のある予定だけ: 名前と時刻の2段。+N は出していない数', () => {
    expect(lines(...T(1))).toEqual([['t1', 0], ['13:00–14:00', 0]])
    expect(lines(...T(3))).toEqual([['t1', 0], ['13:00–14:00', 2]])
  })
  it('続く予定・終日もある: 上につなぎ、下は始まりだけ。+N は時刻のある予定だけを数える', () => {
    expect(lines(long(), day('大掃除'), ...T(1))).toEqual([['冬休み –1/3・大掃除', 0], ['t1 13:00', 0]])
    expect(lines(long(), day('大掃除'), ...T(3))).toEqual([['冬休み –1/3・大掃除', 0], ['t1 13:00', 2]])
  })
  it('続く予定・終日だけ: 1件1段で、3件目からは2段目の +N', () => {
    expect(lines(long())).toEqual([['冬休み –1/3', 0]])
    expect(lines(long(), day('a'))).toEqual([['冬休み –1/3', 0], ['a', 0]])
    expect(lines(long(), day('a'), day('b'), day('c'))).toEqual([['冬休み –1/3', 0], ['a', 2]])
  })
  it('列の形は4件まで。5件目から +N', () => {
    expect([0, 4, 5, 6].map((n) => columnRest(events(...T(n))))).toEqual([0, 0, 1, 2])
  })
  it('次の1件は、時刻のある予定の先頭。無ければ無し', () => {
    expect(nextTimed(events(long(), ...T(2)))).toMatchObject({ title: 't1', short: '13:00' })
    expect(nextTimed(events(long()))).toBeUndefined()
  })
})
