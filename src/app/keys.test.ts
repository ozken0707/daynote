// パソコンのキー操作: 一覧の Control+N・T・W・A・M と、シートの ⌘(Ctrl)+Enter
import { describe, expect, it } from 'vitest'
import { confirmKey, isSaveKey, isTypingTarget, KEY_GUIDE, listKey, mdKey, saveKeyPresses, type KeyLike } from './keys'

const key = (k: string, o: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  code: /^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : undefined,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...o,
})
const free = { typing: false, sheetOpen: false }

describe('一覧のキー', () => {
  it('Control+N で追加、Control+T・W・A・M で今日・week・すべて・メモ', () => {
    expect(['n', 't', 'w', 'a', 'm'].map((k) => listKey(key(k, { ctrlKey: true }), free))).toEqual(['add', 'today', 'week', 'all', 'memo'])
  })
  it('Control+W は、字を打っている間とシートが開いている間は反応しない。⌘+W も受けない', () => {
    const w = key('w', { ctrlKey: true })
    expect(listKey(w, { typing: true, sheetOpen: false })).toBeNull()
    expect(listKey(w, { typing: false, sheetOpen: true })).toBeNull()
    expect(listKey(key('w', { metaKey: true }), free)).toBeNull()
  })
  it('N だけ・⌘+N・Control+shift+N・Control+option+N では反応しない', () => {
    expect(listKey(key('n'), free)).toBeNull()
    expect(listKey(key('n', { metaKey: true }), free)).toBeNull()
    expect(listKey(key('n', { ctrlKey: true, metaKey: true }), free)).toBeNull()
    expect(listKey(key('N', { ctrlKey: true, shiftKey: true }), free)).toBeNull()
    expect(listKey(key('n', { ctrlKey: true, altKey: true }), free)).toBeNull()
    expect(listKey(key('x', { ctrlKey: true }), free)).toBeNull()
  })
  it('字を打てる所にカーソルがある・シートが開いている・変換中・押しっぱなしの2回目以降は反応しない', () => {
    const n = key('n', { ctrlKey: true })
    expect(listKey(n, { typing: true, sheetOpen: false })).toBeNull()
    expect(listKey(n, { typing: false, sheetOpen: true })).toBeNull()
    expect(listKey({ ...n, isComposing: true }, free)).toBeNull()
    expect(listKey({ ...n, repeat: true }, free)).toBeNull()
  })
  it('日本語入力がオンで key が字でなくても、キーの場所(KeyN)で読む', () => {
    expect(listKey(key('ｎ', { ctrlKey: true, code: 'KeyN' }), free)).toBe('add')
    expect(listKey(key('Process', { ctrlKey: true, code: 'KeyM' }), free)).toBe('memo')
  })
})

describe('打つ欄の記法のキー', () => {
  it('Mac は ⌘B・⌘I・⌘K だけ。Control では受けない', () => {
    expect(['b', 'i', 'k', 'u'].map((k) => mdKey(key(k, { metaKey: true }), true))).toEqual(['bold', 'italic', 'link', null])
    expect(mdKey(key('b', { ctrlKey: true }), true)).toBeNull()
    expect(mdKey(key('b', { ctrlKey: true, metaKey: true }), true)).toBeNull()
  })
  it('Mac 以外は Ctrl', () => {
    expect(mdKey(key('k', { ctrlKey: true }), false)).toBe('link')
    expect(mdKey(key('k', { metaKey: true }), false)).toBeNull()
  })
  it('shift・option が一緒、変換中、押しっぱなしでは反応しない', () => {
    for (const o of [{ shiftKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { repeat: true }]) expect(mdKey(key('b', { metaKey: true, ...o }), true)).toBeNull()
  })
})

describe('消しますか・変更を捨てますかの窓', () => {
  it('Esc は cancel、⌘(Ctrl)+Enter は何も起こさない。Enter だけ・Tab はボタンに任せる', () => {
    expect(confirmKey(key('Escape'))).toBe('cancel')
    expect(confirmKey(key('Enter', { metaKey: true }))).toBe('ignore')
    expect(confirmKey(key('Enter', { ctrlKey: true, repeat: true }))).toBe('ignore')
    expect(confirmKey(key('Enter'))).toBeNull()
    expect(confirmKey(key('Tab'))).toBeNull()
  })
})

describe('シートの ⌘(Ctrl)+Enter', () => {
  it('⌘+Enter と Control+Enter で save。Enter だけ・option 付きでは反応しない', () => {
    expect(isSaveKey(key('Enter', { metaKey: true }))).toBe(true)
    expect(isSaveKey(key('Enter', { ctrlKey: true }))).toBe(true)
    expect(isSaveKey(key('Enter'))).toBe(false)
    expect(isSaveKey(key('Enter', { metaKey: true, altKey: true }))).toBe(false)
  })
  it('日本語の変換中(Safari の確定の keyCode 229 も)と押しっぱなしでは反応しない', () => {
    expect(isSaveKey(key('Enter', { metaKey: true, isComposing: true }))).toBe(false)
    expect(isSaveKey(key('Enter', { metaKey: true, keyCode: 229 }))).toBe(false)
    expect(isSaveKey(key('Enter', { metaKey: true, repeat: true }))).toBe(false)
  })
})

describe('字を打てる所', () => {
  const el = (tagName: string, o: Record<string, unknown> = {}) => ({ tagName, ...o }) as unknown as Element
  it('入力欄・メモ欄・選ぶ欄・字を直せる所', () => {
    expect(isTypingTarget(el('INPUT', { type: 'text' }))).toBe(true)
    expect(isTypingTarget(el('INPUT', { type: 'time' }))).toBe(true)
    expect(isTypingTarget(el('TEXTAREA'))).toBe(true)
    expect(isTypingTarget(el('SELECT'))).toBe(true)
    expect(isTypingTarget(el('DIV', { isContentEditable: true }))).toBe(true)
  })
  it('ボタン・四角・何も無いは打てる所ではない', () => {
    expect(isTypingTarget(el('BUTTON'))).toBe(false)
    expect(isTypingTarget(el('INPUT', { type: 'checkbox' }))).toBe(false)
    expect(isTypingTarget(el('BODY', { isContentEditable: false }))).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})

it('設定の keys のページ: lists(一覧の画面)・sheets(シートの中)・writing(打つ欄)に分けて並べる', () => {
  expect(KEY_GUIDE.map((g) => [g.heading, g.keys.map((k) => `${k.keys} ${k.name}`)])).toEqual([
    ['lists', ['⌃N add', '⌃T today', '⌃W week', '⌃A all', '⌃M memo']],
    ['sheets', ['⌘↩ save', 'esc close']],
    ['writing', ['⌘B bold', '⌘I italic', '⌘K link', '⇥ indent', '⇧⇥ outdent']],
  ])
})

describe('⌘(Ctrl)+Enter で save を押すか', () => {
  it('必須の欄が欠けていても押す(save を押したときと同じく赤い字が出る)', () => {
    expect(saveKeyPresses({ hasButton: true, disabled: false, confirming: false })).toBe(true)
  })
  it('押せないボタン(追加シートの題名が空)・捨てるかを聞いている間・save が無いシートでは押さない', () => {
    expect(saveKeyPresses({ hasButton: true, disabled: true, confirming: false })).toBe(false)
    expect(saveKeyPresses({ hasButton: true, disabled: false, confirming: true })).toBe(false)
    expect(saveKeyPresses({ hasButton: false, disabled: false, confirming: false })).toBe(false)
  })
})
