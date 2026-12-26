// 繰り返しの休止・再開の日・再開と、それぞれの「元に戻す」(仕様書「繰り返しの休止」)
import { describe, expect, it } from 'vitest'
import type { Section } from '../model/types'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addRepeat, pauseRepeat, repeatsOf, resumeRepeat, saveRepeat, setResumeDay } from './ops'
import { MemoryStore } from './store'

const at = (s: string) => new Date(`${s}+09:00`)
const NOW = at('2026-12-15T10:00:00')
const LATER = at('2026-12-18T10:00:00')

async function device(drive = new FakeDrive()) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}
const get = (e: SyncEngine, id = 'r1') => repeatsOf(e).find((r) => r.id === id)!
async function one() {
  const drive = new FakeDrive()
  const e = await device(drive)
  await addRepeat(e, { title: '英語', section: 'everyday' }, NOW, 'r1')
  await e.push()
  return { drive, e }
}

describe('休む・日を変える・再開する', () => {
  it('4種類とも休める。区分や目標は消えない', async () => {
    const e = await device()
    const extra = { everyday: {}, weekly: { days: ['mon' as const] }, hobbies: { target_min: 60, tier: 'sub' as const }, other: {} }
    for (const section of Object.keys(extra) as Section[]) {
      const r = await addRepeat(e, { title: section, section, ...extra[section] }, NOW, section)
      await pauseRepeat(e, section, undefined, NOW)
      expect(get(e, section)).toEqual({ ...r, pauses: [{ from: '2026-12-15' }] })
      await resumeRepeat(e, section, LATER)
      expect(get(e, section).pauses).toEqual([{ from: '2026-12-15', to: '2026-12-18' }])
    }
  })
  it('朝4時の前に押したら、前の日から休む', async () => {
    const { e } = await one()
    await pauseRepeat(e, 'r1', undefined, at('2026-12-16T03:59:00'))
    expect(get(e).pauses).toEqual([{ from: '2026-12-15' }])
  })
  it('それぞれを元に戻すと、期間が押す前に戻る', async () => {
    const { drive, e } = await one()
    const p = await pauseRepeat(e, 'r1', '2027-02-08', NOW)
    const move = await setResumeDay(e, 'r1', '2027-02-10', NOW)
    expect(get(e).pauses).toEqual([{ from: '2026-12-15', to: '2027-02-10' }])
    await move!()
    expect(get(e).pauses).toEqual([{ from: '2026-12-15', to: '2027-02-08' }])
    const off = await setResumeDay(e, 'r1', undefined, NOW)
    expect(get(e).pauses).toEqual([{ from: '2026-12-15' }])
    await off!()
    const resume = await resumeRepeat(e, 'r1', LATER)
    expect(get(e).pauses).toEqual([{ from: '2026-12-15', to: '2026-12-18' }])
    await resume!()
    expect(get(e).pauses).toEqual([{ from: '2026-12-15', to: '2027-02-08' }])
    // 休み始めた日の再開は期間ごと消え、戻すとまた休む
    const same = await resumeRepeat(e, 'r1', NOW)
    expect('pauses' in get(e)).toBe(false)
    await same!()
    await p!()
    expect('pauses' in get(e)).toBe(false)
    await e.push()
    expect(drive.find('repeats/r1.md')!.text).not.toContain('pause')
  })
  it('一緒に保存したほかの直しは、元に戻しても残る', async () => {
    const { e } = await one()
    await saveRepeat(e, { ...get(e), title: '英語(朝)' }, NOW)
    const undo = await pauseRepeat(e, 'r1', undefined, NOW)
    await undo!()
    expect(get(e)).toMatchObject({ title: '英語(朝)' })
    expect(get(e).pauses).toBeUndefined()
  })
  it('詳細シートの保存は休止を変えない。見出しを変えても残る', async () => {
    const { e } = await one()
    const opened = get(e)
    await pauseRepeat(e, 'r1', undefined, NOW)
    await saveRepeat(e, { ...opened, section: 'other' }, NOW)
    expect(get(e)).toMatchObject({ section: 'other', pauses: [{ from: '2026-12-15' }] })
  })
  it('変わらないときは書かない', async () => {
    const { e } = await one()
    expect(await resumeRepeat(e, 'r1', NOW)).toBeNull()
    expect(await setResumeDay(e, 'r1', '2027-01-01', NOW)).toBeNull()
    expect(e.getDoc('repeat:r1')!.dirty).toBe(false)
    await pauseRepeat(e, 'r1', '2027-02-08', NOW)
    expect(await pauseRepeat(e, 'r1', undefined, NOW)).toBeNull()
    expect(await setResumeDay(e, 'r1', '2027-02-08', NOW)).toBeNull()
  })
  it('前の paused: true は読んだだけでは書かず、次に書くときに直る', async () => {
    const { drive } = await one()
    const old = drive.find('repeats/r1.md')!.text.replace('\ncreated:', '\npaused: true\ncreated:')
    drive.touch('repeats/r1.md', old)
    const e2 = await device(drive)
    expect(get(e2).pauses).toEqual([{ from: '2026-12-15' }])
    await e2.push()
    expect(drive.find('repeats/r1.md')!.text).toBe(old)
    await resumeRepeat(e2, 'r1', LATER)
    await e2.push()
    expect(drive.find('repeats/r1.md')!.text).not.toContain('paused')
    expect(get(e2).pauses).toEqual([{ from: '2026-12-15', to: '2026-12-18' }])
  })
})
