// 行の形: 四角なし(week 画面)と、語だけの右の段。落ちてくる行の目印
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TaskRow } from '../today/sections'
import { expectDrop, takeDrop } from '../ui/motion'
import { Row } from './Rows'

const row: TaskRow = { key: 'task:a@2026-12-24', kind: 'task', id: 'a', title: 'レポート', done: false, checkable: false, pickable: true }

describe('Row', () => {
  it('onToggle が無ければ四角を出さない。日を選ぶボタンは出る', () => {
    const html = renderToStaticMarkup(<Row row={row} onPickDay={() => {}} />)
    expect(html).not.toContain('class="check"')
    expect(html).toContain('row-act progress')
    expect(renderToStaticMarkup(<Row row={row} onToggle={() => {}} />)).toContain('class="check"')
  })
  it('do・progress の語だけの段', () => {
    const html = (date: TaskRow['date']) => renderToStaticMarkup(<Row row={{ ...row, date }} />)
    expect(html({ main: '', doAt: 'main' })).toContain('<p class="row-date-main"><span class="row-date-do alone">do</span></p>')
    expect(html({ main: '10:00', extra: '', progressAt: 'extra', color: 'accent' })).toContain('<p class="row-date-extra"><span class="row-date-do alone">progress</span></p>')
  })
  it('チェックは左から書ける線。everyday だけ丸い端', () => {
    const html = (everyday?: boolean) => renderToStaticMarkup(<Row row={row} everyday={everyday} onToggle={() => {}} />)
    expect(html()).toContain('<svg class="mark" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path pathLength="1" d="M3.3 7.2L5.7 9.6L10.7 4.6"></path></svg>')
    expect(html(true)).toContain('<svg class="mark round" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path pathLength="1" d="M2.33333 7L5.25 9.91667L11.6667 3.5"></path></svg>')
  })
  it('進めた行は progressed で、完了にはせず、チェックの線が出る', () => {
    const html = renderToStaticMarkup(<Row row={{ ...row, progress: 'done' }} onToggle={() => {}} />)
    expect(html).toContain('<div class="row progressed"')
    expect(html).toContain('d="M3.3 7.2L5.7 9.6L10.7 4.6"')
  })
})

it('落とす行は何行でも、同じ描き直しの中で1回だけ', async () => {
  expectDrop(['a', 'b'])
  expect([takeDrop('a'), takeDrop('x'), takeDrop('b')]).toEqual([0, null, 0])
  await Promise.resolve()
  expect(takeDrop('a')).toBeNull()
})
