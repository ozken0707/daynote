import { describe, expect, it } from 'vitest'
import { pickPriority } from '../add/form'
import { parseTask } from '../model/files'
import type { Task } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { addSubtask, addTask, closeTask, reopenTask, saveTask, setTaskStatus, tasksOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { applyForm, childrenOf, formFromTask } from './form'

const NOW = new Date('2026-12-17T12:00:00+09:00')
const LATER = new Date('2026-12-17T13:00:00+09:00')

async function setup() {
  const drive = new FakeDrive()
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return { e, drive }
}

const get = (e: SyncEngine, id: string) => tasksOf(e).find((t) => t.id === id)!

const base: Task = {
  id: 't1',
  title: '第11回 レポート',
  status: 'todo',
  priority: 'soon',
  do: '2026-12-16',
  due: '2026-12-20',
  due_time: '23:59',
  area: 'university',
  theme: '複素解析(演習)',
  kind: 'assignment',
  created: '2026-12-15T10:00:00+09:00',
  updated: '2026-12-15T10:00:00+09:00',
  body: '問3は教科書 p.112',
}

describe('詳細シートの中身', () => {
  it('開いたときの中身はタスクのとおり。そのまま戻すと同じタスク', () => {
    const f = formFromTask(base)
    expect(f).toMatchObject({ mode: 'task', title: base.title, do: base.do, due: base.due, due_time: '23:59', priority: 'soon', area: 'university', theme: base.theme, kind: 'assignment', body: base.body })
    expect(applyForm(base, f)).toEqual(base)
  })

  it('名前を空にしたら前の名前に戻す', () => {
    expect(applyForm(base, { ...formFromTask(base), title: '   ' }).title).toBe('第11回 レポート')
  })

  it('外した項目はファイルから消える。締切を外したら時刻も消える', () => {
    const t = applyForm(base, { ...formFromTask(base), due: undefined, kind: undefined, theme: undefined, body: '  ' })
    expect(t.due).toBeUndefined()
    expect(t.due_time).toBeUndefined()
    expect('kind' in t).toBe(false)
    expect('theme' in t).toBe(false)
    expect(t.body).toBe('')
  })

  it('子は作った順に並べ、閉じた子も入れる。同じ分に作った子は秒で並べる', () => {
    const kid = (id: string, status: Task['status'], created: string): Task => ({ ...base, id, status, parent: 'p', created })
    const list = [
      kid('20261217-1222-ffff', 'done', '2026-12-17T12:22:05+09:00'),
      { ...base, id: 'x' },
      kid('20261217-1222-0000', 'todo', '2026-12-17T12:22:40+09:00'),
      kid('20261217-1221-aaaa', 'dropped', '2026-12-17T12:21:59+09:00'),
    ]
    expect(childrenOf(list, 'p').map((t) => t.id)).toEqual(['20261217-1221-aaaa', '20261217-1222-ffff', '20261217-1222-0000'])
  })
})

describe('閉じると保存する', () => {
  it('何も変えずに閉じたら、ファイルも updated も書き換えない', async () => {
    const { e } = await setup()
    const t = await addTask(e, { title: '読む', do: '2026-12-17' }, NOW, 'a')
    await e.push()
    const before = e.getDoc('task:a')!.text
    expect(await saveTask(e, applyForm(t, formFromTask(t)), LATER)).toBe(false)
    expect(e.getDoc('task:a')!.text).toBe(before)
    expect(e.getDoc('task:a')!.dirty).toBe(false)
  })

  it('変えたら書き、updated だけ新しくする', async () => {
    const { e } = await setup()
    const t = await addTask(e, { title: '読む' }, NOW, 'a')
    expect(await saveTask(e, applyForm(t, { ...formFromTask(t), title: '読み直す', body: 'p.3' }), LATER)).toBe(true)
    const saved = parseTask(e.getDoc('task:a')!.text!)
    expect(saved).toMatchObject({ title: '読み直す', body: 'p.3', created: '2026-12-17T12:00:00+09:00', updated: '2026-12-17T13:00:00+09:00' })
  })

  it('名前を空にして閉じたら、前の名前に戻して保存する', async () => {
    const { e } = await setup()
    const t = await addTask(e, { title: '読む' }, NOW, 'a')
    await saveTask(e, applyForm(t, { ...formFromTask(t), title: '', body: 'メモ' }), LATER)
    expect(get(e, 'a')).toMatchObject({ title: '読む', body: 'メモ' })
  })

  it('親の priority を変えたら、残りの子も同じに変える(閉じた子は変えない)', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', priority: 'soon' }, NOW, 'p')
    await addSubtask(e, p, '子1', NOW, 'c1')
    await addSubtask(e, p, '子2', NOW, 'c2')
    await closeTask(e, 'c2', 'done', NOW)
    await saveTask(e, applyForm(p, pickPriority(formFromTask(p), 'essential')), LATER)
    expect(get(e, 'p').priority).toBe('essential')
    expect(get(e, 'c1')).toMatchObject({ priority: 'essential', updated: '2026-12-17T13:00:00+09:00' })
    expect(get(e, 'c2').priority).toBe('soon')
  })
})

describe('子タスク', () => {
  it('親のエリア・テーマ・priority を引き継ぎ、parent に親の id を書く', async () => {
    const { e, drive } = await setup()
    const p = await addTask(e, { title: '親', priority: 'essential', area: 'university', theme: '複素解析(演習)', do: '2026-12-17', kind: 'exam' }, NOW, 'p')
    const c = await addSubtask(e, p, ' 問1を解く ', NOW, 'c1')
    await e.push()
    expect(parseTask(drive.find('tasks/c1.md')!.text)).toEqual({
      id: 'c1',
      title: '問1を解く',
      status: 'todo',
      priority: 'essential',
      area: 'university',
      theme: '複素解析(演習)',
      parent: 'p',
      created: '2026-12-17T12:00:00+09:00',
      updated: '2026-12-17T12:00:00+09:00',
      body: '',
    })
    expect(c?.id).toBe('c1')
  })

  it('空の名前では足さない。子に子は付けない', async () => {
    const { e } = await setup()
    const p = await addTask(e, '親', NOW, 'p')
    expect(await addSubtask(e, p, '  ', NOW, 'x')).toBeNull()
    const c = (await addSubtask(e, p, '子', NOW, 'c'))!
    await expect(addSubtask(e, c, '孫', NOW, 'g')).rejects.toThrow()
  })

  it('子を1つ完了 → 親を done → 元に戻す: 先に完了した子は完了のまま', async () => {
    const { e } = await setup()
    const p = await addTask(e, '親', NOW, 'p')
    await addSubtask(e, p, '子1', NOW, 'c1')
    await addSubtask(e, p, '子2', NOW, 'c2')
    await setTaskStatus(e, 'c1', 'done', new Date('2026-12-17T12:10:00+09:00'))
    await setTaskStatus(e, 'p', 'done', new Date('2026-12-17T12:20:00+09:00'))
    expect(tasksOf(e).map((t) => [t.id, t.status])).toEqual(
      expect.arrayContaining([
        ['p', 'done'],
        ['c1', 'done'],
        ['c2', 'done'],
      ]),
    )
    await setTaskStatus(e, 'p', 'todo', LATER)
    expect([get(e, 'p').status, get(e, 'c1').status, get(e, 'c2').status]).toEqual(['todo', 'done', 'todo'])
  })

  it('親を dropped にしたら残りの子も dropped。戻すと同時に閉じた子だけ戻る', async () => {
    const { e } = await setup()
    const p = await addTask(e, '親', NOW, 'p')
    await addSubtask(e, p, '子1', NOW, 'c1')
    await addSubtask(e, p, '子2', NOW, 'c2')
    await setTaskStatus(e, 'c1', 'done', new Date('2026-12-17T12:10:00+09:00'))
    await setTaskStatus(e, 'p', 'dropped', new Date('2026-12-17T12:20:00+09:00'))
    expect([get(e, 'c1').status, get(e, 'c2').status]).toEqual(['done', 'dropped'])
    await reopenTask(e, 'p', LATER)
    expect([get(e, 'p').status, get(e, 'c1').status, get(e, 'c2').status]).toEqual(['todo', 'done', 'todo'])
  })

  it('閉じた親を別の状態にすると、いっしょに閉じた子もその状態になる', async () => {
    const { e } = await setup()
    const p = await addTask(e, '親', NOW, 'p')
    await addSubtask(e, p, '子', NOW, 'c')
    await setTaskStatus(e, 'p', 'done', NOW)
    await setTaskStatus(e, 'p', 'dropped', LATER)
    expect([get(e, 'p').status, get(e, 'c').status]).toEqual(['dropped', 'dropped'])
  })

  it('親を戻したとき、戻った子の priority は親にそろう', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', priority: 'soon' }, NOW, 'p')
    await addSubtask(e, p, '子', NOW, 'c')
    await closeTask(e, 'p', 'done', NOW)
    // 閉じている間に親の時期が変わった(別の端末など)
    await saveTask(e, { ...get(e, 'p'), priority: 'someday' }, NOW)
    await reopenTask(e, 'p', LATER)
    expect(get(e, 'c').priority).toBe('someday')
  })
})
