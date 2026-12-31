// 今日・ほかの日の一覧の、繰り返しの子(仕様書「繰り返しの子タスク」)
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { repeatSub } from '../all/build'
import { foldLabel } from '../list/kidFold'
import { visibleOf } from '../pick/select'
import type { Repeat, RepeatDone, RepeatPartial } from '../model/types'
import { buildDay, buildToday, familiesOf, glowOf, kidRowId, restsOn, splitKidRowId, type TaskRow } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const DAY = '2026-12-15'
const kids = [
  { id: '0001', title: 'a' },
  { id: '0002', title: 'b' },
  { id: '0003', title: 'c' },
]
const rep = (id: string, o: Partial<Repeat> = {}): Repeat => ({ id, title: id, section: 'everyday', created: `2026-12-01T00:00:00+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', kids, ...o })
const done = (repeat: string, date = DAY): RepeatDone => ({ repeat, title: repeat, date, body: '' })
const part = (repeat: string, ids: string[], date = DAY): RepeatPartial => ({ repeat, title: repeat, date, kids: kids.filter((k) => ids.includes(k.id)), body: '' })
const input = (repeats: Repeat[], repeatDones: RepeatDone[] = [], repeatPartials: RepeatPartial[] = [], now = NOW) => ({ now, tasks: [], repeats, repeatDones, repeatPartials, focus: NO_FOCUS })
const text = (rows: TaskRow[]) => rows.map((r) => `${r.child ? '-' : ''}${r.title}${r.done ? '✓' : ''}`).join(' ')

describe('並べ方', () => {
  it('親のすぐ下に並び、終えた子はまとまりの一番下。親が完了なら全部完了の形で、親ごと下へ', () => {
    const r = [rep('x'), rep('y', { kids: undefined })]
    expect(text(buildToday(input(r)).everyday)).toBe('x -a -b -c y')
    expect(text(buildToday(input(r, [], [part('x', ['0001'])])).everyday)).toBe('x -b -c -a✓ y')
    expect(text(buildToday(input(r, [], [part('x', ['0001', '0002', '0003'])])).everyday)).toBe('x -a✓ -b✓ -c✓ y')
    expect(text(buildToday(input(r, [done('x')], [part('x', ['0001'])])).everyday)).toBe('y x✓ -a✓ -b✓ -c✓')
  })
  it('子の行: 名前だけで、親が分かり、同じ状態の子どうしだけ動かせる。まとめて選ぶ対象には入らない', () => {
    const rows = buildToday(input([rep('x')], [], [part('x', ['0001'])])).everyday
    const [family] = familiesOf(rows)
    expect(family.kids).toHaveLength(3)
    expect(rows[1]).toEqual({ key: 'repeatKid:x/0002', kind: 'repeatKid', id: 'x/0002', title: 'b', done: false, checkable: true, child: true, parent: 'repeat:x', range: 'kids:x|todo' })
    expect(rows[3].range).toBeUndefined()
    expect(splitKidRowId(kidRowId('20261101-0000-aaaa', '0001'))).toEqual({ repeatId: '20261101-0000-aaaa', kidId: '0001' })
    expect(foldLabel(family.row, family.kids)).toEqual({ count: 'あと2件' })
    expect(visibleOf(rows, [])).toEqual(visibleOf([], []))
  })
  it('子の id が別の繰り返しと同じでも、混ざらない', () => {
    const v = buildToday(input([rep('x'), rep('y')], [], [part('x', ['0001'])]))
    expect(text(v.everyday)).toBe('x -b -c -a✓ y -a -b -c')
    expect(new Set(v.everyday.map((r) => r.key)).size).toBe(8)
  })
  it('weekly・other にも出す。weekly は曜日でない日には出さず、hobbies には子を出さない', () => {
    const r = [rep('w', { section: 'weekly', days: ['wed'] }), rep('o', { section: 'other' }), rep('h', { section: 'hobbies', target_min: 60 })]
    const v = buildToday(input(r, [], [part('w', ['0001'])]))
    expect([text(v.weekly), text(v.other), v.hobbies.length]).toEqual(['', 'o -a -b -c', 1])
    expect(text(buildDay(input(r), '2026-12-16').weekly)).toBe('w -a -b -c')
  })
  it('すべて画面の2行目の最後に「子3件」。hobbies と子の無いものには出さない', () => {
    expect(repeatSub(rep('x', { section: 'weekly', area: 'life', days: ['tue'] }))).toBe('life · tue · 子3件')
    expect(repeatSub(rep('x'))).toBe('子3件')
    expect(repeatSub(rep('x', { section: 'hobbies', target_min: 60, tier: 'sub' }))).toBe('1.0h/week · sub')
    expect(repeatSub(rep('x', { kids: undefined }))).toBeUndefined()
  })
})

describe('日', () => {
  it('朝4時に外れる。3時59分までは前の日の分', () => {
    const p = [part('x', ['0001'], '2026-12-14')]
    expect(text(buildToday(input([rep('x')], [], p, new Date('2026-12-15T03:59:00+09:00'))).everyday)).toBe('x -b -c -a✓')
    expect(text(buildToday(input([rep('x')], [], p, new Date('2026-12-15T04:00:00+09:00'))).everyday)).toBe('x -a -b -c')
  })
  it('過ぎた日は押せて、先の日は見るだけ', () => {
    const of = (d: string) => buildDay(input([rep('x')], [], [part('x', ['0002'], '2026-12-14')]), d).everyday
    expect(text(of('2026-12-14'))).toBe('x -a -c -b✓')
    expect(of('2026-12-14').every((r) => r.checkable)).toBe(true)
    expect(of('2026-12-16').some((r) => r.checkable)).toBe(false)
  })
  it('休んでいても、途中まで終えた日は残す。何も終えていない日は出さない', () => {
    const r = rep('x', { pauses: [{ from: '2026-12-14' }] })
    const i = input([r], [], [part('x', ['0001'])])
    expect(text(buildDay(i, DAY).everyday)).toBe('x -b -c -a✓')
    expect(text(buildDay(i, '2026-12-14').everyday)).toBe('')
    expect([restsOn(r, DAY, [], i.repeatPartials), restsOn(r, DAY, [])]).toEqual([false, true])
  })
})

describe('方眼の光', () => {
  const row = (v: ReturnType<typeof buildToday>, key: string) => [...v.everyday, ...v.weekly].find((r) => r.key === key)!
  it('子を押したら、最後の1件でも輪だけ', () => {
    const v = buildToday(input([rep('x')], [], [part('x', ['0001', '0002'])]))
    expect(glowOf(v, row(v, 'repeatKid:x/0003'))).toBe('check')
  })
  it('見出しの全部・その日の最後は、残っている子を数えず親だけで決める', () => {
    const one = buildToday(input([rep('x')]))
    expect(glowOf(one, row(one, 'repeat:x'))).toBe('day')
    const two = buildToday(input([rep('x'), rep('w', { section: 'weekly', days: ['tue'] })]))
    expect(glowOf(two, row(two, 'repeat:x'))).toBe('section')
    const same = buildToday(input([rep('x'), rep('y')]))
    expect(glowOf(same, row(same, 'repeat:x'))).toBe('check')
  })
})
