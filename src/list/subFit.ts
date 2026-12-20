// 親が並んでいない子の2行目(親の名前 · テーマ · 種類)を、表示の幅に収める。
// はみ出すときは、まず親の名前を「…」で縮め、縮めきってもはみ出せばテーマも「…」で縮める。種類はいつも縮めない。
// 縮めた字のすぐ後ろに「…」を付け、その後ろの区切り「 · 」はほかの区切りと同じすき間にする(CSS の text-overflow の余りを出さない)

export const SUB_SEP = ' · '
export const ELLIPSIS = '…'

export type SubParts = { lead?: string; mid?: string; tail?: string }

const join = (p: SubParts) => [p.lead, p.mid, p.tail].filter(Boolean).join(SUB_SEP)

/** text を「…」で縮めて fits を満たす一番長い形(1字も入らなければ「…」だけ) */
function shrink(text: string, fits: (s: string) => boolean): string {
  const chars = Array.from(text)
  let lo = 0
  let hi = chars.length - 1
  // fits(先頭 k 字 + …) を満たす一番大きい k を探す
  while (lo < hi) {
    const k = Math.ceil((lo + hi) / 2)
    if (fits(chars.slice(0, k).join('').trimEnd() + ELLIPSIS)) lo = k
    else hi = k - 1
  }
  return chars.slice(0, lo).join('').trimEnd() + ELLIPSIS
}

/**
 * width に収まる表示の形。measure は字の幅(px)。
 * 種類まで入れて「…」だけにしてもはみ出すときは、そのまま返す(残りは2行目の枠で切る)
 */
export function fitSub(parts: SubParts, width: number, measure: (s: string) => number): SubParts {
  const fits = (p: SubParts) => measure(join(p)) <= width
  if (fits(parts)) return parts
  if (parts.lead) {
    const lead = shrink(parts.lead, (l) => fits({ ...parts, lead: l }))
    const out = { ...parts, lead }
    if (fits(out) || !parts.mid) return out
    return { ...out, mid: shrink(parts.mid, (m) => fits({ ...out, mid: m })) }
  }
  if (parts.mid) return { ...parts, mid: shrink(parts.mid, (m) => fits({ ...parts, mid: m })) }
  return parts
}

export const subText = join
