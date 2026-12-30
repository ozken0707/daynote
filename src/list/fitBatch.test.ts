import { describe, expect, it } from 'vitest'
import { fitAll, type Fit } from './fitBatch'
import { fitSub, subText } from './subFit'

// 1字10px
const measure = (s: string) => Array.from(s).length * 10

/** 幅を読んだ・字を書いた順を log に残す、行の代わり */
function rows(log: string[], widths: number[], parts = { lead: 'とても長い親の名前', mid: 'TOEIC', tail: 'exam' }) {
  return widths.map((width, i): Fit<{ clientWidth: number; textContent: string | null }> => {
    let text: string | null = subText(parts)
    const el = {
      width,
      get clientWidth() {
        log.push(`読む${i}`)
        return this.width
      },
      get textContent() {
        return text
      },
      set textContent(s) {
        log.push(`書く${i}`)
        text = s
      },
    }
    return { el, parts, width: -1 }
  })
}

describe('2行目をまとめて幅に収める', () => {
  it('幅を全部読んでから、まとめて書く。縮めた形は fitSub と同じ', () => {
    const log: string[] = []
    const fits = rows(log, [200, 140, 120])
    fitAll(fits, () => measure)
    expect(log).toEqual(['読む0', '読む1', '読む2', '書く0', '書く1', '書く2'])
    expect(fits.map((f) => f.el.textContent)).toEqual([200, 140, 120].map((w) => subText(fitSub(fits[0].parts, w, measure))))
  })
  it('字が今と同じなら書かない', () => {
    const log: string[] = []
    fitAll(rows(log, [1000, 200, 1000]), () => measure)
    expect(log.filter((l) => l.startsWith('書く'))).toEqual(['書く1'])
  })
  it('幅が前と同じ行は測り直さない。force なら測り直すが、同じ字は書かない', () => {
    const log: string[] = []
    const fits = rows(log, [200])
    let measured = 0
    const counted = () => (measured++, measure)
    fitAll(fits, counted)
    fitAll(fits, counted)
    expect(measured).toBe(1)
    fitAll(fits, counted, true)
    expect(measured).toBe(2)
    expect(log.filter((l) => l === '書く0')).toHaveLength(1)
  })
  it('フォントが替わって字の幅が変わったら、測り直しで書き直す', () => {
    const fits = rows([], [200])
    fitAll(fits, () => measure)
    fitAll(fits, () => (s) => measure(s) / 2, true)
    expect(fits[0].el.textContent).toBe('とても長い親の名前 · TOEIC · exam')
  })
  it('見えていない(幅0)・測れないときは、縮めずに全部出す', () => {
    const fits = rows([], [200, 200])
    fitAll(fits, () => measure)
    Object.assign(fits[0].el, { width: 0 })
    fitAll([fits[0]], () => measure)
    fitAll([fits[1]], () => null, true)
    expect(fits.map((f) => f.el.textContent)).toEqual(Array(2).fill('とても長い親の名前 · TOEIC · exam'))
  })
})
