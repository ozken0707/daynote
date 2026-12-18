// テーマの名前を変えるとき、ファイルの frontmatter の theme の行だけを差し替える(ほかの行・本文・updated は1文字も変えない)。
import { splitFrontmatter, stringifyYaml } from '../model/frontmatter'
import type { Area } from '../model/types'

/** area と theme が合っていれば theme の行だけ新しい名前にした中身。合わない・読めなければ null */
export function replaceThemeLine(text: string, area: Area, from: string, to: string): string | null {
  let fields: Record<string, unknown>
  let body: string
  try {
    ;({ fields, body } = splitFrontmatter(text))
  } catch {
    return null
  }
  if (fields.area !== area || fields.theme !== from) return null
  const end = text.indexOf('\n---', 3)
  const head = text.slice(0, end + 1)
  const lines = head.split('\n')
  const at = lines.findIndex((l, i) => i > 0 && /^theme\s*:/.test(l))
  if (at < 0) return null
  // 次の行が字下げされていたら、値が何行にもわたっている(この形は差し替えない)
  if (/^\s+\S/.test(lines[at + 1] ?? '')) return null
  lines[at] = stringifyYaml({ theme: to }).trimEnd()
  const out = lines.join('\n') + text.slice(end + 1)
  // 念のため、読み直して theme だけが変わったことを確かめる
  try {
    const again = splitFrontmatter(out)
    if (again.fields.theme !== to || again.body !== body) return null
    for (const k of Object.keys(fields)) if (k !== 'theme' && JSON.stringify(again.fields[k]) !== JSON.stringify(fields[k])) return null
  } catch {
    return null
  }
  return out
}
