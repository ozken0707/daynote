// 繰り返しの詳細シートの pause・resume・再開の日・delete(今日・すべて・設定で同じ)。
// 詳細シートが下りてから書き、帯に undo を出す。行の動きは、薄くして消すときだけここで付ける(下が詰まる・一番下へ移る動きは一覧の側)。
import { logicalDate } from '../model/dates'
import { movePauseEnd, pauseOn, startPause } from '../model/pause'
import type { DateStr, Repeat } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { deleteRepeat, pauseRepeat, repeatsOf, restoreRepeat, resumeRepeat, setResumeDay } from '../sync/ops'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { shownAll } from '../ui/leaving'
import { fadeOutGhost, motionOK } from '../ui/motion'
import { pausedText, RESUMED, resumeDayText } from './pauseText'

export type RepeatAction = { type: 'pause'; to?: DateStr } | { type: 'resume day'; to?: DateStr } | { type: 'resume' } | { type: 'delete' }

const DELETED = '繰り返しを消しました'

type Options = {
  show: (text: string, undo: () => void) => void
  /** 休止したあと、今の一覧からその行が消えるか(今日画面だけ。すべて画面では下へ移るだけ) */
  hides?: (after: Repeat) => boolean
}

export function runRepeatAction(engine: SyncEngine, id: string, action: RepeatAction, { show, hides }: Options) {
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
  const fade = () => shownAll(`.screen-main [data-key="repeat:${CSS.escape(id)}"], .screen-main [data-key="kids:repeat:${CSS.escape(id)}"], .tm-task[data-repeat="${CSS.escape(id)}"]`).forEach(fadeOutGhost)
  setTimeout(
    () => {
      // 閉じる間に別の端末で消えていたら何もしない
      const repeat = repeatsOf(engine).find((r) => r.id === id)
      if (!repeat) return
      if (action.type === 'delete') {
        fade()
        const removed = deleteRepeat(engine, id)
        run(removed)
        show(DELETED, () => run(removed.then((text) => restoreRepeat(engine, id, text))))
        return
      }
      const now = new Date()
      const today = logicalDate(now)
      const current = pauseOn(repeat, today)
      // もうその形になっているときは、何も書かず帯も出さない
      if (action.type === 'pause' ? current : !current) return
      if (action.type === 'resume day' && current?.to === action.to) return
      if (action.type !== 'resume') {
        const pauses = action.type === 'pause' ? startPause(repeat, today, action.to) : movePauseEnd(repeat, today, action.to)
        if (hides?.({ ...repeat, pauses })) fade()
      }
      const done =
        action.type === 'pause'
          ? pauseRepeat(engine, id, action.to, now)
          : action.type === 'resume day'
            ? setResumeDay(engine, id, action.to, now)
            : resumeRepeat(engine, id, now)
      run(done)
      const text = action.type === 'pause' ? pausedText(action.to) : action.type === 'resume day' ? resumeDayText(action.to) : RESUMED
      show(text, () => run(done.then((undo) => undo?.())))
    },
    motionOK() ? SHEET_CLOSE_MS : 0,
  )
}
