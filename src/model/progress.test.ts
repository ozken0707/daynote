// 進める日(progress)と進めた日(progressed): ファイルの読み書き、書くときの片づけ、2台の合わせ
import { describe, expect, it } from 'vitest'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addSubtask, addTask, closeTask, reopenTask, saveTask, setProgressed, setTaskDo, setTaskProgress, tasksOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { parseTask, serializeTask } from './files'
import { ParseError } from './frontmatter'
import { mergeTask } from './merge'
import { mergeDates, openProgress, tidyProgress } from './progress'
import type { Task } from './types'

const NOW = new Date('2026-12-24T12:00:00+09:00')
const TODAY = '2026-12-24'
const LATER = new Date('2026-12-24T13:00:00+09:00')
const base: Task = { id: 't', title: 'レポート', status: 'todo', priority: 'soon', created: '2026-12-20T10:00:00+09:00', updated: '2026-12-20T10:00:00+09:00', body: '' }

async function device(drive: FakeDrive) {
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return e
}
const get = (e: SyncEngine, id: string) => tasksOf(e).find((t) => t.id === id)!
const text = (e: SyncEngine, id: string) => e.getDoc(`task:${id}`)!.text!

describe('ファイルの形', () => {
  it('do のあとに progress・progressed の並びを書き、読み戻すと同じ', () => {
    const t: Task = { ...base, do: '2027-01-06', progress: ['2026-12-26', '2026-12-30'], progressed: ['2026-12-21'], due: '2027-01-08' }
    const s = serializeTask(t)
    expect(s).toContain('do: 2027-01-06\nprogress:\n  - 2026-12-26\n  - 2026-12-30\nprogressed:\n  - 2026-12-21\ndue: 2027-01-08\n')
    expect(parseTask(s)).toEqual(t)
  })
  it('空なら書かない。手で書いた順のばらばら・重なりは古い順の1つずつにする', () => {
    expect(serializeTask({ ...base, progress: [], progressed: [] })).not.toContain('progress')
    const s = serializeTask(base).replace('created:', 'progress: [2026-12-30, 2026-12-26, 2026-12-30]\ncreated:')
    expect(parseTask(s).progress).toEqual(['2026-12-26', '2026-12-30'])
  })
  it('日付でないものが混じっていたら読まない(上書きもしない)', () => {
    const s = serializeTask(base)
    expect(() => parseTask(s.replace('created:', 'progress: [あした]\ncreated:'))).toThrow(ParseError)
    expect(() => parseTask(s.replace('created:', 'progress: 2026-12-26\ncreated:'))).toThrow(ParseError)
  })
})

describe('残っている進める日', () => {
  it('過ぎた日とやる日と同じ日を除く。片づけると空なら項目ごと消える', () => {
    const t = { ...base, do: '2026-12-26', progress: ['2026-12-23', TODAY, '2026-12-26', '2026-12-30'] }
    expect(openProgress(t, TODAY)).toEqual([TODAY, '2026-12-30'])
    expect('progress' in tidyProgress({ ...base, progress: ['2026-12-23'] }, TODAY)).toBe(false)
  })
})

describe('書くとき', () => {
  it('do に選んだ日は進める日から外れる(追加・保存・子・スライドのどれでも)', async () => {
    const e = await device(new FakeDrive())
    const a = await addTask(e, { title: 'a', do: '2026-12-26', progress: ['2026-12-25', '2026-12-26'] }, NOW)
    expect(get(e, a.id).progress).toEqual(['2026-12-25'])
    await saveTask(e, { ...get(e, a.id), do: '2026-12-25' }, NOW)
    expect(get(e, a.id)).toMatchObject({ do: '2026-12-25' })
    expect(get(e, a.id).progress).toBeUndefined()
    const kid = await addSubtask(e, a, '子', NOW, undefined, { do: '2026-12-26', progress: ['2026-12-26', '2026-12-27'] })
    expect(get(e, kid!.id).progress).toEqual(['2026-12-27'])
    await setTaskDo(e, kid!.id, '2026-12-27', NOW)
    expect(get(e, kid!.id).progress).toBeUndefined()
  })
  it('過ぎた進める日は次に書くときに外す。開いて何も変えずに保存しただけなら書かない', async () => {
    const e = await device(new FakeDrive())
    const t = { ...base, progress: ['2026-12-20', '2026-12-26'], progressed: ['2026-12-20'] }
    await e.edit([{ key: 'task:t', kind: 'task', text: serializeTask(t) }])
    const before = text(e, 't')
    expect(await saveTask(e, { ...t, progress: ['2026-12-26'] }, NOW)).toBe(false)
    expect(text(e, 't')).toBe(before)
    await saveTask(e, { ...t, title: '直した' }, NOW)
    expect(get(e, 't')).toMatchObject({ progress: ['2026-12-26'], progressed: ['2026-12-20'] })
  })
  it('スライドのシートは、選んだ日だけを変える。全部外せば項目ごと消える', async () => {
    const e = await device(new FakeDrive())
    const a = await addTask(e, { title: 'a', due: '2027-01-08' }, NOW)
    await setTaskProgress(e, a.id, ['2026-12-30', '2026-12-26'], NOW)
    expect(get(e, a.id)).toMatchObject({ title: 'a', due: '2027-01-08', progress: ['2026-12-26', '2026-12-30'] })
    expect(await setTaskProgress(e, a.id, ['2026-12-26', '2026-12-30'], LATER)).toBe(false)
    await setTaskProgress(e, a.id, [], NOW)
    expect(text(e, a.id)).not.toContain('progress')
  })
  it('進めた・戻した: progressed だけが変わり、progress と状態は変わらない。完了と取り消しでも残る', async () => {
    const e = await device(new FakeDrive())
    const a = await addTask(e, { title: 'a', progress: [TODAY, '2026-12-26'] }, NOW)
    expect(await setProgressed(e, a.id, TODAY, true, NOW)).toBe(true)
    expect(await setProgressed(e, a.id, TODAY, true, NOW)).toBe(false)
    expect(get(e, a.id)).toMatchObject({ status: 'todo', progress: [TODAY, '2026-12-26'], progressed: [TODAY] })
    await closeTask(e, a.id, 'done', NOW)
    await reopenTask(e, a.id, NOW)
    expect(get(e, a.id)).toMatchObject({ progress: [TODAY, '2026-12-26'], progressed: [TODAY] })
    await setProgressed(e, a.id, TODAY, false, NOW)
    expect(get(e, a.id).progressed).toBeUndefined()
    expect(get(e, a.id).progress).toEqual([TODAY, '2026-12-26'])
  })
})

describe('2台の直しを合わせる', () => {
  it('進めた日は両方残し、片方で外した日は前に合わせた時点と比べて消す', () => {
    expect(mergeDates(['2026-12-24'], ['2026-12-22'])).toEqual(['2026-12-22', '2026-12-24'])
    expect(mergeDates(['2026-12-22', '2026-12-24'], [], ['2026-12-22'])).toEqual(['2026-12-24'])
    expect(mergeDates()).toEqual([])
  })
  it('progress は後から直したほう、progressed は両方', () => {
    const a = { ...base, progress: ['2026-12-26'], progressed: ['2026-12-22'], updated: '2026-12-24T10:00:00+09:00' }
    const b = { ...base, title: '直した', progress: ['2026-12-30'], progressed: ['2026-12-24'], updated: '2026-12-24T11:00:00+09:00' }
    for (const m of [mergeTask(a, b), mergeTask(b, a)]) {
      expect(m).toEqual({ ...b, progressed: ['2026-12-22', '2026-12-24'] })
    }
  })
  it('オフラインの2台: 片方で進め、もう片方で題名を直しても両方残る。片方で戻した日は戻ったまま', async () => {
    const drive = new FakeDrive()
    const pc = await device(drive)
    const a = await addTask(pc, { title: 'a', progress: ['2026-12-23', TODAY] }, new Date('2026-12-23T12:00:00+09:00'))
    await setProgressed(pc, a.id, '2026-12-23', true, new Date('2026-12-23T12:00:00+09:00'))
    await pc.push()
    const phone = await device(drive)
    // PC: 昨日の分を戻し、題名を直す(後) / スマホ: 今日の分を進める(先)
    await setProgressed(phone, a.id, TODAY, true, NOW)
    await setProgressed(pc, a.id, '2026-12-23', false, LATER)
    await saveTask(pc, { ...get(pc, a.id), title: 'PC で直した' }, LATER)
    await phone.push()
    await pc.sync()
    await phone.sync()
    for (const e of [pc, phone]) expect(get(e, a.id)).toMatchObject({ title: 'PC で直した', progressed: [TODAY] })
  })
})
