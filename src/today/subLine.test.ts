// 子タスクの行の2行目: 親が並んでいない子は「親の名前 · テーマ(無ければエリア) · 種類」、親の下の子は種類だけ
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { buildAll } from '../all/build'
import type { Task } from '../model/types'
import { buildDay, buildToday, subLine, type TaskRow } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00')
const TODAY = '2026-12-15'

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const subs = (rows: TaskRow[]) => Object.fromEntries(rows.map((r) => [r.title, [r.sub, r.subParts?.lead]]))
const todayRows = (tasks: Task[]) => buildToday({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS }).tasks.flatMap((s) => s.rows)
const allRows = (tasks: Task[]) =>
  buildAll({ now: NOW, tasks, repeats: [] }).periods.flatMap((p) => p.groups.flatMap((g) => g.items.flatMap((i) => [i.row, ...i.kids])))

describe('2行目の作り', () => {
  it('無い所は省く。親の名前があるときだけ、縮めるための分け方(親の名前・テーマ・種類)を持つ', () => {
    expect(subLine('親', ['TOEIC', 'exam'])).toEqual({ sub: '親 · TOEIC · exam', subParts: { lead: '親', mid: 'TOEIC', tail: 'exam' } })
    expect(subLine('親', [undefined, 'exam'])).toEqual({ sub: '親 · exam', subParts: { lead: '親', mid: undefined, tail: 'exam' } })
    expect(subLine('親', [undefined, undefined])).toEqual({ sub: '親', subParts: { lead: '親', mid: undefined, tail: undefined } })
    expect(subLine(undefined, ['TOEIC', undefined])).toEqual({ sub: 'TOEIC', subParts: undefined })
    expect(subLine(undefined, [undefined])).toEqual({ sub: undefined, subParts: undefined })
  })
})

describe('親が並んでいない子', () => {
  // 親はやる日が先、子だけ今日やる
  const p = task({ title: 'とても長い親のタスクの名前', area: 'study', theme: 'TOEIC', do: '2026-12-20' })
  const k1 = task({ title: 'k1', parent: p.id, area: 'study', theme: 'TOEIC', kind: 'exam', do: TODAY })
  const k2 = task({ title: 'k2', parent: p.id, area: 'life', do: TODAY })
  const k3 = task({ title: 'k3', parent: p.id, do: TODAY })

  it('今日画面: 親の名前 · テーマ(無ければエリア) · 種類', () => {
    expect(subs(todayRows([p, k1, k2, k3]))).toEqual({
      k1: ['とても長い親のタスクの名前 · TOEIC · exam', 'とても長い親のタスクの名前'],
      k2: ['とても長い親のタスクの名前 · life', 'とても長い親のタスクの名前'],
      k3: ['とても長い親のタスクの名前', 'とても長い親のタスクの名前'],
    })
  })

  it('ほかの日: 同じ', () => {
    const v = buildDay({ now: NOW, tasks: [{ ...p, do: '2026-12-25' }, { ...k1, do: '2026-12-17' }], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(subs(v.tasks.flatMap((s) => s.rows))).toEqual({ k1: ['とても長い親のタスクの名前 · TOEIC · exam', 'とても長い親のタスクの名前'] })
  })

  it('すべて画面: エリアは出さず、親の名前 · テーマ · 種類', () => {
    // 親が完了して出ていない子は、自分の場所に出る
    const done = { ...p, status: 'done' as const, closed: '2026-11-01T10:00:00+09:00' }
    const rows = allRows([done, k1, k2])
    expect(subs(rows)).toEqual({
      k1: ['とても長い親のタスクの名前 · TOEIC · exam', 'とても長い親のタスクの名前'],
      k2: ['とても長い親のタスクの名前', 'とても長い親のタスクの名前'],
    })
  })
})

describe('親の下に字下げして並ぶ子', () => {
  it('種類があるときだけ2行目に種類。無ければ1行(今日画面・すべて画面)', () => {
    const p = task({ title: 'P', priority: 'essential', area: 'university', theme: '解析' })
    const a = task({ title: 'a', parent: p.id, priority: 'essential', area: 'university', theme: '解析', kind: 'assignment' })
    const b = task({ title: 'b', parent: p.id, priority: 'essential', area: 'university', theme: '解析' })
    expect(subs(todayRows([p, a, b]))).toEqual({ P: ['解析', undefined], a: ['assignment', undefined], b: [undefined, undefined] })
    expect(subs(allRows([p, a, b]))).toEqual({ P: ['解析', undefined], a: ['assignment', undefined], b: [undefined, undefined] })
  })
})
