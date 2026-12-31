import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown } from '../memo/mdParse'
import { MD_BLOCKS, MD_INLINE } from './markdownExamples'

describe('設定の markdown(書ける形の例)', () => {
  it('行の中の飾りの例は、どれも飾りとして読める(字のままにならない)', () => {
    expect(MD_INLINE.map((s) => parseInline(s)[0].t)).toEqual(['b', 'i', 's', 'code', 'a', 'a'])
  })

  it('行の形の例は、それぞれの形として読める', () => {
    expect(MD_BLOCKS.map((s) => parseMarkdown(s).map((b) => b.type).join(','))).toEqual(['h,h', 'ul', 'ul', 'ol', 'ul', 'quote', 'code', 'p,hr,p'])
    const nested = parseMarkdown(MD_BLOCKS[2])[0]
    expect(nested.type === 'ul' && nested.items.map((i) => i.kids?.length)).toEqual([1])
    const tasks = parseMarkdown(MD_BLOCKS[4])[0]
    expect(tasks.type === 'ul' && tasks.items.map((i) => i.checked)).toEqual([false, true])
  })
})

describe('方眼が光る色', () => {
  it('progress・check・section・day のどれも、アイコンと同じ青(--accent)の1色', async () => {
    const fsName = 'node:fs'
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: URL, enc: 'utf8'): string }
    const src = fs.readFileSync(new URL('../today/motion.ts', import.meta.url), 'utf8')
    const pushes = src.split('\n').filter((l) => l.includes('fxs.push('))
    expect(pushes).toHaveLength(4)
    for (const l of pushes) expect(l).toContain("color: cssVar('--accent')")
    const tokens = fs.readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')
    expect(tokens).toContain('--accent: #2f5f9e;')
  })
})
