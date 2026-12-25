import { describe, expect, it } from 'vitest'
import { makeTopSheet } from './topSheet'

/** 並んでいるシート。closing は閉じる動きの途中(数えない) */
function stack(...names: string[]) {
  const sheets = names.map((name) => ({ name, closing: false }))
  const top = makeTopSheet(() => sheets.filter((s) => !s.closing).map((s) => s.name))
  return { top, close: (name: string) => (sheets.find((s) => s.name === name)!.closing = true) }
}

describe('Esc と ⌘Enter を受けるシート', () => {
  it('詳細シートだけなら詳細シート', () => {
    expect(stack('detail').top({})).toBe('detail')
  })
  it('記録が重なっている間は記録。記録が閉じたら(閉じる途中も)、次のキーから詳細シート', () => {
    const { top, close } = stack('detail', 'log')
    expect(top({})).toBe('log')
    close('log')
    expect(top({})).toBe('detail')
  })
  it('1回のキーの途中で記録が閉じても、そのキーは詳細シートが受けない', () => {
    const { top, close } = stack('detail', 'log')
    const key = {}
    expect(top(key)).toBe('log')
    close('log')
    expect(top(key)).toBe('log')
  })
  it('設定の上に詳細シート、その上に記録', () => {
    expect(stack('settings', 'detail').top({})).toBe('detail')
    expect(stack('settings', 'detail', 'log').top({})).toBe('log')
  })
  it('1つも開いていなければ無い', () => {
    expect(stack().top({})).toBeUndefined()
  })
})
