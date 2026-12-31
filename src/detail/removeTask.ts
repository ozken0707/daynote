// タスク・子タスクを消す(今日・すべて・week とカレンダー・設定で同じ)。
// 詳細シートが下りてから、そのタスクといっしょに消える子の行を全部0.2秒で薄くし、帯に undo を出す。
import { taskIdOfKey } from '../list/rowKey'
import type { SyncEngine } from '../sync/engine'
import { deleteTask, restoreTask, tasksOf } from '../sync/ops'
import { taskDeletedText } from '../ui/deleteText'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { shownAll } from '../ui/leaving'
import { fadeOutGhost, motionOK } from '../ui/motion'

/** 出ている行: 一覧の行(同じタスクが何か所に出ていても全部)と、テーマ一覧の下に開いた残りの行 */
const ROWS = '.screen-main [data-key^="task:"], .tm-task[data-task]'
const idOf = (el: HTMLElement) => el.dataset.task ?? taskIdOfKey(el.dataset.key!)

export function removeTask(engine: SyncEngine, id: string, show: (text: string, undo: () => void) => void) {
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
  setTimeout(
    () => {
      const all = tasksOf(engine)
      // 閉じる間に別の端末で消えていたら何もしない
      if (!all.some((t) => t.id === id)) return
      const kids = all.filter((t) => t.parent === id).map((t) => t.id)
      const gone = new Set([id, ...kids])
      for (const el of shownAll(ROWS)) if (gone.has(idOf(el))) fadeOutGhost(el)
      const removed = deleteTask(engine, id)
      run(removed)
      show(taskDeletedText(kids.length), () => run(removed.then((files) => restoreTask(engine, files))))
    },
    motionOK() ? SHEET_CLOSE_MS : 0,
  )
}
