// 行の右の日付: やる日の前の do、today・tomorrow、今日画面の essential の2段、do today の中では do を出さない
import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { allRowDate } from '../all/build'
import type { Task } from '../model/types'
import { buildDay, buildToday, dayWord, dueText, type TaskRow } from './sections'

const NOW = new Date('2026-12-15T12:00:00+09:00') // tue
const TODAY = '2026-12-15'

let n = 0
function task(p: Partial<Task>): Task {
  n++
  const id = `20261201-0000-${String(n).padStart(4, '0')}`
  return { id, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const today = (tasks: Task[], now = NOW) => buildToday({ now, tasks, repeats: [], repeatDones: [], focus: NO_FOCUS })
const rowsIn = (v: ReturnType<typeof today>, name: string) => v.tasks.find((s) => s.name === name)?.rows ?? []
const dateOf = (rows: TaskRow[], title: string) => rows.find((r) => r.title === title)?.date

describe('today・tomorrow', () => {
  it('今日なら today、明日なら tomorrow、2〜6日先は曜日、ほかは日付', () => {
    expect(dayWord(TODAY, TODAY)).toBe('today')
    expect(dayWord('2026-12-16', TODAY)).toBe('tomorrow')
    expect(dayWord('2026-12-17', TODAY)).toBe('thursday')
    expect(dayWord('2026-12-22', TODAY)).toBe('12/22')
    expect(dayWord('2026-12-14', TODAY)).toBe('12/14')
  })
  it('締切は時刻をそのあとに(today 23:59・tomorrow 23:59)。曜日にも時刻を付け、7日以上先は日付だけ', () => {
    expect(dueText({ due: TODAY, due_time: '23:59' }, TODAY)).toBe('today 23:59')
    expect(dueText({ due: '2026-12-16', due_time: '23:59' }, TODAY)).toBe('tomorrow 23:59')
    expect(dueText({ due: '2026-12-17', due_time: '23:59' }, TODAY)).toBe('thursday 23:59')
    expect(dueText({ due: '2026-12-22', due_time: '23:59' }, TODAY)).toBe('12/22')
    expect(dueText({ due: '2026-12-16' }, TODAY)).toBe('tomorrow')
  })
  it('0時ちょうどは前の日の 24:00 のまま(12/16 00:00 が今日の夜なら today 24:00、12/17 00:00 は tomorrow 24:00)', () => {
    expect(dueText({ due: '2026-12-16', due_time: '00:00' }, TODAY)).toBe('today 24:00')
    expect(dueText({ due: '2026-12-17', due_time: '00:00' }, TODAY)).toBe('tomorrow 24:00')
    expect(dueText({ due: '2026-12-19', due_time: '00:00' }, TODAY)).toBe('friday 24:00')
    expect(dueText({ due: '2026-12-23', due_time: '00:00' }, TODAY)).toBe('12/22')
  })
  it('今日・明日は朝4時の決まりで数える(夜中の3時は前の日)', () => {
    const late = new Date('2026-12-16T03:00:00+09:00')
    expect(rowsIn(today([task({ title: 'a', due: '2026-12-16' })], late), 'deadline')).toEqual([])
    expect(dateOf(rowsIn(today([task({ title: 'a', due: '2026-12-16', priority: 'essential' })], late), 'essential'), 'a')).toEqual({ main: 'tomorrow', color: 'accent' })
  })
  it('ほかの日を見ているときも、今日・明日は本当の今日から数える', () => {
    const v = buildDay({ now: NOW, tasks: [task({ title: 'a', due: '2026-12-16', due_time: '18:00' }), task({ title: 'b', do: '2026-12-16' })], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-16')
    const rows = v.tasks.flatMap((s) => s.rows)
    expect(dateOf(rows, 'a')).toEqual({ main: 'tomorrow 18:00', color: 'accent' })
    // 見ている日のやる日は今どおり出さない
    expect(dateOf(rows, 'b')).toBeUndefined()
  })
})

describe('今日画面の essential', () => {
  it('締切とやる日の両方があれば2段(上が締切、下が do)。やる日が今日でも do today', () => {
    const v = today([task({ title: 'a', priority: 'essential', due: '2026-12-20', do: TODAY }), task({ title: 'b', priority: 'essential', due: '2026-12-16', due_time: '23:59', do: '2026-12-14' })])
    const rows = rowsIn(v, 'essential')
    expect(dateOf(rows, 'a')).toEqual({ main: 'sunday', extra: 'today', doAt: 'extra', color: 'accent' })
    expect(dateOf(rows, 'b')).toEqual({ main: 'tomorrow 23:59', extra: '12/14', doAt: 'extra', color: 'accent' })
  })
  it('片方しか無ければ1段(締切だけ・do だけ)', () => {
    const v = today([task({ title: 'a', priority: 'essential', due: '2026-12-20' }), task({ title: 'b', priority: 'essential', do: '2026-12-16' }), task({ title: 'c', priority: 'essential' })])
    const rows = rowsIn(v, 'essential')
    expect(dateOf(rows, 'a')).toEqual({ main: 'sunday', color: 'accent' })
    expect(dateOf(rows, 'b')).toEqual({ main: 'tomorrow', doAt: 'main' })
    expect(dateOf(rows, 'c')).toBeUndefined()
  })
  it('期限を過ぎた essential は2段でも締切の横に遅れた日数(+3d、橙)。1段なら今どおり下に +3d', () => {
    const v = today([task({ title: 'a', priority: 'essential', due: '2026-12-12', do: '2026-12-11' }), task({ title: 'b', priority: 'essential', due: '2026-12-12' })])
    expect(dateOf(rowsIn(v, 'essential'), 'a')).toEqual({ main: '12/12 +3d', extra: '12/11', doAt: 'extra', color: 'warn' })
    expect(dateOf(rowsIn(v, 'essential'), 'b')).toEqual({ main: '12/12', extra: '+3d', color: 'warn' })
  })
  it('今日の時刻を過ぎただけ(日数は0)なら +0d は出さない', () => {
    const v = today([task({ title: 'a', priority: 'essential', due: TODAY, due_time: '09:00', do: TODAY })])
    expect(dateOf(rowsIn(v, 'essential'), 'a')).toEqual({ main: 'today 09:00', extra: 'today', doAt: 'extra', color: 'warn' })
  })
})

describe('do today とほかの見出し', () => {
  it('do today の中では do の行を出さない(締切があれば締切だけ)', () => {
    const v = today([task({ title: 'a', do: TODAY, due: '2026-12-16', due_time: '23:59' }), task({ title: 'b', do: TODAY })])
    const rows = rowsIn(v, 'do today')
    expect(dateOf(rows, 'a')).toEqual({ main: 'tomorrow 23:59', color: 'accent' })
    expect(dateOf(rows, 'b')).toBeUndefined()
  })
  it('essential の写しも、do today の中では締切だけ', () => {
    const v = today([task({ title: 'a', priority: 'essential', do: TODAY, due: '2026-12-20' })])
    expect(dateOf(rowsIn(v, 'essential'), 'a')).toEqual({ main: 'sunday', extra: 'today', doAt: 'extra', color: 'accent' })
    expect(dateOf(rowsIn(v, 'do today'), 'a')).toEqual({ main: 'sunday', color: 'accent' })
  })
  it('carried over は do と日付、deadline は締切だけ', () => {
    const v = today([task({ title: 'c', do: '2026-12-14' }), task({ title: 'd', due: TODAY, do: '2026-12-14' })])
    expect(dateOf(rowsIn(v, 'carried over'), 'c')).toEqual({ main: '12/14', doAt: 'main' })
    expect(dateOf(rowsIn(v, 'deadline'), 'd')).toEqual({ main: 'today', color: 'warn' })
  })
  it('すべて画面: 下の段はいつも do 付きのやる日、today・tomorrow も同じ', () => {
    expect(allRowDate(task({ due: '2026-12-16', due_time: '23:59', do: TODAY }), NOW)).toEqual({ main: 'tomorrow 23:59', extra: 'today', doAt: 'extra', color: 'accent' })
  })
})

describe('2〜6日先は曜日', () => {
  it('本当の今日(12/15 tue)から数えて 2〜6日先は省略しない小文字の曜日、7日先から日付、過ぎた日は日付', () => {
    const words = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'].map((d) => dayWord(d, TODAY))
    expect(words).toEqual(['thursday', 'friday', 'saturday', 'sunday', 'monday', '12/22'])
    expect(dayWord('2026-12-13', TODAY)).toBe('12/13')
  })
  it('0時ちょうどは前の日の曜日で 24:00(12/22 00:00 は monday 24:00、12/23 00:00 は 12/22)', () => {
    expect(dueText({ due: '2026-12-22', due_time: '00:00' }, TODAY)).toBe('monday 24:00')
    expect(dueText({ due: '2026-12-23', due_time: '00:00' }, TODAY)).toBe('12/22')
    // 1:00〜3:59 は前の日に入るので、12/18 00:01 は thursday 00:01
    expect(dueText({ due: '2026-12-18', due_time: '00:01' }, TODAY)).toBe('thursday 00:01')
  })
  it('朝4時の決まりで数える(夜中の3時は前の日から)', () => {
    const late = new Date('2026-12-16T03:00:00+09:00') // まだ 12/15
    const v = today([task({ title: 'a', priority: 'essential', do: '2026-12-21' }), task({ title: 'b', priority: 'essential', do: '2026-12-22' })], late)
    expect(dateOf(rowsIn(v, 'essential'), 'a')).toEqual({ main: 'monday', doAt: 'main' })
    expect(dateOf(rowsIn(v, 'essential'), 'b')).toEqual({ main: '12/22', doAt: 'main' })
  })
  it('ほかの日を見ていても本当の今日から数える', () => {
    const v = buildDay({ now: NOW, tasks: [task({ title: 'a', do: '2026-12-19', due: '2026-12-20', due_time: '23:59' })], repeats: [], repeatDones: [], focus: NO_FOCUS }, '2026-12-19')
    expect(dateOf(v.tasks.flatMap((s) => s.rows), 'a')).toEqual({ main: 'sunday 23:59', color: 'accent' })
  })
  it('essential の2段とすべて画面も同じ(上 wednesday 23:59、下 do friday)', () => {
    const v = today([task({ title: 'a', priority: 'essential', due: '2026-12-16', due_time: '23:59', do: '2026-12-18' }), task({ title: 'b', priority: 'essential', due: '2026-12-17', due_time: '23:59', do: '2026-12-19' })])
    expect(dateOf(rowsIn(v, 'essential'), 'a')).toEqual({ main: 'tomorrow 23:59', extra: 'friday', doAt: 'extra', color: 'accent' })
    expect(dateOf(rowsIn(v, 'essential'), 'b')).toEqual({ main: 'thursday 23:59', extra: 'saturday', doAt: 'extra', color: 'accent' })
    expect(allRowDate(task({ due: '2026-12-17', due_time: '23:59', do: '2026-12-19' }), NOW)).toEqual({ main: 'thursday 23:59', extra: 'saturday', doAt: 'extra', color: 'accent' })
    expect(allRowDate(task({ do: '2026-12-21' }), NOW)).toEqual({ main: '\u00a0', extra: 'monday', doAt: 'extra' })
  })
})
