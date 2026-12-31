// ボタンの列と ⋯ の一覧: focus の題名の中身では、設定の4つに入れてあってもチェックを出さない
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MdBar, MdMore } from './MdBar'
import { MD_ACTIONS, type MdAction } from './mdEdit'
import { MD_NAMES } from './mdNames'
import type { MdTools } from './mdTools'

const tools: MdTools = { field: 'memo', title: false, active: [], usable: true, more: true, setMore: () => {}, run: () => {} }
const shown = (four: readonly MdAction[], omit: readonly MdAction[]) => {
  const html = renderToStaticMarkup(
    <>
      <MdBar tools={tools} items={four.filter((a) => !omit.includes(a))} more />
      <MdMore tools={tools} items={four} omit={omit} />
    </>,
  )
  return MD_ACTIONS.filter((a) => html.includes(`aria-label="${MD_NAMES[a].name}"`) || html.includes(`<span>${MD_NAMES[a].name}</span>`))
}

describe('ボタンの列', () => {
  it('omit に入れた記法は、4つからも ⋯ からも外れ、ほかは全部出る', () => {
    const rest = MD_ACTIONS.filter((a) => a !== 'check')
    expect(shown(['list', 'numbers', 'bold', 'link'], ['check'])).toEqual(rest)
    expect(shown(['check', 'numbers', 'bold', 'link'], ['check'])).toEqual(rest)
    expect(shown(['list', 'numbers', 'bold', 'link'], [])).toEqual([...MD_ACTIONS])
  })
})
