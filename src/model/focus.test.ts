import { describe, expect, it } from 'vitest'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { focusOf, saveFocus } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { NO_FOCUS, parseFocus, readFocus, sameFocus, serializeFocus } from './focus'
import type { Focus } from './types'

/** 中身を1つだけ持つ focus にして、書いて読んだ中身 */
const round = (body: string) => parseFocus(serializeFocus({ top: ['上'], topics: [{ title: '題', body }, { title: '次', body: '後ろ' }] }))
const same = (body: string) => expect(round(body)).toEqual({ top: ['上'], topics: [{ title: '題', body }, { title: '次', body: '後ろ' }] })

describe('focus.md を読む', () => {
  it('今の形のファイル(空の行なし)を読み、書いて、もう一度読むと同じ', () => {
    const text = '早く寝る\n# 大学\n単位を落とさない\n# 趣味\n毎日ギター\n'
    const f = parseFocus(text)
    expect(f).toEqual({ top: ['早く寝る'], topics: [{ title: '大学', body: '単位を落とさない' }, { title: '趣味', body: '毎日ギター' }] })
    expect(serializeFocus(f)).toBe('早く寝る\n\n# 大学\n単位を落とさない\n\n# 趣味\n毎日ギター\n')
    expect(parseFocus(serializeFocus(f))).toEqual(f)
    expect(sameFocus(text, serializeFocus(f))).toBe(true)
  })

  it('中身の空の行と字下げは残し、前後の空の行と行の終わりの空白は落とす', () => {
    expect(parseFocus('# a\n\n  \n一  \n\n\t- 二\n\n\n# b\n').topics).toEqual([{ title: 'a', body: '一\n\n\t- 二' }, { title: 'b', body: '' }])
  })

  it('CRLF と BOM', () => {
    expect(parseFocus('\uFEFFx\r\n# a\r\n一\r\n\r\n二\r\n')).toEqual({ top: ['x'], topics: [{ title: 'a', body: '一\n\n二' }] })
  })

  it('題名は「# 」だけ(全角の空白も)。「#旅行」・「## 」・「#」だけの行は題名にしない', () => {
    expect(parseFocus('#旅行\n#\n##\n## 小さい\n\n#　全角\n#旅行\n#\n')).toEqual({ top: ['#旅行', '## 小さい'], topics: [{ title: '全角', body: '#旅行\n#' }] })
  })

  it('上の行の ## は # に変わらず残る', () => {
    const f = parseFocus('## 小さい\na\n### もっと\n# 題\n')
    expect(f.top).toEqual(['## 小さい', 'a', '### もっと'])
    expect(serializeFocus(f)).toBe('## 小さい\na\n### もっと\n\n# 題\n')
  })

  it('閉じてある複数行コードの中の # は題名にしない。閉じていなければ、ふつうの行として読む', () => {
    expect(parseFocus('# a\n```\n# b\n```\n~~~\n# c\n~~~\n# d').topics.map((t) => t.title)).toEqual(['a', 'd'])
    expect(parseFocus('# a\n```\n# b\n').topics).toEqual([{ title: 'a', body: '```' }, { title: 'b', body: '' }])
  })

  it('同じ名前の題名2つ・題名だけ・空', () => {
    expect(parseFocus('# a\n一\n# a\n二').topics).toEqual([{ title: 'a', body: '一' }, { title: 'a', body: '二' }])
    expect(serializeFocus({ top: [], topics: [{ title: 'a', body: '' }] })).toBe('# a\n')
    expect(serializeFocus(NO_FOCUS)).toBe('')
    expect(serializeFocus({ top: ['', ' '], topics: [{ title: ' ', body: '\n' }] })).toBe('')
  })

  it('中身の1行目が、ファイルの何行目か', () => {
    expect(readFocus('上\n\n# a\n\n一\n# b\n# c\n二').from).toEqual([4, -1, 7])
  })
})

describe('中身の見出しは、ファイルの中だけ # が1つ多い', () => {
  it('# から ###### までと、7つの #', () => {
    for (let n = 1; n <= 7; n++) {
      const h = '#'.repeat(n)
      same(`${h} 見出し`)
      expect(serializeFocus({ top: [], topics: [{ title: '題', body: `${h} 見出し` }] })).toBe(`# 題\n#${h} 見出し\n`)
    }
  })

  it('字の無い #・空白の無い # は足し引きしない', () => {
    same('#\n##\n#旅行\n##旅行')
    expect(serializeFocus({ top: [], topics: [{ title: '題', body: '#旅行\n##' }] })).toBe('# 題\n#旅行\n##\n')
  })

  it('コードの中の # は触らない', () => {
    same('```\n# a\n## b\n```\n# c')
    expect(serializeFocus({ top: [], topics: [{ title: '題', body: '~~~\n# a\n~~~\n# c' }] })).toBe('# 題\n~~~\n# a\n~~~\n## c\n')
  })

  it('閉じ忘れの ``` は、中身の最後に閉じを足す(次の題名を巻き込まない)', () => {
    expect(round('一\n```\n# a').topics).toEqual([{ title: '題', body: '一\n```\n# a\n```' }, { title: '次', body: '後ろ' }])
    expect(round('```\n~~~\n# a\n~~~').topics[0].body).toBe('```\n~~~\n# a\n~~~\n```')
  })

  it('題名が「# 二重」', () => {
    const f: Focus = { top: [], topics: [{ title: '# 二重', body: '一' }] }
    expect(parseFocus(serializeFocus(f))).toEqual(f)
  })

  it('でたらめな中身を書いて読むと同じになり、もう一度書いても同じ字', () => {
    let s = 20261231
    const rnd = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n
    const parts = ['# a', '## b', '###### c', '####### d', '#', '##', '#x', '```', '```js', '~~~', '  ```', '', '', '\t- [ ] e', '- f  ', '　# g', '#　h', '> i', '---', 'j', ' # k', '\\# l', '# # m']
    for (let n = 0; n < 20000; n++) {
      const make = () => Array.from({ length: rnd(9) }, () => parts[rnd(parts.length)]).join('\n')
      const f: Focus = { top: ['上'], topics: [{ title: '題', body: make() }, { title: '# 次', body: make() }, { title: '題', body: '' }] }
      const text = serializeFocus(f)
      const read = parseFocus(text)
      expect(read.top).toEqual(['上'])
      expect(read.topics.map((t) => t.title)).toEqual(['題', '# 次', '題'])
      expect(serializeFocus(read)).toBe(text)
      read.topics.forEach((t, i) => {
        // 違ってよいのは、行の終わりの空白・前後の空の行・閉じ忘れに足した閉じだけ
        const want = f.topics[i].body.replace(/[^\S\n]+$/gm, '').replace(/^\n+|\n+$/g, '')
        if (t.body !== want) expect([`${want}\n\`\`\``, `${want}\n~~~`]).toContain(t.body)
      })
    }
  })
})

describe('変えていなければ書かない', () => {
  it('空の行の有る無しだけの違いでは書かない。中身が違えば書く', async () => {
    const drive = new FakeDrive()
    const e = new SyncEngine(new MemoryStore(), drive)
    await e.init()
    await e.sync()
    drive.put('focus.md', '上\n# a\n一\n## 見出し\n# b\n')
    await e.sync()
    expect(focusOf(e).topics[0].body).toBe('一\n# 見出し')
    expect(await saveFocus(e, focusOf(e))).toBe(false)
    expect(drive.find('focus.md')!.text).toBe('上\n# a\n一\n## 見出し\n# b\n')
    expect(await saveFocus(e, { ...focusOf(e), top: [] })).toBe(true)
    await e.push()
    expect(drive.find('focus.md')!.text).toBe('# a\n一\n## 見出し\n\n# b\n')
  })
})
