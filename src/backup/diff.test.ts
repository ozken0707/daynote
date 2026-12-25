import { describe, expect, it } from 'vitest'
import { serializeMemo, serializeRepeat, serializeTask } from '../model/files'
import type { Task } from '../model/types'
import type { Snapshot } from '../sync/engine'
import { keyFromPath, pathFor } from '../sync/docs'
import { compare, type DiffSection } from './diff'

const NOW = new Date('2027-03-18T12:00:00+09:00')
const OLD = '2027-03-10T10:00:00+09:00'
const T = (d: string) => `2027-${d}:00+09:00`

type F = { path: string; text: string; modifiedTime?: string }
const task = (id: string, o: Partial<Task> = {}): F => {
  const text = serializeTask({ id, title: id, status: 'todo', priority: 'soon', created: OLD, updated: OLD, body: '', ...o })
  return { path: pathFor('task', text), text }
}
const memo = (id: string, body: string, updated = OLD): F => ({ path: `memos/${id}.md`, text: serializeMemo({ id, created: OLD, updated, body }) })
const snap = (files: F[], unreadable: string[] = []): Snapshot => ({
  files: files.map((f) => ({ ...keyFromPath(f.path)!, ...f })),
  unreadable: unreadable.map((path) => ({ path, error: 'x' })),
})
const diff = (zip: F[], now: F[], bad?: string[]) => compare(zip, snap(now, bad), NOW)
const names = (s: DiffSection[]) => s.map((x) => [x.kind, x.rows.map((r) => r.title)])

describe('見出し', () => {
  it('同じなら何も出ない。updated・過ぎた進める日・項目の順だけの違いは無視する', () => {
    const a = task('a', { progress: ['2027-03-12', '2027-03-20'] })
    const b = task('a', { progress: ['2027-03-20'], updated: T('03-17T09:00') })
    expect(diff([a, memo('m', 'x')], [b, memo('m', 'x', T('03-17T09:00'))])).toEqual({ sections: [], count: 0, added: 0, broken: 0 })
    const reordered = { ...a, text: a.text.replace(/^(id: .*\n)(title: .*\n)/m, '$2$1') }
    expect(reordered.text).not.toBe(a.text)
    expect(diff([reordered], [a]).count).toBe(0)
    // これからの進める日は違いに出す
    expect(diff([task('a', { progress: ['2027-03-21'] })], [task('a')]).sections[0].rows[0].fields).toEqual([{ label: 'progress', now: 'なし', then: '3/21' }])
  })
  it('消えたもの・中身が違うもの・完了にしたもの・ファイルに分け、新しい順に並べる', () => {
    const zip = [
      task('dueが違う', { due: '2027-03-19' }),
      task('時刻が違う', { due: '2027-03-19', due_time: '18:00' }),
      task('終えた'),
      task('やめた'),
      task('戻した', { status: 'done', closed: T('03-10T12:00') }),
      memo('m', '消えたメモ\n2行目'),
      { path: 'focus.md', text: 'a\nb\n' },
    ]
    const now = [
      task('dueが違う', { due: '2027-03-26', updated: T('03-16T10:00') }),
      task('時刻が違う', { due: '2027-03-19', updated: T('03-17T10:00') }),
      task('終えた', { status: 'done', closed: T('03-17T12:00'), updated: T('03-17T12:00') }),
      task('やめた', { status: 'dropped', closed: T('03-17T13:00'), updated: T('03-17T13:00') }),
      task('戻した', { updated: T('03-15T10:00') }),
      { path: 'focus.md', text: 'a\n' },
    ]
    const d = diff(zip, now)
    expect(names(d.sections)).toEqual([
      ['gone', ['消えたメモ']],
      ['changed', ['時刻が違う', 'dueが違う', '戻した']],
      ['closed', ['やめた', '終えた']],
      ['files', ['focus']],
    ])
    expect(d.count).toBe(7)
    const changed = d.sections[1].rows.map((r) => r.fields)
    expect(changed).toEqual([
      [{ label: 'due', now: '3/19', then: '3/19 18:00' }],
      [{ label: 'due', now: '3/26', then: '3/19' }],
      [{ label: 'status', now: 'todo', then: 'done' }],
    ])
    expect(d.sections[0].rows[0]).toMatchObject({ note: 'メモ 2行', details: [{ then: '消えたメモ\n2行目' }] })
    expect(d.sections[3].rows[0]).toMatchObject({ fields: [{ label: '行', now: '1行', then: '2行' }], details: [{ now: 'a', then: 'a\nb' }] })
  })
  it('繰り返し・本文・知らない項目の違いも出す', () => {
    const rep = (o: object) => {
      const text = serializeRepeat({ id: 'r', title: '英単語', section: 'weekly', created: OLD, updated: OLD, body: '', ...o })
      return { path: 'repeats/r.md', text }
    }
    expect(diff([rep({ days: ['mon', 'wed', 'fri'] })], [rep({ days: ['mon', 'wed'] })]).sections[0].rows[0].fields).toEqual([{ label: 'days', now: 'mon wed', then: 'mon wed fri' }])
    const d = diff([task('a', { body: '1\n2', extra: { url: 'x' } })], [task('a', { body: '1\n2\n3' })])
    expect(d.sections[0].rows[0]).toMatchObject({ fields: [{ label: 'url', now: 'なし', then: 'x' }, { label: 'メモ', now: '3行', then: '2行' }], details: [{ now: '1\n2\n3', then: '1\n2' }] })
  })
})

describe('まとめて変わったもの', () => {
  const zip = Array.from({ length: 6 }, (_, i) => task(`t${i}`, { due: '2027-03-20' }))
  it('同じ分に5件以上なら分ける。4件なら分けない', () => {
    const now = (n: number) => zip.map((_, i) => task(`t${i}`, { updated: i < n ? T('03-17T14:02') : T(`03-16T1${i}:00`) }))
    expect(diff(zip, now(5)).sections.map((s) => [s.kind, s.at, s.rows.length])).toEqual([['bulk', '3/17 14:02', 5], ['changed', undefined, 1]])
    expect(diff(zip, now(4)).sections.map((s) => [s.kind, s.rows.length])).toEqual([['changed', 6]])
  })
  it('updated を変えずに書き換わっていたら、ドライブの更新日時で見る', () => {
    const now = zip.map((_, i) => ({ ...task(`t${i}`), modifiedTime: `2027-03-17T05:02:0${i}Z` }))
    expect(diff(zip, now).sections).toMatchObject([{ kind: 'bulk', at: '3/17 14:02' }])
  })
  it('まとめて完了にした分は closed のまま', () => {
    const now = zip.map((_, i) => task(`t${i}`, { due: '2027-03-20', status: 'done', closed: T('03-17T14:02'), updated: T('03-17T14:02') }))
    expect(diff(zip, now).sections.map((s) => [s.kind, s.rows.length])).toEqual([['closed', 6]])
  })
})

describe('親と子', () => {
  it('1つのまとまりにして、違うものだけを一緒に戻す', () => {
    const shut = { status: 'done', closed: T('03-17T12:00'), updated: T('03-17T12:00') } as const
    const zip = [task('親'), task('子1', { parent: '親' }), task('子2', { parent: '親' }), task('子3', { parent: '親' })]
    const d = diff(zip, [task('親', shut), task('子1', { parent: '親', ...shut }), task('子2', { parent: '親' })])
    expect(d.count).toBe(1)
    expect(d.sections).toMatchObject([{ kind: 'closed', rows: [{ title: '親', kids: { count: 2, only: false } }] }])
    expect(d.sections[0].rows[0].items.map((i) => i.key)).toEqual(['task:親', 'task:子1', 'task:子3'])
  })
  it('子だけ違うときも親の名前で1行。親が無くなっていれば gone', () => {
    const zip = [task('親'), task('子', { parent: '親', due: '2027-03-19' })]
    expect(diff(zip, [task('親'), task('子', { parent: '親' })]).sections).toMatchObject([
      { kind: 'changed', rows: [{ title: '親', fields: [], kids: { count: 1, only: true }, details: [{ title: '子', now: 'due なし', then: 'due 3/19' }] }] },
    ])
    expect(diff(zip, []).sections).toMatchObject([{ kind: 'gone', rows: [{ title: '親', kids: { count: 1, only: false } }] }])
  })
})

describe('戻さないもの', () => {
  it('あとから足したものは件数だけ。繰り返しの完了の記録は数えない', () => {
    const now = [task('a'), task('b'), memo('m', 'x'), { path: 'done/2027-03/r_2027-03-17.md', text: '---\nrepeat: r\ntitle: r\ndate: 2027-03-17\n---\n' }]
    expect(diff([task('a')], now)).toMatchObject({ count: 0, added: 2 })
  })
  it('今のファイルが読めなければ、理由を付けて選べなくする(gone には出さない)', () => {
    const d = diff([task('a'), task('親'), task('子', { parent: '親' })], [task('親', { due: '2027-03-30' })], ['tasks/a.md', 'tasks/子.md'])
    expect(d.sections.map((s) => s.kind)).toEqual(['changed'])
    expect(d.sections[0].rows.map((r) => [r.title, !!r.blocked])).toEqual([['親', true], ['a', true]])
  })
  it('zip の中の壊れたファイルは除いて数える', () => {
    const noClosed = task('b').text.replace('status: todo', 'status: done')
    expect(diff([{ path: 'tasks/a.md', text: 'こわれた' }, { path: 'done/2027-03/b.md', text: noClosed }], [])).toMatchObject({ count: 0, broken: 2 })
  })
})

it('Finder で作り直した zip(1段深い・濁点の組み方が違う)も同じにくらべる', () => {
  const a = task('がぎ')
  const z = { path: `daynote-2027-03-15/${a.path}`.normalize('NFD'), text: a.text }
  expect(diff([z], [a]).count).toBe(0)
  expect(diff([z], [{ ...a, path: a.path.normalize('NFD') }])).toMatchObject({ count: 0, added: 0 })
})
