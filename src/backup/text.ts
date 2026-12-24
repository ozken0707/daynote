// backup のページと設定の行に出す文(仕様書「設定の行と backup のページ」)
import { formatDateTime, logicalDate } from '../model/dates'
import type { SyncFailure } from '../sync/engine'
import type { BackupFailure } from './plan'
import type { BackupRecord } from './run'

/** 設定の行の右: 最後に保存した日(3.18。朝4時の決まりの日=zip の名前の日) */
export function savedDay(iso: string | null): string {
  if (!iso) return ''
  const [, m, d] = logicalDate(new Date(iso)).split('-').map(Number)
  return `${m}.${String(d).padStart(2, '0')}`
}

/** ページの last backup: 3.18 9:12(時計どおり) */
export function savedAt(iso: string | null): string {
  if (!iso) return '—'
  const s = formatDateTime(new Date(iso))
  return `${Number(s.slice(5, 7))}.${s.slice(8, 10)} ${s.slice(11, 16)}`
}

export function failureText(f: BackupFailure): string {
  if (f.reason === 'permission') return 'Chrome の許可が切れました。allow を押すと、このあと続けて保存します。'
  if (f.reason === 'notFound') return 'フォルダが見つかりません。名前を変えたか、移したか、消したかもしれません。'
  return `保存できませんでした。${f.message}`
}

/** 最後に保存できたときの、個数と気をつけること */
export function savedNotes(last: BackupRecord['last']): string[] {
  if (!last) return []
  const out = [`${last.zips}個あります。新しい30個と、古い月は1つずつ残します。`]
  if (last.fewer) out.push(`前より${last.fewer}件少ないので、古い分は消していません。`)
  if (last.unreadable) out.push(`読めないファイル${last.unreadable}件は入っていません。`)
  return out
}

/** ドライブと合わせられず、作らなかったとき(押したときだけ出す) */
export function notSyncedText(f: SyncFailure | undefined): string {
  const why =
    f?.kind === 'network'
      ? '電波がないので'
      : f?.kind === 'auth'
        ? 'ログインが切れているので'
        : f?.kind === 'drive' && f.reason === 'folder'
          ? 'daynote フォルダが2つあるので'
          : 'ドライブと合わせ終えていないので'
  return `${why}、まだ保存していません。次に合わせ終わったときに保存します。`
}

export const EMPTY_TEXT = '0件なので、保存していません。'
export const SHARED_FOLDER_TEXT = '別のアカウントの保存先です。別のフォルダを選んでください。'
export const STOPPED_TEXT = 'バックアップを止めました'
