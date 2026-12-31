// essential でやる日が今日のタスクは、do today にも写しを出す(今日画面だけ)
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { reorderTasks } from '../model/taskOrder'
import type { Task } from '../model/types'
import { copyKey, taskIdOfKey } from '../list/rowKey'
import { buildDay, buildToday, glowOf, placesOf, type TaskRow } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const today = (tasks: Task[], taskOrder?: string[]) => buildToday({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS, taskOrder })
const rowsIn = (v: ReturnType<typeof today>, name: string) => v.tasks.find((s) => s.name === name)?.rows ?? []
const titles = (rows: TaskRow[]) => rows.map((r) => r.title)

describe('essential でやる日が今日のものは do today にも出す', () => {
  it('essential はそのまま、do today に写しを出す。行の名前は分け、中身は同じ', () => {
    const e = task({ title: 'E', priority: 'essential', do: TODAY, area: 'study', theme: 'TOEIC', kind: 'exam' })
    const d = task({ title: 'D', do: TODAY })
    const v = today([e, d])
    expect(titles(rowsIn(v, 'essential'))).toEqual(['E'])
    expect(titles(rowsIn(v, 'do today'))).toEqual(['E', 'D'])
    const [orig] = rowsIn(v, 'essential')
    const copy = rowsIn(v, 'do today')[0]
    expect(copy.key).toBe(copyKey(orig.key))
    expect(copy.key).not.toBe(orig.key)
    // 中身は同じ。右の日付だけ見出しの決まり(essential は do today、do today の中では do を出さない)
    expect({ ...copy, key: orig.key, range: orig.range, date: orig.date }).toEqual(orig)
    expect(orig.date).toEqual({ main: 'today', doAt: 'main' })
    expect(copy.date).toBeUndefined()
    expect(taskIdOfKey(copy.key)).toBe(e.id)
  })

  it('二重に出すのは essential に置かれたものだけ。overdue・deadline に出るもの、やる日が今日でないものは1回だけ', () => {
    const noDo = task({ title: 'noDo', priority: 'essential' })
    const other = task({ title: 'other', priority: 'essential', do: '2026-12-16' })
    const past = task({ title: 'past', priority: 'essential', do: '2026-12-14' })
    const dl = task({ title: 'dl', due: TODAY, do: TODAY })
    const over = task({ title: 'over', due: '2026-12-14', do: TODAY })
    const v = today([noDo, other, past, dl, over])
    expect(titles(rowsIn(v, 'essential'))).toEqual(['past', 'other', 'noDo'])
    expect(rowsIn(v, 'do today')).toEqual([])
    expect(titles(rowsIn(v, 'deadline'))).toEqual(['dl'])
    expect(titles(rowsIn(v, 'overdue'))).toEqual(['over'])
  })

  it('完了したら両方の行が完了の形で、それぞれの見出しの一番下', () => {
    const e = task({ title: 'E', priority: 'essential', do: TODAY, status: 'done', closed: '2026-12-15T10:00:00+09:00' })
    const e2 = task({ title: 'E2', priority: 'essential' })
    const d = task({ title: 'D', do: TODAY })
    const v = today([e, e2, d])
    expect(rowsIn(v, 'essential').map((r) => `${r.title}:${r.done}`)).toEqual(['E2:false', 'E:true'])
    expect(rowsIn(v, 'do today').map((r) => `${r.title}:${r.done}`)).toEqual(['D:false', 'E:true'])
  })

  it('並べ替え: 写しは do today の範囲(やる日が同じ行)で動かせ、並びは task-order.yaml の1つ', () => {
    const e = task({ title: 'E', priority: 'essential', do: TODAY, due: '2026-12-20' })
    const d = task({ title: 'D', do: TODAY })
    const tasks = [e, d]
    const copy = rowsIn(today(tasks), 'do today')[0]
    expect(copy.range).toBe(`do today|${TODAY}`)
    expect(rowsIn(today(tasks), 'do today')[1].range).toBe(`do today|${TODAY}`)
    // essential では相手がいないので持ち上がらない
    expect(rowsIn(today(tasks), 'essential')[0].range).toBeUndefined()
    // do today で D を上にした並びは、写しの並びにも効く
    const order = reorderTasks([], tasks, [d.id, e.id])
    expect(titles(rowsIn(today(tasks, order), 'do today'))).toEqual(['D', 'E'])
  })

  it('親子のまとまり: 1件ずつ決める。親だけやる日が今日なら親だけ写す', () => {
    const p = task({ title: 'P', priority: 'essential', do: TODAY })
    const k1 = task({ title: 'k1', priority: 'essential', parent: p.id })
    const k2 = task({ title: 'k2', priority: 'essential', parent: p.id })
    const v = today([p, k1, k2])
    expect(titles(rowsIn(v, 'essential'))).toEqual(['P', 'k1', 'k2'])
    const copies = rowsIn(v, 'do today')
    expect(titles(copies)).toEqual(['P'])
    expect(copies[0].key).toBe(copyKey(`task:${p.id}`))
  })

  it('子だけやる日が今日なら子だけ写し、2行目に親の名前(親が essential のまとまりの中の子も対象)', () => {
    const p = task({ title: 'P', priority: 'essential' })
    const k1 = task({ title: 'k1', parent: p.id, do: TODAY })
    const k2 = task({ title: 'k2', parent: p.id })
    const d = task({ title: 'D', do: TODAY })
    const v = today([p, k1, k2, d])
    expect(titles(rowsIn(v, 'essential'))).toEqual(['P', 'k1', 'k2'])
    const copies = rowsIn(v, 'do today')
    expect(titles(copies)).toEqual(['k1', 'D'])
    expect(copies[0]).toMatchObject({ key: copyKey(`task:${k1.id}`), sub: 'P', range: `do today|${TODAY}` })
    expect(copies[0].child).toBeFalsy()
  })

  it('親も子もやる日が今日なら両方写し、子は親の下に字下げしてまとめる(写さない子は出さない)', () => {
    const p = task({ title: 'P', priority: 'essential', do: TODAY })
    const k1 = task({ title: 'k1', parent: p.id, do: TODAY })
    const k2 = task({ title: 'k2', parent: p.id })
    const k3 = task({ title: 'k3', parent: p.id, do: TODAY })
    const v = today([p, k1, k2, k3])
    const copies = rowsIn(v, 'do today')
    expect(titles(copies)).toEqual(['P', 'k1', 'k3'])
    expect(copies.map((r) => r.child ?? false)).toEqual([false, true, true])
    expect(copies[1].sub).toBeUndefined()
    const keys = [...rowsIn(v, 'essential'), ...copies].map((r) => r.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(copies[1].range).toBe(`kids:${p.id}|${TODAY}`)
  })

  it('ほかの日の一覧は今のまま(写しは出さない)', () => {
    const e = task({ title: 'E', priority: 'essential', do: '2026-12-16' })
    const v = buildDay({ now: NOW, tasks: [e], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-16')
    expect(v.tasks.map((s) => [s.name, titles(s.rows)])).toEqual([['do', ['E']]])
  })

  it('方眼の光り方: 見出しの波は見出しが全部終わったとき、最後の1件はタスクとして数え二重に数えない', () => {
    const e = task({ title: 'E', priority: 'essential', do: TODAY })
    const d = task({ title: 'D', do: TODAY })
    const e2 = task({ title: 'E2', priority: 'essential' })
    // 残りが E と D: E を終えると essential は E2 が残るが、do today は D が残る → 輪だけ
    let v = today([e, d, e2])
    const copyE = rowsIn(v, 'do today')[0]
    expect(placesOf(v, copyE).map((p) => p.section)).toEqual(['essential', 'do today'])
    expect(glowOf(v, copyE)).toBe('check')
    // D が終わっていれば、do today は全部終わる → 見出しの波(押したのが写しでも元の行でも)
    v = today([e, { ...d, status: 'done', closed: '2026-12-15T10:00:00+09:00' }, e2])
    expect(glowOf(v, rowsIn(v, 'do today')[0])).toBe('section')
    expect(glowOf(v, rowsIn(v, 'essential')[0])).toBe('section')
    // 残りが E だけ(行は2つ): その日の最後の1件
    v = today([e, { ...d, status: 'done', closed: '2026-12-15T10:00:00+09:00' }])
    expect(rowsIn(v, 'essential').length + rowsIn(v, 'do today').filter((r) => !r.done).length).toBe(2)
    expect(glowOf(v, rowsIn(v, 'essential')[0])).toBe('day')
  })

  it('行の名前から id を取るとき、写しの印は外す', () => {
    expect(taskIdOfKey('task:abc')).toBe('abc')
    expect(taskIdOfKey(copyKey('task:abc'))).toBe('abc')
  })
})
