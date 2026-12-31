// focus を2台で直したときの、題名ごとの合わせ方
import { describe, expect, it } from 'vitest'
import { mergeFocus } from './mergeFocus'
import type { Focus } from './types'

/** 'a=字' の並び。top は上の行 */
const f = (topics: string, top = ''): Focus => ({
  top: top ? top.split(',') : [],
  topics: topics ? topics.split(' ').map((s) => ({ title: s.split('=')[0], body: s.split('=')[1] ?? '' })) : [],
})
const show = (x: Focus) => [x.top.join(','), x.topics.map((t) => (t.body ? `${t.title}=${t.body}` : t.title)).join(' ')].filter(Boolean).join(' | ')
const merge = (b: Focus | null, l: Focus, r: Focus, later = true) => {
  const { focus, lost } = mergeFocus(b, l, r, later)
  // どちらの端末で合わせても同じ
  expect(mergeFocus(b, r, l, !later).focus).toEqual(focus)
  return [show(focus), lost]
}

describe('題名ごとに合わせる', () => {
  const base = f('a=1 b=1 c=1', 'x')
  it('別々の題名を直したら、両方残す', () => {
    for (const later of [true, false]) expect(merge(base, f('a=2 b=1 c=1', 'x'), f('a=1 b=1 c=2', 'x'), later)).toEqual(['x | a=2 b=1 c=2', false])
  })
  it('片方だけが足した・消した題名は、そのとおりにする', () => {
    expect(merge(base, f('a=1 b=1', 'x'), base)).toEqual(['x | a=1 b=1', false])
    expect(merge(base, base, f('a=1 b=1', 'x'))).toEqual(['x | a=1 b=1', false])
    expect(merge(base, f('n=1 a=1 b=1 c=1', 'x'), f('a=1 b=1', 'x'))).toEqual(['x | n=1 a=1 b=1', false])
  })
  it('両方が変えた題名は後から直したほう。負けたのがこちらのときだけ知らせる', () => {
    expect(merge(base, f('a=L b=1 c=1', 'x'), f('a=R b=1 c=1', 'x'), true)).toEqual(['x | a=L b=1 c=1', false])
    expect(merge(base, f('a=L b=1 c=1', 'x'), f('a=R b=1 c=1', 'x'), false)).toEqual(['x | a=R b=1 c=1', true])
    // 同じ直しなら知らせない
    expect(merge(base, f('a=S b=1 c=1', 'x'), f('a=S b=1 c=1', 'x'), false)).toEqual(['x | a=S b=1 c=1', false])
  })
  it('片方で消し、もう片方で直していたら、どちらが後でも直したほうを残す', () => {
    for (const later of [true, false]) {
      expect(merge(base, f('a=1 c=1', 'x'), f('a=1 b=R c=1', 'x'), later)).toEqual(['x | a=1 b=R c=1', true])
      expect(merge(base, f('a=1 b=L c=1', 'x'), f('a=1 c=1', 'x'), later)).toEqual(['x | a=1 b=L c=1', false])
    }
  })
  it('上の行はまとめて1つ', () => {
    expect(merge(base, f('a=1 b=1 c=1', 'x,L'), f('a=R b=1 c=1', 'x'), false)).toEqual(['x,L | a=R b=1 c=1', false])
    expect(merge(base, f('a=1 b=1 c=1', 'x,L'), f('a=1 b=1 c=1', 'R,x'), false)).toEqual(['R,x | a=1 b=1 c=1', true])
    expect(merge(base, f('a=1 b=1 c=1'), f('a=1 b=1 c=1', 'R'), true)).toEqual(['R | a=1 b=1 c=1', true])
  })
  it('並びは後から直したほう。無い題名は元のすぐ上の題名の後ろ、無ければ最後', () => {
    expect(merge(base, f('c=1 b=1 a=1', 'x'), f('a=1 n=1 m=1 b=1 c=1', 'x'), true)).toEqual(['x | c=1 b=1 a=1 n=1 m=1', false])
    expect(merge(base, f('c=1 b=1 a=1', 'x'), f('n=1 a=1 b=1 c=1', 'x'), true)).toEqual(['x | c=1 b=1 a=1 n=1', false])
    expect(merge(base, f('c=1 b=1 a=1', 'x'), f('a=1 b=1 n=1 c=1', 'x'), false)).toEqual(['x | a=1 b=1 n=1 c=1', false])
    // すぐ上の題名が消えていたら最後
    expect(merge(base, f('b=1 c=1', 'x'), f('a=1 n=1 b=1 c=1', 'x'), true)).toEqual(['x | b=1 c=1 n=1', false])
  })
  it('base が無いときは全部残し、同じ題名は後から直したほう', () => {
    expect(merge(null, f('a=L b=1'), f('a=R c=1', 'x'), true)).toEqual(['x | a=L c=1 b=1', false])
    expect(merge(null, f('a=L b=1'), f('a=R c=1', 'x'), false)).toEqual(['x | a=R b=1 c=1', true])
  })
  it('同じ名前は上から何番目か。名前を変えたら、消して足したと数える', () => {
    const two = f('a=1 a=2')
    expect(merge(two, f('a=L a=2'), f('a=1 a=R'))).toEqual(['a=L a=R', false])
    expect(merge(base, f('A=1 b=1 c=1', 'x'), f('a=1 b=1 c=2', 'x'))).toEqual(['x | A=1 b=1 c=2', false])
    // もう片方が前の名前の中身を直していたら、どちらも残る
    expect(merge(base, f('A=1 b=1 c=1', 'x'), f('a=R b=1 c=1', 'x'))[0]).toBe('x | A=1 b=1 c=1 a=R')
  })
  it('でたらめに直しても、どちらの端末で合わせても同じで、片方だけの直しは消えない', () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const change = (x: Focus): Focus => {
      const topics = x.topics.filter(() => rnd(6)).map((t) => (rnd(3) ? t : { ...t, body: String(rnd(4)) }))
      if (!rnd(2)) topics.splice(rnd(topics.length + 1), 0, { title: 'abcd'[rnd(4)], body: String(rnd(4)) })
      if (!rnd(3)) topics.reverse()
      return { top: rnd(3) ? x.top : [String(rnd(4))].filter(() => rnd(2)), topics }
    }
    for (let i = 0; i < 5000; i++) {
      const b = change(change(f('a=0 b=0 c=0', 'x')))
      const [l, r] = [change(b), change(b)]
      merge(rnd(5) ? b : null, l, r, !rnd(2))
      expect(mergeFocus(b, l, b, false)).toMatchObject({ focus: { top: l.top }, lost: false })
      expect(mergeFocus(b, l, b, false).focus.topics.map((t) => t.title + t.body).sort()).toEqual(l.topics.map((t) => t.title + t.body).sort())
    }
  })
})
