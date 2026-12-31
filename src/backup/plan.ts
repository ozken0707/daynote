// バックアップの決まり(仕様書「バックアップと戻す」)。画面にもフォルダにもドライブにも触らない。
import { addDays, formatDateTime, logicalDate, monthOf } from '../model/dates'
import type { DateStr } from '../model/types'

/** 新しいほうから残す個数 */
export const KEEP_COUNT = 30
/** 戻す直前などに作る別名の zip を残す日数 */
export const KEEP_BEFORE_DAYS = 30
/** 件数をくらべる、過去の保存の回数 */
export const COUNT_HISTORY = 30
/** 保存できなかった日がこれだけ続いたら帯を出す(許可が切れたときはその日に出す) */
export const TELL_AFTER_DAYS = 3

export const backupName = (day: DateStr) => `daynote-${day}.zip`

/** 別名の zip の名前。hm は 2114 の形 */
export const beforeName = (day: DateStr, hm: string) => `daynote-${day}-before-${hm}.zip`

/** その時点の別名。同じ分にもうあれば、前のものを消さないよう次の分の名前にする */
export function freeBeforeName(at: Date, names: readonly string[]): string {
  const day = logicalDate(at)
  for (let i = 0; ; i++) {
    const clock = formatDateTime(new Date(at.getTime() + i * 60_000))
    const name = beforeName(day, clock.slice(11, 13) + clock.slice(14, 16))
    if (!names.includes(name)) return name
  }
}

export type BackupName = { name: string; day: DateStr; /** 別名なら 2114 の形 */ before?: string }

/** 自分が付けた名前か。違えば null(消さない・読まない) */
export function parseName(name: string): BackupName | null {
  const m = /^daynote-(\d{4}-\d{2}-\d{2})(?:-before-([01]\d|2[0-3])([0-5]\d))?\.zip$/.exec(name)
  if (!m || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`)) || addDays(m[1], 0) !== m[1]) return null
  return m[2] ? { name, day: m[1], before: m[2] + m[3] } : { name, day: m[1] }
}

/** その日の zip だけを、新しい順に */
export function dailyBackups(names: readonly string[]): BackupName[] {
  return names
    .map(parseName)
    .filter((n) => n !== null && !n.before)
    .map((n) => n!)
    .sort((a, b) => b.day.localeCompare(a.day))
}

/**
 * 消してよい zip。残すのは新しい30個と、月ごとの最後の1個。日数ではなく個数なので、しばらく開かなくても減らない。
 * 別名の zip は30日たったら消す。自分が付けた名前でないものは決して入れない
 */
export function removable(names: readonly string[], today: DateStr): string[] {
  const daily = dailyBackups(names)
  const months = new Set<string>()
  const drop: string[] = []
  daily.forEach((n, i) => {
    const month = monthOf(n.day)
    const lastOfMonth = !months.has(month)
    months.add(month)
    if (i >= KEEP_COUNT && !lastOfMonth) drop.push(n.name)
  })
  const limit = addDays(today, -KEEP_BEFORE_DAYS)
  for (const name of names) {
    const n = parseName(name)
    if (n?.before && n.day < limit) drop.push(name)
  }
  return drop
}

/** 前より急に減っていれば、その件数(1割以上かつ10件以上)。そうでなければ 0 */
export function suddenDrop(count: number, past: readonly number[]): number {
  const most = Math.max(0, ...past)
  const less = most - count
  return less >= 10 && less >= most * 0.1 ? less : 0
}

export type BackupFailure = {
  /** permission: Chrome の許可が切れた / notFound: フォルダが無い / other: そのほか(message が理由) */
  reason: 'permission' | 'notFound' | 'other'
  message: string
}

/** 帯を出すか。failedDays は、保存できた日を挟まずに保存できなかった日(電波がないなどで作らなかった日は入っていない) */
export function shouldTell(r: { failure: BackupFailure | null; failedDays: readonly DateStr[] } | null): boolean {
  if (!r?.failure) return false
  return r.failure.reason === 'permission' || r.failedDays.length >= TELL_AFTER_DAYS
}

export type BackupBand = { kind: 'backup'; pending: 0; reason: BackupFailure['reason']; message: string; /** 続けて保存できなかった日数 */ days: number }
export const bandFor = (f: BackupFailure, days: number): BackupBand => ({ kind: 'backup', pending: 0, reason: f.reason, message: f.message, days })

export function bandText(b: BackupBand): string {
  if (b.reason === 'permission') return 'Chrome の許可が切れて、バックアップが止まっています'
  return `${b.days}日続けてバックアップできていません。${b.message}`
}
/** 直すボタンの語 */
export const fixWord = (reason: BackupFailure['reason']) => ({ permission: 'allow', notFound: 'choose', other: 'retry' })[reason]

/** Finder でフォルダごと zip にし直すと、全部が1つのフォルダの中に入る。その1段を外して daynote/ からのパスにする */
export function withoutTopFolder<T extends { path: string }>(files: readonly T[]): T[] {
  const top = files[0]?.path.split('/')[0]
  if (!top || ROOT_NAMES.has(top) || !files.every((f) => f.path.startsWith(`${top}/`))) return [...files]
  return files.map((f) => ({ ...f, path: f.path.slice(top.length + 1) }))
}
const ROOT_NAMES = new Set(['tasks', 'done', 'partial', 'repeats', 'memos', 'inbox'])

/**
 * 保存先を選べる端末か: Mac の Chrome だけ。Android の Chrome にも同じ機能があり、iPad は Mac と名乗るので、
 * 機能があるかだけでは決めない
 */
export function isBackupSupported(env: {
  hasPicker: boolean
  maxTouchPoints: number
  uaData?: { mobile: boolean; platform: string; brands: readonly { brand: string }[] }
}): boolean {
  const ua = env.uaData
  return env.hasPicker && !!ua && !ua.mobile && ua.platform === 'macOS' && env.maxTouchPoints <= 1 && ua.brands.some((b) => b.brand === 'Google Chrome')
}
