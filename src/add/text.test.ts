import { expect, it } from 'vitest'
import { progressedText } from './text'

it('進めた日は新しい順に並べる(年をまたいでも)', () => {
  const dates = ['2026-12-21', '2026-12-30', '2027-01-02']
  expect(progressedText(dates)).toBe('進めた日 1/2 · 12/30 · 12/21')
  expect(dates[0]).toBe('2026-12-21')
})
