// 子タスクをたたむ(仕様書「子タスクをたたむ」): 件数と早い締切・今日とすべてで同じ状態・まとめて選ぶ・絞り込み
import { NO_FOCUS } from '../model/focus'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAll, filterAll, rowsOfGroup } from '../all/build'
import { NO_FILTER } from '../all/filter'
import type { Task } from '../model/types'
import { pressOne, visibleOf } from '../pick/select'
import { buildDay, buildToday, familiesOf, withLinger, type TaskRow } from '../today/sections'
import { Family } from './Family'
import { foldLabel, isFolded, kidFoldKey, setFolded } from './kidFold'
import { Row } from './Rows'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const closed = { status: 'done' as const, closed: '2026-12-15T10:00:00+09:00' }
const todayOf = (tasks: Task[]) => buildToday({ now: NOW, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS })
const familyIn = (rows: TaskRow[], title: string) => familiesOf(rows).find((f) => f.row.title === title)!
const labelOf = (tasks: Task[], title = '親') => {
  const f = familyIn(todayOf(tasks).tasks.flatMap((s) => s.rows), title)
  return foldLabel(f.row, f.kids)
}

const saved = new Map<string, string>()
beforeEach(() => {
  saved.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) })
})

describe('件数と締切', () => {
  it('未完了があれば「あと」、全部終えていれば「済み」', () => {
    const p = task({ title: '親', do: TODAY })
    const [a, b, c] = [task({ parent: p.id }), task({ parent: p.id }), task({ parent: p.id, ...closed })]
    expect(labelOf([p, a, b, c])).toEqual({ count: 'あと2件' })
    expect(labelOf([p, { ...a, ...closed }, { ...b, ...closed }, c])).toEqual({ count: '済み 3件' })
  })

  it('親より早い未完了の子の締切を、一番早い1つだけ、行の右と同じ字と色で出す', () => {
    const p = task({ title: '親', do: TODAY, due: '2026-12-20' })
    const kid = (due?: string, more: Partial<Task> = {}) => task({ parent: p.id, due, ...more })
    expect(labelOf([p, kid('2026-12-18'), kid('2026-12-17'), kid()]).due).toMatchObject({ text: 'thursday', color: 'accent' })
    expect(labelOf([p, kid('2026-12-12'), kid('2026-12-15')]).due).toMatchObject({ text: '12/12', color: 'warn' })
    expect(labelOf([p, kid('2026-12-15')]).due).toMatchObject({ text: 'today', color: 'warn' })
    // 同じ日・遅い日・終えた子の締切は出さない
    expect(labelOf([p, kid('2026-12-20'), kid('2026-12-25')]).due).toBeUndefined()
    expect(labelOf([p, kid('2026-12-12', closed), kid()]).due).toBeUndefined()
    // 親に締切が無くても出す
    const q = task({ title: '締切の無い親', do: TODAY })
    expect(labelOf([q, task({ parent: q.id, due: '2026-12-25' })], '締切の無い親').due).toMatchObject({ text: '12/25', color: 'accent' })
  })

  it('同じ日でも、時刻が早ければ出す。すべて画面では先の締切にも時刻が付く', () => {
    const p = task({ title: '親', due: '2026-12-25', due_time: '18:00' })
    const k = task({ parent: p.id, due: '2026-12-25', due_time: '09:00' })
    const item = buildAll({ now: NOW, tasks: [p, k], repeats: [] }).periods[0].groups[0].items[0]
    expect(foldLabel(item.row, item.kids).due?.text).toBe('12/25 09:00')
  })
})

describe('親と子の分け方', () => {
  it('do today の写しでも、子は写しの親の下に入る', () => {
    const p = task({ title: '親', priority: 'essential', do: TODAY })
    const k = task({ title: '子', priority: 'essential', do: TODAY, parent: p.id })
    const v = todayOf([p, k])
    for (const s of v.tasks) expect(familiesOf(s.rows).map((f) => [f.row.title, f.kids.map((x) => x.title)])).toEqual([['親', ['子']]])
    expect(v.tasks.map((s) => s.name)).toEqual(['essential', 'do today'])
  })

  it('ほかの日も同じ。親が並んでいない子は1つの行のまま', () => {
    const p = task({ title: '親', do: '2026-12-17' })
    const k = task({ title: '子', parent: p.id })
    const alone = task({ title: '一人', parent: 'none', do: '2026-12-17' })
    const v = buildDay({ now: NOW, tasks: [p, k, alone], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(familiesOf(v.tasks[0].rows).map((f) => [f.row.title, f.kids.length])).toEqual([['親', 1], ['一人', 0]])
  })

  it('やめて少しだけ残っている子も、親の下で終えた形で数える', () => {
    const p = task({ title: '親', do: TODAY })
    const [a, b] = [task({ title: 'a', parent: p.id }), task({ title: 'b', parent: p.id })]
    const before = todayOf([p, a, b]).tasks[0].rows
    const v = withLinger(todayOf([p, a, { ...b, status: 'dropped', closed: closed.closed }]), [{ section: 'do today', row: before[2], index: 2 }])
    const f = familyIn(v.tasks[0].rows, '親')
    expect(f.kids.map((k) => [k.title, k.done])).toEqual([['a', false], ['b', true]])
    expect(foldLabel(f.row, f.kids).count).toBe('あと1件')
  })
})

describe('たたんだ形', () => {
  const p = task({ title: '旅行の準備', do: TODAY })
  const kids = [task({ title: '宿', parent: p.id, due: '2026-12-12' }), task({ title: '切符', parent: p.id })]
  const html = (forced = false, select?: { on: boolean; press: () => void }) => {
    const f = familyIn(todayOf([p, ...kids]).tasks.flatMap((s) => s.rows), '旅行の準備')
    return renderToStaticMarkup(<Family {...f} className="items" forced={forced} rowOf={(r, fold) => <Row key={r.key} row={r} fold={fold} onToggle={() => {}} onOpen={() => {}} select={select} />} />)
  }

  it('端末には親ごとに覚え、開いたら消す。タスクと繰り返しで名前が違う', () => {
    expect(kidFoldKey('task', 'x')).not.toBe(kidFoldKey('repeat', 'x'))
    const key = kidFoldKey('task', 'x')
    expect(isFolded(key)).toBe(false)
    setFolded(key, true)
    expect([isFolded(key), saved.get(key)]).toEqual([true, '1'])
    setFolded(key, false)
    expect([isFolded(key), saved.has(key)]).toEqual([false, false])
  })

  it('端末に書けなくても、開いている間は覚えている', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => {} })
    setFolded('daynote.fold.task.nowrite', true)
    expect(isFolded('daynote.fold.task.nowrite')).toBe(true)
  })

  it('子の無い親には何も出さない。開いた親には ▾ だけ', () => {
    expect(renderToStaticMarkup(<Row row={{ key: 'a', kind: 'task', id: 'a', title: 'a', done: false, checkable: true }} />)).toContain('<p class="row-title"><span>a</span></p>')
    expect(html()).toContain('aria-label="旅行の準備 の子を閉じる"')
    expect(html()).not.toContain('件</span>')
  })

  it('選んでいる間も ▾ が残る', () => {
    const h = html(false, { on: false, press: () => {} })
    expect(h).toContain('role="checkbox"')
    expect(h).toContain('の子を閉じる')
  })
})

it('まとめて選ぶ: 親を選ぶと、たたんで見えない子も選んで数える', () => {
  const p = task({ title: '親', do: TODAY })
  const [a, b, c] = [task({ parent: p.id }), task({ parent: p.id }), task({ parent: p.id, ...closed })]
  const tasks = [p, a, b, c]
  const seen = visibleOf(todayOf(tasks).tasks.flatMap((s) => s.rows), tasks)
  expect([...pressOne(new Set(), seen, p.id)].sort()).toEqual([p.id, a.id, b.id].sort())
})

it('絞り込みで子だけが当てはまる親に印を付ける。親も当てはまるときと、絞っていないときは付けない', () => {
  const p = task({ title: '親', area: 'life' })
  const k = task({ title: '子', parent: p.id, area: 'life', do: TODAY })
  const input = { now: NOW, tasks: [p, k], repeats: [] }
  const view = buildAll(input)
  const itemOf = (v: typeof view) => v.periods[0].groups[0].items[0]
  expect(itemOf(filterAll(view, input, { ...NO_FILTER, do: [TODAY] })).kidHit).toBe(true)
  expect(itemOf(filterAll(view, input, { ...NO_FILTER, area: ['life'] })).kidHit).toBeUndefined()
  expect(itemOf(filterAll(view, input, NO_FILTER)).kidHit).toBeUndefined()
  expect(rowsOfGroup(view.periods[0].groups[0])).toHaveLength(2)
})
