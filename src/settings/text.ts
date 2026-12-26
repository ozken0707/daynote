// 設定シートとテーマ一覧に出す文(語は仕様書「趣味の時間・設定・ログイン」: change / log out / last sync)。
import { logicalDate } from '../model/dates'
import type { ThemeNameResult } from '../sync/ops'

/** last sync の時刻。今日なら 12:41、ほかの日は 12.17 12:41。まだなら — */
export function lastSyncText(iso: string | undefined, now: Date): string {
  if (!iso) return 'last sync —'
  const at = new Date(iso)
  const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  if (logicalDate(at) === logicalDate(now)) return `last sync ${hm}`
  return `last sync ${at.getMonth() + 1}.${String(at.getDate()).padStart(2, '0')} ${hm}`
}

/** 名前を変えられない理由(名前の欄の下に赤い字。欄は直すまで残す) */
export const RENAME_ERROR: Partial<Record<ThemeNameResult, string>> = {
  empty: 'テーマの名前を入れてください',
  taken: '同じ名前のテーマがあります',
}

export const THEME_DELETED = 'テーマを消しました'

/**
 * 未完了のタスク・止めていない繰り返しが残っているテーマの印を押したときの説明(Figma のテーマ一覧)。
 * waiting: repeats のうち、休んでいて再開の日が決まっているもの。それだけが残っているときは、日を外せば消せると伝える
 */
export function cannotDeleteText(tasks: number, repeats = 0, waiting = 0) {
  if (!repeats) return `未完了が${tasks}件あるので消せません。完了か、やめたか、別のテーマに移すと消せます。`
  if (!tasks && waiting === repeats) return `再開の日が決まっている繰り返しが${repeats}件あるので消せません。再開の日を外すか、別のテーマに移すと消せます。`
  const what = tasks ? `未完了が${tasks}件、止めていない繰り返しが${repeats}件` : `止めていない繰り返しが${repeats}件`
  const how = tasks ? '完了か、やめたか、止めるか、別のテーマに移すと' : '止めるか、別のテーマに移すと'
  return `${what}あるので消せません。${how}消せます。`
}

/** 送っていない変更があって log out しなかったとき */
export function logoutKeptText(n: number) {
  return `送っていない変更が${n}件あるので、ログアウトしませんでした。つながってからもう一度押してください`
}

/** about の版。package.json の version(0.1.0 → daynote v0.1。末尾の .0 は出さない) */
export function versionText(version: string) {
  return `daynote v${version.replace(/(\.\d+)\.0$/, '$1')}`
}
