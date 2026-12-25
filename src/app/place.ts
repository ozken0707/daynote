// データの置き場の名前。開発のときだけ、環境変数 VITE_DAYNOTE_TEST=1(npm run dev:test)で試し用に切り替える。
// 本物のデータで戻すなどを試さないため。公開するもの(vite build)では、環境変数があっても必ず本物の名前にする
export type Place = {
  /** マイドライブ直下のフォルダ */
  root: string
  /** 端末の写しと目次(IndexedDB) */
  db: string
  /** バックアップの保存先の記録(IndexedDB)・窓どうしの順番待ち・フォルダを選ぶ窓の id。写しとは別の所で、ログアウトでは消さない */
  backup: string
  /** Google カレンダーの予定の写し(IndexedDB)。ログアウトで消す */
  events: string
}

const REAL: Place = { root: 'daynote', db: 'daynote', backup: 'daynote-backup', events: 'daynote-events' }
const TEST: Place = { root: 'daynote-test', db: 'daynote-test', backup: 'daynote-test-backup', events: 'daynote-test-events' }

/** devServer: vite の開発サーバーで動いている(vite.config.ts の __DEV_SERVER__。build では必ず false) */
export function placeFor(s: { devServer: boolean; test?: string }): Place {
  return s.devServer && s.test === '1' ? TEST : REAL
}

export const place = placeFor({ devServer: __DEV_SERVER__, test: import.meta.env.VITE_DAYNOTE_TEST })
