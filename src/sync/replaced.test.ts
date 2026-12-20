import { describe, expect, it } from 'vitest'
import type { Repeat } from '../model/types'
import { REPLACED_TEXT, shownOrderChanged, shownTaskOrderChanged } from './replaced'

const r = (id: string, p: Partial<Repeat> = {}): Repeat => ({ id, title: id, section: 'everyday', created: `2026-12-01T00:00:0${id.length}+09:00`, updated: '2026-12-01T00:00:00+09:00', body: '', ...p })

describe('並び順が別の端末の内容に入れ替わったときの帯', () => {
  const reps = [r('a'), r('b'), r('c'), r('w1', { section: 'weekly' }), r('w2', { section: 'weekly' })]
  it('文', () => {
    expect(REPLACED_TEXT.repeatOrder).toBe('並び順を別の端末の内容に合わせました')
  })
  it('出ている行の並びが変わるときだけ', () => {
    const before = 'everyday:\n  - a\n  - b\n  - c\nweekly:\n  - w1\n  - w2\n'
    // weekly だけ入れ替わったが、画面に weekly が1つしか出ていない → 変わらない
    expect(shownOrderChanged([{ id: 'a' }, { id: 'b' }, { id: 'w1' }], reps, before, 'everyday:\n  - a\n  - b\n  - c\nweekly:\n  - w2\n  - w1\n')).toBe(false)
    // 出ている a・b の順が入れ替わる → 変わる
    expect(shownOrderChanged([{ id: 'a' }, { id: 'b' }], reps, before, 'everyday:\n  - b\n  - a\n  - c\n')).toBe(true)
    // 出ていない c だけ動いた → 変わらない
    expect(shownOrderChanged([{ id: 'a' }, { id: 'b' }], reps, before, 'everyday:\n  - c\n  - a\n  - b\n')).toBe(false)
  })
  it('今日画面の未完了と完了はまとまりごとにくらべる', () => {
    const before = 'everyday:\n  - a\n  - b\n'
    const after = 'everyday:\n  - b\n  - a\n'
    expect(shownOrderChanged([{ id: 'a', group: 'todo' }, { id: 'b', group: 'done' }], reps, before, after)).toBe(false)
    expect(shownOrderChanged([{ id: 'a', group: 'todo' }, { id: 'b', group: 'todo' }], reps, before, after)).toBe(true)
  })
})

describe('タスクの並び順が置き換わったとき', () => {
  const a = { id: 'a', created: '2026-12-01T00:00:00+09:00' }
  const b = { id: 'b', created: '2026-12-01T00:00:01+09:00' }
  const c = { id: 'c', created: '2026-12-01T00:00:02+09:00' }
  it('帯の文は繰り返しと同じ', () => {
    expect(REPLACED_TEXT.taskOrder).toBe('並び順を別の端末の内容に合わせました')
  })
  it('今見ている範囲の並びが変わったときだけ知らせる', () => {
    // a と b が同じ範囲に出ている
    expect(shownTaskOrderChanged([['a', 'b']], [a, b, c], '- a\n- b\n', '- b\n- a\n')).toBe(true)
    // 画面に出ていない c の位置だけが変わった
    expect(shownTaskOrderChanged([['a', 'b']], [a, b, c], '- a\n- b\n- c\n', '- c\n- a\n- b\n')).toBe(false)
    // 何も出ていない
    expect(shownTaskOrderChanged([], [a, b], '- a\n- b\n', '- b\n- a\n')).toBe(false)
    // 読めない中身なら知らせる
    expect(shownTaskOrderChanged([['a', 'b']], [a, b], '- a\n', 'x: [')).toBe(true)
  })
})
