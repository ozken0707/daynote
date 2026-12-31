// 消すときの窓と帯の文(仕様書「消す(delete)」)
import { describe, expect, it } from 'vitest'
import { focusDeleteText, repeatDeleteText, taskDeletedText, taskDeleteText, themeDeleteText } from './deleteText'

describe('タスクを消す窓', () => {
  it('子も進めた日も無い', () => {
    expect(taskDeleteText({}, [])).toEqual({ title: 'このタスクを消しますか', note: '記録には残りません。' })
  })
  it('子の件数を出し、進めた日は親と子を合わせて同じ日を1日と数える', () => {
    const parent = { progressed: ['2026-12-12', '2026-12-14'] }
    expect(taskDeleteText(parent, [{ progressed: ['2026-12-14'] }, {}])).toEqual({
      title: 'このタスクと、子タスク2件を消しますか',
      note: '進めた日の記録(2日)も消えます。',
    })
    expect(taskDeleteText({}, [{ progressed: ['2026-12-14'] }]).note).toBe('進めた日の記録(1日)も消えます。')
  })
  it('帯', () => {
    expect(taskDeletedText(0)).toBe('タスクを消しました')
    expect(taskDeletedText(2)).toBe('タスクと子2件を消しました')
  })
})

describe('繰り返し・テーマを消す窓', () => {
  it('やった日があるときだけ小さい文を出す(ほかの繰り返しは数えない)', () => {
    const dones = [
      { repeat: 'r1', date: '2026-12-01' },
      { repeat: 'r1', date: '2026-12-02' },
      { repeat: 'r2', date: '2026-12-03' },
    ]
    expect(repeatDeleteText('r1', dones)).toEqual({ title: 'この繰り返しを消しますか', note: 'やった日の記録(2日)は見られなくなります。' })
    expect(repeatDeleteText('r3', dones).note).toBeUndefined()
  })
  it('focus の題名は、中身があるときだけ小さい文を出す', () => {
    expect(focusDeleteText(true)).toEqual({ title: 'この題名を消しますか', note: '中身も消えます。' })
    expect(focusDeleteText(false).note).toBeUndefined()
  })
  it('テーマは名前を出す', () => {
    expect(themeDeleteText('論理回路理論')).toEqual({ title: 'テーマ「論理回路理論」を消しますか' })
  })
})
