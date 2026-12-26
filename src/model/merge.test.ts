import { describe, expect, it } from 'vitest'
import { mergeLogs, mergeMemo, mergeRepeat, mergeRepeatDone, mergeTask } from './merge'
import type { Repeat, RepeatDone, Task } from './types'

const task: Task = {
  id: '20261217-1000-aaaa',
  title: 'レポート',
  status: 'todo',
  priority: 'soon',
  created: '2026-12-17T10:00:00+09:00',
  updated: '2026-12-17T10:00:00+09:00',
  body: '',
}

describe('タスク: updated が後のほうを残す', () => {
  it('後から直したほうが丸ごと残る(順番によらない)', () => {
    const pc = { ...task, title: 'PCで直した', updated: '2026-12-17T12:00:00+09:00' }
    const phone = { ...task, priority: 'essential' as const, updated: '2026-12-17T12:00:01+09:00' }
    expect(mergeTask(pc, phone)).toBe(phone)
    expect(mergeTask(phone, pc)).toBe(phone)
  })
  it('夜中や月をまたいでも時点で比べる', () => {
    const a = { ...task, title: 'a', updated: '2026-12-31T23:59:59+09:00' }
    const b = { ...task, title: 'b', updated: '2027-01-01T00:00:00+09:00' }
    expect(mergeTask(a, b)).toBe(b)
  })
  it('完了にしたのが後なら完了が残る', () => {
    const closed = { ...task, status: 'done' as const, closed: '2026-12-17T13:00:00+09:00', updated: '2026-12-17T13:00:00+09:00' }
    const edited = { ...task, title: '直した', updated: '2026-12-17T12:00:00+09:00' }
    expect(mergeTask(edited, closed)).toBe(closed)
  })
  it('同じ秒なら、どちらの端末でも同じほうを選ぶ', () => {
    const a = { ...task, title: 'あ' }
    const b = { ...task, title: 'い' }
    expect(mergeTask(a, b)).toBe(mergeTask(b, a))
  })
  it('違う id は合わせない', () => {
    expect(() => mergeTask(task, { ...task, id: 'x' })).toThrow()
  })
  it('繰り返しの定義も updated が後のほう', () => {
    const r: Repeat = { id: 'r', title: 'ギター', section: 'hobbies', target_min: 60, tier: 'main', created: task.created, updated: task.updated, body: '' }
    const later = { ...r, pauses: [{ from: '2026-12-17' }], updated: '2026-12-17T11:00:00+09:00' }
    expect(mergeRepeat(r, later)).toBe(later)
    // 休止の期間も後から直したほうだけが残り、足し合わせない
    const early = { ...r, pauses: [{ from: '2026-12-01', to: '2026-12-05' }] }
    expect(mergeRepeat(early, later).pauses).toEqual([{ from: '2026-12-17' }])
  })
})

describe('メモ: updated が後のほうを残す', () => {
  it('後から直したほうが残る', () => {
    const m = { id: 'm', created: '2026-12-17T10:00:00+09:00', updated: '2026-12-17T10:00:00+09:00', body: '題名' }
    const later = { ...m, body: '題名\n直した', updated: '2026-12-17T10:00:01+09:00' }
    expect(mergeMemo(m, later)).toBe(later)
    expect(mergeMemo(later, m)).toBe(later)
  })
})

describe('趣味の時間: log を両方残す', () => {
  const e1 = { at: '2026-12-17T08:00:00+09:00', min: 30 }
  const e2 = { at: '2026-12-17T20:00:00+09:00', min: 45 }
  const e3 = { at: '2026-12-18T01:30:00+09:00', min: 15 }

  it('2台で足した分を両方残し、時刻順に並べる', () => {
    expect(mergeLogs([e1, e3], [e1, e2])).toEqual([e1, e2, e3])
  })
  it('同じ回は1つにする', () => {
    expect(mergeLogs([e1], [e1])).toEqual([e1])
  })
  it('片方で取り消した回は、前に合わせた時点と比べて消す', () => {
    // base: e1 だけ同期済み。PC で e1 を取り消し、スマホで e2 を足した
    expect(mergeLogs([], [e1, e2], [e1])).toEqual([e2])
  })
  it('両方で全部取り消したら空になる', () => {
    expect(mergeLogs([], [], [e1])).toEqual([])
  })

  const done = (log: RepeatDone['log'], title = 'ギター'): RepeatDone => ({
    repeat: 'r',
    title,
    date: '2026-12-17',
    log,
    body: '',
  })
  it('完了ファイルを合わせると log が両方残る(日をまたいだ夜中の分も同じ日のファイル)', () => {
    const merged = mergeRepeatDone(done([e1, e3]), done([e1, e2]))
    expect(merged.log).toEqual([e1, e2, e3])
    expect(merged.date).toBe('2026-12-17')
  })
  it('名前は最後に時間を足したほうを使う', () => {
    const merged = mergeRepeatDone(done([e1], '古い名前'), done([e2], '新しい名前'))
    expect(merged.title).toBe('新しい名前')
    expect(mergeRepeatDone(done([e2], '新しい名前'), done([e1], '古い名前')).title).toBe('新しい名前')
  })
  it('log のない完了(筋トレなど)はそのまま', () => {
    const a = done(undefined)
    expect(mergeRepeatDone(a, { ...a }).log).toBeUndefined()
  })
  it('違う日の完了は合わせない', () => {
    expect(() => mergeRepeatDone(done([e1]), { ...done([e1]), date: '2026-12-18' })).toThrow()
  })
})
