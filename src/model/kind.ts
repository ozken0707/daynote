// 種類(kind: assignment・exam)を付けられるエリア。追加・詳細シートで kind の行を出すのはこのエリアのときだけ(子は親のエリアで決める)。
// エリアをそれ以外にして save したら kind も消す。今あるファイルの合わない kind は、読むときはそのまま、次にそのタスクを save したときに消す
import type { Area } from './types'

export const KIND_AREAS: readonly Area[] = ['university', 'study']

export const kindAllowed = (area: Area | undefined) => !!area && KIND_AREAS.includes(area)

/** エリアに合わない kind を外したもの(合っていればそのまま返す) */
export function withoutStrayKind<T extends { area?: Area; kind?: unknown }>(t: T): T {
  if (t.kind === undefined || kindAllowed(t.area)) return t
  const next = { ...t }
  delete next.kind
  return next
}
