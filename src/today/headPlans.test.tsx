// 大きな日付の右の予定の形: 押す所の種類・読み上げ・「+N」・0件のとき
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TodayEvent } from '../events/build'
import { HeadPlans, MiniPlan, type HeadPlansProps } from './HeadPlans'

const LINK = 'https://www.google.com/calendar/event?eid=x'
const timed = (n: number): TodayEvent => ({ key: `t${n}`, kind: 'timed', title: `予定${n}`, time: `${12 + n}:00–${13 + n}:00`, short: `${12 + n}:00`, link: LINK })
const list = (n: number) => Array.from({ length: n }, (_, i) => timed(i + 1))
const html = (p: Partial<HeadPlansProps>) => renderToStaticMarkup(<HeadPlans events={[]} form="two" ends open={false} onToggle={() => {}} missing={false} {...p} />)

describe('出すものが無い・読めていない', () => {
  it('0件なら、どちらの形でも何も描かない。細い帯にも出さない', () => {
    expect([html({}), html({ form: 'column' }), renderToStaticMarkup(<MiniPlan />)]).toEqual(['', '', ''])
  })
  it('読めていないときは、同じ所に知らせだけ', () => {
    for (const form of ['two', 'column'] as const) expect(html({ form, missing: true })).toContain('>予定を読めていません</p>')
  })
})

describe('2段の形', () => {
  it('2件以上は1つのボタン。読み上げは残っている予定を全部', () => {
    const h = html({ events: list(3) })
    expect(h).toContain('<button')
    expect(h).toContain('aria-expanded="false"')
    expect(h).toContain('aria-label="予定1 13:00–14:00、予定2 14:00–15:00、予定3 15:00–16:00"')
    expect(h).toContain('+2')
    expect(h).not.toContain('<a')
  })
  it('1件はその予定のリンク。リンクが無ければ押せない字', () => {
    expect(html({ events: list(1) })).toMatch(/^<a .*target="_blank" rel="noopener noreferrer"/)
    const h = html({ events: [{ ...timed(1), link: undefined }] })
    expect(h).toMatch(/^<div/)
    expect(h).not.toMatch(/<a|<button/)
  })
  it('選んでいる間は押せない', () => {
    expect(html({ events: list(2), off: true })).toContain('inert')
    expect(html({ events: list(1), off: true })).toContain('inert')
  })
})

describe('1つの列', () => {
  const rows = (h: string) => h.match(/class="plan-row"/g)?.length
  it('4件までは全部。5件からは4段と「+N」、開くと全部', () => {
    const four = html({ form: 'column', events: list(4) })
    expect([rows(four), four.includes('<button')]).toEqual([4, false])
    const six = html({ form: 'column', events: list(6) })
    expect(rows(six)).toBe(4)
    expect(six).toContain('aria-label="ほかの2件も出す">+2</button>')
    const open = html({ form: 'column', events: list(6), open: true })
    expect(rows(open)).toBe(6)
    expect(open).toContain('aria-expanded="true"')
    expect(open).not.toContain('+2')
  })
  it('せまいときは始まりの時刻だけ', () => {
    expect(html({ form: 'column', events: list(1), ends: false })).toContain('>13:00</span>')
    expect(html({ form: 'column', events: list(1) })).toContain('>13:00–14:00</span>')
  })
})
