// 繰り返しの子タスクと、途中まで(partial/YYYY-MM/)。仕様書「繰り返しの子タスク」「繰り返しの途中まで」
import { describe, expect, it } from 'vitest'
import { applyRepeatForm, addKid, formFromRepeat, sameForm } from '../detail/form'
import { parseRepeat, parseRepeatPartial, serializeRepeat, serializeRepeatDone, serializeRepeatPartial } from '../model/files'
import { mergeKids } from '../model/merge'
import type { Kid, Repeat } from '../model/types'
import { check, keyFromPath, pathFor } from './docs'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { checkRepeat, newKidId, pauseRepeat, repeatDonesOf, repeatPartialsOf, repeatsOf, saveKidOrder, saveRepeat, toggleKid, uncheckRepeat } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-18T10:00:00+09:00')
const DAY = '2026-12-18'
const KIDS: Kid[] = [
  { id: '0a01', title: 'スクワット' },
  { id: '0a02', title: '腕立て' },
  { id: '0a03', title: '腹筋' },
]
const PLAIN = `---
id: r1
title: 筋トレ
section: everyday
pauses:
  - from: 2026-12-01
    to: 2026-12-03
area: life
created: 2026-11-01T00:00:00+09:00
updated: 2026-11-01T00:00:00+09:00
---
メモ
`
const repeat = (o: Partial<Repeat> = {}): Repeat => ({ ...parseRepeat(PLAIN), kids: KIDS, ...o })
const partial = (ids: string[], date = DAY, id = 'r1') => serializeRepeatPartial({ repeat: id, title: '筋トレ', date, kids: KIDS.filter((k) => ids.includes(k.id)), body: '' })
const done = (date = DAY) => serializeRepeatDone({ repeat: 'r1', title: '筋トレ', date, body: '' })

async function device(drive: FakeDrive, now = () => NOW, store = new MemoryStore()) {
  const e = new SyncEngine(store, drive, { now })
  await e.init()
  await e.sync()
  return e
}
async function setup(files: [string, string][] = [], r = repeat()) {
  const drive = new FakeDrive()
  await drive.createFolder('daynote', 'root')
  drive.put('repeats/r1.md', serializeRepeat(r))
  for (const [path, text] of files) drive.put(path, text)
  return { drive, e: await device(drive) }
}
const PATH = `partial/2026-12/r1_${DAY}.md`
const idsOf = (e: SyncEngine, date = DAY) => repeatPartialsOf(e).find((p) => p.date === date)?.kids.map((k) => k.id)
const onDrive = (d: FakeDrive) => {
  const text = d.find(PATH)?.text
  return text && parseRepeatPartial(text).kids.map((k) => k.id).sort()
}

describe('ファイル', () => {
  it('kids の無い繰り返しは、読んで書いても1字も変わらない', () => {
    expect(serializeRepeat(parseRepeat(PLAIN))).toBe(PLAIN)
    expect('kids' in parseRepeat(PLAIN)).toBe(false)
  })
  it('kids は pauses のあと area の前に、id と title の並びで書く。空なら書かない', () => {
    const text = serializeRepeat(repeat({ kids: KIDS.slice(0, 1) }))
    expect(text).toBe(PLAIN.replace('area: life\n', 'kids:\n  - id: 0a01\n    title: スクワット\narea: life\n'))
    expect(serializeRepeat(parseRepeat(text))).toBe(text)
    expect(serializeRepeat(repeat({ kids: [] }))).toBe(PLAIN)
  })
  it('数に見える id も、字のまま往復する', () => {
    const kids = ['0123', '1234', '12e3', '0000'].map((id) => ({ id, title: id }))
    expect(parseRepeat(serializeRepeat(repeat({ kids }))).kids).toEqual(kids)
  })
  it('途中まで: 往復・置き場所・名前。知らない項目は残す。形が違えば読めない', () => {
    const text = partial(['0a01', '0a03'])
    expect(text).toBe('---\nrepeat: r1\ntitle: 筋トレ\ndate: 2026-12-18\nkids:\n  - id: 0a01\n    title: スクワット\n  - id: 0a03\n    title: 腹筋\n---\n')
    expect(serializeRepeatPartial(parseRepeatPartial(text))).toBe(text)
    expect(pathFor('repeatPartial', text)).toBe(PATH)
    expect(keyFromPath(PATH)).toEqual({ key: `repeatPartial:r1_${DAY}`, kind: 'repeatPartial' })
    expect(keyFromPath('partial/2026-12/x.md')).toBeNull()
    const more = text.replace('kids:', 'mood: good\nkids:')
    expect(serializeRepeatPartial(parseRepeatPartial(more))).toContain('mood: good')
    expect(() => check('repeatPartial', text.replace('  - id: 0a01\n    title', '  - title'))).toThrow('id')
  })
  it('足す子の id は4文字の小文字の16進数で、重ならない', () => {
    expect(newKidId([])).toMatch(/^[0-9a-f]{4}$/)
    const ids = ['0a01', '0a02', 'beef']
    expect(newKidId(KIDS, () => ids.shift()!)).toBe('beef')
  })
})

describe('子を押す', () => {
  it('子を終えると partial/ に書き、外して0件になったら消す。親は完了にしない。フォルダは最初に書くときに作る', async () => {
    const { drive, e } = await setup()
    expect([...drive.items.values()].some((i) => i.name === 'partial')).toBe(false)
    await toggleKid(e, 'r1', '0a02', DAY)
    await e.push()
    expect(drive.find(PATH)!.text).toBe(partial(['0a02']))
    for (const id of ['0a01', '0a03']) await toggleKid(e, 'r1', id, DAY)
    expect(idsOf(e)).toEqual(['0a02', '0a01', '0a03'])
    expect(repeatDonesOf(e)).toEqual([])
    for (const id of ['0a01', '0a02', '0a03']) await toggleKid(e, 'r1', id, DAY)
    await e.push()
    expect(drive.find(PATH)).toBeUndefined()
    expect(e.pendingCount()).toBe(0)
  })
  it('親を押す・取り消すは done/ だけ。取り消すと、先に終えた子だけが残る', async () => {
    const { drive, e } = await setup([[PATH, partial(['0a01'])]])
    const before = drive.find(PATH)!.modified
    await checkRepeat(e, repeat(), DAY)
    await e.push()
    expect(drive.find(`done/2026-12/r1_${DAY}.md`)!.text).toBe(done())
    await uncheckRepeat(e, 'r1', DAY)
    await e.push()
    expect(drive.find(PATH)!.modified).toBe(before)
    expect(idsOf(e)).toEqual(['0a01'])
    expect(repeatDonesOf(e)).toEqual([])
  })
  it('親が完了のときに子を外すと、親の完了を取り消し、ほかの全部が残る。書くのは1回。もう一度押しても親は完了にならない', async () => {
    const { drive, e } = await setup([[`done/2026-12/r1_${DAY}.md`, done()]])
    let edits = 0
    const edit = e.edit.bind(e)
    e.edit = (c) => (edits++, edit(c))
    await toggleKid(e, 'r1', '0a02', DAY)
    expect(edits).toBe(1)
    expect([idsOf(e), repeatDonesOf(e)]).toEqual([['0a01', '0a03'], []])
    await toggleKid(e, 'r1', '0a02', DAY)
    await e.push()
    expect(repeatDonesOf(e)).toEqual([])
    expect(onDrive(drive)).toEqual(['0a01', '0a02', '0a03'])
    expect(drive.find(`done/2026-12/r1_${DAY}.md`)).toBeUndefined()
  })
  it('子が1つだけの親が完了のときに外すと、途中までは作らない', async () => {
    const { e } = await setup([[`done/2026-12/r1_${DAY}.md`, done()]], repeat({ kids: KIDS.slice(0, 1) }))
    await toggleKid(e, 'r1', '0a01', DAY)
    expect([repeatPartialsOf(e), repeatDonesOf(e)]).toEqual([[], []])
  })
  it('もう繰り返しから外した子の分だけが残るなら、ファイルごと消す。無い子を押しても何もしない', async () => {
    const { e } = await setup([[PATH, partial(['0a01', '0a03'])]], repeat({ kids: KIDS.slice(0, 2) }))
    await toggleKid(e, 'r1', '0a03', DAY)
    expect(idsOf(e)).toEqual(['0a01', '0a03'])
    await toggleKid(e, 'r1', '0a01', DAY)
    expect(repeatPartialsOf(e)).toEqual([])
  })
  it('途中まで終えた日に pause しても、partial は変わらない', async () => {
    const { e } = await setup([[PATH, partial(['0a01'])]], repeat({ pauses: undefined }))
    await pauseRepeat(e, 'r1', undefined, NOW)
    expect(idsOf(e)).toEqual(['0a01'])
  })
})

describe('2台で合わせる', () => {
  const two = async (start: string[] | null) => {
    const { drive, e: a } = await setup(start ? [[PATH, partial(start)]] : [])
    return { drive, a, b: await device(drive) }
  }
  const both = async (a: SyncEngine, b: SyncEngine) => {
    for (const e of [a, b, a, b]) await e.sync()
    expect(idsOf(a)?.slice().sort()).toEqual(idsOf(b)?.slice().sort())
    expect([a.pendingCount(), b.pendingCount()]).toEqual([0, 0])
    return idsOf(a)?.slice().sort()
  }
  it('別々の子を終えたら両方残る(ファイルが無いところから・あるところから)', async () => {
    for (const start of [null, ['0a03']]) {
      const { drive, a, b } = await two(start)
      await toggleKid(a, 'r1', '0a01', DAY)
      await toggleKid(b, 'r1', '0a02', DAY)
      const all = ['0a01', '0a02', ...(start ?? [])]
      expect(await both(a, b)).toEqual(all)
      expect(onDrive(drive)).toEqual(all)
      expect(drive.paths().filter((p) => p.startsWith('partial/'))).toEqual([PATH])
    }
  })
  it('片方で外した子は外す。同じ子を両方で終えたら1つ', async () => {
    const { a, b } = await two(['0a01', '0a02'])
    await toggleKid(a, 'r1', '0a01', DAY)
    await toggleKid(a, 'r1', '0a03', DAY)
    await toggleKid(b, 'r1', '0a03', DAY)
    expect(await both(a, b)).toEqual(['0a02', '0a03'])
  })
  it('片方で全部外し、もう片方で別の子を足したら、足した子だけが残る(どちらが先に送っても)', async () => {
    for (const first of ['外す', '足す']) {
      const { drive, a, b } = await two(['0a01'])
      await toggleKid(a, 'r1', '0a01', DAY)
      await toggleKid(b, 'r1', '0a02', DAY)
      expect(await (first === '外す' ? both(a, b) : both(b, a))).toEqual(['0a02'])
      expect(onDrive(drive)).toEqual(['0a02'])
    }
  })
  it('両方で全部外したら消える', async () => {
    const { drive, a, b } = await two(['0a01', '0a02'])
    for (const e of [a, b]) for (const id of ['0a01', '0a02']) await toggleKid(e, 'r1', id, DAY)
    expect(await both(a, b)).toBeUndefined()
    expect(drive.find(PATH)).toBeUndefined()
    // 1つずつ外して、合わせると0件
    const t = await two(['0a01', '0a02'])
    await toggleKid(t.a, 'r1', '0a01', DAY)
    await toggleKid(t.b, 'r1', '0a02', DAY)
    expect(await both(t.a, t.b)).toBeUndefined()
    expect(t.drive.find(PATH)).toBeUndefined()
  })
  it('親の完了と子の完了が別の端末から来たら、両方のファイルが残る', async () => {
    const { a, b } = await two(null)
    await checkRepeat(a, repeat(), DAY)
    await toggleKid(b, 'r1', '0a01', DAY)
    expect(await both(a, b)).toEqual(['0a01'])
    for (const e of [a, b]) expect(repeatDonesOf(e)).toHaveLength(1)
  })
  it('合わせた中身は、どちらの端末で合わせても同じ', () => {
    expect(mergeKids(KIDS.slice(0, 2), KIDS.slice(1), KIDS.slice(0, 1)).map((k) => k.id)).toEqual(['0a02', '0a03'])
  })
  it('kids がぶつかったら、繰り返しごと後から直したほう', async () => {
    const { a, b } = await two(null)
    await saveKidOrder(a, 'r1', ['0a03', '0a02', '0a01'], new Date('2026-12-18T11:00:00+09:00'))
    await saveKidOrder(b, 'r1', ['0a02', '0a01', '0a03'], new Date('2026-12-18T12:00:00+09:00'))
    await both(a, b)
    for (const e of [a, b]) expect(repeatsOf(e)[0].kids!.map((k) => k.id)).toEqual(['0a02', '0a01', '0a03'])
  })
})

describe('読む範囲とフォルダ', () => {
  it('開くだけではフォルダを作らず、今月と先月だけ読む', async () => {
    const { drive, e } = await setup([
      ['partial/2026-12/r1_2026-12-01.md', partial(['0a01'], '2026-12-01')],
      ['partial/2026-11/r1_2026-11-01.md', partial(['0a01'], '2026-11-01')],
      ['partial/2026-10/r1_2026-10-01.md', partial(['0a01'], '2026-10-01')],
    ])
    expect(repeatPartialsOf(e).map((p) => p.date).sort()).toEqual(['2026-11-01', '2026-12-01'])
    const empty = await setup()
    await empty.e.sync()
    expect([...empty.drive.items.values()].some((i) => i.name === 'partial')).toBe(false)
    expect(drive.writes).toBeGreaterThan(0)
  })
  it('同じ名前のフォルダが2つずつあっても、両方読む(今月も、先月より前も)', async () => {
    const drive = new FakeDrive()
    const root = await drive.createFolder('daynote', 'root')
    drive.put('repeats/r1.md', serializeRepeat(repeat()))
    for (const d of ['04', '05']) {
      const top = await drive.createFolder('partial', root.id)
      for (const m of ['2026-12', '2026-10']) await drive.create((await drive.createFolder(m, top.id)).id, `r1_${m}-${d}.md`, partial(['0a01'], `${m}-${d}`))
    }
    const store = new MemoryStore()
    const e = await device(drive, () => NOW, store)
    expect(repeatPartialsOf(e).map((p) => p.date).sort()).toEqual(['2026-12-04', '2026-12-05'])
    await e.readDoneMonth('r1', '2026-10', false)
    expect([...e.doneMonth('r1', '2026-10', false).partials].sort()).toEqual(['2026-10-04', '2026-10-05'])
    expect(e.oldestLogMonth()).toBe('2026-10')
    // 開き直したすぐあと(一覧を取る前)でも覚えている
    const again = new SyncEngine(store, drive, { now: () => NOW })
    await again.init()
    expect(again.oldestLogMonth()).toBe('2026-10')
    expect(await again.readDoneMonth('r1', '2026-10', false).then(() => again.doneMonth('r1', '2026-10', false).partials.size)).toBe(2)
  })
  it('朝4時をまたいで月が変わっても、押した日の月のフォルダに置く', async () => {
    const drive = new FakeDrive()
    await drive.createFolder('daynote', 'root')
    drive.put('repeats/r1.md', serializeRepeat(repeat()))
    const e = await device(drive, () => new Date('2027-01-01T02:00:00+09:00'))
    await toggleKid(e, 'r1', '0a01', '2026-12-31')
    await e.push()
    expect(drive.find('partial/2026-12/r1_2026-12-31.md')).toBeDefined()
  })
  it('写し(バックアップ)に、古い月も入る。同じものを2度作らずに直せる', async () => {
    const old = 'partial/2026-09/r1_2026-09-03.md'
    const { drive, e } = await setup([[old, partial(['0a01'], '2026-09-03')], [PATH, partial(['0a02'])]])
    const snap = await e.snapshot()
    expect(snap.files.filter((f) => f.kind === 'repeatPartial').map((f) => f.path).sort()).toEqual([old, PATH])
    await e.adopt(snap.files)
    await e.edit([{ key: 'repeatPartial:r1_2026-09-03', kind: 'repeatPartial', text: partial(['0a02'], '2026-09-03') }])
    await e.push()
    expect(drive.paths().filter((p) => p === old)).toHaveLength(1)
    expect(drive.find(old)!.text).toBe(partial(['0a02'], '2026-09-03'))
  })
  it('ログアウトすると、覚えたフォルダも消す', async () => {
    const { e } = await setup([['partial/2026-09/r1_2026-09-03.md', partial(['0a01'], '2026-09-03')]])
    expect(e.oldestLogMonth()).toBe('2026-09')
    await e.reset()
    expect(e.oldestLogMonth()).toBeUndefined()
  })
})

describe('並べ替えと詳細シート', () => {
  it('動かしたまとまりの場所だけを入れ替える。変わらなければ書かない', async () => {
    const { e } = await setup()
    expect(await saveKidOrder(e, 'r1', ['0a03', '0a01'], NOW)).toBe(true)
    expect(repeatsOf(e)[0].kids!.map((k) => k.id)).toEqual(['0a03', '0a02', '0a01'])
    expect(await saveKidOrder(e, 'r1', ['0a03', '0a01'], NOW)).toBe(false)
  })
  it('足す・名前を直す・外すが save で入り、undo で戻る。変えなければ書かない', async () => {
    const { e } = await setup()
    const r = repeatsOf(e)[0]
    const form = formFromRepeat(r)
    expect(sameForm(form, formFromRepeat(r))).toBe(true)
    expect(await saveRepeat(e, applyRepeatForm(r, form), NOW)).toBeNull()
    const [a, , c] = form.kids!
    const next = addKid({ ...form, kids: [{ ...a, title: ' 深いスクワット ' }, { ...c, title: '  ' }], kidText: ' 背筋 ' }, 'beef')
    expect([next.kidText, sameForm(next, form)]).toEqual(['', false])
    const undo = await saveRepeat(e, applyRepeatForm(r, next), NOW)
    expect(repeatsOf(e)[0].kids).toEqual([{ id: '0a01', title: '深いスクワット' }, { id: 'beef', title: '背筋' }])
    await undo!(NOW)
    expect(repeatsOf(e)[0].kids).toEqual(KIDS)
  })
  it('打ちかけの字は save で足し、変更として数える。空白だけなら足さない', () => {
    const r = repeat()
    const typed = { ...formFromRepeat(r), kidText: '背筋' }
    expect(sameForm(typed, formFromRepeat(r))).toBe(false)
    expect(applyRepeatForm(r, typed).kids!.map((k) => k.title)).toEqual([...KIDS.map((k) => k.title), '背筋'])
    expect(applyRepeatForm(r, { ...typed, kidText: '  ' }).kids).toEqual(KIDS)
  })
  it('全部外したら kids ごと無くなる。hobbies に変えても子は残し、打ちかけの字は足さない', () => {
    const r = repeat()
    expect('kids' in applyRepeatForm(r, { ...formFromRepeat(r), kids: [] })).toBe(false)
    const hobby = applyRepeatForm(r, { ...formFromRepeat(r), section: 'hobbies', targetHours: '2', kidText: '背筋' })
    expect([hobby.section, hobby.kids]).toEqual(['hobbies', KIDS])
  })
})
