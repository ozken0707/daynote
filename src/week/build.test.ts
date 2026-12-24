// week の画面: どの日のどの見出しに出すか、no day、並び、行の右の2段、日を決めた直後
import { describe, expect, it } from 'vitest'
import { taskIdOfKey } from '../list/rowKey'
import type { Task } from '../model/types'
import type { RowDate } from '../today/sections'
import { buildWeek, movedWeekRows, withPicked, type WeekView } from './build'

const NOW = new Date('2026-12-24T12:00:00+09:00') // thu
const TODAY = '2026-12-24'
let n = 0
const task = (title: string, p: Partial<Task> = {}): Task => {
  n++
  return { id: `t${n}`, title, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const week = (tasks: Task[], now = NOW, taskOrder?: string[]) => buildWeek({ now, tasks, taskOrder })
/** 中身のある所だけ: { 'no day': [...], '12-25 do': [...] } */
const shape = (v: WeekView): Record<string, string[]> => ({
  ...(v.noDay.length ? { 'no day': v.noDay.map((r) => r.title) } : {}),
  ...Object.fromEntries(v.days.flatMap((d) => d.groups.map((g) => [`${d.date.slice(5)} ${g.name}`, g.rows.map((r) => r.title)]))),
})
/** 行の右を見たままの字に(上 / 下、締切の色は頭に付ける) */
const text = (d?: RowDate) => {
  if (!d) return undefined
  const line = (at: 'main' | 'extra') => {
    const word = d.doAt === at ? 'do ' : d.progressAt === at ? 'progress ' : d.color ? `${d.color}:` : ''
    return `${word}${d[at]}`.trim()
  }
  return d.extra === undefined ? line('main') : `${line('main')} / ${line('extra')}`
}
const dates = (v: WeekView): Record<string, (string | undefined)[]> => ({
  ...(v.noDay.length ? { 'no day': v.noDay.map((r) => text(r.date)) } : {}),
  ...Object.fromEntries(v.days.flatMap((d) => d.groups.map((g) => [`${d.date.slice(5)} ${g.name}`, g.rows.map((r) => text(r.date))]))),
})

describe('7日の範囲', () => {
  it('今日と6日先は出る。7日先と昨日は日には出ない', () => {
    const v = week(['2026-12-23', TODAY, '2026-12-30', '2026-12-31'].map((d) => task(d.slice(8), { do: d, due: d })))
    expect(shape(v)).toEqual({ 'no day': ['23'], '12-24 deadline': ['24'], '12-30 deadline': ['30'] })
  })
  it('月と年をまたぐ。何も無い日も日付は残る', () => {
    const v = week([task('a', { do: '2027-01-01' })], new Date('2026-12-29T12:00:00+09:00'))
    expect(v.days.map((d) => d.date)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'])
    expect(v.days.map((d) => d.groups.length)).toEqual([0, 0, 0, 1, 0, 0, 0])
  })
  it('朝4時で1日ずれる(3:59 はまだ前の日)', () => {
    const range = (time: string) => {
      const { today, days } = week([], new Date(`2026-12-25T${time}:00+09:00`))
      return [today, days[0].date, days[6].date]
    }
    expect(range('03:59')).toEqual([TODAY, TODAY, '2026-12-30'])
    expect(range('04:00')).toEqual(['2026-12-25', '2026-12-25', '2026-12-31'])
  })
  it('夜中の締切は前の日に出る(12/30 0:00 は 12/29 に 24:00、3:00 はそのまま)。どれも時刻つきなので時計の早い順', () => {
    const v = week([
      task('none', { due: '2026-12-29' }),
      task('three', { due: '2026-12-30', due_time: '03:00' }),
      task('zero', { due: '2026-12-30', due_time: '00:00' }),
      task('night', { due: '2026-12-29', due_time: '23:59' }),
    ])
    expect(shape(v)['12-29 deadline']).toEqual(['night', 'zero', 'three', 'none'])
    expect(dates(v)['12-29 deadline']).toEqual(['accent:23:59', 'accent:24:00', 'accent:03:00', undefined])
  })
})

describe('no day', () => {
  it('過ぎた締切: 先のやる日も進める日も無ければ入り、やる日を決めたら外れてその日の行に橙で出る', () => {
    expect(dates(week([task('a', { due: '2026-12-22' })]))).toEqual({ 'no day': ['warn:12/22 +2d'] })
    expect(dates(week([task('a', { due: '2026-12-22', do: '2026-12-26' })]))).toEqual({ '12-26 do': ['warn:12/22 +2d'] })
    expect(shape(week([task('a', { due: '2026-12-22', progress: ['2026-12-26'] })]))).toEqual({ '12-26 progress': ['a'] })
    // 7日より先でも、決めてあれば no day には入らない
    expect(shape(week([task('a', { due: '2026-12-22', do: '2027-01-20' })]))).toEqual({})
  })
  it('過ぎたやる日: 次の進める日が無ければ入る。あれば進める日の行に過ぎたやる日が出る', () => {
    expect(dates(week([task('a', { do: '2026-12-20' })]))).toEqual({ 'no day': ['do 12/20'] })
    expect(dates(week([task('a', { do: '2026-12-20', due: '2026-12-22' })]))).toEqual({ 'no day': ['warn:12/22 +2d / do 12/20'] })
    expect(dates(week([task('a', { do: '2026-12-20', progress: ['2026-12-26'] })]))).toEqual({ '12-26 progress': ['do 12/20'] })
  })
  it('締切だけが先にあるものは、no day と締切の日の両方', () => {
    expect(dates(week([task('a', { due: '2026-12-26', due_time: '18:00' })]))).toEqual({ 'no day': ['accent:saturday 18:00'], '12-26 deadline': ['accent:18:00'] })
  })
  it('今日の分を進めたら progress の行は消え、先の日が無ければ no day に入る', () => {
    expect(shape(week([task('a', { progress: [TODAY] })]))).toEqual({ '12-24 progress': ['a'] })
    expect(dates(week([task('a', { progress: [TODAY], progressed: [TODAY] })]))).toEqual({ 'no day': [undefined] })
    expect(shape(week([task('a', { progress: [TODAY, '2026-12-26'], progressed: [TODAY] })]))).toEqual({ '12-26 progress': ['a'] })
    // 今日が締切でもあれば、進めたあとは progress の語も添えない
    expect(dates(week([task('a', { due: TODAY, progress: [TODAY], progressed: [TODAY] })]))['12-24 deadline']).toEqual([undefined])
  })
  it('someday は日付が7日の中にあれば出る。無ければ no day にも出ない', () => {
    const v = week([task('dated', { priority: 'someday', due: '2026-12-26' }), task('none', { priority: 'someday' }), task('late', { priority: 'someday', do: '2026-12-20' })])
    expect(shape(v)).toEqual({ '12-26 deadline': ['dated'] })
  })
  it('並び: 過ぎた締切(古い順)→ 過ぎたやる日(古い順)→ 先の締切(近い順)→ 日付なし(task-order.yaml の順)', () => {
    const none = [task('n1'), task('n2'), task('n3')]
    const tasks = [
      ...none,
      task('due 12/27', { due: '2026-12-27' }),
      task('due today', { due: TODAY }),
      task('do 12/22', { do: '2026-12-22', due: '2026-12-25' }),
      task('do 12/20', { do: '2026-12-20' }),
      task('over 9:00', { due: TODAY, due_time: '09:00' }),
      task('over 12/21', { due: '2026-12-21', do: '2026-12-10' }),
    ]
    const v = week(tasks, NOW, [none[2].id, none[0].id])
    expect(v.noDay.map((r) => r.title)).toEqual(['over 12/21', 'over 9:00', 'do 12/20', 'do 12/22', 'due today', 'due 12/27', 'n3', 'n1', 'n2'])
    // 今日の時刻を過ぎただけなら +0d は付けない
    expect(text(v.noDay[1].date)).toBe('warn:today 09:00')
  })
  it('0件', () => {
    expect(week([task('a', { do: TODAY })]).noDay).toEqual([])
  })
})

describe('同じ日に重なったら、deadline に1回だけ出て語が添う', () => {
  const day = '2026-12-26'
  it('時刻なし: 語だけを1段で', () => {
    expect(dates(week([task('a', { due: day, do: day })]))).toEqual({ '12-26 deadline': ['do'] })
    expect(dates(week([task('a', { due: day, progress: [day] })]))).toEqual({ '12-26 deadline': ['progress'] })
  })
  it('時刻あり: 上が時刻、下が語', () => {
    expect(dates(week([task('a', { due: day, due_time: '10:00', do: day })]))).toEqual({ '12-26 deadline': ['accent:10:00 / do'] })
    expect(dates(week([task('a', { due: day, due_time: '10:00', progress: [day] })]))).toEqual({ '12-26 deadline': ['accent:10:00 / progress'] })
  })
  it('やる日と進める日が同じ日なら do に1回(古いファイル)', () => {
    expect(shape(week([task('a', { do: day, progress: [day] })]))).toEqual({ '12-26 do': ['a'] })
  })
})

describe('1つのタスクが別の日に何回も出る', () => {
  it('それぞれの右の2段: progress は締切とあとのやる日、do は締切だけ、deadline は時刻だけ', () => {
    const v = week([task('a', { progress: [TODAY, '2026-12-25'], do: '2026-12-26', due: '2026-12-28', due_time: '23:59' })])
    expect(dates(v)).toEqual({
      '12-24 progress': ['accent:monday 23:59 / do saturday'],
      '12-25 progress': ['accent:monday 23:59 / do saturday'],
      '12-26 do': ['accent:monday 23:59'],
      '12-28 deadline': ['accent:23:59'],
    })
  })
  it('やる日が進める日より前にあるとき、その進める日の行にやる日は出さない。次の進める日も出さない', () => {
    const v = week([task('a', { progress: ['2026-12-27', '2026-12-28'], do: '2026-12-25' })])
    expect(dates(v)).toEqual({ '12-25 do': [undefined], '12-27 progress': [undefined], '12-28 progress': [undefined] })
  })
  it('行の名前は日ごとに違い、タスクの id が読める', () => {
    const t = task('a', { progress: [TODAY, '2026-12-25'], due: '2026-12-28' })
    const keys = week([t]).days.flatMap((d) => d.groups.flatMap((g) => g.rows.map((r) => r.key)))
    expect(new Set(keys).size).toBe(3)
    expect(keys.map(taskIdOfKey)).toEqual([t.id, t.id, t.id])
  })
})

describe('子・完了', () => {
  it('子は自分の日付の日に、2行目の頭に親の名前を付けて出す。親の下には並べない', () => {
    const p = task('p', { do: '2026-12-25', area: 'life' })
    const v = week([p, task('k', { parent: p.id, do: '2026-12-26', area: 'life' })])
    expect(shape(v)).toEqual({ '12-25 do': ['p'], '12-26 do': ['k'] })
    expect(v.days[2].groups[0].rows[0]).toMatchObject({ sub: 'p · life', subParts: { lead: 'p', mid: 'life' } })
  })
  it('日付の無い子は no day に入らない。締切だけの子は入る。親が終わっていれば日付の無い子も入る', () => {
    const p = task('p', { do: '2026-12-25' })
    expect(shape(week([p, task('k', { parent: p.id }), task('kd', { parent: p.id, due: '2027-01-20' })]))['no day']).toEqual(['kd'])
    const done = task('done', { status: 'done', closed: '2026-12-24T10:00:00+09:00' })
    expect(shape(week([done, task('k', { parent: done.id })]))).toEqual({ 'no day': ['k'] })
  })
  it('完了・やめたは出ない', () => {
    const closed = '2026-12-24T10:00:00+09:00'
    expect(shape(week([task('a', { do: TODAY, status: 'done', closed }), task('b', { due: TODAY, status: 'dropped', closed })]))).toEqual({})
  })
  it('essential は特別扱いしない(1回だけ)', () => {
    expect(shape(week([task('a', { priority: 'essential', do: TODAY })]))).toEqual({ '12-24 do': ['a'] })
  })
  it('四角は無く、日は選べる', () => {
    expect(week([task('a')]).noDay[0]).toMatchObject({ checkable: false, done: false, pickable: true })
  })
})

describe('日の中の並び', () => {
  it('deadline は時刻の早い順で時刻なしは後、同じものと do・progress は task-order.yaml の順', () => {
    const [a, b, c, d] = [task('a', { due: TODAY }), task('b', { due: TODAY }), task('c', { due: TODAY, due_time: '23:00' }), task('d', { due: TODAY, due_time: '20:00' })]
    const [e, f, g, h] = [task('e', { do: TODAY, due: '2026-12-25' }), task('f', { do: TODAY }), task('g', { progress: [TODAY] }), task('h', { progress: [TODAY] })]
    const v = week([a, b, c, d, e, f, g, h], NOW, [b, a, f, e, h, g].map((t) => t.id))
    expect(v.days[0].groups.map((x) => [x.name, x.rows.map((r) => r.title)])).toEqual([
      ['deadline', ['d', 'c', 'b', 'a']],
      ['do', ['f', 'e']],
      ['progress', ['h', 'g']],
    ])
  })
})

describe('日を決めた直後', () => {
  it('並びは決める前のまま日付だけ変わり、並び直しで外れる行・出る行が名前で分かる', () => {
    const t = task('a', { due: '2026-12-29', do: '2026-12-26' })
    const v = withPicked({ now: NOW, tasks: [t] }, new Map([[t.id, { do: undefined, progress: undefined }]]))
    expect(dates(v)).toEqual({ 'no day': ['accent:tuesday / do saturday'], '12-29 deadline': ['do saturday'] })
    expect(movedWeekRows(v, week([t]))).toEqual({
      gone: [{ section: 'no-day', key: `task:${t.id}@no-day` }],
      added: [{ section: '2026-12-26 do', key: `task:${t.id}@2026-12-26` }],
    })
  })
  it('progress を2日付けると2行、外すと元に戻る', () => {
    const t = task('a', { progress: ['2026-12-25', '2026-12-27'] })
    const none = { ...t, progress: undefined }
    expect(movedWeekRows(week([none]), week([t])).added.map((x) => x.section)).toEqual(['2026-12-25 progress', '2026-12-27 progress'])
    expect(movedWeekRows(week([t]), week([none])).added.map((x) => x.section)).toEqual(['no-day'])
  })
  it('do の行には新しいやる日を出す(先に進める日があっても)。残る progress の行は新しい2段になる', () => {
    const t = task('a', { progress: ['2026-12-25'], do: '2026-12-28' })
    const v = withPicked({ now: NOW, tasks: [t] }, new Map([[t.id, { do: '2026-12-27', progress: ['2026-12-25'] }]]))
    expect(dates(v)).toEqual({ '12-25 progress': ['do monday'], '12-27 do': ['do monday'] })
  })
  it('deadline の行には、並び直すまで決めた日を出す(時刻があれば下の段)。並び直したら時刻と、同じ日の語だけに戻る', () => {
    const none = { do: undefined, progress: undefined }
    const line = (p: Partial<Task>, before: Pick<Task, 'do' | 'progress'> = none) => {
      const t = task('a', { due: '2026-12-29', ...p })
      const input = { now: NOW, tasks: [t] }
      const held = new Map([[t.id, before]])
      // 並びを止めない(視差効果を減らす)ときも、deadline の行は同じに見える
      const [move, still] = [withPicked(input, held), withPicked(input, new Map(), held)].map((v) => dates(v)['12-29 deadline'][0])
      expect(still).toBe(move)
      return [move, dates(week([t]))['12-29 deadline'][0]]
    }
    expect(line({ do: '2026-12-25' })).toEqual(['do tomorrow', undefined])
    expect(line({ do: '2026-12-26', due_time: '23:59' })).toEqual(['accent:23:59 / do saturday', 'accent:23:59'])
    expect(line({ progress: ['2026-12-26'], due_time: '23:59' })).toEqual(['accent:23:59 / progress saturday', 'accent:23:59'])
    // 同じ日
    expect(line({ do: '2026-12-29' })).toEqual(['do tuesday', 'do'])
    // 足した日のうち早いほう。前からあるやる日や進める日ではない
    expect(line({ do: '2026-12-25', progress: ['2026-12-26', '2026-12-28', '2026-12-27'] }, { do: '2026-12-25', progress: ['2026-12-26'] })).toEqual(['progress sunday', undefined])
    // 外しただけなら出さない
    expect(line({ due_time: '10:00' }, { do: '2026-12-25', progress: undefined })).toEqual(['accent:10:00', 'accent:10:00'])
  })
  it('並びを止めないときは、すぐ並び直した一覧のまま deadline の行だけ変わる', () => {
    const t = task('a', { due: '2026-12-29', do: '2026-12-26' })
    const v = withPicked({ now: NOW, tasks: [t] }, new Map(), new Map([[t.id, { do: undefined, progress: undefined }]]))
    expect(dates(v)).toEqual({ '12-26 do': ['accent:tuesday'], '12-29 deadline': ['do saturday'] })
  })
  it('止めていなければ、いつもの一覧と同じ', () => {
    const tasks = [task('a', { do: TODAY })]
    expect(withPicked({ now: NOW, tasks }, new Map())).toEqual(week(tasks))
  })
})
