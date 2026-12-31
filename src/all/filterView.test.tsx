// 絞り込みの札・シートの形と、someday を開いて出すときのたたみ
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Calendar } from '../add/parts'
import { useFold } from '../list/useFold'
import type { Themes } from '../model/types'
import { foldKey } from './build'
import { NO_FILTER, tagsOf, type Filter } from './filter'
import { FilterTags } from './FilterTags'

const TODAY = '2026-12-26'
const THEMES: Themes = { order: ['university', 'study', 'hobby', 'life'], university: ['複素解析'], study: [], hobby: [], life: [] }
const tags = (p: Partial<Filter>) =>
  renderToStaticMarkup(<FilterTags tags={tagsOf({ ...NO_FILTER, ...p }, THEMES, TODAY)} onChange={() => {}} onOpen={() => {}} />)

describe('札', () => {
  it('無ければ段ごと出さない。clear は2つ以上のときだけ', () => {
    expect(tags({})).toBe('')
    expect(tags({ priority: ['soon'] })).not.toContain('clear')
    expect(tags({ priority: ['soon'], kind: ['exam'] })).toContain('clear')
    // エリアの札を省いて1つになれば clear も出さない
    expect(tags({ area: ['university'], theme: [{ area: 'university', name: '複素解析' }] })).not.toContain('clear')
  })
  it('× の読み上げ', () => {
    expect(tags({ theme: [{ area: 'university', name: '複素解析' }] })).toContain('aria-label="複素解析 の絞り込みを外す"')
  })
})

describe('someday を選んでいる間のたたみ', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('端末の覚えが「閉じている」でも開いて始め、覚えは書き換えない', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => '1', setItem })
    const Probe = ({ temporary }: { temporary: boolean }) => <>{String(useFold(foldKey('someday'), { closedByDefault: true, temporary }).closed)}</>
    expect(renderToStaticMarkup(<Probe temporary />)).toBe('false')
    expect(renderToStaticMarkup(<Probe temporary={false} />)).toBe('true')
    expect(setItem).not.toHaveBeenCalled()
  })
})

describe('カレンダー', () => {
  const disabled = (past?: boolean) => (renderToStaticMarkup(<Calendar today={TODAY} values={[]} onPick={() => {}} past={past} />).match(/disabled=""/g) ?? []).length
  it('絞り込みでは過ぎた日と過ぎた月も選べる。ほかは今までどおり', () => {
    expect(disabled(true)).toBe(0)
    // 1〜25日と、前の月へ戻るボタン
    expect(disabled()).toBe(26)
  })
})
