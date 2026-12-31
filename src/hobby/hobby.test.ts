import { NO_FOCUS } from '../model/focus'
import { describe, expect, it } from 'vitest'
import { parseRepeatDone } from '../model/files'
import type { Repeat } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addHobbyTime, addRepeat, hobbyLogsOn, removeHobbyTime, repeatDonesOf, repeatsOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { buildDay } from '../today/sections'
import { addedText, atText, logText, parseMinutes, previewText, reachedGoal } from './time'

const NOW = new Date('2026-12-17T10:12:30+09:00') // thu
const at = (s: string) => new Date(s)
const KEY = 'repeatDone:r1_2026-12-17'
const GUITAR = { id: 'r1', title: 'ギター' }

async function device(drive: FakeDrive) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}
const mins = (e: SyncEngine, key = KEY) => parseRepeatDone(e.getDoc(key)!.text!).log!.map((l) => l.min)

describe('趣味の時間を足す・取り消す', () => {
  it('同じ日の分は「繰り返しのid_日付.md」の log に at と min で追記する', async () => {
    const drive = new FakeDrive()
    const e = await device(drive)
    await addHobbyTime(e, GUITAR, '2026-12-17', 30, NOW)
    await addHobbyTime(e, GUITAR, '2026-12-17', 45, at('2026-12-17T21:05:00+09:00'))
    expect(hobbyLogsOn(e, 'r1', '2026-12-17')).toEqual([
      { at: '2026-12-17T10:12:30+09:00', min: 30 },
      { at: '2026-12-17T21:05:00+09:00', min: 45 },
    ])
    await e.push()
    expect(drive.paths()).toContain('done/2026-12/r1_2026-12-17.md')
    // 夜中の0〜4時に足した分も、その日(朝4時の決まり)のファイル
    await addHobbyTime(e, GUITAR, '2026-12-17', 15, at('2026-12-18T01:00:00+09:00'))
    expect(mins(e)).toEqual([30, 45, 15])
  })

  it('足せるのは1〜1440分の整数だけ', async () => {
    const e = await device(new FakeDrive())
    for (const m of [0, -5, 1.5, 1441]) await expect(addHobbyTime(e, GUITAR, '2026-12-17', m, NOW)).rejects.toThrow()
    expect(e.getDoc(KEY)?.text ?? null).toBeNull()
  })

  it('1回ずつ取り消せて、全部消したらファイルを消す(ゴミ箱へ)', async () => {
    const drive = new FakeDrive()
    const e = await device(drive)
    const a = await addHobbyTime(e, GUITAR, '2026-12-17', 30, NOW)
    const b = await addHobbyTime(e, GUITAR, '2026-12-17', 45, at('2026-12-17T11:00:00+09:00'))
    await e.push()
    await removeHobbyTime(e, 'r1', '2026-12-17', a)
    expect(mins(e)).toEqual([45])
    await removeHobbyTime(e, 'r1', '2026-12-17', b)
    expect(e.getDoc(KEY)?.text ?? null).toBeNull()
    await e.push()
    expect(drive.paths()).not.toContain('done/2026-12/r1_2026-12-17.md')
    // もう無い回を消しても何もしない
    await removeHobbyTime(e, 'r1', '2026-12-17', a)
  })

  it('元に戻すと、その1回の log だけ消す(同じ分を2回足していても1回分)', async () => {
    const e = await device(new FakeDrive())
    await addHobbyTime(e, GUITAR, '2026-12-17', 30, NOW)
    const second = await addHobbyTime(e, GUITAR, '2026-12-17', 30, at('2026-12-17T12:00:00+09:00'))
    await removeHobbyTime(e, 'r1', '2026-12-17', second)
    expect(hobbyLogsOn(e, 'r1', '2026-12-17')).toEqual([{ at: '2026-12-17T10:12:30+09:00', min: 30 }])
  })

  it('2台でオフラインのまま同じ日に足したら、log を両方残して合わせる', async () => {
    const drive = new FakeDrive()
    const pc = await device(drive)
    const phone = await device(drive)
    await addHobbyTime(pc, GUITAR, '2026-12-17', 30, at('2026-12-17T08:00:00+09:00'))
    await addHobbyTime(phone, GUITAR, '2026-12-17', 20, at('2026-12-17T09:00:00+09:00'))
    await pc.push()
    await phone.push()
    await pc.sync()
    await phone.sync()
    expect(mins(pc)).toEqual([30, 20])
    expect(mins(phone)).toEqual([30, 20])
    expect(drive.paths().filter((p) => p.endsWith('r1_2026-12-17.md'))).toHaveLength(1)
  })

  it('片方で取り消した回は、もう片方で足した回を残したまま消える', async () => {
    const drive = new FakeDrive()
    const pc = await device(drive)
    const first = await addHobbyTime(pc, GUITAR, '2026-12-17', 30, at('2026-12-17T08:00:00+09:00'))
    await addHobbyTime(pc, GUITAR, '2026-12-17', 10, at('2026-12-17T08:30:00+09:00'))
    await pc.push()
    const phone = await device(drive)
    await removeHobbyTime(pc, 'r1', '2026-12-17', first)
    await addHobbyTime(phone, GUITAR, '2026-12-17', 20, at('2026-12-17T09:00:00+09:00'))
    await pc.push()
    await phone.sync()
    await pc.sync()
    expect(mins(phone)).toEqual([10, 20])
    expect(mins(pc)).toEqual([10, 20])
  })

  it('週の合計は今週(月曜4時から)の完了ファイルの log を足して出す', async () => {
    const e = await device(new FakeDrive())
    await addRepeat(e, { title: 'ギター', section: 'hobbies', target_min: 120, tier: 'main' }, NOW, 'r1')
    await addHobbyTime(e, GUITAR, '2026-12-13', 60, at('2026-12-13T20:00:00+09:00')) // 先週の日曜
    await addHobbyTime(e, GUITAR, '2026-12-14', 30, at('2026-12-15T02:00:00+09:00')) // 月曜(夜中は前の日)
    await addHobbyTime(e, GUITAR, '2026-12-17', 45, NOW)
    const v = buildDay({ now: NOW, tasks: [], repeats: repeatsOf(e), repeatDones: repeatDonesOf(e), focus: NO_FOCUS }, '2026-12-17')
    expect(v.hobbies[0].weekMin).toBe(75)
  })

  it('休止中の趣味は今日の一覧に出ない(時間のシートも開かない)', async () => {
    const e = await device(new FakeDrive())
    await addRepeat(e, { title: 'ギター', section: 'hobbies', target_min: 120, tier: 'main' }, NOW, 'r1')
    const r: Repeat = { ...repeatsOf(e)[0], pauses: [{ from: '2026-12-17' }] }
    const v = buildDay({ now: NOW, tasks: [], repeats: [r], repeatDones: [], focus: NO_FOCUS }, '2026-12-17')
    expect(v.hobbies).toEqual([])
  })
})

describe('数字の形', () => {
  it('分で打つ。空・0・上限より上・数字以外は足せない', () => {
    expect(parseMinutes('45', 1440)).toBe(45)
    for (const t of ['', '0', '1441', '1.5', '-3', '３０']) expect(parseMinutes(t, 1440)).toBeNull()
  })
  it('足した1回は +30m と 10:12', () => {
    expect(logText(30)).toBe('+30m')
    expect(atText('2026-12-17T10:12:30+09:00')).toBe('10:12')
  })
  it('今週の目標に届いた1回だけ輪を出す', () => {
    expect(reachedGoal(90, 120, 120)).toBe(true)
    expect(reachedGoal(90, 150, 120)).toBe(true)
    expect(reachedGoal(120, 150, 120)).toBe(false)
    expect(reachedGoal(30, 60, 120)).toBe(false)
    expect(reachedGoal(0, 30, 0)).toBe(false)
  })
  it('元に戻すの帯は足した分を入れる', () => {
    expect(addedText(45)).toBe('45分を記録しました')
  })
  it('打っている間の今週の合計は、一覧と同じ小数1桁', () => {
    expect(previewText(90, 45)).toBe('this week 1.5h → 2.3h')
    expect(previewText(0, 30)).toBe('this week 0.0h → 0.5h')
  })
})
