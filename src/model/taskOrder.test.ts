import { describe, expect, it } from 'vitest'
import { ParseError } from './frontmatter'
import { parseTaskOrder, reorderTasks, serializeTaskOrder, taskRank } from './taskOrder'

const t = (id: string, created = '2026-12-01T00:00:00+09:00') => ({ id, created })
const sorted = (order: string[], list: { id: string; created: string }[]) => {
  const rank = taskRank(order)
  return [...list].sort((a, b) => rank(a).localeCompare(rank(b))).map((x) => x.id)
}

describe('task-order.yaml', () => {
  it('タスク全体で1つの id の並びを読み書きする', () => {
    const text = serializeTaskOrder(['b', 'a'])
    expect(text).toBe('- b\n- a\n')
    expect(parseTaskOrder(text)).toEqual(['b', 'a'])
    expect(parseTaskOrder('')).toEqual([])
    expect(serializeTaskOrder([])).toBe('')
  })
  it('並びでないものは読めない', () => {
    expect(() => parseTaskOrder('a: b\n')).toThrow(ParseError)
  })
})

describe('並びの位置', () => {
  it('並びにあるものが先、並びに無い id は後ろに作った順', () => {
    const list = [t('new2', '2026-12-03T00:00:00+09:00'), t('a'), t('new1', '2026-12-02T00:00:00+09:00'), t('b')]
    expect(sorted(['b', 'a'], list)).toEqual(['b', 'a', 'new1', 'new2'])
    // 並びが無ければ全部作った順
    expect(sorted([], [t('y', '2026-12-02T00:00:00+09:00'), t('x', '2026-12-01T00:00:00+09:00')])).toEqual(['x', 'y'])
  })
})

describe('並べ替えたあとの並び', () => {
  it('動かした行がいた場所だけを新しい順で埋め、ほかのタスクの位置は変えない', () => {
    const list = [t('a'), t('b'), t('c'), t('d')]
    expect(reorderTasks(['a', 'b', 'c', 'd'], list, ['c', 'b'])).toEqual(['a', 'c', 'b', 'd'])
  })
  it('並びに無いタスクは今の順(作った順で後ろ)のまま並びに入る', () => {
    const list = [t('a'), t('x', '2026-12-05T00:00:00+09:00'), t('y', '2026-12-04T00:00:00+09:00')]
    expect(reorderTasks(['a'], list, ['x', 'y'])).toEqual(['a', 'x', 'y'])
  })
  it('新しく作ったタスクは、並びを書いたあとでも一番後ろ', () => {
    const order = reorderTasks([], [t('a'), t('b')], ['b', 'a'])
    expect(sorted(order, [t('a'), t('b'), t('new', '2026-12-09T00:00:00+09:00')])).toEqual(['b', 'a', 'new'])
  })
  it('消したタスクの id は書くときに並びから外す', () => {
    expect(reorderTasks(['gone', 'a', 'b'], [t('a'), t('b')], ['b', 'a'])).toEqual(['b', 'a'])
  })
})
