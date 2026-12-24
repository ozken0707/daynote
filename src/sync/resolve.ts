// 手元とドライブの両方で変わっていたときに、どちらを残すか(仕様書・本人の答え 2026-12-17)。
// - タスク・繰り返し・メモ: updated が後のほう(タスクの進めた日 progressed は両方残す)
// - 趣味の時間(繰り返しの完了): log を両方残す
// - focus.md・themes.yaml・repeat-order.yaml・task-order.yaml: ファイル全体で後から直したほう
// - 消したのと足した・直したのがぶつかったら、足した・直したほう
import {
  parseMemo,
  parseRepeat,
  parseRepeatDone,
  parseTask,
  serializeMemo,
  serializeRepeat,
  serializeRepeatDone,
  serializeTask,
} from '../model/files'
import { mergeMemo, mergeRepeat, mergeRepeatDone, mergeTask } from '../model/merge'
import type { Doc } from './docs'

/** 戻り値 null は「消す」 */
export function resolve(local: Doc, remoteText: string, remoteModified: string): string | null {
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
    case 'focus':
    case 'themes':
    case 'repeatOrder':
    case 'taskOrder': {
      const localAt = local.editedAt ? Date.parse(local.editedAt) : 0
      return localAt > Date.parse(remoteModified) ? lt : remoteText
    }
  }
}
