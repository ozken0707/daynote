// 終えたタスクの一覧の決まり
import { describe, expect, it } from 'vitest'
import type { Task } from '../model/types'
import { buildDone, doneCount, firstMonth, nothingDone, readingText, splitDays, unreadableText, type DoneDay } from './done'
import { NO_FILTER, type Filter, type Tag } from './filter'

const task = (id: string, closed: string, p: Partial<Task> = {}): Task => ({
  id, title: id, status: 'done', priority: 'soon', closed: `${closed}:00+09:00`, created: '2026-10-01T10:00:00+09:00', updated: `${closed}:00+09:00`, body: '', ...p,
})
const build = (tasks: Task[], f: Partial<Filter> = {}, known = tasks) => buildDone(tasks, known, { ...NO_FILTER, ...f })
/** 26: 親>子 子 / 単独 */
const shape = (days: DoneDay[]) => days.map((d) => `${d.date.slice(5)}: ${d.items.map((i) => [i.row.id, ...i.kids.map((k) => k.id)].join('>')).join(' ')}`)

describe('日ごとのまとまり', () => {
  it('朝4時の前は前の日、4時からはその日。新しい日が上', () => {
    expect(shape(build([task('a', '2026-12-26T03:59'), task('b', '2026-12-26T04:00')]))).toEqual(['12-26: b', '12-25: a'])
  })
  it('月と年の境も朝4時', () => {
    expect(shape(build([task('a', '2027-01-01T02:00')]))).toEqual(['12-31: a'])
  })
  it('同じ日の中は、あとに終えたものが上。夜中の分はその日の一番上', () => {
    expect(shape(build([task('a', '2026-12-25T09:00'), task('b', '2026-12-26T01:00'), task('c', '2026-12-25T20:00')]))).toEqual(['12-25: b c a'])
  })
})

describe('親子', () => {
  const p = task('p', '2026-12-24T20:00', { area: 'university', theme: '離散', kind: 'exam' })
  const same = task('same', '2026-12-24T10:00', { parent: 'p', area: 'university', theme: '離散', kind: 'assignment' })
  const other = task('other', '2026-12-23T10:00', { parent: 'p', area: 'university', theme: '離散' })
  it('同じ日の子は親の下で2行目なし。別の日の子は頭に親の名前', () => {
    const days = build([p, same, other])
    expect(shape(days)).toEqual(['12-24: p>same', '12-23: other'])
    expect(days[0].items[0].row.sub).toBe('離散 · exam')
    expect(days[0].items[0].kids[0].sub).toBeUndefined()
    expect(days[1].items[0].row.sub).toBe('p · 離散')
  })
  it('親が未完了や別の月でも、手元にあれば名前を出す。無ければ省く', () => {
    expect(build([other], {}, [{ ...p, status: 'todo', closed: undefined }, other])[0].items[0].row.sub).toBe('p · 離散')
    expect(build([other])[0].items[0].row.sub).toBe('離散')
  })
  it('絞っているとき一緒に出すのは同じ日だけ。どちらが当てはまっても出す', () => {
    expect(shape(build([p, same, other], { kind: ['exam'] }))).toEqual(['12-24: p>same'])
    expect(shape(build([p, same, other], { kind: ['assignment'] }))).toEqual(['12-24: p>same'])
  })
  it('件数は、それ自身が当てはまるものだけ', () => {
    expect(doneCount('2026-12', [p, same, other], { ...NO_FILTER, kind: ['exam'] })).toBe('12月に1件')
    expect(doneCount('2026-12', [p, same, other], NO_FILTER)).toBe('12月に3件')
  })
})

it('2行目はテーマ、無ければエリア。dropped の印', () => {
  const [d] = build([task('a', '2026-12-24T10:00', { area: 'life', status: 'dropped' })])
  expect(d.items[0].row).toMatchObject({ sub: 'life', dropped: true })
})

describe('2列', () => {
  const day = (date: string, n: number): DoneDay => ({ date, items: Array.from({ length: n }, (_, i) => ({ row: { key: `${i}`, id: `${i}`, title: '', dropped: false }, kids: [] })) })
  const sizes = (...n: number[]) => splitDays(n.map((x, i) => day(`${i}`, x))).map((c) => c.map((d) => d.items.length))
  it('日の切れ目のうち、半分に一番近い所', () => {
    expect(sizes(3, 3, 3, 3)).toEqual([[3, 3], [3, 3]])
    expect(sizes(1, 1, 8)).toEqual([[1, 1], [8]])
    expect(sizes(9, 1, 1)).toEqual([[9], [1, 1]])
    // 同じ近さなら左を長く
    expect(sizes(1, 1, 1)).toEqual([[1, 1], [1]])
    expect(sizes(2)).toEqual([[2], []])
    expect(sizes()).toEqual([[], []])
  })
})

describe('開いたときの月', () => {
  it('今月に無ければ先月。年もまたぐ', () => {
    expect(firstMonth('2026-12', 1, '2026-10')).toBe('2026-12')
    expect(firstMonth('2027-01', 0, '2026-10')).toBe('2026-12')
  })
  it('先月より前に何も無ければ今月のまま', () => {
    expect(firstMonth('2026-12', 0, '2026-12')).toBe('2026-12')
    expect(firstMonth('2026-12', 0, undefined)).toBe('2026-12')
  })
})

it('文', () => {
  const tag = (label: string): Tag => ({ key: label, label, remove: NO_FILTER })
  expect(nothingDone('2026-12', [])).toBe('終えたタスクは、12月にはありません')
  expect(nothingDone('2026-09', [tag('複素解析')])).toBe('複素解析に当てはまる、終えたタスクは、9月にはありません')
  expect(nothingDone('2026-12', [tag('a'), tag('b')])).toBe('選んだものに当てはまる、終えたタスクは、12月にはありません')
  expect(readingText('2026-10', 42, 128)).toBe('10月を読んでいます 42 / 128')
  expect(readingText('2026-10', 0)).toBe('10月を読んでいます')
  expect(unreadableText('2026-10', true)).toBe('電波がないので、10月は読めません')
  expect(unreadableText('2026-10', false)).toBe('10月は読めませんでした')
})
