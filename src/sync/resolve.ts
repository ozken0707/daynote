// 手元とドライブの両方で変わっていたときに、どちらを残すか(仕様書・本人の答え 2026-12-17)。
// - タスク・繰り返し・メモ: updated が後のほう(タスクの進めた日 progressed は両方残す)
// - 趣味の時間(繰り返しの完了): log を両方残す
// - 繰り返しの途中まで: 終えた子を両方残し、片方で外した子は外す(手元かドライブで全部外して消していても、同じように数える)
// - focus.md: 題名ごと。両方が変えた題名は後から直したほう(mergeFocus.ts)
// - themes.yaml・repeat-order.yaml・task-order.yaml: ファイル全体で後から直したほう
// - 消したのと足した・直したのがぶつかったら、足した・直したほう
import {
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseRepeatPartial,
  parseTask,
  serializeMemo,
  serializeRepeat,
  serializeRepeatDone,
  serializeRepeatPartial,
  serializeTask,
} from '../model/files'
import { parseFocus, sameFocus, serializeFocus } from '../model/focus'
import { mergeFocus } from '../model/mergeFocus'
import { mergeMemo, mergeKids, mergeRepeat, mergeRepeatDone, mergeRepeatPartial, mergeTask } from '../model/merge'
import type { Doc } from './docs'

/** 戻り値 null は「消す」 */
export function resolve(local: Doc, remoteText: string, remoteModified: string): string | null {
  if (local.kind === 'repeatPartial') return resolvePartial(local, remoteText)
  // 手元で消した間に、ドライブで直されていた → 直したほうを残す
  if (local.text === null) return remoteText
  const lt = local.text
  switch (local.kind) {
    case 'task':
      return serializeTask(mergeTask(parseTask(lt), parseTask(remoteText), local.base ? parseTask(local.base) : undefined))
    case 'repeat':
      return serializeRepeat(mergeRepeat(parseRepeat(lt), parseRepeat(remoteText)))
    case 'memo':
      return serializeMemo(mergeMemo(parseMemo(lt), parseMemo(remoteText)))
    case 'repeatDone': {
      const base = local.base ? parseRepeatDone(local.base) : undefined
      const merged = mergeRepeatDone(parseRepeatDone(lt), parseRepeatDone(remoteText), base)
      // 両方で全部取り消したときだけ消す
      if (merged.log && merged.log.length === 0) return null
      return serializeRepeatDone(merged)
    }
    case 'focus': {
      const text = serializeFocus(focusMerge(local, lt, remoteText, remoteModified).focus)
      // どちらかと同じ中身なら、そのファイルの字のまま(書き方だけの違いで書き直さない)
      return sameFocus(text, remoteText) ? remoteText : sameFocus(text, lt) ? lt : text
    }
    case 'themes':
    case 'repeatOrder':
    case 'taskOrder':
      return isLater(local, remoteModified) ? lt : remoteText
  }
}

/** 手元のほうが後から直したか */
const isLater = (local: Doc, remoteModified: string) => (local.editedAt ? Date.parse(local.editedAt) : 0) > Date.parse(remoteModified)

const focusMerge = (local: Doc, mine: string, remoteText: string, remoteModified: string) =>
  mergeFocus(local.base === null ? null : parseFocus(local.base), parseFocus(mine), parseFocus(remoteText), isLater(local, remoteModified))

/** focus: 両方が同じ題名(か上の行)を変えて、手元の分が残らないか */
export const focusLost = (local: Doc, remoteText: string, remoteModified: string): boolean =>
  local.kind === 'focus' && local.text !== null && focusMerge(local, local.text, remoteText, remoteModified).lost

function resolvePartial(local: Doc, remoteText: string): string | null {
  const theirs = parseRepeatPartial(remoteText)
  const base = local.base ? parseRepeatPartial(local.base) : undefined
  // 手元で全部外していたら、前に合わせたあとで別の端末が終えた子だけが残る
  const merged = local.text === null ? { ...theirs, kids: mergeKids(theirs.kids, [], base?.kids) } : mergeRepeatPartial(parseRepeatPartial(local.text), theirs, base)
  return merged.kids.length ? serializeRepeatPartial(merged) : null
}

/** ドライブで消されていた途中まで(別の端末で全部外した)に、手元で足した子だけを残す。何も残らなければ null */
export function partialAfterRemoved(doc: Doc): string | null {
  if (doc.text === null) return null
  const mine = parseRepeatPartial(doc.text)
  const kids = mergeKids(mine.kids, [], doc.base ? parseRepeatPartial(doc.base).kids : [])
  return kids.length ? serializeRepeatPartial({ ...mine, kids }) : null
}
