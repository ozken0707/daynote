import { describe, expect, it } from 'vitest'
import { afterClear } from './useUndo'

describe('元に戻すの帯', () => {
  const a = { id: 1, text: '繰り返しを休止しました', undo: () => {} }
  const b = { id: 2, text: '繰り返しを消しました', undo: () => {} }
  it('前の帯が消え終わっても、あとから出した帯は残す', () => {
    expect(afterClear(b, a.id)).toBe(b)
  })
  it('出ている帯が消え終わったら消す', () => {
    expect(afterClear(b, b.id)).toBeNull()
    expect(afterClear(b)).toBeNull()
  })
})
