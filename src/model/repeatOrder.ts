// 繰り返しの並び(repeat-order.yaml)。見出し(everyday・weekly・hobbies・other)ごとに id の並びを持つ。
// 並べた順は繰り返しのファイルには書かず、このファイルだけに持つ。2台でぶつかったら、ファイル全体で後から直したほうを残す(focus.md と同じ)。
// ファイルに無い繰り返し(新しく作ったものなど)は、並びの後ろに作った順で付く。hobbies は main → sub → training の区分が先。
import { ParseError, parseYaml, stringifyYaml } from './frontmatter'
import { SECTIONS, type Repeat, type Section, type Tier } from './types'

export type RepeatOrder = Record<Section, string[]>

export const REPEAT_ORDER_FILE = 'repeat-order.yaml'

export function emptyRepeatOrder(): RepeatOrder {
  return { everyday: [], weekly: [], hobbies: [], other: [] }
}

export function parseRepeatOrder(text: string): RepeatOrder {
  const v = text.trim() === '' ? {} : parseYaml(text)
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw new ParseError(`${REPEAT_ORDER_FILE} が見出しごとの並びになっていません`)
  }
  const order = emptyRepeatOrder()
  for (const [k, list] of Object.entries(v)) {
    if (!SECTIONS.includes(k as Section)) throw new ParseError(`${REPEAT_ORDER_FILE}: 知らない見出しです(${k})`)
    if (list === null) continue
    if (!Array.isArray(list)) throw new ParseError(`${REPEAT_ORDER_FILE} の ${k}: 並びではありません`)
    order[k as Section] = list.map((x) => String(x))
  }
  return order
}

export function serializeRepeatOrder(o: RepeatOrder): string {
  const out: Record<string, string[]> = {}
  for (const s of SECTIONS) if (o[s].length) out[s] = o[s]
  return Object.keys(out).length ? stringifyYaml(out) : ''
}

/** 区分(main → sub → training)の並び */
export const TIER_ORDER: Record<Tier, number> = { main: 0, sub: 1, training: 2 }

/** 繰り返しを並べる: 見出しの順の中で、hobbies は区分が先、次にファイルの並び、ファイルに無いものは後ろに作った順 */
export function compareRepeats(order: RepeatOrder | undefined) {
  const pos = new Map<string, number>()
  if (order) for (const s of SECTIONS) order[s].forEach((id, i) => pos.set(`${s}:${id}`, i))
  const at = (r: Repeat) => pos.get(`${r.section}:${r.id}`) ?? Number.MAX_SAFE_INTEGER
  return (a: Repeat, b: Repeat) =>
    (a.section === 'hobbies' && b.section === 'hobbies' ? TIER_ORDER[a.tier ?? 'main'] - TIER_ORDER[b.tier ?? 'main'] : 0) ||
    at(a) - at(b) ||
    a.created.localeCompare(b.created) ||
    a.id.localeCompare(b.id)
}

/**
 * 並べ替えたあとの見出しの並びを作る。shown は画面に出ている行の新しい並び(weekly はその曜日の分だけ、hobbies は休止中を出さないなど)。
 * 画面に出ていない繰り返しは今の位置のまま残し、出ている行の場所だけを新しい順で埋める。もう無い id は落とす
 */
export function reorderSection(order: RepeatOrder, repeats: Repeat[], section: Section, shown: string[]): RepeatOrder {
  const all = repeats.filter((r) => r.section === section).sort(compareRepeats(order)).map((r) => r.id)
  const shownSet = new Set(shown)
  const queue = shown.filter((id) => all.includes(id))
  const next = all.map((id) => (shownSet.has(id) ? queue.shift()! : id))
  return { ...order, [section]: next }
}
