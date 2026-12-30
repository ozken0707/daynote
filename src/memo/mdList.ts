// 箇条書き・番号の行の字下げ。読む側(mdParse)と、書く側(ui/mdEdit)の Tab で同じ決まりを使う。

export const UL = /^\s*[-*+]\s+(.*)$/
export const OL = /^\s*(\d{1,9})[.)]\s+(.*)$/
/** 箇条書きの中身の頭にあるチェック */
export const TASK = /^\[( |x|X)\]\s+(.*)$/

export const isListLine = (line: string) => UL.test(line) || OL.test(line)

const headOf = (line: string) => {
  const head = /^\s*/.exec(line)![0]
  const tabs = head.split('\t').length - 1
  return { tabs, spaces: head.length - tabs }
}

/** 空白が何個で1段か: かたまりの中でいちばん浅い空白の字下げ(2〜4)。2個ずつでも4個ずつでも同じ段になるように */
export const spacesPerLevel = (lines: readonly string[]) => Math.min(4, ...lines.map((l) => headOf(l).spaces).filter((n) => n >= 2))

/**
 * 続いている箇条書き・番号の行(1つのかたまり)の、書いてある深さ。タブ1つ、または空白2〜4個で1段。
 * ここでは書いてあるまま数える。上の項目より何段も深いときに1段だけ深く見せるのは、並べる側でする
 */
export function writtenLevels(lines: readonly string[]): number[] {
  const unit = spacesPerLevel(lines)
  return lines.map((l) => {
    const { tabs, spaces } = headOf(l)
    return tabs + (spaces < 2 ? 0 : Math.max(1, Math.round(spaces / unit)))
  })
}
