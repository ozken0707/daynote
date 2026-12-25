// backup のページと設定の行に出す文(仕様書「設定の行と backup のページ」)
import { formatDateTime, logicalDate, weekdayOf } from '../model/dates'
import type { DateStr } from '../model/types'
import type { SyncFailure } from '../sync/engine'
import type { DiffSection } from './diff'
import type { BackupFailure } from './plan'
import type { Progress } from './restore'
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

export const NO_BACKUP_TEXT = 'まだバックアップがありません'
export const EMPTY_TEXT = '0件なので、保存していません。'
export const SHARED_FOLDER_TEXT = '別のアカウントの保存先です。別のフォルダを選んでください。'
export const NO_PERMISSION_TEXT = 'Chrome の許可が無いので、フォルダを読めません。'
export const STOPPED_TEXT = 'バックアップを止めました'

/** 戻している間・undo の間の、下の段の字。数は送り始めてから出す */
export const busyText = (undoing: boolean, p?: Progress) => `${undoing ? '元に戻しています' : '戻しています'}${p?.total ? ` ${p.sent}/${p.total}` : ''}`

/** 戻す画面の見出し: 3.15 mon */
export const dayTitle = (day: DateStr) => `${Number(day.slice(5, 7))}.${Number(day.slice(8))} ${weekdayOf(day)}`

/** 違うものの見出しと説明。n は残っている行の数 */
export function sectionText(s: Pick<DiffSection, 'kind' | 'at' | 'how'>, n: number): { name: string; note: string } {
  switch (s.kind) {
    case 'bulk':
      return { name: 'changed', note: `${s.at} に${n}件まとめて変わった` }
    case 'gone':
      return { name: 'gone', note: '今は無い' }
    case 'changed':
      return { name: 'changed', note: '中身が違う' }
    case 'closed':
      return { name: 'closed', note: s.at ? `${s.at} に${n}件まとめて${s.how}` : `そのあと完了・取りやめにした ${n}件` }
    case 'files':
      return { name: 'files', note: 'ファイルごと入れ替え' }
  }
}
