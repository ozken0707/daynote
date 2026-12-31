// 記法のボタン・Enter・Tab。欄の字は「|」がカーソル、「[」と「]」で挟んだ所が選んでいる範囲(リンクの [ ] と紛れないよう ‹ › で書く)
import { describe, expect, it } from 'vitest'
import { activeActions, applyEdit, enterLine, inTitleLine, runAction, shiftLines, type Field, type MdAction } from './mdEdit'

function field(s: string): Field {
  if (s.includes('|')) {
    const p = s.indexOf('|')
    return { text: s.replace('|', ''), start: p, end: p }
  }
  const start = s.indexOf('‹')
  return { text: s.replace(/[‹›]/g, ''), start, end: s.indexOf('›') - 1 }
}
const show = ({ text, start, end }: Field) =>
  start === end ? `${text.slice(0, start)}|${text.slice(start)}` : `${text.slice(0, start)}‹${text.slice(start, end)}›${text.slice(end)}`

const run = (s: string, a: MdAction) => {
  const f = field(s)
  const e = runAction(f, a)
  return e ? show(applyEdit(f, e)) : null
}
const active = (s: string) => activeActions(field(s))

describe('行の記法', () => {
  it('付けて、もう一度押すと外れる', () => {
    for (const [a, mark] of [
      ['list', '- '],
      ['numbers', '1. '],
      ['check', '- [ ] '],
      ['heading', '# '],
      ['quote', '> '],
    ] as const) {
      expect(run('牛|乳', a)).toBe(`${mark}牛|乳`)
      expect(run(`${mark}牛|乳`, a)).toBe('牛|乳')
      expect(run('|', a)).toBe(`${mark}|`)
    }
  })

  it('別の記法が付いていれば置き換える', () => {
    expect(run('- 牛|乳', 'check')).toBe('- [ ] 牛|乳')
    expect(run('- [x] 牛|乳', 'list')).toBe('- 牛|乳')
    expect(run('## 牛|乳', 'quote')).toBe('> 牛|乳')
    expect(run('1. 牛|乳', 'heading')).toBe('# 牛|乳')
  })

  it('何行も選ぶ: 付いていない行だけに付け、全部に付いていれば外す', () => {
    expect(run('‹a\n- b›', 'list')).toBe('‹- a\n- b›')
    expect(run('‹- a\n- b›', 'list')).toBe('‹a\nb›')
    expect(run('‹- [x] a\nb›', 'check')).toBe('‹- [x] a\n- [ ] b›')
  })

  it('空の行は、字のある行があれば飛ばす。空の行だけなら付ける', () => {
    expect(run('‹a\n\nb›', 'list')).toBe('‹- a\n\n- b›')
    expect(run('‹- a\n\n- b›', 'list')).toBe('‹a\n\nb›')
  })

  it('次の行の頭まで選んだときは、その行には付けない', () => {
    expect(run('‹a\n›b', 'list')).toBe('‹- a\n›b')
  })

  it('字下げは、箇条書き・番号・チェックの間では残し、見出しと引用では消す', () => {
    expect(run('- a\n\t- b|', 'check')).toBe('- a\n\t- [ ] b|')
    expect(run('- a\n\t- b|', 'numbers')).toBe('- a\n\t1. b|')
    expect(run('- a\n\t- b|', 'heading')).toBe('- a\n# b|')
    expect(run('- a\n\t- b|', 'quote')).toBe('- a\n> b|')
  })

  it('番号は、すぐ上が同じ段の番号ならその次の数から。後ろの番号は直さない', () => {
    expect(run('3. a\nb|', 'numbers')).toBe('3. a\n4. b|')
    expect(run('2) a\nb|', 'numbers')).toBe('2) a\n3) b|')
    expect(run('- a\nb|', 'numbers')).toBe('- a\n1. b|')
    expect(run('1. a\n\t- b|', 'numbers')).toBe('1. a\n\t1. b|')
    expect(run('1. a\n\t- x\nb|', 'numbers')).toBe('1. a\n\t- x\n2. b|')
    expect(run('‹a\nb\nc›', 'numbers')).toBe('‹1. a\n2. b\n3. c›')
    expect(run('1. a\nb|\n2. c', 'numbers')).toBe('1. a\n2. b|\n2. c')
  })
})

describe('行の中の記法', () => {
  it('選んだ字を囲み、もう一度押すと外れる', () => {
    for (const [a, m] of [
      ['bold', '**'],
      ['italic', '*'],
      ['strike', '~~'],
      ['code', '`'],
    ] as const) {
      expect(run('あ‹い›う', a)).toBe(`あ${m}‹い›${m}う`)
      expect(run(`あ${m}‹い›${m}う`, a)).toBe('あ‹い›う')
      expect(run(`あ‹${m}い${m}›う`, a)).toBe('あ‹い›う')
      expect(run(`あ${m}い|う${m}`, a)).toBe('あい|う')
    }
  })

  it('選んでいなければ記号だけを入れて真ん中へ。空のままもう一度押すと消える', () => {
    expect(run('あ|い', 'bold')).toBe('あ**|**い')
    expect(run('あ**|**い', 'bold')).toBe('あ|い')
    expect(run('**|**', 'italic')).toBe('***|***')
    expect(run('***|***', 'italic')).toBe('**|**')
    expect(run('***|***', 'bold')).toBe('*|*')
  })

  it('閉じる記号のすぐ手前なら、外さずに記号の外へ出る', () => {
    expect(run('**太字|**と', 'bold')).toBe('**太字**|と')
    expect(run('***太|***', 'italic')).toBe('***太*|**')
    expect(run('***太|***', 'bold')).toBe('***太***|')
  })

  it('前後の空白と、行の頭の記号は囲みに入れない', () => {
    expect(run('‹ 太字 ›', 'bold')).toBe(' **‹太字›** ')
    expect(run('‹- 牛乳›', 'bold')).toBe('- **‹牛乳›**')
    expect(run('‹- [ ] 牛乳›', 'bold')).toBe('- [ ] **‹牛乳›**')
    expect(run('|- 牛乳', 'bold')).toBe('- **|**牛乳')
    expect(run('‹  ›', 'bold')).toBeNull()
  })

  it('何行も選んだら行ごとに囲み、もう一度押すと全部外れる', () => {
    expect(run('‹- a\n\n- b›', 'bold')).toBe('- **‹a**\n\n- **b›**')
    expect(run('- **‹a**\n\n- **b›**', 'bold')).toBe('- ‹a\n\n- b›')
    expect(run('‹**a**\nb›', 'bold')).toBe('**‹a**\n**b›**')
  })

  it('太字の中の斜体(***字***)', () => {
    expect(run('**‹字›**', 'italic')).toBe('***‹字›***')
    expect(run('*‹字›*', 'bold')).toBe('***‹字›***')
    expect(run('***‹字›***', 'italic')).toBe('**‹字›**')
    expect(run('***‹字›***', 'bold')).toBe('*‹字›*')
    expect(run('**太‹字›**', 'italic')).toBe('**太*‹字›***')
    expect(run('**太*‹字›***', 'italic')).toBe('**太‹字›**')
    expect(run('‹**太**字›', 'italic')).toBe('*‹**太**字›*')
    expect(active('***‹字›***')).toEqual(['bold', 'italic'])
  })

  it('中や端に同じ飾りがあれば、1つにまとめる。ほかの飾りとは食い違わない', () => {
    expect(run('‹あ **い** う›', 'bold')).toBe('**‹あ い う›**')
    expect(run('**あ‹い** う›', 'bold')).toBe('**‹あい う›**')
    expect(run('*あ‹い* う›', 'bold')).toBe('**‹*あい* う›**')
    expect(run('`あ‹い›う`', 'bold')).toBe('**‹`あいう`›**')
  })
})

describe('リンク', () => {
  it('選んでいなければ [ ] の中、字を選べば ( ) の中、URL を選べば [ ] の中へ', () => {
    expect(run('あ|', 'link')).toBe('あ[|]()')
    expect(run('‹記事›を読む', 'link')).toBe('[記事](|)を読む')
    expect(run('‹https://example.com/a›', 'link')).toBe('[|](https://example.com/a)')
    expect(run('- ‹記事›', 'link')).toBe('- [記事](|)')
  })

  it('もう一度押すと外れる。) のすぐ手前なら外へ出る', () => {
    expect(run('[|]()', 'link')).toBe('|')
    expect(run('[記|事](https://a.example)', 'link')).toBe('記|事')
    expect(run('[記事](https://a.example|)', 'link')).toBe('[記事](https://a.example)|')
    expect(run('‹[記事](https://a.example)›', 'link')).toBe('‹記事›')
  })
})

describe('複数行コード・区切り線', () => {
  it('選んでいる行を ``` で挟み、もう一度押すと外れる', () => {
    expect(run('x\n‹a\nb›\ny', 'codeblock')).toBe('x\n```\n‹a\nb›\n```\ny')
    expect(run('x\n```\n‹a\nb›\n```\ny', 'codeblock')).toBe('x\n‹a\nb›\ny')
    expect(run('|', 'codeblock')).toBe('```\n|\n```')
    expect(run('```\n|\n```', 'codeblock')).toBe('|')
    expect(run('a\n```\nb|', 'codeblock')).toBe('a\nb|')
  })

  it('空の行なら --- と改行。字のある行なら、下に空行を空けて入れる', () => {
    expect(run('|', 'line')).toBe('---\n|')
    expect(run('a|b\nc', 'line')).toBe('ab\n\n---\n|\nc')
  })
})

describe('効いているボタン', () => {
  it('カーソルのある行と、囲みの中', () => {
    expect(active('- a|')).toEqual(['list'])
    expect(active('- [x] a|')).toEqual(['check'])
    expect(active('a|')).toEqual([])
    expect(active('> **あ|い**')).toEqual(['quote', 'bold'])
    expect(active('**|**')).toEqual(['bold'])
    expect(active('**あ**|')).toEqual([])
    expect(active('[|]()')).toEqual(['link'])
    expect(active('```\n- a|\n```')).toEqual(['codeblock'])
  })

  it('何行も選んだら、全部がその記法のときだけ', () => {
    expect(active('‹- a\n\n- b›')).toEqual(['list'])
    expect(active('‹- a\nb›')).toEqual([])
    expect(active('‹**a**\n**b**›')).toEqual(['bold'])
    expect(active('‹**a**\nb›')).toEqual([])
  })
})

describe('Enter', () => {
  const enter = (s: string) => {
    const f = field(s)
    const e = enterLine(f)
    return e ? show(applyEdit(f, e)) : null
  }

  it('箇条書き・番号・チェック・引用は続く。番号は1つ足し、チェックは [ ] で始める', () => {
    expect(enter('- a|')).toBe('- a\n- |')
    expect(enter('* a|')).toBe('* a\n* |')
    expect(enter('9. a|')).toBe('9. a\n10. |')
    expect(enter('- [x] a|')).toBe('- [x] a\n- [ ] |')
    expect(enter('> a|')).toBe('> a\n> |')
    expect(enter('- a\n\t- b|')).toBe('- a\n\t- b\n\t- |')
    expect(enter('- a|b')).toBe('- a\n- |b')
  })

  it('途中に足しても、後ろの番号は書き直さない', () => {
    expect(enter('1. a|\n2. b')).toBe('1. a\n2. |\n2. b')
  })

  it('空の項目は、字下げがあれば1段戻し、無ければ記号を消す', () => {
    for (const mark of ['- ', '1. ', '- [ ] ', '> ']) expect(enter(`a\n${mark}|`)).toBe('a\n|')
    expect(enter('- a\n\t- |')).toBe('- a\n- |')
    expect(enter('- a\n\t- b\n\t\t- [ ] |')).toBe('- a\n\t- b\n\t- [ ] |')
    expect(enter('- a\n  - b\n    - |')).toBe('- a\n  - b\n  - |')
  })

  it('記号の手前・見出し・ふつうの行・字を選んでいるとき・``` の中では何もしない', () => {
    expect(enter('|- a')).toBeNull()
    expect(enter('-| a')).toBeNull()
    expect(enter('# a|')).toBeNull()
    expect(enter('a|')).toBeNull()
    expect(enter('- ‹a›')).toBeNull()
    expect(enter('---|')).toBeNull()
    expect(enter('```\n- a|\n```')).toBeNull()
  })
})

describe('Tab', () => {
  const tab = (s: string, by: 1 | -1 = 1) => {
    const f = field(s)
    const e = shiftLines(f, by)
    return e === null || e === 'stop' ? e : show(applyEdit(f, e))
  }

  it('すぐ上の項目の1段下まで。それより深くはしないで止める', () => {
    expect(tab('- a\n- b|')).toBe('- a\n\t- b|')
    expect(tab('- a\n\t- b|')).toBe('stop')
    expect(tab('- a\n\t- b\n\t- c|')).toBe('- a\n\t- b\n\t\t- c|')
    expect(tab('- a\n  - b\n- c|')).toBe('- a\n  - b\n\t- c|')
  })

  it('最初の項目は字下げしない', () => {
    expect(tab('- a|')).toBe('stop')
    expect(tab('前の字\n1. a|')).toBe('stop')
    expect(tab('- x\n\n- a|')).toBe('stop')
  })

  it('⇧Tab はタブ1つか空白1段分を取る。一番左なら前の所へ移る', () => {
    expect(tab('- a\n\t- b|', -1)).toBe('- a\n- b|')
    expect(tab('- a\n    - b|', -1)).toBe('- a\n- b|')
    expect(tab('- a|', -1)).toBeNull()
  })

  it('何行も選んでいれば全部。最初の項目から選んでいたら動かさない', () => {
    expect(tab('- a\n‹- b\n- c›')).toBe('- a\n‹\t- b\n\t- c›')
    expect(tab('- a\n‹- b\n\t- c›')).toBe('- a\n‹\t- b\n\t\t- c›')
    expect(tab('- a\n‹\t- b\n\t- c›', -1)).toBe('- a\n‹- b\n- c›')
    expect(tab('‹- a\n- b›')).toBe('stop')
  })

  it('ほかの行では効かない(次の所へ移る)', () => {
    for (const s of ['a|', '# a|', '> a|', '|', '```\n- a|\n```']) {
      expect(tab(s)).toBeNull()
      expect(tab(s, -1)).toBeNull()
    }
    expect(run('a|', 'indent')).toBeNull()
    expect(run('- a\n- b|', 'indent')).toBe('- a\n\t- b|')
  })
})

describe('新しいメモの題名の行', () => {
  it('# 1つで始まる1行目だけが題名', () => {
    expect(inTitleLine(field('# 題|\n- a'))).toBe(true)
    expect(inTitleLine(field('#題|'))).toBe(true)
    expect(inTitleLine(field('# 題\n|'))).toBe(false)
    expect(inTitleLine(field('\n# 題|\na'))).toBe(true)
    expect(inTitleLine(field('‹# 題\na›'))).toBe(true)
  })
  it('# の無い1行目と ## の行は題名ではない(ボタン・Enter・Tab が効く)', () => {
    for (const s of ['|', '- 題|\n- a', '題|', '## 題|', '題\n# a|']) expect(inTitleLine(field(s))).toBe(false)
  })
})
