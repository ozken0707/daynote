import { describe, expect, it } from 'vitest'
import { fitSub, subText } from './subFit'

// 1字10px(区切りの空白・点も1字)
const measure = (s: string) => Array.from(s).length * 10

describe('2行目を幅に収める', () => {
  const parts = { lead: 'とても長い親の名前', mid: 'TOEIC', tail: 'exam' }
  it('収まればそのまま', () => {
    expect(fitSub(parts, 1000, measure)).toEqual(parts)
  })
  it('はみ出すときは親の名前を「…」で縮める(テーマ・種類は残す)。「…」のすぐ後ろに区切り', () => {
    // 全部で 9+3+5+3+4 = 24字。20字に収める → 親の名前は 4字 + …
    const out = fitSub(parts, 200, measure)
    expect(out).toEqual({ lead: 'とても長…', mid: 'TOEIC', tail: 'exam' })
    expect(subText(out)).toBe('とても長… · TOEIC · exam')
    expect(measure(subText(out))).toBeLessThanOrEqual(200)
  })
  it('親の名前を縮めきってもはみ出すときは、テーマも縮める。種類はいつも残す', () => {
    // 「… · TOEIC · exam」= 16字。14字に収める → テーマは 2字 + …
    expect(fitSub(parts, 140, measure)).toEqual({ lead: '…', mid: 'TO…', tail: 'exam' })
    // テーマも「…」だけ
    expect(fitSub(parts, 120, measure)).toEqual({ lead: '…', mid: '…', tail: 'exam' })
    // それでも入らなければそのまま(残りは枠で切る)。種類は縮めない
    expect(fitSub(parts, 50, measure)).toEqual({ lead: '…', mid: '…', tail: 'exam' })
  })
  it('テーマや種類が無いときも、無い所を省いて縮める', () => {
    expect(fitSub({ lead: 'とても長い親の名前', tail: 'exam' }, 100, measure)).toEqual({ lead: 'とて…', tail: 'exam' })
    expect(fitSub({ lead: 'とても長い親の名前' }, 50, measure)).toEqual({ lead: 'とても長…' })
    expect(fitSub({ lead: '親', mid: 'とても長いテーマの名前' }, 80, measure)).toEqual({ lead: '…', mid: 'とても…' })
  })
  it('縮めた所の終わりの空白は落とす', () => {
    expect(fitSub({ lead: 'ab cd efgh', tail: 'x' }, 70, measure)).toEqual({ lead: 'ab…', tail: 'x' })
  })
})
