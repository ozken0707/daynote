// 仕様書「ファイルの形」の型。ファイルに書く英語の値はここで固定する。

export const STATUSES = ['todo', 'done', 'dropped'] as const
export const PRIORITIES = ['essential', 'soon', 'someday'] as const
/** エリアの値。この順が最初の並び(themes.yaml で並べ替えられる) */
export const AREAS = ['university', 'study', 'hobby', 'life'] as const
export const KINDS = ['assignment', 'exam'] as const
export const SECTIONS = ['everyday', 'weekly', 'hobbies', 'other'] as const
export const TIERS = ['main', 'sub', 'training'] as const
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export type Status = (typeof STATUSES)[number]
export type Priority = (typeof PRIORITIES)[number]
export type Area = (typeof AREAS)[number]
export type Kind = (typeof KINDS)[number]
export type Section = (typeof SECTIONS)[number]
export type Tier = (typeof TIERS)[number]
export type Weekday = (typeof WEEKDAYS)[number]

/** YYYY-MM-DD */
export type DateStr = string
/** HH:MM */
export type TimeStr = string
/** YYYY-MM-DDTHH:MM:SS+09:00 */
export type DateTimeStr = string

/** 知らない項目(手やAIで足されたもの)を消さずに持ち回るための入れ物 */
export type Extra = Record<string, unknown>

/** tasks/ done/YYYY-MM/ inbox/ の id.md */
export type Task = {
  id: string
  title: string
  status: Status
  priority: Priority
  /** やる日(終わらせる日)。1つだけ */
  do?: DateStr
  /** 進める日(少しやる日)。古い順。過ぎた日も、次に書くまでは残っていることがある */
  progress?: DateStr[]
  /** 実際に進めた日の記録。古い順 */
  progressed?: DateStr[]
  due?: DateStr
  due_time?: TimeStr
  area?: Area
  theme?: string
  kind?: Kind
  parent?: string
  created: DateTimeStr
  updated: DateTimeStr
  closed?: DateTimeStr
  /** メモ欄(Markdown) */
  body: string
  extra?: Extra
}

/** repeats/ の id.md */
/** 休止した1つの期間。from は休み始めた日、to は再開の日(その日からまた出る)。to が無ければ決めずに休んでいる */
export type Pause = { from: DateStr; to?: DateStr }

export type Repeat = {
  id: string
  title: string
  section: Section
  /** weekly だけ */
  days?: Weekday[]
  /** hobbies だけ。週の目標(分) */
  target_min?: number
  goal?: string
  tier?: Tier
  /** 休止した期間(from の順)。休止中かどうかは model/pause.ts の pauseOn で決める */
  pauses?: Pause[]
  area?: Area
  theme?: string
  created: DateTimeStr
  updated: DateTimeStr
  body: string
  extra?: Extra
}

export type LogEntry = { at: DateTimeStr; min: number }

/** done/YYYY-MM/ の「繰り返しのid_日付.md」 */
export type RepeatDone = {
  repeat: string
  title: string
  date: DateStr
  /** hobbies だけ */
  log?: LogEntry[]
  body: string
  extra?: Extra
}

/** memos/ の id.md。本文の1行目が題名 */
export type Memo = {
  id: string
  created: DateTimeStr
  updated: DateTimeStr
  body: string
  extra?: Extra
}

/** focus.md の1行。# で始まる行は小見出し */
export type FocusLine = { heading: boolean; text: string }

/** themes.yaml。エリアごとの名前の並び */
export type Themes = Record<Area, string[]> & {
  /** エリアの並び(themes.yaml のエリアの順。いつも4つ全部) */
  order: Area[]
}
