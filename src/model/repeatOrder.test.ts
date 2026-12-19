import { describe, expect, it } from 'vitest'
import { ParseError } from './frontmatter'
import { compareRepeats, emptyRepeatOrder, parseRepeatOrder, reorderSection, serializeRepeatOrder } from './repeatOrder'
import type { Repeat } from './types'

let n = 0
function repeat(p: Partial<Repeat>): Repeat {
  n++
  return { id: `r${n}`, title: `r${n}`, section: 'everyday', created: `2026-12-01T00:00:${String(n).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}

describe('repeat-order.yaml', () => {
  it('見出しごとの id の並びを読み書きする。空の見出しは書かない', () => {
    const o = { ...emptyRepeatOrder(), everyday: ['b', 'a'], hobbies: ['h'] }
    const text = serializeRepeatOrder(o)
    expect(text).toBe('everyday:\n  - b\n  - a\nhobbies:\n  - h\n')
    expect(parseRepeatOrder(text)).toEqual(o)
    expect(parseRepeatOrder('')).toEqual(emptyRepeatOrder())
    expect(serializeRepeatOrder(emptyRepeatOrder())).toBe('')
  })
  it('知らない見出し・並びでないものは読めない', () => {
    expect(() => parseRepeatOrder('daily:\n  - a\n')).toThrow(ParseError)
    expect(() => parseRepeatOrder('everyday: a\n')).toThrow(ParseError)
  })
})

describe('並べ方', () => {
  it('ファイルの順、ファイルに無いものは後ろに作った順。hobbies は区分が先', () => {
    const a = repeat({ title: 'a' })
    const b = repeat({ title: 'b' })
    const c = repeat({ title: 'c' })
    const o = { ...emptyRepeatOrder(), everyday: [c.id, a.id] }
    expect([a, b, c].sort(compareRepeats(o)).map((r) => r.title)).toEqual(['c', 'a', 'b'])

    const m = repeat({ section: 'hobbies', title: 'm' })
    const s = repeat({ section: 'hobbies', tier: 'sub', title: 's' })
    const t = repeat({ section: 'hobbies', tier: 'training', title: 't' })
    // ファイルで training を先に書いていても、区分をまたいでは動かない
    const ho = { ...emptyRepeatOrder(), hobbies: [t.id, s.id, m.id] }
    expect([m, s, t].sort(compareRepeats(ho)).map((r) => r.title)).toEqual(['m', 's', 't'])
  })
  it('並べ替えた分だけ書き、画面に出ていないもの(その曜日でない weekly など)は今の位置のまま。もう無い id は落とす', () => {
    const a = repeat({ section: 'weekly', title: 'a' })
    const b = repeat({ section: 'weekly', title: 'b' })
    const c = repeat({ section: 'weekly', title: 'c' })
    const d = repeat({ section: 'weekly', title: 'd' })
    const o = { ...emptyRepeatOrder(), weekly: ['gone', a.id, b.id, c.id, d.id] }
    // 画面には a・c・d だけ出ていて、d を一番上へ
    const next = reorderSection(o, [a, b, c, d], 'weekly', [d.id, a.id, c.id])
    expect(next.weekly).toEqual([d.id, b.id, a.id, c.id])
  })
})
