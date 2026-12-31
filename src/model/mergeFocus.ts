// focus を2台で直したときの合わせ方(仕様書「状態表示」の「focus.md は題名ごとに合わせる」)。
// 前に合わせた中身(base)とくらべ、題名ごとに、変えたほうを残す。上の行はまとめて1つと数える。
// 手元とドライブを入れ替えて合わせても、同じ中身になる。
import type { Focus, FocusTopic } from './types'

/** 1つの題名(か上の行)。中身の字。無ければ undefined */
type Part = string | undefined

/** 題名と、同じ名前の中で上から何番目か → 中身。並びは画面の順 */
function partsOf(topics: FocusTopic[]): Map<string, FocusTopic> {
  const seen = new Map<string, number>()
  return new Map(
    topics.map((t) => {
      const n = seen.get(t.title) ?? 0
      seen.set(t.title, n + 1)
      return [`${n}:${t.title}`, t]
    }),
  )
}

/**
 * local・remote は手元とドライブの今の中身、base は前に合わせた中身(無ければ null)、localLater は手元のほうが後から直したか。
 * lost: 両方が同じ題名(か上の行)を変えて、手元の分が残らなかったものがあるか
 */
export function mergeFocus(base: Focus | null, local: Focus, remote: Focus, localLater: boolean): { focus: Focus; lost: boolean } {
  let lost = false
  const pick = (b: Part, l: Part, r: Part): Part => {
    if (l === r || r === b) return l
    if (l === b) return r
    // 両方が変えた。片方が消していたら、直したほうを残す
    const out = l === undefined ? r : r === undefined ? l : localLater ? l : r
    if (out !== l) lost = true
    return out
  }

  const topOf = (f: Focus | null): Part => f?.top.join('\n') || undefined
  const top = pick(topOf(base), topOf(local), topOf(remote))

  const b = partsOf(base?.topics ?? [])
  const l = partsOf(local.topics)
  const r = partsOf(remote.topics)
  const kept = new Map<string, FocusTopic>()
  for (const key of new Set([...l.keys(), ...r.keys()])) {
    const body = pick(b.get(key)?.body, l.get(key)?.body, r.get(key)?.body)
    if (body !== undefined) kept.set(key, { title: (l.get(key) ?? r.get(key))!.title, body })
  }

  // 並びは後から直したほう。そちらに無い題名は、元のすぐ上の題名の後ろ(それも無ければ最後)
  const [later, earlier] = (localLater ? [l, r] : [r, l]).map((m) => [...m.keys()])
  const order = later.filter((k) => kept.has(k))
  earlier.forEach((k, i) => {
    if (!kept.has(k) || order.includes(k)) return
    const above = i > 0 ? order.indexOf(earlier[i - 1]) : -1
    order.splice(above < 0 ? order.length : above + 1, 0, k)
  })
  return { focus: { top: top?.split('\n') ?? [], topics: order.map((k) => kept.get(k)!) }, lost }
}
