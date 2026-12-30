// 追加シートの task と repeat: 動かすのは本人が押して形が替わったときだけ
import { describe, expect, it } from 'vitest'
import { swaps } from './useModeSwap'

describe('task と repeat を替える動き', () => {
  it('押して別の形に替わったときだけ動かす', () => {
    expect(swaps('task', 'repeat', true)).toBe(true)
    expect(swaps('repeat', 'task', true)).toBe(true)
  })
  it('選んでいる方をもう一度押したとき・押さずに替わったとき・動かさない設定のときは、すぐ替わる', () => {
    expect(swaps('task', 'task', true)).toBe(false)
    expect(swaps(undefined, 'repeat', true)).toBe(false)
    expect(swaps('task', 'repeat', false)).toBe(false)
  })
})
