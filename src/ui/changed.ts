// 日を選ぶシート・詳細シートの save で中身が変わったときの帯(仕様書「共通の決まり」)。何も変わらなければ出さない。
import type { SyncEngine } from '../sync/engine'
import type { UndoSave } from '../sync/ops'
import { SHEET_CLOSE_MS } from './durations'
import { motionOK } from './motion'

export type Show = (text: string, undo?: () => void) => void

export const CHANGED = '変更しました'

/** 書いたものを送り、書き終えて、かつシートが下りてから帯を出す。saved は saveTask・saveRepeat の返すもの */
export function showSaved(engine: SyncEngine, saved: Promise<UndoSave | null>, show: Show) {
  const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
  const down = new Promise((r) => setTimeout(r, motionOK() ? SHEET_CLOSE_MS : 0))
  Promise.all([saved, down])
    .then(([undo]) => undo && show(CHANGED, () => run(undo())))
    .catch((e) => console.error(e))
}
