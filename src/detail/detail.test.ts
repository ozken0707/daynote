import { describe, expect, it } from 'vitest'
import { pickSection, pickPriority, toggleDay } from '../add/form'
import { parseRepeat, parseTask, serializeTask } from '../model/files'
import type { Repeat, Task } from '../model/types'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import {
  addRepeat,
  addSubtask,
  alignKids,
  addTask,
  checkRepeat,
  closeTask,
  deleteRepeat,
  repeatDonesOf,
  repeatsOf,
  reopenTask,
  restoreRepeat,
  saveRepeat,
  saveTask,
  setRepeatPaused,
  setTaskStatus,
  tasksOf,
} from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { applyForm, applyRepeatForm, childrenOf, ERROR_TEXT, formFromRepeat, formFromTask, hasErrors, hoursText, kidBase, repeatErrors, sameForm, subtaskFields, subtaskForm, taskErrors } from './form'
import { emptyForm, pickDue } from '../add/form'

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
  it('親のエリア・テーマ・priority を引き継ぎ、やる日・締切・種類は空で作り、parent に親の id を書く', async () => {
    const { e, drive } = await setup()
    const p = await addTask(e, { title: '親', priority: 'essential', area: 'university', theme: '複素解析(演習)', do: '2026-12-17', due: '2026-12-20', due_time: '10:30', kind: 'exam' }, NOW, 'p')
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

  it('子に引き継ぐエリア・テーマ・priority は親の保存済みの値(詳細シートで save していない変更は使わない)', async () => {
    const { e, drive } = await setup()
    const p = await addTask(e, { title: '親', priority: 'essential', area: 'study', theme: 'TOEIC' }, NOW, 'p')
    // 詳細シートで area を hobby・priority を someday に変えたが save していない(ファイルの親はそのまま)
    const unsaved = applyForm(p, { ...formFromTask(p), area: 'hobby', theme: undefined, priority: 'someday' })
    expect(unsaved.area).toBe('hobby')
    expect(kidBase(p)).toEqual({ id: 'p', priority: 'essential', area: 'study', theme: 'TOEIC' })
    await addSubtask(e, kidBase(p), '模試', NOW, 'c1', subtaskFields({ ...subtaskForm('模試'), kind: 'exam' }, p.area))
    await e.push()
    expect(parseTask(drive.find('tasks/c1.md')!.text)).toMatchObject({ priority: 'essential', area: 'study', theme: 'TOEIC', kind: 'exam', parent: 'p' })
    // 親を × で捨てれば、親も子も study のまま(ずれない)
    expect(tasksOf(e).find((t) => t.id === 'p')).toMatchObject({ area: 'study', priority: 'essential' })
  })

  it('子タスクのシート: 最初は全部空(do も今日を入れない)で、題名は子タスクの欄に打っていた文字', () => {
    expect(subtaskForm('問2')).toEqual({ ...emptyForm(undefined), title: '問2' })
    expect(subtaskForm('').do).toBeUndefined()
    expect(sameForm(subtaskForm('問2'), subtaskForm('問2'))).toBe(true)
    expect(sameForm(subtaskForm('問2'), { ...subtaskForm('問2'), do: '2026-12-17' })).toBe(false)
    // 題名が空なら save で理由
    expect(taskErrors(subtaskForm('  ')).title).toBe(ERROR_TEXT.title)
  })

  it('子タスクのシート: やる日・締切・時刻・種類を書く。kind は親のエリアが university・study のときだけ', () => {
    const f = { ...pickDue({ ...subtaskForm('問2'), do: '2026-12-18' }, '2026-12-20'), due_time: '10:30', kind: 'exam' as const }
    expect(subtaskFields(f, 'university')).toEqual({ do: '2026-12-18', due: '2026-12-20', due_time: '10:30', kind: 'exam' })
    expect(subtaskFields(f, 'study').kind).toBe('exam')
    expect(subtaskFields(f, 'hobby').kind).toBeUndefined()
    expect(subtaskFields(f, undefined).kind).toBeUndefined()
    // 締切を外したら時刻も書かない
    expect(subtaskFields({ ...f, due: undefined }, 'university')).toEqual({ do: '2026-12-18', due: undefined, due_time: undefined, kind: 'exam' })
  })

  it('シートで決めたやる日・締切・時刻・種類を付けて子を作る(エリア・テーマ・priority は親から)', async () => {
    const { e, drive } = await setup()
    const p = await addTask(e, { title: '親', priority: 'essential', area: 'study', theme: 'TOEIC' }, NOW, 'p')
    await addSubtask(e, p, '模試', NOW, 'c1', { do: '2026-12-18', due: '2026-12-20', due_time: '10:30', kind: 'exam' })
    const h = await addTask(e, { title: '親2', priority: 'soon', area: 'hobby' }, NOW, 'h')
    await addSubtask(e, h, '子', NOW, 'c2', { due_time: '10:30', kind: 'exam' })
    await e.push()
    expect(parseTask(drive.find('tasks/c1.md')!.text)).toMatchObject({ title: '模試', priority: 'essential', area: 'study', theme: 'TOEIC', do: '2026-12-18', due: '2026-12-20', due_time: '10:30', kind: 'exam', parent: 'p' })
    // 締切が無ければ時刻は書かない。エリアが hobby なら kind は書かない
    const c2 = parseTask(drive.find('tasks/c2.md')!.text)
    expect(c2.due_time).toBeUndefined()
    expect(c2.kind).toBeUndefined()
  })

  it('親のやる日・締切・種類を変えても子は変えない。前に写した子の値もそのまま', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', area: 'university', do: '2026-12-17', due: '2026-12-20', kind: 'assignment' }, NOW, 'p')
    await addSubtask(e, p, '子', NOW, 'c')
    await saveTask(e, { ...get(e, 'c'), do: '2026-12-19', kind: 'exam' }, LATER)
    await saveTask(e, { ...get(e, 'p'), do: '2026-12-18', due: '2026-12-21', kind: undefined }, LATER)
    expect(get(e, 'c')).toMatchObject({ do: '2026-12-19', kind: 'exam' })
    expect(get(e, 'c').due).toBeUndefined()
  })

  it('子のエリア・テーマは親と同じ: 親を変えたら閉じた子も変わり、子の詳細から違う値では保存されない', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', area: 'university', theme: '線形代数' }, NOW, 'p')
    await addSubtask(e, p, '子1', NOW, 'c1')
    await addSubtask(e, p, '子2', NOW, 'c2')
    await closeTask(e, 'c2', 'done', NOW)
    await saveTask(e, { ...get(e, 'p'), area: 'life', theme: undefined }, LATER)
    for (const id of ['c1', 'c2']) {
      expect(get(e, id).area).toBe('life')
      expect(get(e, id).theme).toBeUndefined()
    }
    expect(get(e, 'c1').updated).toBe('2026-12-17T13:00:00+09:00')
    await saveTask(e, { ...get(e, 'c1'), title: '子1b', area: 'hobby' }, LATER)
    expect(get(e, 'c1')).toMatchObject({ title: '子1b', area: 'life' })
  })

  it('親と違うエリア・テーマの子は、親に合わせて直す', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', area: 'university', theme: '線形代数' }, NOW, 'p')
    await addSubtask(e, p, '子', NOW, 'c')
    const kid = get(e, 'c')
    // 前に作った・ほかで直した子(親と違う)
    await e.edit([{ key: 'task:c', kind: 'task', text: (await import('../model/files')).serializeTask({ ...kid, area: 'hobby', theme: 'ギター' }) }])
    expect(await alignKids(e, LATER)).toBe(true)
    expect(get(e, 'c')).toMatchObject({ area: 'university', theme: '線形代数', updated: '2026-12-17T13:00:00+09:00' })
    expect(await alignKids(e, LATER)).toBe(false)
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

const hobby: Repeat = {
  id: 'r1',
  title: 'ギター',
  section: 'hobbies',
  target_min: 180,
  goal: '1曲通して弾く',
  tier: 'sub',
  area: 'hobby',
  created: '2026-12-10T10:00:00+09:00',
  updated: '2026-12-10T10:00:00+09:00',
  body: '',
}

describe('繰り返しの詳細の中身', () => {
  it('開いたときの中身は繰り返しのとおり。目標は時間で出す。そのまま戻すと同じ', () => {
    const f = formFromRepeat(hobby)
    expect(f).toMatchObject({ mode: 'repeat', title: 'ギター', section: 'hobbies', targetHours: '3', goal: '1曲通して弾く', tier: 'sub', area: 'hobby' })
    expect(applyRepeatForm(hobby, f)).toEqual(hobby)
    expect([hoursText(90), hoursText(100), hoursText(undefined)]).toEqual(['1.5', '1.67', ''])
  })

  it('見出しを変えたら、合わない項目は書かない。hobbies をやめたら paused も消える', () => {
    const paused = { ...hobby, paused: true }
    let f = pickSection(formFromRepeat(paused), 'weekly')
    f = { ...f, days: toggleDay(toggleDay(f.days, 'sun'), 'tue') }
    const r = applyRepeatForm(paused, f)
    expect(r).toMatchObject({ section: 'weekly', days: ['tue', 'sun'] })
    for (const k of ['target_min', 'goal', 'tier', 'paused']) expect(k in r).toBe(false)
  })

  it('決まりを満たさないまま閉じたら(曜日なし・目標なし)、見出しまわりは前のまま。ほかの項目は残す', () => {
    const noDays = applyRepeatForm(hobby, { ...pickSection(formFromRepeat(hobby), 'weekly'), title: 'ベース' })
    expect(noDays).toMatchObject({ title: 'ベース', section: 'hobbies', target_min: 180, tier: 'sub' })
    const noTarget = applyRepeatForm(hobby, { ...formFromRepeat(hobby), targetHours: '', body: 'メモ' })
    expect(noTarget).toMatchObject({ section: 'hobbies', target_min: 180, body: 'メモ' })
  })

  it('保存の必須: repeat は題名と、weekly の曜日1つ以上・hobbies の週の目標時間。足りない欄ごとに理由', () => {
    const f = formFromRepeat(hobby)
    expect(repeatErrors(f)).toEqual({})
    expect(repeatErrors(pickSection(f, 'weekly'))).toEqual({ days: ERROR_TEXT.days })
    expect(repeatErrors({ ...f, targetHours: '' })).toEqual({ target: ERROR_TEXT.target })
    expect(repeatErrors({ ...f, targetHours: '0' })).toEqual({ target: ERROR_TEXT.target })
    expect(repeatErrors({ ...pickSection(f, 'weekly'), title: ' ' })).toEqual({ title: ERROR_TEXT.title, days: ERROR_TEXT.days })
    expect(hasErrors(repeatErrors(pickSection(f, 'everyday')))).toBe(false)
    expect(hasErrors(repeatErrors(pickSection(f, 'other')))).toBe(false)
  })

  it('保存の必須: task・subtask は題名だけ', () => {
    const f = formFromTask(base)
    expect(taskErrors(f)).toEqual({})
    expect(taskErrors({ ...f, title: '  ' })).toEqual({ title: ERROR_TEXT.title })
    expect(taskErrors({ ...f, do: undefined, due: undefined, area: undefined })).toEqual({})
  })

  it('開いたときから変えたかで、× のときに聞くかを決める', () => {
    const f = formFromTask(base)
    expect(sameForm(f, formFromTask(base))).toBe(true)
    expect(sameForm(f, { ...f, title: 'x' })).toBe(false)
    expect(sameForm(f, { ...f, body: f.body + ' ' })).toBe(false)
  })

  it('名前を空にしたら前の名前に戻す。休止中の区分は残る', () => {
    const paused = { ...hobby, paused: true }
    expect(applyRepeatForm(paused, { ...formFromRepeat(paused), title: ' ' })).toEqual(paused)
  })
})

describe('繰り返しを保存・休止・消す', () => {
  it('何も変えずに閉じたら書かない。変えたら updated だけ新しくする', async () => {
    const { e } = await setup()
    const r = await addRepeat(e, { title: 'ギター', section: 'hobbies', target_min: 180, area: 'hobby' }, NOW, 'r1')
    await e.push()
    expect(await saveRepeat(e, applyRepeatForm(r, formFromRepeat(r)), LATER)).toBe(false)
    expect(e.getDoc('repeat:r1')!.dirty).toBe(false)
    expect(await saveRepeat(e, applyRepeatForm(r, { ...formFromRepeat(r), targetHours: '4' }), LATER)).toBe(true)
    expect(parseRepeat(e.getDoc('repeat:r1')!.text!)).toMatchObject({ target_min: 240, created: '2026-12-17T12:00:00+09:00', updated: '2026-12-17T13:00:00+09:00' })
  })

  it('pause は hobbies だけ。休止しても区分は消えず、やめると前の区分のまま', async () => {
    const { e } = await setup()
    await addRepeat(e, { title: 'ギター', section: 'hobbies', target_min: 180, tier: 'sub' }, NOW, 'r1')
    await addRepeat(e, { title: '英語', section: 'everyday' }, NOW, 'r2')
    await setRepeatPaused(e, 'r1', true, LATER)
    await setRepeatPaused(e, 'r2', true, LATER)
    const get = (id: string) => repeatsOf(e).find((r) => r.id === id)!
    expect(get('r1')).toMatchObject({ paused: true, tier: 'sub' })
    expect('paused' in get('r2')).toBe(false)
    await setRepeatPaused(e, 'r1', false, LATER)
    expect(get('r1').tier).toBe('sub')
    expect('paused' in get('r1')).toBe(false)
  })

  it('delete: repeats/ のファイルはゴミ箱へ、done/ の記録は残す。元に戻すとまた出る', async () => {
    const { e, drive } = await setup()
    const r = await addRepeat(e, { title: '英語', section: 'everyday' }, NOW, 'r2')
    await checkRepeat(e, r, '2026-12-17')
    await e.push()
    expect(drive.find('repeats/r2.md')).toBeDefined()
    const text = await deleteRepeat(e, 'r2')
    await e.push()
    expect(drive.find('repeats/r2.md')).toBeUndefined()
    expect(repeatsOf(e)).toEqual([])
    expect(repeatDonesOf(e).map((d) => d.repeat)).toEqual(['r2'])
    expect(drive.find('done/2026-12/r2_2026-12-17.md')).toBeDefined()
    await restoreRepeat(e, 'r2', text)
    await e.push()
    expect(parseRepeat(drive.find('repeats/r2.md')!.text).title).toBe('英語')
  })

  it('送る前に元に戻したら、ゴミ箱へは送らない', async () => {
    const { e, drive } = await setup()
    await addRepeat(e, { title: '英語', section: 'everyday' }, NOW, 'r2')
    await e.push()
    const id = drive.find('repeats/r2.md')!.id
    const text = await deleteRepeat(e, 'r2')
    await restoreRepeat(e, 'r2', text)
    await e.push()
    expect(drive.find('repeats/r2.md')!.id).toBe(id)
  })
})

describe('種類(kind)はエリアが university・study のときだけ', () => {
  it('エリアを hobby・life・空にして save したら kind を消す。study なら残す', async () => {
    const { e, drive } = await setup()
    await addTask(e, { title: 'a', area: 'university', kind: 'exam' }, NOW, 'a')
    let t = get(e, 'a')
    await saveTask(e, applyForm(t, { ...formFromTask(t), area: 'study' }), LATER)
    expect(get(e, 'a')).toMatchObject({ area: 'study', kind: 'exam' })
    for (const area of ['life', undefined] as const) {
      await saveTask(e, { ...get(e, 'a'), kind: 'exam' }, LATER) // 前の状態に戻す
      t = get(e, 'a')
      await saveTask(e, applyForm(t, { ...formFromTask(t), area }), LATER)
      expect(get(e, 'a').kind).toBeUndefined()
    }
    await e.push()
    expect(drive.find('tasks/a.md')!.text).not.toMatch(/kind/)
  })

  it('開いている間にエリアを変えて戻したら、選んだ kind はそのまま', async () => {
    const { e } = await setup()
    await addTask(e, { title: 'a', area: 'university', kind: 'assignment' }, NOW, 'a')
    const t = get(e, 'a')
    const f = { ...formFromTask(t), area: 'hobby' as const }
    // 行が隠れても、フォームの中の kind は残る
    expect(f.kind).toBe('assignment')
    expect(applyForm(t, f).kind).toBeUndefined()
    expect(applyForm(t, { ...f, area: 'university' }).kind).toBe('assignment')
    expect(await saveTask(e, applyForm(t, { ...f, area: 'university' }), LATER)).toBe(false)
  })

  it('今あるファイルの合わない kind は、読むときはそのまま、そのタスクを save したときに消す(ほかのタスクは書き換えない)', async () => {
    const { e, drive } = await setup()
    drive.put('tasks/x.md', serializeTask({ ...base, id: 'x', area: 'life', theme: undefined, kind: 'exam' }))
    drive.put('tasks/y.md', serializeTask({ ...base, id: 'y', area: 'hobby', theme: undefined, kind: 'assignment' }))
    await e.sync()
    expect(get(e, 'x').kind).toBe('exam')
    // 何も直さずに save しても消える(詳細シートは合わない kind があれば save で書く)
    const t = get(e, 'x')
    expect(await saveTask(e, applyForm(t, formFromTask(t)), LATER)).toBe(true)
    await e.push()
    expect(parseTask(drive.find('tasks/x.md')!.text).kind).toBeUndefined()
    expect(parseTask(drive.find('tasks/y.md')!.text).kind).toBe('assignment')
  })

  it('追加: エリアが合わなければ kind を書かない', async () => {
    const { e } = await setup()
    expect((await addTask(e, { title: 'a', area: 'study', kind: 'exam' }, NOW, 'a')).kind).toBe('exam')
    expect((await addTask(e, { title: 'b', area: 'hobby', kind: 'exam' }, NOW, 'b')).kind).toBeUndefined()
    expect((await addTask(e, { title: 'c', kind: 'exam' }, NOW, 'c')).kind).toBeUndefined()
  })

  it('子は親のエリアで決める', async () => {
    const { e } = await setup()
    const p = await addTask(e, { title: '親', area: 'study' }, NOW, 'p')
    await addSubtask(e, p, '子', NOW, 'c')
    await saveTask(e, { ...get(e, 'c'), kind: 'exam' }, LATER)
    expect(get(e, 'c').kind).toBe('exam')
    // 親を university にしても kind は残る
    await saveTask(e, { ...get(e, 'p'), area: 'university' }, LATER)
    expect(get(e, 'c')).toMatchObject({ area: 'university', kind: 'exam' })
    // 親を life にしたら、子のエリアを書き換えるついでに kind も消す(閉じた子も)
    await addSubtask(e, get(e, 'p'), '子2', NOW, 'c2')
    await saveTask(e, { ...get(e, 'c2'), kind: 'assignment' }, LATER)
    await closeTask(e, 'c2', 'done', NOW)
    await saveTask(e, { ...get(e, 'p'), area: 'life' }, LATER)
    expect(get(e, 'c')).toMatchObject({ area: 'life' })
    expect(get(e, 'c').kind).toBeUndefined()
    expect(get(e, 'c2').kind).toBeUndefined()
  })

  it('別の端末で親のエリアが変わり、子を親に合わせて書き換えるときも、合わなくなる kind を消す', async () => {
    const { e, drive } = await setup()
    const at = '2026-12-17T10:00:00+09:00'
    const t = (p: Partial<Task>): Task => ({ id: 'x', title: 'x', status: 'todo', priority: 'soon', created: at, updated: at, body: '', ...p })
    drive.put('tasks/p.md', serializeTask(t({ id: 'p', title: '親', area: 'hobby' })))
    drive.put('tasks/c1.md', serializeTask(t({ id: 'c1', title: '子1', parent: 'p', area: 'study', kind: 'exam' })))
    drive.put('tasks/c2.md', serializeTask(t({ id: 'c2', title: '子2', parent: 'p', area: 'hobby', kind: 'exam' })))
    drive.put('tasks/q.md', serializeTask(t({ id: 'q', title: '親2', area: 'university' })))
    drive.put('tasks/c3.md', serializeTask(t({ id: 'c3', title: '子3', parent: 'q', area: 'study', kind: 'assignment' })))
    await e.sync()
    expect(await alignKids(e, LATER)).toBe(true)
    // エリアを書き換えた子: hobby になるので kind も消える
    expect(get(e, 'c1')).toMatchObject({ area: 'hobby' })
    expect(get(e, 'c1').kind).toBeUndefined()
    // エリアが親と同じで書き換えない子は、合わない kind でも読み込んだだけでは直さない
    expect(get(e, 'c2').kind).toBe('exam')
    // university に合わせる子の kind は残る
    expect(get(e, 'c3')).toMatchObject({ area: 'university', kind: 'assignment' })
  })
})

describe('進める日(詳細シート)', () => {
  const t = { ...base, do: undefined, progress: ['2026-12-10', '2026-12-26', '2026-12-30'], progressed: ['2026-12-10'] }
  it('過ぎた進める日は出さない。直したら残りだけになり、進めた日はそのまま', () => {
    const f = formFromTask(t, '2026-12-24')
    expect(f.progress).toEqual(['2026-12-26', '2026-12-30'])
    expect(applyForm(t, { ...f, progress: ['2026-12-30'] })).toMatchObject({ progress: ['2026-12-30'], progressed: ['2026-12-10'] })
    expect('progress' in applyForm(t, { ...f, progress: [] })).toBe(false)
  })
  it('子にも子だけの進める日を付けられる', () => {
    expect(subtaskFields({ ...subtaskForm('a'), progress: ['2026-12-26'] }, undefined).progress).toEqual(['2026-12-26'])
  })
})
