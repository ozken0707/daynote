import { describe, expect, it } from 'vitest'
import { serializeFocus } from '../model/focus'
import { parseMemo, parseRepeat, parseRepeatDone, parseTask, serializeRepeatDone, serializeTask } from '../model/files'
import type { RepeatDone } from '../model/types'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addMemo, addRepeat, addTask, addTheme, checkRepeat, closeTask, deleteMemo, reopenTask, repeatDonesOf, repeatOrderOf, saveAreaOrder, saveRepeatOrder, saveTaskOrder, saveThemeOrder, taskOrderOf, tasksOf, themesOf, uncheckRepeat } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-17T12:00:00+09:00')

async function device(drive: FakeDrive, now = () => NOW) {
  const store = new MemoryStore()
  const e = new SyncEngine(store, drive, { now })
  await e.init()
  return { e, store }
}

describe('はじめての同期', () => {
  it('daynote と中のフォルダを作る', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    for (const name of ['tasks', 'done', 'repeats', 'memos', 'inbox']) expect(drive.find(name)?.folder).toBe(true)
    expect(e.getState().lastError).toBeUndefined()
  })
  it('daynote が2つあれば止まる', async () => {
    const drive = new FakeDrive()
    await drive.createFolder('daynote', 'root')
    await drive.createFolder('daynote', 'root')
    const { e } = await device(drive)
    await e.sync()
    expect(e.getState().rootConflict).toHaveLength(2)
    expect(e.getState().lastError).toMatch(/2 つ/)
  })
})

describe('追加・完了・取り消し', () => {
  it('追加は tasks/、完了で done/YYYY-MM/ へ移し、取り消しで戻す(同じファイルのまま)', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const t = await addTask(e, '接続テスト', NOW)
    expect(e.pendingCount()).toBe(1)
    await e.push()
    expect(e.pendingCount()).toBe(0)
    const fileId = drive.find(`tasks/${t.id}.md`)!.id

    await closeTask(e, t.id, 'done', NOW)
    await e.push()
    expect(drive.find(`tasks/${t.id}.md`)).toBeUndefined()
    const moved = drive.find(`done/2026-12/${t.id}.md`)!
    expect(moved.id).toBe(fileId)
    expect(parseTask(moved.text).status).toBe('done')
    expect(parseTask(moved.text).closed).toBe('2026-12-17T12:00:00+09:00')

    await reopenTask(e, t.id, NOW)
    await e.push()
    expect(drive.find(`tasks/${t.id}.md`)!.id).toBe(fileId)
    expect(parseTask(drive.find(`tasks/${t.id}.md`)!.text).closed).toBeUndefined()
    expect(drive.paths().filter((p) => p.startsWith('done/'))).toEqual([])
  })

  it('親を完了にすると残りの子も完了、取り消すと同時に閉じた子だけ戻る', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const p = await addTask(e, '親', NOW)
    const mk = async (title: string) => {
      const c = await addTask(e, title, NOW)
      await e.edit([{ key: `task:${c.id}`, kind: 'task', text: serializeTask({ ...c, parent: p.id }) }])
      return c
    }
    const early = await mk('先に完了した子')
    const late = await mk('残っていた子')
    await closeTask(e, early.id, 'done', new Date('2026-12-17T11:00:00+09:00'))
    await closeTask(e, p.id, 'done', NOW)
    const st = () => Object.fromEntries(tasksOf(e).map((t) => [t.title, t.status]))
    expect(st()).toEqual({ 親: 'done', 先に完了した子: 'done', 残っていた子: 'done' })
    await reopenTask(e, p.id, NOW)
    expect(st()).toEqual({ 親: 'todo', 先に完了した子: 'done', 残っていた子: 'todo' })
    expect(late.id).toBeTruthy()
  })

  it('夜中(1/1 02:00)に完了したら前の月のフォルダ', async () => {
    const drive = new FakeDrive()
    const at = new Date('2027-01-01T02:00:00+09:00')
    const { e } = await device(drive, () => at)
    await e.sync()
    const t = await addTask(e, '大晦日の続き', at)
    await closeTask(e, t.id, 'done', at)
    await e.sync()
    expect(drive.find(`done/2026-12/${t.id}.md`)).toBeDefined()
  })
})

describe('追加シートから追加', () => {
  it('選んだ項目を全部 tasks/ のファイルに書いて送る。空の項目は書かない', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const t = await addTask(
      e,
      { title: ' 第11回 レポート ', priority: 'essential', do: '2026-12-17', due: '2026-12-24', due_time: '13:00', area: 'university', theme: '複素解析(演習)', kind: 'assignment', body: '教科書 p.40' },
      NOW,
      '20261217-1200-abcd',
    )
    await e.push()
    const file = drive.find('tasks/20261217-1200-abcd.md')!
    expect(parseTask(file.text)).toEqual({
      id: '20261217-1200-abcd',
      title: '第11回 レポート',
      status: 'todo',
      priority: 'essential',
      do: '2026-12-17',
      due: '2026-12-24',
      due_time: '13:00',
      area: 'university',
      theme: '複素解析(演習)',
      kind: 'assignment',
      created: '2026-12-17T12:00:00+09:00',
      updated: '2026-12-17T12:00:00+09:00',
      body: '教科書 p.40',
    })
    expect(t.id).toBe('20261217-1200-abcd')

    const bare = await addTask(e, { title: 'メモ画面から', body: '  ' }, NOW)
    expect(Object.keys(bare).sort()).toEqual(['body', 'created', 'id', 'priority', 'status', 'title', 'updated'])
    expect(bare.priority).toBe('soon')
  })
  it('締切の日付がなければ時刻は書かない', async () => {
    const { e } = await device(new FakeDrive())
    const t = await addTask(e, { title: 'a', due_time: '09:00' }, NOW)
    expect(t.due_time).toBeUndefined()
  })
})

describe('追加シートから繰り返しを追加', () => {
  it('repeats/ にファイルを作る。見出しに合わない項目は書かない', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    await addRepeat(
      e,
      { title: 'ギター', section: 'hobbies', days: ['mon'], target_min: 180, goal: ' 1曲通して弾く ', area: 'hobby', theme: 'ギター', body: '' },
      NOW,
      'r1',
    )
    await addRepeat(e, { title: '筋トレ', section: 'weekly', days: ['sun', 'tue'], target_min: 60, tier: 'sub', goal: 'x' }, NOW, 'r2')
    await addRepeat(e, { title: '英語', section: 'everyday', days: ['mon'] }, NOW, 'r3')
    await e.push()
    const r1 = parseRepeat(drive.find('repeats/r1.md')!.text)
    expect(r1).toEqual({
      id: 'r1',
      title: 'ギター',
      section: 'hobbies',
      target_min: 180,
      goal: '1曲通して弾く',
      tier: 'main',
      area: 'hobby',
      theme: 'ギター',
      created: '2026-12-17T12:00:00+09:00',
      updated: '2026-12-17T12:00:00+09:00',
      body: '',
    })
    const r2 = parseRepeat(drive.find('repeats/r2.md')!.text)
    expect(r2.days).toEqual(['tue', 'sun'])
    expect([r2.target_min, r2.tier, r2.goal]).toEqual([undefined, undefined, undefined])
    expect(parseRepeat(drive.find('repeats/r3.md')!.text).days).toBeUndefined()
  })
})

describe('テーマを足す', () => {
  it('エリアの最後に足して themes.yaml を送る。同じエリアに同じ名前があれば足さない', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    expect(await addTheme(e, 'university', ' 線形代数 ')).toBe('線形代数')
    expect(await addTheme(e, 'university', '論理回路')).toBe('論理回路')
    await e.push()
    expect(drive.find('themes.yaml')!.text).toBe('university:\n  - 線形代数\n  - 論理回路\n')

    expect(await addTheme(e, 'university', '線形代数')).toBe('線形代数')
    expect(e.pendingCount()).toBe(0)
    // ほかのエリアなら同じ名前でも足す
    expect(await addTheme(e, 'life', '線形代数')).toBe('線形代数')
    expect(themesOf(e)).toEqual({ university: ['線形代数', '論理回路'], study: [], hobby: [], life: ['線形代数'], order: ['university', 'study', 'hobby', 'life'] })
    expect(await addTheme(e, 'hobby', '   ')).toBeNull()
  })
})

describe('その日だけ型の繰り返し', () => {
  it('完了で done/YYYY-MM/id_日付.md を作り、取り消すとゴミ箱へ送る', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    await checkRepeat(e, { id: 'r01', title: '筋トレ' }, '2026-12-17')
    await checkRepeat(e, { id: 'r01', title: '筋トレ' }, '2026-12-17') // 2回押しても1つ
    await e.push()
    expect(drive.find('done/2026-12/r01_2026-12-17.md')).toBeDefined()
    expect(repeatDonesOf(e).map((d) => [d.repeat, d.date])).toEqual([['r01', '2026-12-17']])
    await uncheckRepeat(e, 'r01', '2026-12-17')
    await e.push()
    expect(drive.find('done/2026-12/r01_2026-12-17.md')).toBeUndefined()
    expect(repeatDonesOf(e)).toEqual([])
  })
})

describe('変わったファイルだけ読む', () => {
  it('2回目の同期では、変わっていなければ中身を読まない', async () => {
    const drive = new FakeDrive()
    const a = await device(drive)
    await a.e.sync()
    await addTask(a.e, '1', NOW)
    await addTask(a.e, '2', NOW)
    await a.e.push()

    const b = await device(drive)
    await b.e.sync()
    expect(tasksOf(b.e).map((t) => t.title).sort()).toEqual(['1', '2'])
    const before = drive.reads
    await b.e.sync()
    expect(drive.reads).toBe(before)

    const t = tasksOf(a.e)[0]
    drive.touch(`tasks/${t.id}.md`, serializeTask({ ...t, title: '手で直した', updated: '2026-12-17T13:00:00+09:00' }))
    await b.e.sync()
    expect(drive.reads).toBe(before + 1)
    expect(tasksOf(b.e).find((x) => x.id === t.id)!.title).toBe('手で直した')
  })

  it('done/ は今月と先月だけ読む', async () => {
    const drive = new FakeDrive()
    const old = new Date('2026-10-10T12:00:00+09:00')
    const a = await device(drive, () => old)
    await a.e.sync()
    const t = await addTask(a.e, '10月に終えた', old)
    await closeTask(a.e, t.id, 'done', old)
    const u = await addTask(a.e, '11月に終えた', old)
    await closeTask(a.e, u.id, 'done', new Date('2026-11-20T12:00:00+09:00'))
    await a.e.push()

    const b = await device(drive)
    await b.e.sync()
    expect(tasksOf(b.e).map((x) => x.title)).toEqual(['11月に終えた'])
  })
})

describe('2台がオフラインで直したとき', () => {
  async function twoDevices() {
    const drive = new FakeDrive()
    const pc = await device(drive)
    await pc.e.sync()
    const t = await addTask(pc.e, '元の名前', NOW)
    await pc.e.push()
    const phone = await device(drive)
    await phone.e.sync()
    return { drive, pc: pc.e, phone: phone.e, t }
  }

  it('タスクは updated が後のほうを残す', async () => {
    const { drive, pc, phone, t } = await twoDevices()
    drive.offline = true
    const edit = async (e: SyncEngine, title: string, updated: string) =>
      e.edit([{ key: `task:${t.id}`, kind: 'task', text: serializeTask({ ...t, title, updated }) }])
    await edit(pc, 'PCで直した(後)', '2026-12-17T12:10:00+09:00')
    await edit(phone, 'スマホで直した(先)', '2026-12-17T12:05:00+09:00')
    await pc.push()
    expect(pc.pendingCount()).toBe(1)
    drive.offline = false
    await phone.sync()
    await pc.sync()
    await phone.sync()
    for (const e of [pc, phone]) expect(tasksOf(e)[0].title).toBe('PCで直した(後)')
    expect(parseTask(drive.find(`tasks/${t.id}.md`)!.text).title).toBe('PCで直した(後)')
  })

  it('片方で完了・もう片方で編集: 後の操作が残り、置き場所もそれに合う', async () => {
    const { drive, pc, phone, t } = await twoDevices()
    await phone.edit([{ key: `task:${t.id}`, kind: 'task', text: serializeTask({ ...t, title: '直した', updated: '2026-12-17T12:05:00+09:00' }) }])
    await closeTask(pc, t.id, 'done', new Date('2026-12-17T12:10:00+09:00'))
    await pc.push()
    await phone.sync()
    expect(tasksOf(phone)[0].status).toBe('done')
    expect(drive.find(`done/2026-12/${t.id}.md`)).toBeDefined()
    expect(drive.find(`tasks/${t.id}.md`)).toBeUndefined()
  })

  it('趣味の時間は log を両方残す', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive)).e
    await pc.sync()
    const done: RepeatDone = { repeat: 'r1', title: 'ギター', date: '2026-12-17', log: [{ at: '2026-12-17T08:00:00+09:00', min: 30 }], body: '' }
    const key = 'repeatDone:r1_2026-12-17'
    await pc.edit([{ key, kind: 'repeatDone', text: serializeRepeatDone(done) }])
    await pc.push()
    const phone = (await device(drive)).e
    await phone.sync()

    await pc.edit([{ key, kind: 'repeatDone', text: serializeRepeatDone({ ...done, log: [...done.log!, { at: '2026-12-17T20:00:00+09:00', min: 45 }] }) }])
    await phone.edit([{ key, kind: 'repeatDone', text: serializeRepeatDone({ ...done, log: [...done.log!, { at: '2026-12-17T21:00:00+09:00', min: 15 }] }) }])
    await pc.push()
    await phone.sync()
    await pc.sync()
    const mins = (e: SyncEngine) => parseRepeatDone(e.getDoc(key)!.text!).log!.map((l) => l.min)
    expect(mins(phone)).toEqual([30, 45, 15])
    expect(mins(pc)).toEqual([30, 45, 15])
    expect(drive.paths()).toContain('done/2026-12/r1_2026-12-17.md')
  })

  it('2台がそれぞれ同じ日の完了を作ったら、1つに合わせて残りはゴミ箱へ', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive)).e
    const phone = (await device(drive)).e
    await pc.sync()
    await phone.sync()
    const key = 'repeatDone:r1_2026-12-17'
    const mk = (at: string, min: number) => serializeRepeatDone({ repeat: 'r1', title: 'ギター', date: '2026-12-17', log: [{ at, min }], body: '' })
    await pc.edit([{ key, kind: 'repeatDone', text: mk('2026-12-17T08:00:00+09:00', 30) }])
    await phone.edit([{ key, kind: 'repeatDone', text: mk('2026-12-17T09:00:00+09:00', 20) }])
    await pc.push()
    await phone.push()
    expect(drive.paths().filter((p) => p.endsWith('r1_2026-12-17.md'))).toHaveLength(2)
    await pc.sync()
    expect(drive.paths().filter((p) => p.endsWith('r1_2026-12-17.md'))).toHaveLength(1)
    expect(parseRepeatDone(pc.getDoc(key)!.text!).log!.map((l) => l.min)).toEqual([30, 20])
  })

  it('focus の上の行は、まとめて後から直したほう', async () => {
    const drive = new FakeDrive()
    let clock = NOW
    const pc = (await device(drive, () => clock)).e
    await pc.sync()
    await pc.edit([{ key: 'focus', kind: 'focus', text: serializeFocus({ top: ['最初'], topics: [] }) }])
    await pc.push()
    clock = new Date('2026-12-18T12:00:00+09:00') // ドライブの時計(2026-12-17 09:00 台)より後
    await pc.edit([{ key: 'focus', kind: 'focus', text: serializeFocus({ top: ['PCで後から'], topics: [] }) }])
    drive.touch('focus.md', serializeFocus({ top: ['先にほかで'], topics: [] }))
    await pc.sync()
    expect(drive.find('focus.md')!.text).toBe('PCで後から\n')
  })
})

describe('focus.md が2つできたとき', () => {
  it('どちらかにある題名を全部残し、同じ題名は後から直したほうにして1つにする', async () => {
    const drive = new FakeDrive()
    const [pc, phone] = [(await device(drive)).e, (await device(drive)).e]
    await pc.sync()
    await phone.sync()
    await pc.edit([{ key: 'focus', kind: 'focus', text: '# 一\n先\n\n# 二\n先\n' }])
    await phone.edit([{ key: 'focus', kind: 'focus', text: '# 一\n後\n\n# 三\n後\n' }])
    await pc.push()
    await phone.push()
    expect(drive.paths().filter((p) => p.endsWith('focus.md'))).toHaveLength(2)
    await pc.sync()
    await pc.push()
    await phone.sync()
    await phone.push()
    await pc.sync()
    expect(drive.paths().filter((p) => p.endsWith('focus.md'))).toHaveLength(1)
    expect(phone.getDoc('focus')!.text).toBe(pc.getDoc('focus')!.text)
    expect(pc.getDoc('focus')!.text).toBe('# 一\n後\n\n# 二\n先\n\n# 三\n後\n')
  })
})

describe('消すのと足す・直すがぶつかったら、足した・直したほうを残す', () => {
  it('ドライブで消されたが手元で直していた → 作り直す', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const m = await addMemo(e, '題名', NOW)
    await e.push()
    await drive.trash(drive.find(`memos/${m.id}.md`)!.id)
    await e.edit([{ key: `memo:${m.id}`, kind: 'memo', text: `---\nid: ${m.id}\ncreated: ${m.created}\nupdated: 2026-12-17T12:30:00+09:00\n---\n題名\n直した\n` }])
    await e.sync()
    expect(parseMemo(drive.find(`memos/${m.id}.md`)!.text).body).toBe('題名\n直した')
  })
  it('手元で消したがドライブで直されていた → 消さずに残す', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const m = await addMemo(e, '題名', NOW)
    await e.push()
    await deleteMemo(e, m.id)
    drive.touch(`memos/${m.id}.md`, `---\nid: ${m.id}\ncreated: ${m.created}\nupdated: 2026-12-17T12:30:00+09:00\n---\nほかで直した\n`)
    await e.sync()
    expect(drive.find(`memos/${m.id}.md`)).toBeDefined()
    expect(e.getDoc(`memo:${m.id}`)!.text).toContain('ほかで直した')
    expect(e.pendingCount()).toBe(0)
  })
  it('ふつうに消すとドライブのゴミ箱へ。ゴミ箱から戻すとまた出る', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const m = await addMemo(e, '消すメモ', NOW)
    await e.push()
    const id = drive.find(`memos/${m.id}.md`)!.id
    await deleteMemo(e, m.id)
    await e.push()
    expect(drive.items.get(id)!.trashed).toBe(true)
    expect(e.getDoc(`memo:${m.id}`)).toBeUndefined()
    drive.restore(id)
    await e.sync()
    expect(e.getDoc(`memo:${m.id}`)?.text).toContain('消すメモ')
  })
  it('ほかの端末で消されたら、手元からも消える', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const m = await addMemo(e, 'x', NOW)
    await e.push()
    await drive.trash(drive.find(`memos/${m.id}.md`)!.id)
    await e.sync()
    expect(e.getDoc(`memo:${m.id}`)).toBeUndefined()
  })
})

describe('送れないとき', () => {
  it('トークンが切れていたら送れていない変更として持ち、取り直したあとで送る', async () => {
    const drive = new FakeDrive()
    const { e, store } = await device(drive)
    await e.sync()
    drive.expired = true
    await addTask(e, '切れている間に足した', NOW)
    await e.push()
    expect(e.pendingCount()).toBe(1)
    expect(e.getState().lastError).toBeUndefined()

    // アプリを閉じて開き直しても、端末に残っている
    const again = new SyncEngine(store, drive, { now: () => NOW })
    await again.init()
    expect(again.pendingCount()).toBe(1)
    drive.expired = false
    await again.sync()
    expect(again.pendingCount()).toBe(0)
    expect(drive.paths().some((p) => p.startsWith('tasks/'))).toBe(true)
  })
  it('オフラインでも追加・完了ができ、つながったら送る', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    drive.offline = true
    const t = await addTask(e, 'オフライン', NOW)
    await closeTask(e, t.id, 'done', NOW)
    await e.push()
    expect(e.pendingCount()).toBe(1)
    expect(e.getState().lastError).toMatch(/fetch/)
    drive.offline = false
    await e.push()
    expect(drive.find(`done/2026-12/${t.id}.md`)).toBeDefined()
  })
})

describe('読めないファイル', () => {
  it('一覧に名前を出し、上書きしない', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await e.sync()
    const t = await addTask(e, 'x', NOW)
    await e.push()
    drive.touch(`tasks/${t.id}.md`, '---\nid: x\nstatus: doing\n---\n')
    await e.edit([{ key: `task:${t.id}`, kind: 'task', text: serializeTask({ ...t, title: '手元で直した', updated: '2026-12-17T13:00:00+09:00' }) }])
    await e.sync()
    expect(e.getState().unreadable.map((u) => u.path)).toEqual([`tasks/${t.id}.md`])
    expect(drive.find(`tasks/${t.id}.md`)!.text).toContain('doing')
    expect(e.pendingCount()).toBe(1)
  })
})

describe('繰り返しの並び', () => {
  it('並べ替えると repeat-order.yaml に書き、2台でぶつかったらファイル全体で後から直したほう', async () => {
    const drive = new FakeDrive()
    let clock = NOW
    const pc = (await device(drive, () => clock)).e
    await pc.sync()
    expect(await saveRepeatOrder(pc, 'everyday', [])).toBe(false)
    await addRepeat(pc, { title: 'a', section: 'everyday' }, NOW, 'ra')
    await addRepeat(pc, { title: 'b', section: 'everyday' }, NOW, 'rb')
    expect(await saveRepeatOrder(pc, 'everyday', ['rb', 'ra'])).toBe(true)
    await pc.push()
    expect(drive.find('repeat-order.yaml')!.text).toBe('everyday:\n  - rb\n  - ra\n')
    expect(repeatOrderOf(pc).everyday).toEqual(['rb', 'ra'])
    // 繰り返しのファイルには並びを書かない
    expect(drive.find('repeats/ra.md')!.text).not.toMatch(/order/)

    clock = new Date('2026-12-18T12:00:00+09:00')
    await saveRepeatOrder(pc, 'everyday', ['ra', 'rb'])
    drive.touch('repeat-order.yaml', 'everyday:\n  - rb\n  - ra\n')
    await pc.sync()
    expect(drive.find('repeat-order.yaml')!.text).toBe('everyday:\n  - ra\n  - rb\n')
  })
})

describe('繰り返しの並びが置き換わったとき', () => {
  it('もう1台の後からの直しに負けたら、手元の前の中身を添えて知らせる', async () => {
    const drive = new FakeDrive()
    // ドライブの時計より前に直したことにする
    const pc = (await device(drive, () => new Date('2026-12-10T12:00:00+09:00'))).e
    await pc.sync()
    await addRepeat(pc, { title: 'a', section: 'everyday' }, NOW, 'ra')
    await addRepeat(pc, { title: 'b', section: 'everyday' }, NOW, 'rb')
    await saveRepeatOrder(pc, 'everyday', ['ra', 'rb'])
    await pc.push()
    const got: [string, string][] = []
    pc.onReplaced((kind, mine) => got.push([kind, mine]))
    await saveRepeatOrder(pc, 'everyday', ['rb', 'ra'])
    drive.touch('repeat-order.yaml', 'everyday:\n  - ra\n  - rb\n') // 手元の直しより後
    await pc.sync()
    expect(got).toEqual([['repeatOrder', 'everyday:\n  - rb\n  - ra\n']])
    expect(repeatOrderOf(pc).everyday).toEqual(['ra', 'rb'])
  })
})

describe('タスクの並び', () => {
  it('並べ替えると task-order.yaml に書き、2台でぶつかったらファイル全体で後から直したほう', async () => {
    const drive = new FakeDrive()
    let clock = NOW
    const pc = (await device(drive, () => clock)).e
    await pc.sync()
    await addTask(pc, 'a', NOW, '20261215-1200-aaaa')
    await addTask(pc, 'b', NOW, '20261215-1200-bbbb')
    expect(await saveTaskOrder(pc, ['20261215-1200-bbbb', '20261215-1200-aaaa'])).toBe(true)
    // 同じ並びなら書かない
    expect(await saveTaskOrder(pc, ['20261215-1200-bbbb', '20261215-1200-aaaa'])).toBe(false)
    await pc.push()
    expect(drive.find('task-order.yaml')!.text).toBe('- 20261215-1200-bbbb\n- 20261215-1200-aaaa\n')
    // タスクのファイルには並びを書かない
    expect(drive.find('tasks/20261215-1200-aaaa.md')!.text).not.toMatch(/order/)

    // こちらが後から直した → こちらを残す
    clock = new Date('2026-12-18T12:00:00+09:00')
    await saveTaskOrder(pc, ['20261215-1200-aaaa', '20261215-1200-bbbb'])
    drive.touch('task-order.yaml', '- 20261215-1200-bbbb\n- 20261215-1200-aaaa\n')
    await pc.sync()
    expect(drive.find('task-order.yaml')!.text).toBe('- 20261215-1200-aaaa\n- 20261215-1200-bbbb\n')
  })

  it('もう1台の後からの直しに負けたら、手元の前の中身を添えて知らせる', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive, () => new Date('2026-12-10T12:00:00+09:00'))).e
    await pc.sync()
    await addTask(pc, 'a', NOW, '20261215-1200-aaaa')
    await addTask(pc, 'b', NOW, '20261215-1200-bbbb')
    await saveTaskOrder(pc, ['20261215-1200-bbbb', '20261215-1200-aaaa'])
    await pc.push()
    const got: [string, string][] = []
    pc.onReplaced((kind, mine) => got.push([kind, mine]))
    await saveTaskOrder(pc, ['20261215-1200-aaaa', '20261215-1200-bbbb'])
    drive.touch('task-order.yaml', '- 20261215-1200-bbbb\n- 20261215-1200-aaaa\n') // 手元の直しより後
    await pc.sync()
    expect(got).toEqual([['taskOrder', '- 20261215-1200-aaaa\n- 20261215-1200-bbbb\n']])
    expect(taskOrderOf(pc)).toEqual(['20261215-1200-bbbb', '20261215-1200-aaaa'])
  })
})

describe('エリアとテーマの並び', () => {
  it('並べ替えると themes.yaml に書く(エリアはキーの順、テーマは並びの順)。同じ並びなら書かない', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive)).e
    await pc.sync()
    await addTheme(pc, 'university', '線形代数')
    await addTheme(pc, 'university', '英語')
    await addTheme(pc, 'study', 'TOEIC')
    expect(await saveThemeOrder(pc, 'university', ['英語', '線形代数'])).toBe(true)
    expect(await saveThemeOrder(pc, 'university', ['英語', '線形代数'])).toBe(false)
    expect(await saveAreaOrder(pc, ['study', 'life', 'university', 'hobby'])).toBe(true)
    expect(await saveAreaOrder(pc, ['study', 'life', 'university', 'hobby'])).toBe(false)
    await pc.push()
    expect(drive.find('themes.yaml')!.text).toBe('study:\n  - TOEIC\nlife: []\nuniversity:\n  - 英語\n  - 線形代数\nhobby: []\n')
    expect(themesOf(pc).order).toEqual(['study', 'life', 'university', 'hobby'])
  })

  it('並べ替えの間に足したテーマは消さない', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive)).e
    await pc.sync()
    await addTheme(pc, 'hobby', 'a')
    await addTheme(pc, 'hobby', 'b')
    await addTheme(pc, 'hobby', 'c')
    await saveThemeOrder(pc, 'hobby', ['b', 'a', 'gone'])
    expect(themesOf(pc).hobby).toEqual(['b', 'a', 'c'])
  })

  it('もう1台の後からの直しに負けたら、テーマとして知らせ、並びはもう1台のもの', async () => {
    const drive = new FakeDrive()
    const pc = (await device(drive, () => new Date('2026-12-10T12:00:00+09:00'))).e
    await pc.sync()
    await addTheme(pc, 'university', '英語')
    await pc.push()
    const got: string[] = []
    pc.onReplaced((kind) => got.push(kind))
    await saveAreaOrder(pc, ['life', 'hobby', 'study', 'university'])
    drive.touch('themes.yaml', 'hobby: []\nuniversity:\n  - 英語\n') // 手元の直しより後
    await pc.sync()
    expect(got).toEqual(['themes'])
    // 書いていない study・life は、最初の順ですぐ前のエリアのあと
    expect(themesOf(pc).order).toEqual(['hobby', 'life', 'university', 'study'])
  })
})
