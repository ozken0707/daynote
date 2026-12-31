// 進める日(progress): 今日画面・ほかの日・すべて画面での出し方、右下の日付、四角の意味、光り方
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { allRowDate, buildAll } from '../all/build'
import { copyKey } from '../list/rowKey'
import type { Task } from '../model/types'
import { buildDay, buildToday, glowOf, settled, withLinger, type TaskRow, type TodayView } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'
const CLOSED = '2026-12-15T10:00:00+09:00'

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const input = (tasks: Task[]) => ({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS })
const today = (tasks: Task[]) => buildToday(input(tasks))
const day = (tasks: Task[], date: string) => buildDay(input(tasks), date)
const rowsIn = (v: TodayView, name: string) => v.tasks.find((s) => s.name === name)?.rows ?? []
const titles = (rows: TaskRow[]) => rows.map((r) => `${r.child ? '>' : ''}${r.title}`)
const names = (v: TodayView) => Object.fromEntries(v.tasks.map((s) => [s.name, titles(s.rows)]))

describe('今日画面のどこに出すか', () => {
  it('進める日が今日なら do today。やる日が過ぎていても do today。過ぎた進める日だけなら出さない', () => {
    const v = today([
      task({ title: 'p', progress: [TODAY] }),
      task({ title: 'late', do: '2026-12-13', progress: [TODAY] }),
      task({ title: 'gone', progress: ['2026-12-14'] }),
      task({ title: 'next', progress: ['2026-12-16'] }),
    ])
    expect(names(v)).toEqual({ 'do today': ['p', 'late'] })
    expect(rowsIn(v, 'do today').every((r) => r.progress === 'todo' && r.checkable)).toBe(true)
  })
  it('締切が今日か過ぎたものは deadline・overdue だけ。四角は完了のままで、日付は締切だけ', () => {
    const v = today([task({ title: 'd', due: TODAY, progress: [TODAY] }), task({ title: 'o', due: '2026-12-14', progress: [TODAY] })])
    expect(names(v)).toEqual({ overdue: ['o'], deadline: ['d'] })
    for (const s of v.tasks) {
      expect(s.rows[0].progress).toBeUndefined()
      expect(s.rows[0].date?.progressAt).toBeUndefined()
    }
  })
  it('並び: やる日が今日 → 進める日 → 今日の分を進めた → 完了。並べ替えは do どうし・progress どうしだけ', () => {
    const v = today([
      task({ title: 'half', progress: [TODAY], progressed: [TODAY] }),
      task({ title: 'p1', progress: [TODAY] }),
      task({ title: 'done', do: TODAY, status: 'done', closed: CLOSED }),
      task({ title: 'd1', do: TODAY }),
      task({ title: 'p2', progress: [TODAY] }),
      task({ title: 'd2', do: TODAY }),
    ])
    const rows = rowsIn(v, 'do today')
    expect(titles(rows)).toEqual(['d1', 'd2', 'p1', 'p2', 'half', 'done'])
    const range = (t: string) => rows.find((r) => r.title === t)!.range
    expect(range('d1')).toBe(range('d2'))
    expect(range('p1')).toBe(range('p2'))
    expect(range('d1')).not.toBe(range('p1'))
    expect([range('half'), range('done')]).toEqual([undefined, undefined])
  })
  it('進めたあとも do today に残り、完了にはならない。完了にしたら完了の形', () => {
    const t = task({ title: 'a', progress: [TODAY], progressed: [TODAY] })
    expect(rowsIn(today([t]), 'do today')[0]).toMatchObject({ done: false, progress: 'done' })
    const done = rowsIn(today([{ ...t, status: 'done', closed: CLOSED }]), 'do today')[0]
    expect(done).toMatchObject({ done: true, progress: undefined })
    expect(done.date).toBeUndefined()
  })
})

describe('essential', () => {
  it('do today にも写す。写しの四角は今日の分、essential の側は完了', () => {
    const v = today([task({ title: 'e', priority: 'essential', due: '2026-12-20', progress: [TODAY, '2026-12-17'] })])
    const orig = rowsIn(v, 'essential')[0]
    const copy = rowsIn(v, 'do today')[0]
    expect(copy.key).toBe(copyKey(orig.key))
    expect([orig.progress, copy.progress]).toEqual([undefined, 'todo'])
    // essential は次の日付、写しは progress today
    expect(orig.date).toEqual({ main: 'sunday', extra: 'thursday', progressAt: 'extra', color: 'accent' })
    expect(copy.date).toEqual({ main: 'sunday', extra: 'today', progressAt: 'extra', color: 'accent' })
  })
  it('締切が今日か過ぎていれば、進める日が今日でも写さない。やる日が今日なら今までどおり写す', () => {
    for (const due of [TODAY, '2026-12-14']) {
      const v = today([task({ title: 'e', priority: 'essential', due, progress: [TODAY] })])
      expect(names(v)).toEqual({ essential: ['e'] })
      expect(rowsIn(v, 'essential')[0].progress).toBeUndefined()
      expect(rowsIn(v, 'essential')[0].date?.progressAt).toBeUndefined()
      expect(names(today([task({ title: 'e', priority: 'essential', due, do: TODAY })]))).toEqual({ essential: ['e'], 'do today': ['e'] })
    }
  })
})

describe('親子', () => {
  it('進める日だけで出ている親の下には子を並べない。子は自分の日付が今日のときだけ1行で、2行目に親の名前', () => {
    const p = task({ title: 'P', progress: [TODAY] })
    const v = today([p, task({ title: 'k1', parent: p.id, do: TODAY }), task({ title: 'k2', parent: p.id, progress: [TODAY] }), task({ title: 'k3', parent: p.id })])
    expect(names(v)).toEqual({ 'do today': ['k1', 'P', 'k2'] })
    expect(rowsIn(v, 'do today')[0].sub).toBe('P')
  })
  it('親がやる日で出ていれば今までどおり下に並べ、子の進める日は今日の分の四角になる', () => {
    const p = task({ title: 'P', do: TODAY })
    const v = today([p, task({ title: 'k2', parent: p.id }), task({ title: 'k1', parent: p.id, progress: [TODAY] })])
    expect(names(v)).toEqual({ 'do today': ['P', '>k1', '>k2'] })
    expect(rowsIn(v, 'do today').map((r) => r.progress)).toEqual([undefined, 'todo', undefined])
  })
  it('essential の親: 進める日だけで写すときは親だけ。子は写さず、親の下で今日の分の四角になる', () => {
    const p = task({ title: 'P', priority: 'essential', progress: [TODAY] })
    const v = today([p, task({ title: 'k1', parent: p.id, progress: [TODAY] }), task({ title: 'k2', parent: p.id })])
    expect(names(v)).toEqual({ essential: ['P', '>k1', '>k2'], 'do today': ['P'] })
    expect(rowsIn(v, 'essential').map((r) => r.progress)).toEqual([undefined, 'todo', undefined])
  })
  it('締切・期限切れ・essential の親の下の子: 場所はそのままで progress today、四角は今日の分。do today に写さない', () => {
    for (const [section, over] of [['deadline', { due: TODAY }], ['overdue', { due: '2026-12-14' }], ['essential', { priority: 'essential' }]] as const) {
      const p = task({ title: 'P', ...over })
      const k = task({ title: 'k1', parent: p.id, progress: [TODAY] })
      const v = today([p, k, task({ title: 'k2', parent: p.id })])
      expect(names(v)).toEqual({ [section]: ['P', '>k1', '>k2'] })
      expect(rowsIn(v, section)[1]).toMatchObject({ progress: 'todo', checkable: true, date: { main: 'today', progressAt: 'main' } })
      const did = today([p, { ...k, progressed: [TODAY] }, task({ title: 'k2', parent: p.id })])
      expect(names(did)).toEqual({ [section]: ['P', '>k2', '>k1'] })
      expect(rowsIn(did, section)[2]).toMatchObject({ progress: 'done', done: false })
      expect(rowsIn(did, section)[2].date).toBeUndefined()
    }
  })
  it('子自身の締切が今日か過ぎていれば、親の下でも四角は完了のままで progress today も出さない', () => {
    for (const due of [TODAY, '2026-12-14']) {
      const p = task({ title: 'P', priority: 'essential' })
      const v = today([p, task({ title: 'k', parent: p.id, due, progress: [TODAY] })])
      expect(names(v)).toEqual({ essential: ['P', '>k'] })
      expect(rowsIn(v, 'essential')[1].progress).toBeUndefined()
      expect(rowsIn(v, 'essential')[1].date?.progressAt).toBeUndefined()
    }
  })
  it('essential の親の下で、やる日が今日の子は今までどおり do today にも写す', () => {
    const p = task({ title: 'P', priority: 'essential' })
    expect(names(today([p, task({ title: 'k', parent: p.id, do: TODAY })]))).toEqual({ essential: ['P', '>k'], 'do today': ['k'] })
  })
  it('子を進めても、親のまとまりは見出しの中で動かない', () => {
    const a = task({ title: 'A', priority: 'essential' })
    const b = task({ title: 'B', priority: 'essential', due: '2026-12-21' })
    const k = task({ title: 'k', parent: a.id, due: '2026-12-20', progress: [TODAY] })
    expect(names(today([a, b, k]))).toEqual({ essential: ['A', '>k', 'B'] })
    expect(names(today([a, b, { ...k, progressed: [TODAY] }]))).toEqual({ essential: ['A', '>k', 'B'] })
  })
  it('過ぎた日の deadline の親の下でも、進めた子は「進めた」の形で見るだけ', () => {
    const p = task({ title: 'P', due: '2026-12-14' })
    const v = day([p, task({ title: 'k', parent: p.id, progressed: ['2026-12-14'] })], '2026-12-14')
    expect(names(v)).toEqual({ deadline: ['P', '>k'] })
    expect(rowsIn(v, 'deadline')[1]).toMatchObject({ progress: 'done', checkable: false })
  })
})

describe('右下の日付', () => {
  const dateOf = (p: Partial<Task>) => today([task(p)]).tasks[0].rows[0].date
  it('do today の進める行: progress today。締切があれば2段。進めたあとは次の日付', () => {
    expect(dateOf({ progress: [TODAY] })).toEqual({ main: 'today', progressAt: 'main' })
    expect(dateOf({ progress: [TODAY], due: '2026-12-20' })).toEqual({ main: 'sunday', extra: 'today', progressAt: 'extra', color: 'accent' })
    expect(dateOf({ progress: [TODAY], progressed: [TODAY] })).toBeUndefined()
    expect(dateOf({ progress: [TODAY, '2026-12-17'], progressed: [TODAY], do: '2026-12-19' })).toEqual({ main: 'thursday', progressAt: 'main' })
    expect(dateOf({ progress: [TODAY], progressed: [TODAY], do: '2026-12-16' })).toEqual({ main: 'tomorrow', doAt: 'main' })
  })
  it('すべて画面: do と progress の早いほう。過ぎた do は先。progress today のときだけ四角も今日の分', () => {
    const at = (p: Partial<Task>) => allRowDate(task(p), NOW)
    expect(at({ do: '2026-12-18', progress: ['2026-12-16'] })).toMatchObject({ extra: 'tomorrow', progressAt: 'extra' })
    expect(at({ do: '2026-12-16', progress: ['2026-12-18'] })).toMatchObject({ extra: 'tomorrow', doAt: 'extra' })
    expect(at({ do: '2026-12-13', progress: ['2026-12-16'] })).toMatchObject({ extra: '12/13', doAt: 'extra' })
    expect(at({ progress: ['2026-12-14'] })).toBeUndefined()
    const rows = buildAll({ now: NOW, tasks: [task({ title: 'a', progress: [TODAY] }), task({ title: 'b', due: TODAY, progress: [TODAY] }), task({ title: 'c', progress: ['2026-12-16'] })], repeats: [] })
      .periods.flatMap((p) => p.groups.flatMap((g) => g.items.map((i) => i.row)))
    expect(Object.fromEntries(rows.map((r) => [r.title, [r.progress, r.date?.progressAt]]))).toEqual({ a: ['todo', 'extra'], b: [undefined, undefined], c: [undefined, 'extra'] })
  })
})

describe('ほかの日', () => {
  it('先の日は progress と日付で見るだけ。過ぎた日は進めた記録だけを灰色のチェックで出す', () => {
    const ahead = day([task({ title: 'a', progress: ['2026-12-19'] }), task({ title: 'x', progress: ['2026-12-19'], status: 'done', closed: CLOSED })], '2026-12-19')
    expect(names(ahead)).toEqual({ do: ['a'] })
    expect(rowsIn(ahead, 'do')[0]).toMatchObject({ progress: 'todo', checkable: false, date: { main: 'saturday', progressAt: 'main' } })
    const past = day([task({ title: 'did', progressed: ['2026-12-14'] }), task({ title: 'missed', progress: ['2026-12-14'] }), task({ title: 'later', progressed: ['2026-12-14'], status: 'done', closed: CLOSED })], '2026-12-14')
    expect(names(past)).toEqual({ do: ['did', 'later'] })
    expect(rowsIn(past, 'do').every((r) => r.progress === 'done' && !r.done && !r.checkable)).toBe(true)
  })
  it('進めた日と同じ日に本体を完了したら、その日の一覧では完了の形で1回だけ', () => {
    // 12/15 の朝3時は、朝4時の決まりで 12/14 のうち
    for (const closed of ['2026-12-14T20:00:00+09:00', '2026-12-15T03:00:00+09:00']) {
      for (const p of [{}, { priority: 'essential' }, { due: '2026-12-14' }, { do: '2026-12-14' }, { do: '2026-12-13' }] as Partial<Task>[]) {
        const v = day([task({ title: 'a', status: 'done', closed, progress: ['2026-12-14'], progressed: ['2026-12-14'], ...p })], '2026-12-14')
        const rows = v.tasks.flatMap((s) => s.rows)
        expect(titles(rows)).toEqual(['a'])
        expect(rows[0]).toMatchObject({ done: true, progress: undefined })
      }
    }
  })
  it('同じ日が deadline でもあれば deadline だけ', () => {
    expect(names(day([task({ title: 'a', due: '2026-12-19', progress: ['2026-12-19'] })], '2026-12-19'))).toEqual({ deadline: ['a'] })
  })
})

describe('進めたときの光り方', () => {
  it('ふつうは progress、見出しの残りが終わっていれば section、その日の最後なら day', () => {
    const a = task({ title: 'a', progress: [TODAY] })
    const b = task({ title: 'b', do: TODAY })
    const dl = task({ title: 'dl', due: TODAY })
    const row = (v: TodayView) => rowsIn(v, 'do today').find((r) => r.title === 'a')!
    const v1 = today([a, b, dl])
    expect(glowOf(v1, row(v1), 'progress')).toBe('progress')
    const v2 = today([a, dl])
    expect(glowOf(v2, row(v2), 'progress')).toBe('section')
    const v3 = today([a, { ...b, status: 'done', closed: CLOSED }])
    expect(glowOf(v3, row(v3), 'progress')).toBe('day')
  })
  it('進めた行は終わりと数える。essential の側に残っていても、その日の最後には響かない', () => {
    const e = task({ title: 'e', priority: 'essential', progress: [TODAY], progressed: [TODAY] })
    const b = task({ title: 'b', do: TODAY })
    const v = today([e, b])
    expect(settled(rowsIn(v, 'do today').find((r) => r.title === 'e')!)).toBe(true)
    expect(glowOf(v, rowsIn(v, 'do today').find((r) => r.title === 'b')!)).toBe('day')
  })
  it('写しを進めても essential の見出しは終わりにならない', () => {
    const v = today([task({ title: 'e', priority: 'essential', progress: [TODAY] }), task({ title: 'b', do: TODAY })])
    expect(glowOf(v, rowsIn(v, 'do today').find((r) => r.title === 'e')!, 'progress')).toBe('progress')
  })
})

it('やめたにした行を少し残すときは、完了の形(今日の分ではない)', () => {
  const v = today([task({ title: 'a', progress: [TODAY] })])
  const row = rowsIn(v, 'do today')[0]
  const left = withLinger(today([]), [{ section: 'do today', row, index: 0 }])
  expect(rowsIn(left, 'do today')[0]).toMatchObject({ done: true, progress: undefined })
})
