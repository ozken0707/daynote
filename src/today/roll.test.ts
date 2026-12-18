import { describe, expect, it } from 'vitest'
import { ROLL_MS, rollCells, rollDir } from './roll'

describe('大きな日付の字の入れ替え', () => {
  it('変わった字だけを入れ替える', () => {
    expect(rollCells('12.18', '12.19').map((c) => c.changed)).toEqual([false, false, false, false, true])
    expect(rollCells('12.31', '01.01').filter((c) => c.changed).map((c) => `${c.from}>${c.to}`)).toEqual(['1>0', '2>1', '3>0'])
  })
  it('字ごとのときは、長さが違えば足りない側を空にする', () => {
    const cells = rollCells('friday', 'saturday')
    expect(cells).toHaveLength(8)
    expect(cells[6]).toEqual({ from: '', to: 'a', changed: true })
  })
  it('曜日の英字は単語ごと1回で入れ替える', () => {
    expect(rollCells('friday', 'sunday', 'word')).toEqual([{ from: 'friday', to: 'sunday', changed: true }])
  })
  it('先の日は古い字が上へ、前の日は下へ。帯の印と同じ0.36秒', () => {
    expect(rollDir('2026-12-18', '2026-12-19')).toBe(1)
    expect(rollDir('2026-12-18', '2026-12-14')).toBe(-1)
    expect(rollDir('2026-12-18', '2026-12-18')).toBe(0)
    expect(ROLL_MS).toBe(360)
  })
})
