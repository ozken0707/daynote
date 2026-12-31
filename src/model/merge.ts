// 2台がオフラインで直したときの合わせ方(仕様書「繰り返しの完了」「状態表示」)。
// - タスク・繰り返しの定義・メモ: updated が後のほうを丸ごと残す。ただしタスクの進めた日(progressed)だけは両方残す
// - 趣味の時間: log を両方残す。片方で取り消した分は、前に合わせた時点(base)と比べて消す
// - 繰り返しの途中まで: 終えた子を両方残す。片方で外した子は、同じく base と比べて外す
import { parseDateTime } from './dates'
import { serializeMemo, serializeRepeat, serializeRepeatDone, serializeRepeatPartial, serializeTask } from './files'
import { mergeDates } from './progress'
import type { Kid, LogEntry, Memo, Repeat, RepeatDone, RepeatPartial, Task } from './types'

function laterOf<T extends { updated: string }>(a: T, b: T, serialize: (x: T) => string): T {
  const ta = parseDateTime(a.updated).getTime()
  const tb = parseDateTime(b.updated).getTime()
  if (ta !== tb) return ta > tb ? a : b
  // 同じ秒に直していたら、どちらの端末でも同じほうが選ばれるよう、中身の文字で決める
  return serialize(a) >= serialize(b) ? a : b
}

/**
 * base は前にドライブと合わせた時点のタスク(わからなければ省く)。
 * progress はほかの項目と同じく後から直したほう、progressed は両方の日を残し、片方で外した日は base と比べて消す
 */
export function mergeTask(a: Task, b: Task, base?: Task): Task {
  if (a.id !== b.id) throw new Error(`違うタスクは合わせられません: ${a.id} / ${b.id}`)
  const main = laterOf(a, b, serializeTask)
  const progressed = mergeDates(a.progressed, b.progressed, base?.progressed)
  if (progressed.join() === (main.progressed ?? []).join()) return main
  const merged: Task = { ...main, progressed }
  if (!progressed.length) delete merged.progressed
  return merged
}

export function mergeRepeat(a: Repeat, b: Repeat): Repeat {
  if (a.id !== b.id) throw new Error(`違う繰り返しは合わせられません: ${a.id} / ${b.id}`)
  return laterOf(a, b, serializeRepeat)
}

export function mergeMemo(a: Memo, b: Memo): Memo {
  if (a.id !== b.id) throw new Error(`違うメモは合わせられません: ${a.id} / ${b.id}`)
  return laterOf(a, b, serializeMemo)
}

const key = (e: LogEntry) => `${e.at}|${e.min}`

/**
 * log を合わせる。base は前にドライブと合わせた時点の log(わからなければ省く)。
 * base にあって片方から消えている回は、その端末で取り消したものとして消す。
 */
export function mergeLogs(a: LogEntry[], b: LogEntry[], base?: LogEntry[]): LogEntry[] {
  const inA = new Set(a.map(key))
  const inB = new Set(b.map(key))
  const removed = new Set((base ?? []).map(key).filter((k) => !inA.has(k) || !inB.has(k)))
  const out = new Map<string, LogEntry>()
  for (const e of [...a, ...b]) {
    const k = key(e)
    if (!removed.has(k) && !out.has(k)) out.set(k, { at: e.at, min: e.min })
  }
  return [...out.values()].sort(
    (x, y) => parseDateTime(x.at).getTime() - parseDateTime(y.at).getTime() || x.min - y.min,
  )
}

function lastAt(d: RepeatDone) {
  return Math.max(0, ...(d.log ?? []).map((e) => parseDateTime(e.at).getTime()))
}

/**
 * 同じ繰り返し・同じ日の完了を合わせる。
 * log が空になったら(全部取り消されたら)、呼ぶ側でファイルを消す。
 */
export function mergeRepeatDone(a: RepeatDone, b: RepeatDone, base?: RepeatDone): RepeatDone {
  if (a.repeat !== b.repeat || a.date !== b.date) {
    throw new Error(`違う完了は合わせられません: ${a.repeat}_${a.date} / ${b.repeat}_${b.date}`)
  }
  // 名前・本文は、最後に時間を足したほうを使う
  const la = lastAt(a)
  const lb = lastAt(b)
  const main = la !== lb ? (la > lb ? a : b) : serializeRepeatDone(a) >= serializeRepeatDone(b) ? a : b
  const merged: RepeatDone = { ...main }
  if (a.log || b.log) merged.log = mergeLogs(a.log ?? [], b.log ?? [], base?.log)
  return merged
}

/** 終えた子を合わせる。base にあって片方から消えている子は、その端末で外したものとして外す(log と同じ)。並びと名前は a を先に使う */
export function mergeKids(a: readonly Kid[], b: readonly Kid[], base: readonly Kid[] = []): Kid[] {
  const has = (list: readonly Kid[], id: string) => list.some((k) => k.id === id)
  const removed = base.filter((k) => !has(a, k.id) || !has(b, k.id))
  return [...a, ...b.filter((k) => !has(a, k.id))].filter((k) => !has(removed, k.id))
}

/** 同じ繰り返し・同じ日の途中までを合わせる。kids が空になったら(全部外されたら)、呼ぶ側でファイルを消す */
export function mergeRepeatPartial(a: RepeatPartial, b: RepeatPartial, base?: RepeatPartial): RepeatPartial {
  if (a.repeat !== b.repeat || a.date !== b.date) {
    throw new Error(`違う途中までは合わせられません: ${a.repeat}_${a.date} / ${b.repeat}_${b.date}`)
  }
  // 時刻を持たないので、名前・並びは、どちらの端末でも同じほうが選ばれるよう中身の文字で決める
  const [main, other] = serializeRepeatPartial(a) >= serializeRepeatPartial(b) ? [a, b] : [b, a]
  return { ...main, kids: mergeKids(main.kids, other.kids, base?.kids) }
}
