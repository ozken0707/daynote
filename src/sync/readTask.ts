// 手元の写しからタスクを読む。中身(text)が前に読んだときと同じなら、読んだ結果を使い回す(全部を読み直すと、画面を描くたびに重い)。
// 同じタスクの物を複数の画面が一緒に使うので、受け取った側は直接書き換えない。直すときは { ...t } の写しの上で直す。
import { parseTask } from '../model/files'
import type { Task } from '../model/types'
import type { Doc } from './docs'

/** 写しごとの、読んだときの文字と結果。写しが消えれば一緒に消える */
const known = new WeakMap<Doc, { text: string; task: Task }>()

/** 写し d のタスク。d は同じ物のまま text だけが変わることがあるので、必ず text を比べる。読めない中身なら ParseError(覚えない) */
export function readTask(d: Doc): Task {
  const text = d.text!
  const hit = known.get(d)
  if (hit?.text === text) return hit.task
  const task = guardShared(parseTask(text))
  known.set(d, { text, task })
  return task
}

/** テストと開発中だけ、中の並びまで凍らせる(直接書き換えたら、その場でエラーになる)。本番では何もしない */
export function guardShared(task: Task): Task {
  if (import.meta.env.DEV) freezeAll(task)
  return task
}

function freezeAll(o: unknown) {
  if (typeof o !== 'object' || o === null || Object.isFrozen(o)) return
  Object.freeze(o)
  Object.values(o).forEach(freezeAll)
}
