// task-order.yaml の並びが、今日画面・ほかの日・すべて画面・詳細シートの子に同じように効くか
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { buildAll } from '../all/build'
import { childrenOf } from '../detail/form'
import { reorderTasks } from '../model/taskOrder'
import type { Task } from '../model/types'
import { buildDay, buildToday, type TaskRow } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  // 後に作ったものほど created が後
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const today = (tasks: Task[], taskOrder?: string[]) => buildToday({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS, taskOrder })
const rowsIn = (v: ReturnType<typeof today>, name: string) => v.tasks.find((s) => s.name === name)?.rows ?? []
const titles = (rows: TaskRow[]) => rows.map((r) => r.title)
const ranges = (rows: TaskRow[]) => Object.fromEntries(rows.map((r) => [r.title, r.range]))
const allRows = (tasks: Task[], taskOrder?: string[]) =>
  buildAll({ now: NOW, tasks, repeats: [], taskOrder }).periods.flatMap((p) => p.groups.flatMap((g) => g.items))

describe('締切とやる日が同じもの同士の順', () => {
  it('並びが無ければ作った順。並びがあればその順', () => {
    const a = task({ title: 'a', due: '2026-12-15' })
    const b = task({ title: 'b', due: '2026-12-15' })
    expect(titles(rowsIn(today([a, b]), 'deadline'))).toEqual(['a', 'b'])
    expect(titles(rowsIn(today([a, b], [b.id, a.id]), 'deadline'))).toEqual(['b', 'a'])
  })

  it('長押しで入れ替えた並びは、今日画面・すべて画面・ほかの日のどれにも効く', () => {
    const a = task({ title: 'a', due: '2026-12-17', do: '2026-12-15', area: 'life' })
    const b = task({ title: 'b', due: '2026-12-17', do: '2026-12-15', area: 'life' })
    const tasks = [a, b]
    const order = reorderTasks([], tasks, [b.id, a.id])
    expect(titles(rowsIn(today(tasks, order), 'do today'))).toEqual(['b', 'a'])
    expect(allRows(tasks, order).map((i) => i.row.title)).toEqual(['b', 'a'])
    const other = buildDay({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS, taskOrder: order }, '2026-12-17')
    expect(titles(other.tasks.find((s) => s.name === 'deadline')!.rows)).toEqual(['b', 'a'])
  })

  it('締切・やる日で決まる順はそのまま(並びで範囲の外へは動かない)', () => {
    const early = task({ title: 'early', due: '2026-12-15', due_time: '13:00' })
    const late = task({ title: 'late', due: '2026-12-15', due_time: '18:00' })
    // 並びで late を先に書いても、締切の時刻が違うので入れ替わらない
    expect(titles(rowsIn(today([early, late], [late.id, early.id]), 'deadline'))).toEqual(['early', 'late'])
    // やる日の見出しでは、やる日が古い順が先(並びで追い越さない)
    const old = task({ title: 'old', do: '2026-12-13' })
    const newer = task({ title: 'newer', do: '2026-12-14' })
    expect(titles(rowsIn(today([old, newer], [newer.id, old.id]), 'carried over'))).toEqual(['old', 'newer'])
  })

  it('do today: やる日が同じなら締切で区切らず、並びの順(締切ありとなしを入れ替えられる)', () => {
    const x = task({ title: 'x', do: '2026-12-15', due: '2026-12-20' })
    const y = task({ title: 'y', do: '2026-12-15' })
    const z = task({ title: 'z', do: '2026-12-15', due: '2026-12-18' })
    // 並びが無ければ作った順(締切が近い順を先にしない)
    expect(titles(rowsIn(today([x, y, z]), 'do today'))).toEqual(['x', 'y', 'z'])
    // 締切なしの y を、締切ありの x の上へ動かせる
    const order = reorderTasks([], [x, y, z], [y.id, x.id, z.id])
    const rows = rowsIn(today([x, y, z], order), 'do today')
    expect(titles(rows)).toEqual(['y', 'x', 'z'])
    // 3つとも同じ範囲
    const r = ranges(rows)
    expect(r.x).toBeDefined()
    expect(r.y).toBe(r.x)
    expect(r.z).toBe(r.x)
    // ほかの日の do も同じ
    const other = buildDay({ now: NOW, tasks: [x, y, z], repeats: [], repeatDones: [], focus: NO_FOCUS, taskOrder: order }, '2026-12-16')
    expect(other.tasks).toEqual([])
    const w = task({ title: 'w', do: '2026-12-17', due: '2026-12-25' })
    const v = task({ title: 'v', do: '2026-12-17' })
    const day = buildDay({ now: NOW, tasks: [w, v], repeats: [], repeatDones: [], focus: NO_FOCUS, taskOrder: [v.id, w.id] }, '2026-12-17')
    const doRows = day.tasks.find((s) => s.name === 'do')!.rows
    expect(titles(doRows)).toEqual(['v', 'w'])
    expect(doRows[0].range).toBe(doRows[1].range)
  })

  it('締切の見出しとすべて画面は、締切とやる日が同じ行の中のまま', () => {
    const a = task({ title: 'a', due: '2026-12-15', do: '2026-12-15', area: 'life' })
    const b = task({ title: 'b', due: '2026-12-15', area: 'life' })
    const r = ranges(rowsIn(today([a, b]), 'deadline'))
    expect(r.a).toBeUndefined()
    expect(r.b).toBeUndefined()
    const all = Object.fromEntries(allRows([a, b]).map((i) => [i.row.title, i.row.range]))
    expect(all.a).toBeUndefined()
    expect(all.b).toBeUndefined()
  })
})

describe('動かせる範囲', () => {
  it('締切とやる日が同じ行だけ同じ範囲。相手がいない行と完了した行には付かない', () => {
    const a = task({ title: 'a', due: '2026-12-15' })
    const b = task({ title: 'b', due: '2026-12-15' })
    const c = task({ title: 'c', due: '2026-12-15', do: '2026-12-14' })
    const d = task({ title: 'd', due: '2026-12-15', status: 'done', closed: '2026-12-15T09:00:00+09:00' })
    const r = ranges(rowsIn(today([a, b, c, d]), 'deadline'))
    expect(r.a).toBeDefined()
    expect(r.a).toBe(r.b)
    expect(r.c).toBeUndefined()
    expect(r.d).toBeUndefined()
  })

  it('親の下の子は同じ親の子同士だけ', () => {
    const p = task({ title: 'p', do: '2026-12-15' })
    const k1 = task({ title: 'k1', parent: p.id })
    const k2 = task({ title: 'k2', parent: p.id })
    const q = task({ title: 'q', do: '2026-12-15' })
    const k3 = task({ title: 'k3', parent: q.id })
    const rows = rowsIn(today([p, k1, k2, q, k3]), 'do today')
    expect(titles(rows)).toEqual(['p', 'k1', 'k2', 'q', 'k3'])
    const r = ranges(rows)
    expect(r.k1).toBe(r.k2)
    expect(r.k1).not.toBe(r.p)
    // ほかの親の子は1つだけなので動かせない
    expect(r.k3).toBeUndefined()
    // 親どうし(と子を連れたまとまり)は同じ範囲
    expect(r.p).toBe(r.q)

    // 子を入れ替えた並びは、すべて画面の親の下と詳細シートの子にも効く
    const order = reorderTasks([], [p, k1, k2, q, k3], [k2.id, k1.id])
    expect(titles(rowsIn(today([p, k1, k2, q, k3], order), 'do today'))).toEqual(['p', 'k2', 'k1', 'q', 'k3'])
    expect(allRows([p, k1, k2], order)[0].kids.map((k) => k.title)).toEqual(['k2', 'k1'])
    expect(childrenOf([p, k1, k2], p.id, order).map((k) => k.title)).toEqual(['k2', 'k1'])
  })

  it('詳細シートの子は締切に関係なく並びの順', () => {
    const p = task({ title: 'p' })
    const k1 = task({ title: 'k1', parent: p.id, due: '2026-12-16' })
    const k2 = task({ title: 'k2', parent: p.id, due: '2026-12-30' })
    expect(childrenOf([p, k1, k2], p.id, [k2.id, k1.id]).map((k) => k.title)).toEqual(['k2', 'k1'])
  })

  it('すべて画面: エリアの中で締切とやる日が同じ行が同じ範囲', () => {
    const a = task({ title: 'a', area: 'life' })
    const b = task({ title: 'b', area: 'life' })
    const c = task({ title: 'c', area: 'life', due: '2026-12-20' })
    const r = Object.fromEntries(allRows([a, b, c]).map((i) => [i.row.title, i.row.range]))
    expect(r.a).toBeDefined()
    expect(r.a).toBe(r.b)
    expect(r.c).toBeUndefined()
  })
})

describe('並びに無い id と新しいタスク', () => {
  it('並びに無いタスクは並びの後ろに作った順。新しく作ったタスクは一番後ろ', () => {
    const a = task({ title: 'a', do: '2026-12-15' })
    const b = task({ title: 'b', do: '2026-12-15' })
    const order = [b.id, a.id, 'gone-id']
    const fresh = task({ title: 'new', do: '2026-12-15' })
    expect(titles(rowsIn(today([fresh, a, b], order), 'do today'))).toEqual(['b', 'a', 'new'])
  })
})
