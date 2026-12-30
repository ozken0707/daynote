// 今日画面の予定の開閉: 続けて押しても行は1組だけで、日を変えるとすぐ外れる
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TodayEvent } from '../events/build'
import { closedHead, keepHead, toggleHead, type Head } from './headOpen'
import { HeadPlans, HeadRows } from './HeadPlans'

const DAY = 'two 2026-12-30'
const press = (h: Head, moves = true) => toggleHead(h, DAY, moves)
const events = Array.from({ length: 6 }, (_, i): TodayEvent => ({ key: `t${i}`, kind: 'timed', title: `予定${i}`, time: '13:00–14:00', short: '13:00', link: 'https://x.example' }))

describe('予定の開閉', () => {
  it('開く → 閉じる → 開くを続けると、同じ行を開き直す。前の閉じ終わりが届いても外さない', () => {
    const closing = press(press(null))
    expect(closing).toEqual({ key: DAY, closing: true })
    const again = press(closing)
    expect(again).toEqual({ key: DAY, closing: false })
    expect(closedHead(again)).toBe(again)
    expect(closedHead(closing)).toBeNull()
  })
  it('閉じている途中に日か形が変わると、すぐ外れる。開くものが無くなったときも', () => {
    const closing = press(press(null))
    expect(keepHead(closing, 'two 2026-12-31', true)).toBeNull()
    expect(keepHead(closing, 'column 2026-12-30', true)).toBeNull()
    expect(keepHead(closing, DAY, false)).toBeNull()
    expect(keepHead(closing, DAY, true)).toBe(closing)
  })
  it('動かさないときは、すぐ外れる', () => {
    expect(press(press(null, false), false)).toBeNull()
  })
  it('閉じている途中も行は1組だけで、押せず、読み上げもしない', () => {
    const rows = renderToStaticMarkup(<HeadRows events={events} closing />)
    expect(rows.match(/class="ev-row"/g)).toHaveLength(6)
    expect(rows).toMatch(/^<div class="plans-open" inert="" aria-hidden="true"/)
    const column = renderToStaticMarkup(<HeadPlans events={events} form="column" ends open={false} closing onToggle={() => {}} missing={false} />)
    expect(column.match(/class="plan-row"/g)).toHaveLength(6)
    expect(column).toMatch(/class="plans-window leaving" inert="" aria-hidden="true"/)
    // 「+2」は、押したときにすぐ戻る
    expect(column).toContain('aria-expanded="false" aria-label="ほかの2件も出す">+2</button>')
  })
})
