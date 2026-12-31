// 締切の字の色: 過ぎた・今日は橙(warn)、先は青(accent)、締切なし・終わったものは色なし。どの画面でも同じ
import { NO_FOCUS } from '../model/focus'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { allRowDate } from '../all/build'
import { dueColor, logicalDate } from '../model/dates'
import type { Task } from '../model/types'
import { buildDay, type TaskRow } from '../today/sections'
import { Row } from './Rows'

const TODAY = '2026-12-15'
const at = (time: string) => new Date(`2026-12-15T${time}:00+09:00`)
const NOW = at('12:00')
let n = 0
const task = (p: Partial<Task>): Task => {
  n++
  return { id: `t${n}`, title: `t${n}`, status: 'todo', priority: 'soon', created: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p }
}
const rowOf = (t: Task, date = TODAY, now = NOW): TaskRow =>
  buildDay({ now, tasks: [t], repeats: [], repeatDones: [], focus: NO_FOCUS }, date).tasks[0].rows[0]
const html = (row: TaskRow) => renderToStaticMarkup(<Row row={row} onToggle={() => {}} />)
/** 色の付いた段の字(語や日付の HTML を外したもの) */
const colored = (row: TaskRow) => [...html(row).matchAll(/due-(warn|accent)">(.*?)<\/p>/g)].map((m) => `${m[1]} ${m[2].replace(/<[^>]+>/g, '')}`)

describe('dueColor', () => {
  it('昨日・今日の締切は橙、明日は青、締切なしは色なし', () => {
    expect(['2026-12-14', TODAY, '2026-12-16', undefined].map((due) => dueColor(task({ due, do: TODAY }), TODAY))).toEqual(['warn', 'warn', 'accent', undefined])
  })
  it('今日の時刻つきは、時刻の前も過ぎたあとも橙', () => {
    const t = task({ due: TODAY, due_time: '12:00' })
    for (const time of ['11:59', '12:01']) {
      expect(dueColor(t, logicalDate(at(time)))).toBe('warn')
      expect(rowOf(t, TODAY, at(time)).date?.color).toBe('warn')
      expect(allRowDate(t, at(time))?.color).toBe('warn')
    }
  })
  it('朝4時の決まりで数える: 明日の 0:00・3:59 は今日の締切なので橙、4:00 は青', () => {
    const color = (due_time: string) => dueColor(task({ due: '2026-12-16', due_time }), TODAY)
    expect(['00:00', '03:59', '04:00'].map(color)).toEqual(['warn', 'warn', 'accent'])
  })
  it('完了・やめたものは色なし', () => {
    const closed = `${TODAY}T10:00:00+09:00`
    expect(dueColor(task({ due: TODAY, status: 'done', closed }), TODAY)).toBeUndefined()
    expect(dueColor(task({ due: '2026-12-20', status: 'dropped', closed }), TODAY)).toBeUndefined()
  })
})

describe('曜日でほかの日を開いたときも、本当の今日で数える', () => {
  it('先の日のその日の締切は青', () => {
    expect(rowOf(task({ due: '2026-12-17' }), '2026-12-17').date).toEqual({ main: 'thursday', color: 'accent' })
  })
  it('過ぎた日の未完了の締切は橙', () => {
    expect(rowOf(task({ due: '2026-12-14' }), '2026-12-14').date).toEqual({ main: '12/14', color: 'warn' })
  })
})

describe('色が付くのは締切の字だけ', () => {
  it('2段なら上の締切だけ。do・progress の段は灰色のまま', () => {
    expect(colored(rowOf(task({ priority: 'essential', due: '2026-12-20', do: '2026-12-18' })))).toEqual(['accent sunday'])
    expect(colored(rowOf(task({ priority: 'essential', due: '2026-12-13', do: '2026-12-18' })))).toEqual(['warn 12/13 +2d'])
    expect(colored(rowOf(task({ due: '2026-12-20', progress: [TODAY] })))).toEqual(['accent sunday'])
  })
  it('過ぎた締切の1段は、下の +2d も橙', () => {
    expect(colored(rowOf(task({ due: '2026-12-13' })))).toEqual(['warn 12/13', 'warn +2d'])
  })
  it('締切なしで do だけの行は色なし', () => {
    expect(colored(rowOf(task({ do: '2026-12-13' })))).toEqual([])
    const all = { ...rowOf(task({ do: '2026-12-13' })), date: allRowDate(task({ do: '2026-12-13' }), NOW) }
    expect(colored(all)).toEqual([])
  })
  it('完了した行は色なし。今日の分を進めた行は青のまま', () => {
    expect(colored(rowOf(task({ due: TODAY, status: 'done', closed: `${TODAY}T10:00:00+09:00` })))).toEqual([])
    const half = rowOf(task({ due: '2026-12-20', progress: [TODAY], progressed: [TODAY] }))
    expect(half.progress).toBe('done')
    expect(colored(half)).toEqual(['accent sunday'])
  })
})
