import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import type { Repeat, RepeatDone, Task } from '../model/types'
import { buildDay, buildToday, focusSummary, hours, md, selectedDay, withLinger, restsOn } from './sections'

const at = (s: string) => new Date(s)
const NOW = at('2026-12-15T12:00:00+09:00') // tue

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: '2026-12-01T00:00:00+09:00', updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
function repeat(p: Partial<Repeat>): Repeat {
  n++
  return { id: `r${String(n).padStart(4, '0')}`, title: `r${n}`, section: 'everyday', created: '2026-12-01T00:00:00+09:00', updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const view = (p: { now?: Date; tasks?: Task[]; repeats?: Repeat[]; repeatDones?: RepeatDone[] }) =>
  buildToday({ now: p.now ?? NOW, tasks: p.tasks ?? [], repeats: p.repeats ?? [], repeatDones: p.repeatDones ?? [], focus: NO_FOCUS })
const names = (v: ReturnType<typeof view>) => Object.fromEntries(v.tasks.map((s) => [s.name, s.rows.map((r) => r.title)]))

describe('どの見出しに出すか', () => {
  it('essential → overdue → deadline → do today → carried over の順で、最初の1つだけ', () => {
    const v = view({
      tasks: [
        task({ title: 'ess', priority: 'essential', due: '2026-12-10' }),
        task({ title: 'over', due: '2026-12-12', do: '2026-12-15' }),
        task({ title: 'dead', due: '2026-12-15', do: '2026-12-15' }),
        task({ title: 'do', do: '2026-12-15' }),
        task({ title: 'carry', do: '2026-12-14' }),
        task({ title: '出さない', due: '2026-12-20' }),
        task({ title: '出さない2', priority: 'someday' }),
      ],
    })
    expect(names(v)).toEqual({ essential: ['ess'], overdue: ['over'], deadline: ['dead'], 'do today': ['do'], 'carried over': ['carry'] })
  })
  it('夜中の0〜4時は前の日として見る', () => {
    const night = at('2026-12-16T02:00:00+09:00')
    const v = view({ now: night, tasks: [task({ title: 'do', do: '2026-12-15' }), task({ title: 'tomorrow', do: '2026-12-16' })] })
    expect(names(v)).toEqual({ 'do today': ['do'] })
  })
  it('12/16 00:00 締切は 12/15 の deadline に出て、00:00 を過ぎたら overdue', () => {
    const t = task({ title: 'r', due: '2026-12-16', due_time: '00:00' })
    expect(names(view({ now: at('2026-12-15T23:00:00+09:00'), tasks: [t] }))).toEqual({ deadline: ['r'] })
    expect(names(view({ now: at('2026-12-16T00:30:00+09:00'), tasks: [t] }))).toEqual({ overdue: ['r'] })
  })
  it('今日完了にしたものは線を引いて残し、見出しの一番下。前の日に完了したものは出さない', () => {
    const v = view({
      tasks: [
        task({ title: '済', do: '2026-12-15', status: 'done', closed: '2026-12-15T09:00:00+09:00' }),
        task({ title: '未', do: '2026-12-15' }),
        task({ title: '昨日済', do: '2026-12-14', status: 'done', closed: '2026-12-14T09:00:00+09:00' }),
        task({ title: 'やめた', do: '2026-12-15', status: 'dropped', closed: '2026-12-15T09:00:00+09:00' }),
      ],
    })
    expect(v.tasks[0].rows.map((r) => [r.title, r.done])).toEqual([['未', false], ['済', true]])
  })
  it('完了したタスクは完了した時点で見出しを決める(締切前に終えたら overdue にしない)', () => {
    const t = task({ title: 'x', due: '2026-12-15', due_time: '10:00', status: 'done', closed: '2026-12-15T09:00:00+09:00' })
    expect(names(view({ tasks: [t] }))).toEqual({ deadline: ['x'] })
  })
})

describe('行の中身', () => {
  it('2行目はテーマかエリアと種類。親が出ていない子は頭に親の名前', () => {
    const p = task({ title: '親' })
    const v = view({
      tasks: [
        p,
        task({ title: 'a', priority: 'essential', area: 'university', theme: '複素解析(演習)', kind: 'assignment' }),
        task({ title: 'b', priority: 'essential', area: 'life' }),
        task({ title: 'c', do: '2026-12-15', parent: p.id, area: 'life' }),
      ],
    })
    expect(v.tasks.flatMap((s) => s.rows).map((r) => [r.title, r.sub, !!r.child])).toEqual([
      ['a', '複素解析(演習) · assignment', false],
      ['b', 'life', false],
      ['c', '親 · life', false],
    ])
  })
  it('右の日付: 期限切れは日付と +日数(橙)、今日の締切は today と時刻(橙)、過ぎたやる日は do と日付', () => {
    const v = view({
      tasks: [
        task({ title: 'o', due: '2026-12-12' }),
        task({ title: 'd', due: '2026-12-15', due_time: '23:59' }),
        task({ title: 'd2', due: '2026-12-15' }),
        task({ title: 'c', do: '2026-12-14' }),
      ],
    })
    const dates = Object.fromEntries(v.tasks.flatMap((s) => s.rows).map((r) => [r.title, r.date]))
    expect(dates).toEqual({
      o: { main: '12/12', extra: '+3d', color: 'warn' },
      d: { main: 'today 23:59', color: 'warn' },
      d2: { main: 'today', color: 'warn' },
      c: { main: '12/14', doAt: 'main' },
    })
  })
  it('月の日付は 0 を付けない', () => {
    expect(md('2027-01-05')).toBe('1/5')
  })
})

describe('繰り返し', () => {
  it('everyday は全部、weekly は今日の曜日だけ、other は全部。今日の完了は下へ', () => {
    const e1 = repeat({ title: 'e1' })
    const e2 = repeat({ title: 'e2' })
    const v = view({
      repeats: [
        e1,
        e2,
        repeat({ title: 'w-tue', section: 'weekly', days: ['tue', 'fri'], area: 'life' }),
        repeat({ title: 'w-mon', section: 'weekly', days: ['mon'] }),
        repeat({ title: 'o', section: 'other' }),
      ],
      repeatDones: [{ repeat: e1.id, title: 'e1', date: '2026-12-15', body: '' }, { repeat: e2.id, title: 'e2', date: '2026-12-14', body: '' }],
    })
    expect(v.everyday.map((r) => [r.title, r.done])).toEqual([['e2', false], ['e1', true]])
    expect(v.weekly.map((r) => [r.title, r.sub])).toEqual([['w-tue', 'life']])
    expect(v.other.map((r) => r.title)).toEqual(['o'])
  })
  it('2行目はテーマ(無ければエリア)。everyday も同じ。どちらも無ければ1行', () => {
    const v = view({
      repeats: [
        repeat({ title: 'e0' }),
        repeat({ title: 'e1', area: 'life' }),
        repeat({ title: 'e2', area: 'life', theme: '朝' }),
        repeat({ title: 'o', section: 'other', area: 'university' }),
      ],
    })
    expect(v.everyday.map((r) => r.sub)).toEqual([undefined, 'life', '朝'])
    expect(v.other.map((r) => r.sub)).toEqual(['university'])
  })
  it('並びは repeat-order.yaml の順(完了は下)。hobbies は区分の中だけ', () => {
    const a = repeat({ title: 'a' })
    const b = repeat({ title: 'b' })
    const c = repeat({ title: 'c' })
    const m1 = repeat({ title: 'm1', section: 'hobbies', target_min: 60 })
    const m2 = repeat({ title: 'm2', section: 'hobbies', target_min: 60 })
    const s1 = repeat({ title: 's1', section: 'hobbies', tier: 'sub', target_min: 60 })
    const v = buildToday({
      now: NOW,
      tasks: [],
      repeats: [a, b, c, m1, m2, s1],
      repeatDones: [{ repeat: c.id, title: 'c', date: '2026-12-15', body: '' }],
      focus: NO_FOCUS,
      repeatOrder: { everyday: [c.id, b.id], weekly: [], hobbies: [s1.id, m2.id, m1.id], other: [] },
    })
    expect(v.everyday.map((r) => r.title)).toEqual(['b', 'a', 'c'])
    expect(v.hobbies.map((h) => h.title)).toEqual(['m2', 'm1', 's1'])
  })
  it('月曜0時台は日曜の分として見る', () => {
    const v = view({ now: at('2026-12-21T01:00:00+09:00'), repeats: [repeat({ title: 'sun', section: 'weekly', days: ['sun'] })] })
    expect(v.weekly.map((r) => r.title)).toEqual(['sun'])
  })
  it('hobbies は休止を除き、今週(月曜4時から)の合計を出す', () => {
    const h = repeat({ title: 'ギター', section: 'hobbies', target_min: 120, tier: 'sub', goal: '1曲' })
    const v = view({
      repeats: [h, repeat({ title: '休止', section: 'hobbies', target_min: 60, tier: 'main', pauses: [{ from: '2026-12-01' }] }), repeat({ title: 'main', section: 'hobbies', target_min: 60, tier: 'main' })],
      repeatDones: [
        { repeat: h.id, title: 'ギター', date: '2026-12-13', log: [{ at: '2026-12-14T01:00:00+09:00', min: 60 }], body: '' },
        { repeat: h.id, title: 'ギター', date: '2026-12-14', log: [{ at: '2026-12-14T10:00:00+09:00', min: 20 }, { at: '2026-12-14T20:00:00+09:00', min: 10 }], body: '' },
      ],
    })
    expect(v.hobbies.map((x) => [x.title, x.weekMin, x.targetMin])).toEqual([['main', 0, 60], ['ギター', 30, 120]])
    expect(hours(30)).toBe('0.5')
  })
})

describe('帯が日曜始まりでも、趣味の合計は月曜4時に0へ戻る', () => {
  const h = repeat({ title: 'h', section: 'hobbies', target_min: 60 })
  // 土曜 12/19 と日曜 12/20 に30分ずつ
  const repeatDones = ['2026-12-19', '2026-12-20'].map((date) => ({ repeat: h.id, title: 'h', date, log: [{ at: `${date}T20:00:00+09:00`, min: 30 }], body: '' }))
  const total = (s: string) => view({ now: at(s), repeats: [h], repeatDones }).hobbies[0].weekMin
  it('日曜の4時には戻らず、土曜の分も残る', () => {
    expect(total('2026-12-20T03:59:00+09:00')).toBe(60)
    expect(total('2026-12-20T04:00:00+09:00')).toBe(60)
  })
  it('月曜の4時に戻る', () => {
    expect(total('2026-12-21T03:59:00+09:00')).toBe(60)
    expect(total('2026-12-21T04:00:00+09:00')).toBe(0)
  })
})

describe('空のとき', () => {
  it('全部空なら empty', () => {
    expect(view({}).empty).toBe(true)
    expect(view({ repeats: [repeat({})] }).empty).toBe(false)
    const other = buildDay({ now: NOW, tasks: [], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-14')
    expect(other.empty).toBe(true)
  })
})

describe('曜日で選んだ日', () => {
  const day = (date: string, p: { tasks?: Task[]; repeats?: Repeat[]; repeatDones?: RepeatDone[] }) =>
    buildDay({ now: NOW, tasks: p.tasks ?? [], repeats: p.repeats ?? [], repeatDones: p.repeatDones ?? [], focus: { top: ['f'], topics: [] } }, date)
  it('見出しは deadline と do だけ。両方なら deadline。focus は出さない', () => {
    const v = day('2026-12-14', {
      tasks: [
        task({ title: 'dead', due: '2026-12-14', do: '2026-12-14' }),
        task({ title: 'do', do: '2026-12-14' }),
        task({ title: 'ess', priority: 'essential' }),
        task({ title: 'carry', do: '2026-12-13' }),
      ],
    })
    expect(names(v)).toEqual({ deadline: ['dead'], do: ['do'] })
    expect(v.focus).toBeNull()
    expect(v.isToday).toBe(false)
  })
  it('過ぎた日は完了したものも線を引いて出す(やめたものは出さない)', () => {
    const v = day('2026-12-14', {
      tasks: [
        task({ title: '済', do: '2026-12-14', status: 'done', closed: '2026-12-14T20:00:00+09:00' }),
        task({ title: '未', do: '2026-12-14' }),
        task({ title: 'やめた', do: '2026-12-14', status: 'dropped', closed: '2026-12-14T20:00:00+09:00' }),
      ],
    })
    expect(v.tasks[0].rows.map((r) => [r.title, r.done])).toEqual([['未', false], ['済', true]])
  })
  it('過ぎた日の繰り返しはその日の完了で、hobbies はその日に足した時間', () => {
    const e = repeat({ title: 'e' })
    const h = repeat({ title: 'h', section: 'hobbies', target_min: 60 })
    const v = day('2026-12-14', {
      repeats: [e, h, repeat({ title: 'mon', section: 'weekly', days: ['mon'] })],
      repeatDones: [
        { repeat: e.id, title: 'e', date: '2026-12-14', body: '' },
        { repeat: h.id, title: 'h', date: '2026-12-14', log: [{ at: '2026-12-14T20:00:00+09:00', min: 30 }], body: '' },
        { repeat: h.id, title: 'h', date: '2026-12-15', log: [{ at: '2026-12-15T10:00:00+09:00', min: 60 }], body: '' },
      ],
    })
    expect(v.everyday.map((r) => [r.title, r.done, r.checkable])).toEqual([['e', true, true]])
    expect(v.weekly.map((r) => r.title)).toEqual(['mon'])
    expect(v.hobbyMode).toBe('day')
    expect(v.hobbies.map((x) => x.dayMin)).toEqual([30])
  })
  it('先の日の繰り返しは見るだけ(完了にできない)。タスクは完了にできる', () => {
    const v = day('2026-12-18', { tasks: [task({ title: 'x', do: '2026-12-18' })], repeats: [repeat({ title: 'e' })] })
    expect(v.everyday[0].checkable).toBe(false)
    expect(v.tasks[0].rows[0].checkable).toBe(true)
    expect(v.hobbyMode).toBe('week')
  })
  it('期限切れの +Nd は本当の今日から数える', () => {
    const v = day('2026-12-14', { tasks: [task({ title: 'x', do: '2026-12-14', due: '2026-12-13' })] })
    expect(v.tasks[0].rows[0].date).toEqual({ main: '12/13', extra: '+2d', color: 'warn' })
  })
})

describe('たたんだ focus', () => {
  it('小見出しを · でつなぎ、件数を足す', () => {
    expect(
      focusSummary({
        top: [],
        topics: [
          { title: '冬休み', body: 'a' },
          { title: '毎日', body: 'b\n\nc' },
        ],
      }),
    ).toBe('冬休み · 毎日 · 3件')
    expect(focusSummary({ top: ['a'], topics: [] })).toBe('1件')
  })
})

describe('やめた行を少しだけ残す', () => {
  it('ファイルが dropped になって一覧から消えても、同じ見出しの同じ位置に完了の形で残す', () => {
    const a = task({ title: 'a', do: '2026-12-15' })
    const b = task({ title: 'b', do: '2026-12-15' })
    const c = task({ title: 'c', do: '2026-12-15' })
    const before = view({ tasks: [a, b, c] })
    const row = before.tasks[0].rows[1]
    expect(row.title).toBe('b')
    const after = view({ tasks: [a, { ...b, status: 'dropped', closed: '2026-12-15T12:00:00+09:00' }, c] })
    expect(names(after)).toEqual({ 'do today': ['a', 'c'] })
    const v = withLinger(after, [{ section: 'do today', row, index: 1 }])
    expect(names(v)).toEqual({ 'do today': ['a', 'b', 'c'] })
    expect(v.tasks[0].rows[1].done).toBe(true)
  })

  it('見出しごと消えていたら、見出しの並びの位置に作り直す。空の日の1行は出さない', () => {
    const ess = task({ title: 'ess', priority: 'essential' })
    const only = task({ title: 'only', do: '2026-12-15' })
    const row = view({ tasks: [ess, only] }).tasks[1].rows[0]
    const after = view({ tasks: [{ ...ess, status: 'dropped' }, { ...only, status: 'dropped' }] })
    expect(after.empty).toBe(true)
    const v = withLinger(after, [{ section: 'do today', row, index: 0 }])
    expect(names(v)).toEqual({ 'do today': ['only'] })
    expect(v.empty).toBe(false)
  })

  it('まだ一覧にある行(元に戻したあとなど)は足さない。ほかの日の見出しにない名前も足さない', () => {
    const a = task({ title: 'a', do: '2026-12-15' })
    const v0 = view({ tasks: [a] })
    const row = v0.tasks[0].rows[0]
    expect(withLinger(v0, [{ section: 'do today', row, index: 0 }])).toBe(v0)
    const other = buildDay({ now: NOW, tasks: [], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(withLinger(other, [{ section: 'do today', row, index: 0 }])).toBe(other)
  })
})

describe('見せる日', () => {
  it('選んだ曜日を覚えて見せる。選んでいなければ今日、週が変わったら今日に戻る', () => {
    expect(selectedDay('2026-12-15', null)).toBe('2026-12-15')
    expect(selectedDay('2026-12-15', '2026-12-18')).toBe('2026-12-18')
    expect(selectedDay('2026-12-21', '2026-12-18')).toBe('2026-12-21')
  })
})

describe('子タスク', () => {
  it('日付(やる日・期限)のある子は、親の時期や日付にかかわらず自分の日付で出し、2行目に親の名前', () => {
    const p1 = task({ title: '親 soon', priority: 'soon' })
    const p2 = task({ title: '親 someday', priority: 'someday', status: 'todo' })
    const p3 = task({ title: '親 やめた', status: 'dropped', closed: '2026-12-14T10:00:00+09:00' })
    const v = view({
      tasks: [
        p1,
        p2,
        p3,
        task({ title: '子 do', parent: p1.id, do: '2026-12-15' }),
        task({ title: '子 due', parent: p2.id, priority: 'someday', due: '2026-12-15' }),
        task({ title: '子 overdue', parent: p1.id, due: '2026-12-13' }),
        task({ title: '子 carried', parent: p1.id, do: '2026-12-14' }),
        task({ title: '子 親がやめた', parent: p3.id, do: '2026-12-15' }),
        task({ title: '子 日付なし', parent: p1.id }),
      ],
    })
    expect(names(v)).toEqual({ overdue: ['子 overdue'], deadline: ['子 due'], 'do today': ['子 do', '子 親がやめた'], 'carried over': ['子 carried'] })
    expect(v.tasks.flatMap((s) => s.rows).find((r) => r.title === '子 do')?.sub).toBe('親 soon')
  })
  it('ほかの日を選んだときも、その日が日付の子を出す', () => {
    const p = task({ title: '親', priority: 'soon' })
    const v = buildDay({ now: NOW, tasks: [p, task({ title: '子', parent: p.id, do: '2026-12-17' }), task({ title: '子2', parent: p.id, due: '2026-12-17' })], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(Object.fromEntries(v.tasks.map((s) => [s.name, s.rows.map((r) => r.title)]))).toEqual({ deadline: ['子2'], do: ['子'] })
  })
})

describe('見出しの中の並び', () => {
  const later = (m: string) => `2026-12-${m}T00:00:00+09:00`
  it('essential・overdue・deadline は締切が近い順(時刻つきは時刻順)、締切なしは最後', () => {
    const v = view({
      tasks: [
        task({ title: 'なし', priority: 'essential' }),
        task({ title: '20', priority: 'essential', due: '2026-12-20' }),
        task({ title: '17', priority: 'essential', due: '2026-12-17' }),
        task({ title: '15', priority: 'essential', due: '2026-12-15' }),
        task({ title: '15 09:00', priority: 'essential', due: '2026-12-15', due_time: '09:00' }),
        task({ title: 'dead 18:00', due: '2026-12-15', due_time: '18:00' }),
        task({ title: 'dead 13:00', due: '2026-12-15', due_time: '13:00' }),
        task({ title: 'over 10', due: '2026-12-10' }),
        task({ title: 'over 05', due: '2026-12-05' }),
      ],
    })
    expect(names(v).essential).toEqual(['15 09:00', '15', '17', '20', 'なし'])
    expect(names(v).deadline).toEqual(['dead 13:00', 'dead 18:00'])
    expect(names(v).overdue).toEqual(['over 05', 'over 10'])
  })
  it('夜中の締切(0:00〜3:59)は、前の日の時刻つきの最後。時刻なしはその後', () => {
    const night = (due: string, next: string, priority: Task['priority'] = 'soon') => [
      task({ title: 'なし', due, priority }),
      task({ title: '3:00', due: next, due_time: '03:00', priority }),
      task({ title: '24:00', due: next, due_time: '00:00', priority }),
      task({ title: '23:59', due, due_time: '23:59', priority }),
      task({ title: '4:00', due, due_time: '04:00', priority }),
    ]
    const order = ['4:00', '23:59', '24:00', '3:00', 'なし']
    const early = at('2026-12-15T04:00:00+09:00')
    expect(names(view({ now: early, tasks: night('2026-12-15', '2026-12-16') })).deadline).toEqual(order)
    expect(names(view({ now: early, tasks: night('2026-12-15', '2026-12-16', 'essential') })).essential).toEqual(order)
    expect(names(view({ tasks: night('2026-12-10', '2026-12-11') })).overdue).toEqual(order)
    // ほかの日
    const other = buildDay({ now: NOW, tasks: night('2026-12-17', '2026-12-18'), repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(names(other).deadline).toEqual(order)
  })
  it('do today・carried over はやる日が古い順、同じなら作った順', () => {
    const v = view({
      tasks: [
        task({ title: '14 新', do: '2026-12-14', created: later('10') }),
        task({ title: '12', do: '2026-12-12' }),
        task({ title: '14 古', do: '2026-12-14', created: later('02') }),
        task({ title: '今日 新', do: '2026-12-15', created: later('09') }),
        task({ title: '今日 古', do: '2026-12-15', created: later('03'), due: '2026-12-30' }),
      ],
    })
    expect(names(v)['carried over']).toEqual(['12', '14 古', '14 新'])
    expect(names(v)['do today']).toEqual(['今日 古', '今日 新'])
  })
  it('完了したものは見出しの一番下', () => {
    const v = view({
      tasks: [
        task({ title: '済', priority: 'essential', due: '2026-12-15', status: 'done', closed: '2026-12-15T10:00:00+09:00' }),
        task({ title: '未', priority: 'essential', due: '2026-12-20' }),
      ],
    })
    expect(names(v).essential).toEqual(['未', '済'])
  })
  it('繰り返しは作った順、hobbies は main → sub → training の順でその中は作った順', () => {
    const v = view({
      repeats: [
        repeat({ title: 'e新', created: later('10') }),
        repeat({ title: 'e古', created: later('02') }),
        repeat({ title: 'tr', section: 'hobbies', tier: 'training', created: later('01') }),
        repeat({ title: 'sub', section: 'hobbies', tier: 'sub', created: later('01') }),
        repeat({ title: 'main新', section: 'hobbies', tier: 'main', created: later('09') }),
        repeat({ title: 'main古', section: 'hobbies', created: later('03') }),
      ],
    })
    expect(v.everyday.map((r) => r.title)).toEqual(['e古', 'e新'])
    expect(v.hobbies.map((r) => r.title)).toEqual(['main古', 'main新', 'sub', 'tr'])
  })
})

describe('親が出ているときの子', () => {
  it('残っている子を全部(日付が無い子も)親の下に字下げして出す。2行目は出さない', () => {
    const p = task({ title: '親', do: '2026-12-15' })
    const v = view({
      tasks: [
        p,
        task({ title: '日付なし', parent: p.id }),
        task({ title: '明日', do: '2026-12-16', parent: p.id }),
        task({ title: 'やめた', status: 'dropped', closed: '2026-12-15T10:00:00+09:00', parent: p.id }),
        task({ title: '前に完了', status: 'done', closed: '2026-12-14T10:00:00+09:00', parent: p.id }),
        task({ title: '今日完了', status: 'done', closed: '2026-12-15T10:00:00+09:00', parent: p.id }),
      ],
    })
    expect(v.tasks.map((s) => s.name)).toEqual(['do today'])
    expect(v.tasks[0].rows.map((r) => [r.title, !!r.child, r.sub, r.done])).toEqual([
      ['親', false, undefined, false],
      ['明日', true, undefined, false],
      ['日付なし', true, undefined, false],
      ['今日完了', true, undefined, true],
    ])
  })
  it('まとまりは親と子のうち一番上の見出しに置く(子が overdue なら親ごと overdue)', () => {
    const p = task({ title: '親', do: '2026-12-15' })
    const other = task({ title: 'ほか', due: '2026-12-10' })
    const v = view({ tasks: [p, task({ title: '子', due: '2026-12-12', parent: p.id }), other] })
    expect(names(v)).toEqual({ overdue: ['ほか', '親', '子'] })
  })
  it('親が出ていない日は今のまま: 子は自分の日付で出て、2行目に親の名前', () => {
    const p = task({ title: '親' })
    const v = view({ tasks: [p, task({ title: '子', do: '2026-12-15', parent: p.id }), task({ title: '子2', parent: p.id })] })
    expect(v.tasks.flatMap((s) => s.rows).map((r) => [r.title, r.sub, !!r.child])).toEqual([['子', '親', false]])
  })
  it('ほかの日でも、親が出ていれば残っている子を親の下に出す', () => {
    const p = task({ title: '親', do: '2026-12-17' })
    const v = buildDay({ now: NOW, tasks: [p, task({ title: '子', parent: p.id }), task({ title: '子d', due: '2026-12-17', parent: p.id })], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(v.tasks.map((s) => [s.name, s.rows.map((r) => r.title)])).toEqual([['deadline', ['親', '子d', '子']]])
  })
  it('完了した子は、まとまりの位置にも見出しにも数えない(完了した子が一番早い締切を持つとき)', () => {
    const p = task({ title: '親', priority: 'essential', due: '2026-12-18' })
    const v = view({
      tasks: [
        task({ title: 'A', priority: 'essential', due: '2026-12-17' }),
        task({ title: 'B', priority: 'essential', due: '2026-12-16' }),
        p,
        task({ title: '終えた子', priority: 'essential', due: '2026-12-10', status: 'done', closed: '2026-12-15T09:00:00+09:00', parent: p.id }),
        task({ title: '残る子', priority: 'essential', parent: p.id }),
      ],
    })
    expect(names(v)).toEqual({ essential: ['B', 'A', '親', '残る子', '終えた子'] })
  })
  it('完了した子が overdue でも、まとまりは残っているものの見出しに置く', () => {
    const p = task({ title: '親', do: '2026-12-15' })
    const v = view({
      tasks: [p, task({ title: '終えた子', due: '2026-12-10', status: 'done', closed: '2026-12-15T09:00:00+09:00', parent: p.id })],
    })
    expect(names(v)).toEqual({ 'do today': ['親', '終えた子'] })
  })
  it('親が完了で子が残っているときは、残っている子でまとまりの位置を決める', () => {
    const p = task({ title: '親', priority: 'essential', due: '2026-12-25', status: 'done', closed: '2026-12-15T09:00:00+09:00' })
    const v = view({
      tasks: [
        task({ title: 'A', priority: 'essential', due: '2026-12-17' }),
        p,
        task({ title: '残る子', priority: 'essential', due: '2026-12-16', parent: p.id }),
      ],
    })
    expect(names(v)).toEqual({ essential: ['親', '残る子', 'A'] })
  })
  it('親を終えたまとまりは見出しの一番下', () => {
    const p = task({ title: '親', do: '2026-12-15', status: 'done', closed: '2026-12-15T09:00:00+09:00' })
    const v = view({ tasks: [p, task({ title: '子', status: 'done', closed: '2026-12-15T09:00:00+09:00', parent: p.id }), task({ title: 'ほか', do: '2026-12-15' })] })
    expect(names(v)).toEqual({ 'do today': ['ほか', '親', '子'] })
  })
})

describe('夜中0時ちょうどの締切', () => {
  const dateOf = (t: Task, now = NOW) => view({ now, tasks: [t] }).tasks.flatMap((s) => s.rows)[0].date
  it('今日の締切なら today 24:00、ほかの日は前の日の日付で出す(ファイルはそのまま)', () => {
    const t = task({ due: '2026-12-16', due_time: '00:00' })
    expect(dateOf(t)).toEqual({ main: 'today 24:00', color: 'warn' })
    expect(t.due).toBe('2026-12-16')
    expect(t.due_time).toBe('00:00')
    const later = buildDay({ now: NOW, tasks: [task({ due: '2026-12-18', due_time: '00:00' })], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    // ほかの日を見ていても、today・tomorrow は本当の今日(12/15)から数える
    expect(later.tasks[0].rows[0].date).toEqual({ main: 'thursday 24:00', color: 'accent' })
    expect(dateOf(task({ due: '2026-12-13', due_time: '00:00' }))).toEqual({ main: '12/12', extra: '+3d', color: 'warn' })
  })
  it('00:01 と日付だけは時計どおり', () => {
    expect(dateOf(task({ due: '2026-12-16', due_time: '00:01' }))).toEqual({ main: 'today 00:01', color: 'warn' })
    expect(dateOf(task({ due: '2026-12-16', priority: 'essential' }))).toEqual({ main: 'tomorrow', color: 'accent' })
  })
})

describe('休止(4種類とも)', () => {
  const rest = [{ from: '2026-12-15', to: '2026-12-20' }]
  const e = repeat({ title: 'e', pauses: rest })
  const w = repeat({ title: 'w', section: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], pauses: rest })
  const h = repeat({ title: 'h', section: 'hobbies', target_min: 60, pauses: rest })
  const o = repeat({ title: 'o', section: 'other', pauses: rest })
  const repeats = [e, w, h, o]
  const NOW = at('2026-12-16T12:00:00+09:00')
  const shown = (date: string, repeatDones: RepeatDone[] = []) => {
    const v = buildDay({ now: NOW, tasks: [], repeats, repeatDones, focus: NO_FOCUS }, date)
    return [...v.everyday, ...v.weekly, ...v.hobbies, ...v.other].map((r) => r.title)
  }
  const done = (r: Repeat, date: string, min?: number): RepeatDone => ({ repeat: r.id, title: r.title, date, log: min === undefined ? undefined : [{ at: `${date}T10:00:00+09:00`, min }], body: '' })

  it('休んでいる日は出ない。休む前の日と、再開の日からは出る', () => {
    expect(shown('2026-12-16')).toEqual([])
    expect(shown('2026-12-15')).toEqual([])
    expect(shown('2026-12-14')).toEqual(['e', 'w', 'h', 'o'])
    expect(shown('2026-12-19')).toEqual([])
    expect(shown('2026-12-20')).toEqual(['e', 'w', 'h', 'o'])
  })
  it('休んだ日でも、その日のチェック(hobbies はその日の時間)があれば出す', () => {
    expect(shown('2026-12-15', [done(e, '2026-12-15'), done(o, '2026-12-14'), done(h, '2026-12-15', 30)])).toEqual(['e', 'h'])
    expect(shown('2026-12-15', [done(h, '2026-12-14', 30)])).toEqual([])
    expect(restsOn(e, '2026-12-15', [])).toBe(true)
    expect(restsOn(e, '2026-12-15', [done(e, '2026-12-15')])).toBe(false)
    expect(restsOn(e, '2026-12-14', [])).toBe(false)
  })
  it('件数は今日休んでいるもの全部(曜日でない weekly も、再開の日があるものも)。ほかの日は 0', () => {
    const mon = repeat({ title: 'mon', section: 'weekly', days: ['mon'], pauses: [{ from: '2026-12-01' }] })
    const input = { now: NOW, tasks: [], repeats: [...repeats, mon, repeat({ title: 'x' })], repeatDones: [], focus: NO_FOCUS }
    expect(buildDay(input, '2026-12-16').pausedCount).toBe(5)
    expect(buildDay(input, '2026-12-15').pausedCount).toBe(0)
    expect(buildDay({ ...input, repeats: [repeat({ title: 'x' })] }, '2026-12-16').pausedCount).toBe(0)
    // 「今日のタスクはありません」の日も数える
    expect(buildDay({ ...input, repeats }, '2026-12-16')).toMatchObject({ empty: true, pausedCount: 4 })
  })
})
