// 今日画面の essential の範囲(締切が今日から6日先まで・過ぎた・締切なし)と「あとN件」
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { buildAll } from '../all/build'
import type { Task } from '../model/types'
import { buildDay, buildToday, glowOf, type TodayView } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'
const FAR = '2026-12-22' // 7日先

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'essential', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const input = (tasks: Task[], now = NOW) => ({ now, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS })
const today = (tasks: Task[], now = NOW) => buildToday(input(tasks, now))
const names = (v: TodayView) => Object.fromEntries(v.tasks.map((s) => [s.name, s.rows.map((r) => (r.child ? `>${r.title}` : r.title))]))
/** 見出しごとの行と「あとN件」 */
const seen = (tasks: Task[], now = NOW) => {
  const v = today(tasks, now)
  return [names(v), v.moreEssential]
}
const doneToday = { status: 'done', closed: '2026-12-15T10:00:00+09:00' } as const

describe('essential に出す締切の範囲', () => {
  it('6日先までは出し、7日先からは出さない', () => {
    expect(seen([task({ title: '6日先', due: '2026-12-21' }), task({ title: '7日先', due: FAR })])).toEqual([{ essential: ['6日先'] }, 1])
  })
  it('朝4時の決まりで数える。7日先の 0:00・3:59 は6日先、4:00 は7日先', () => {
    const tasks = ['00:00', '03:59', '04:00'].map((t) => task({ title: t, due: FAR, due_time: t }))
    expect(seen(tasks)).toEqual([{ essential: ['00:00', '03:59'] }, 1])
  })
  it('今日も朝4時で変わる', () => {
    const t = task({ title: 'E', due: FAR })
    expect(seen([t], new Date('2026-12-16T03:59:00+09:00'))).toEqual([{}, 1])
    expect(seen([t], new Date('2026-12-16T04:00:00+09:00'))).toEqual([{ essential: ['E'] }, 0])
  })
  it('過ぎた締切と、締切の無いものは出す', () => {
    expect(seen([task({ title: '過ぎた', due: '2026-12-01' }), task({ title: '締切なし' })])).toEqual([{ essential: ['過ぎた', '締切なし'] }, 0])
  })
})

describe('親と子は1つのまとまりで決める', () => {
  it('親が遠くても、未完了の子が近ければ出す。逆も同じ', () => {
    const p = task({ title: 'P', due: '2027-01-20' })
    const k = task({ title: 'k', parent: p.id, due: '2026-12-18' })
    expect(seen([p, k])).toEqual([{ essential: ['P', '>k'] }, 0])
    expect(seen([{ ...p, due: '2026-12-18' }, { ...k, due: '2027-01-20' }])).toEqual([{ essential: ['P', '>k'] }, 0])
  })
  it('親に締切が無くても、子の締切が遠ければ出さない。どれにも締切が無ければ出す', () => {
    const p = task({ title: 'P' })
    const k = task({ title: 'k', parent: p.id, due: FAR })
    expect(seen([p, k])).toEqual([{}, 1])
    expect(seen([p, { ...k, due: undefined }])).toEqual([{ essential: ['P', '>k'] }, 0])
  })
  it('前の日までに終えた子・やめた子の締切は数えない。今日終えた子は、その日のうちは数える', () => {
    const p = task({ title: 'P', due: '2027-01-20' })
    const k = task({ title: 'k', parent: p.id, due: '2026-12-18' })
    expect(seen([p, { ...k, status: 'done', closed: '2026-12-14T10:00:00+09:00' }])).toEqual([{}, 1])
    expect(seen([p, { ...k, ...doneToday, status: 'dropped' }])).toEqual([{}, 1])
    expect(seen([p, { ...k, ...doneToday }])).toEqual([{ essential: ['P', '>k'] }, 0])
  })
})

describe('範囲の外の essential は、残りの見出しの決まりに当てはめる', () => {
  it('やる日が今日・進める日が今日なら do today に1回だけ。進める行の四角は今日の分', () => {
    const v = today([task({ title: 'do', due: FAR, do: TODAY }), task({ title: 'pr', due: FAR, progress: [TODAY] })])
    expect([names(v), v.moreEssential]).toEqual([{ 'do today': ['do', 'pr'] }, 2])
    expect(v.tasks[0].rows.map((r) => r.progress)).toEqual([undefined, 'todo'])
    expect(v.tasks[0].rows.map((r) => r.key.includes('copy'))).toEqual([false, false])
  })
  it('やる日を過ぎていれば carried over に1回だけ。進める日が今日なら do today', () => {
    expect(seen([task({ title: 'late', due: FAR, do: '2026-12-14' }), task({ title: 'both', due: FAR, do: '2026-12-14', progress: [TODAY] })])).toEqual([
      { 'do today': ['both'], 'carried over': ['late'] },
      2,
    ])
  })
  it('範囲の中のものは今までどおり essential と do today の両方', () => {
    expect(seen([task({ title: 'E', due: '2026-12-21', do: TODAY })])).toEqual([{ essential: ['E'], 'do today': ['E'] }, 0])
  })
  it('子だけやる日が今日なら子だけを出し、親子で1件と数える', () => {
    const p = task({ title: 'P', due: FAR })
    expect(seen([p, task({ title: 'k', parent: p.id, do: TODAY })])).toEqual([{ 'do today': ['k'] }, 1])
  })
})

describe('あとN件', () => {
  it('essential の見出しに出ていない未完了の essential を、親子は1件で数える。soon・終わったものは数えない', () => {
    const p = task({ due: FAR })
    const tasks = [
      p,
      task({ parent: p.id, due: '2026-12-30' }),
      task({ parent: p.id }),
      task({ due: '2027-01-04' }),
      task({ due: FAR, ...doneToday }),
      task({ due: FAR, priority: 'soon' }),
      task({ title: 'E' }),
    ]
    expect(seen(tasks)).toEqual([{ essential: ['E'] }, 2])
  })
  it('ほかに何も無くても数は出し、「今日のタスクはありません」も出す', () => {
    const v = today([task({ due: FAR })])
    expect([v.tasks, v.moreEssential, v.empty]).toEqual([[], 1, true])
  })
  it('その日の最後の1件には数えない', () => {
    const v = today([task({ title: 'E' }), task({ due: FAR })])
    expect(glowOf(v, v.tasks[0].rows[0])).toBe('day')
  })
  it('ほかの日の一覧では数えない。すべて画面には全部出る', () => {
    const tasks = [task({ due: FAR }), task({ due: '2026-12-16' })]
    expect(buildDay(input(tasks), '2026-12-16').moreEssential).toBe(0)
    expect(buildAll({ now: NOW, tasks, repeats: [] }).periods.map((p) => [p.name, p.groups[0].items.length])).toEqual([['essential', 2]])
  })
})
