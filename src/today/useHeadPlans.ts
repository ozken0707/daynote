// 大きな日付の右の予定の、今の形と、開いているか(部品は HeadPlans.tsx)
import { useState } from 'react'
import { columnRest, type TodayEvent } from '../events/build'
import type { DateStr } from '../model/types'
import { closedHead, keepHead, toggleHead, type Head } from './headOpen'
import { COLS, PLAN_COLUMN, PLAN_ENDS, SIDE, useMatches } from '../ui/media'

export type HeadForm = 'two' | 'column'

/** 今の幅の形と、終わりの時刻も出すか */
export function useHeadForm(): { form: HeadForm; ends: boolean } {
  const side = useMatches(SIDE)
  const cols = useMatches(COLS)
  const wide = useMatches(PLAN_COLUMN)
  const ends = useMatches(PLAN_ENDS)
  return { form: side && (!cols || wide) ? 'column' : 'two', ends }
}

/** open: 開いているか。closing: 閉じる動きの間、行だけ残している。日を変えたとき・形が変わったとき・開くものが無くなったときは閉じ、戻っても閉じたまま。端末には覚えない */
export function useHeadOpen(date: DateStr, form: HeadForm, events: readonly TodayEvent[]) {
  const [stored, setHead] = useState<Head>(null)
  const key = `${form} ${date}`
  const can = form === 'two' ? events.length > 1 : columnRest(events) > 0
  const head = keepHead(stored, key, can)
  if (head !== stored) setHead(head)
  return {
    open: !!head && !head.closing,
    closing: !!head?.closing,
    /** moves: 閉じる動きを付けるか */
    toggle: (moves: boolean) => setHead((h) => toggleHead(h, key, moves)),
    closed: () => setHead(closedHead),
  }
}
