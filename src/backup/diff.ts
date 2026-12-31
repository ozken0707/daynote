// バックアップの zip と今をくらべて、「戻す」の画面に並べる見出しと行を作る(仕様書「バックアップと戻す」の「戻す」)。
// 親と子のまとまり・まとめて変わったもの・無視する違いは、ここだけで決める。画面にもドライブにも触らない。
import { formatDateTime, logicalDate } from '../model/dates'
import { memoTitle, parseMemo, parseRepeat, parseRepeatDone, parseRepeatPartial, parseTask, parseThemes, serializeMemo, serializeRepeat, serializeRepeatDone, serializeRepeatPartial, serializeTask, serializeThemes } from '../model/files'
import { parseFocus, serializeFocus } from '../model/focus'
import { tidyProgress } from '../model/progress'
import { parseRepeatOrder, serializeRepeatOrder } from '../model/repeatOrder'
import { parseTaskOrder, serializeTaskOrder } from '../model/taskOrder'
import type { DateStr, Kid, LogEntry, Task } from '../model/types'
import { basename, check, keyFromPath, pathFor, type DocKind } from '../sync/docs'
import type { Snapshot } from '../sync/engine'
import { withoutTopFolder } from './plan'

/** 同じ時刻に、これだけまとめて変わっていたら1つの見出しにする */
export const BULK_COUNT = 5

export type RestoreItem = {
  key: string
  kind: DocKind
  /** バックアップの中身 */
  text: string
}
export type DiffField = { label: string; now: string; then: string }
/** ▾ の中の1つ。子は、名前(title)・無くなったものの説明(note)・違う項目(fields)を先に出す。then があれば中身の新旧 */
export type DiffDetail = { title?: string; note?: string; fields?: DiffField[]; now?: string; then?: string }

/** 1行。親と子は1つのまとまりで、items を一緒に戻す */
export type DiffRow = {
  id: string
  title: string
  /** 今は無いものの説明(メモ 3行 など) */
  note?: string
  fields: DiffField[]
  /** 一緒に戻す子の数(only: 親は変わっていない) */
  kids?: { count: number; only: boolean }
  /** ▾ で開いて見る中身 */
  details: DiffDetail[]
  items: RestoreItem[]
  /** 戻せない理由。選べない */
  blocked?: string
}
export type DiffSection = {
  kind: 'bulk' | 'gone' | 'changed' | 'closed' | 'files'
  /** まとめて変わった・まとめて閉じた時刻(3/17 14:02)。bulk と、closed のうちまとめて閉じた分だけ */
  at?: string
  /** まとめて閉じた分の閉じ方(完了 / 取りやめ / 完了・取りやめ) */
  how?: string
  /** 最初はたたんでおく(ふだんの完了だけ。まとめて閉じた分は、事故かもしれないので上に開いて置く) */
  folded?: boolean
  rows: DiffRow[]
}
export type Diff = {
  sections: DiffSection[]
  /** 違うものの数(行の数) */
  count: number
  /** バックアップのあとに足したもの(戻しても消さない)の数 */
  added: number
  /** zip の中で読めず、くらべられなかったファイルの数 */
  broken: number
}

/** 読めなくて戻せない理由。どのファイルか(親か子か、名前とファイル名。名前が無ければファイル名だけ)を先に出す */
function blockedText(bad: readonly One[], root: string, isParent: boolean): string {
  const label = (o: One) => {
    const [name, file] = [nameOf(o.item), basename(o.blocked!)]
    return name ? `「${name}」(${file})` : ` ${file} `
  }
  const names = (list: readonly One[]) => list.map(label).join('、')
  const kids = bad.filter((o) => o.item.key !== root)
  const main = bad.filter((o) => o.item.key === root)
  const which = [main.length && `${isParent ? '親' : ''}${names(main)}`, kids.length && `子${names(kids)}`].filter(Boolean).join('と')
  return `${which.trimStart()}のファイルが読めないので戻せません。ドライブでこのファイルを消すと戻せます。`
}

const FILES = ['focus', 'themes', 'taskOrder', 'repeatOrder'] as const
type FileKind = (typeof FILES)[number]
const FILE_TITLE: Record<FileKind, string> = { focus: 'focus', themes: 'themes', taskOrder: 'タスクの並び順', repeatOrder: '繰り返しの並び順' }
const isFile = (k: DocKind): k is FileKind => (FILES as readonly string[]).includes(k)

type Now = { key: string; text: string; modifiedTime?: string }
type Kind = 'gone' | 'changed' | 'closed'
/** 1つのファイルの違い */
type One = { item: RestoreItem; kind: Kind; title: string; note?: string; fields: DiffField[]; details: DiffDetail[]; at: string; /** 閉じた時刻(分まで)と閉じ方 */ closed?: { at: string; status: Task['status'] }; /** 今のファイルが読めないとき、その場所 */ blocked?: string }

/** ドライブと Finder で字の組み方(濁点)が違っても同じものとして数える */
const same = (key: string) => key.normalize('NFC')

/** zip の中身のうち、戻せる形のもの。決まりと違う形のものは入れない(戻すと送れなくなる) */
export function itemsOf(files: readonly { path: string; text: string }[]): { items: RestoreItem[]; broken: number } {
  const items = new Map<string, RestoreItem>()
  let broken = 0
  for (const f of withoutTopFolder(files)) {
    const k = keyFromPath(f.path.normalize('NFC'))
    if (!k) continue
    try {
      check(k.kind, f.text)
      pathFor(k.kind, f.text)
      items.set(k.key, { ...k, text: f.text })
    } catch {
      broken++
    }
  }
  return { items: [...items.values()], broken }
}

export function compare(zip: readonly { path: string; text: string }[], snap: Snapshot, at: Date): Diff {
  const today = logicalDate(at)
  const { items, broken } = itemsOf(zip)
  const now = new Map<string, Now>(snap.files.map((f) => [same(f.key), f]))
  const unreadable = new Map(snap.unreadable.map((u) => [keyFromPath(u.path.normalize('NFC'))?.key, u.path]))
  const inZip = new Set(items.map((i) => i.key))

  const ones = new Map<string, One>()
  for (const item of items) {
    const n = now.get(item.key)
    const bad = unreadable.get(item.key)
    const one = bad ? blockedOne(item, bad) : diffOne(n ? { ...item, key: n.key } : item, n, today)
    if (one) ones.set(item.key, one)
  }

  // 親と子は1つのまとまり。親が zip にも今にも無い子は、1つだけで並べる
  const tasks = new Map<string, Task>()
  for (const f of snap.files) if (f.kind === 'task') tasks.set(same(f.key), parseTask(f.text))
  for (const i of items) if (i.kind === 'task' && !tasks.has(i.key)) tasks.set(i.key, parseTask(i.text))
  const parents = new Set([...tasks.values()].flatMap((t) => (t.parent ? [`task:${t.parent}`] : [])))
  const rootOf = (key: string) => {
    const parent = tasks.get(key)?.parent
    return parent && tasks.has(`task:${parent}`) ? `task:${parent}` : key
  }
  const groups = new Map<string, string[]>()
  for (const [key, one] of ones) {
    const root = one.item.kind === 'task' ? rootOf(key) : key
    groups.set(root, [...(groups.get(root) ?? []), key])
  }

  const rows: { row: DiffRow; kind: Kind | 'files'; at: string; closed?: One['closed'] }[] = []
  for (const [root, keys] of groups) {
    const parent = ones.get(root)
    const kids = keys.filter((k) => k !== root).map((k) => ones.get(k)!)
    const all = parent ? [parent, ...kids] : kids
    const main = parent ?? kids.find((k) => k.kind === 'gone') ?? kids.find((k) => k.kind === 'changed') ?? kids[0]
    const bad = all.filter((o) => o.blocked)
    rows.push({
      kind: isFile(main.item.kind) ? 'files' : main.kind,
      at: all.map((o) => o.at).sort().at(-1)!,
      closed: main.closed,
      row: {
        id: root,
        title: parent?.title ?? tasks.get(root)!.title,
        ...(parent?.note && { note: parent.note }),
        fields: parent?.fields ?? [],
        ...(kids.length && { kids: { count: kids.length, only: !parent } }),
        details: [...(parent?.details ?? []), ...kids.flatMap(kidDetails)],
        items: all.map((o) => o.item),
        ...(bad.length && { blocked: blockedText(bad, root, parents.has(root)) }),
      },
    })
  }
  rows.sort((a, b) => b.at.localeCompare(a.at) || a.row.title.localeCompare(b.row.title))

  // 同じ時刻(分まで)に5件以上まとめて変わったものは、不具合の分を1回で選べるよう一番上に分ける
  const together = (kind: Kind, timeOf: (r: (typeof rows)[number]) => string | undefined) => {
    const byMinute = new Map<string, typeof rows>()
    for (const r of rows) {
      const minute = r.kind === kind && timeOf(r)?.slice(0, 16)
      if (minute) byMinute.set(minute, [...(byMinute.get(minute) ?? []), r])
    }
    return [...byMinute].filter(([, list]) => list.length >= BULK_COUNT).sort(([a], [b]) => b.localeCompare(a))
  }
  const bulk = together('changed', (r) => r.at)
  // まとめて閉じた分は、そのあと別の直しが入っていても分かるよう、閉じた時刻で見る
  const bulkClosed = together('closed', (r) => r.closed?.at)
  const inBulk = new Set([...bulk, ...bulkClosed].flatMap(([, list]) => list.map((r) => r.row)))
  const of = (kind: Kind | 'files') => rows.filter((r) => r.kind === kind && !inBulk.has(r.row)).map((r) => r.row)
  const all: DiffSection[] = [
    ...bulk.map(([minute, list]): DiffSection => ({ kind: 'bulk', at: shortTime(minute), rows: list.map((r) => r.row) })),
    ...bulkClosed.map(([minute, list]): DiffSection => ({ kind: 'closed', at: shortTime(minute), how: howClosed(list.map((r) => r.closed!.status)), rows: list.map((r) => r.row) })),
    { kind: 'gone', rows: of('gone') },
    { kind: 'changed', rows: of('changed') },
    { kind: 'closed', folded: true, rows: of('closed') },
    { kind: 'files', rows: of('files') },
  ]
  const sections = all.filter((s) => s.rows.length)

  // あとに足したもの。毎日の完了の記録(done/ の繰り返しと partial/)と、ファイルごと入れ替えるものは数えない
  const added = snap.files.filter((f) => !inZip.has(same(f.key)) && f.kind !== 'repeatDone' && f.kind !== 'repeatPartial' && !isFile(f.kind)).length
  return { sections, count: rows.length, added, broken }
}

const howClosed = (list: Task['status'][]) => [list.includes('done') && '完了', list.includes('dropped') && '取りやめ'].filter(Boolean).join('・')

/** 子の名前と違う項目。本文も違えば、続けて中身 */
const kidDetails = (o: One): DiffDetail[] => [{ title: o.title, ...(o.kind === 'gone' && { note: `今は無い · ${o.note}` }), ...(o.fields.length && { fields: o.fields }) }, ...o.details]

function blockedOne(item: RestoreItem, path: string): One {
  return { item, kind: 'changed', title: describe(item).title, fields: [], details: [], at: '', blocked: path }
}

/** 違いが無ければ null */
function diffOne(item: RestoreItem, now: Now | undefined, today: DateStr): One | null {
  if (!now) {
    if (isFile(item.kind) && canonical(item.kind, item.text, today) === '') return null
    const d = describe(item)
    return { item, kind: 'gone', ...d, fields: [], details: d.body ? [{ then: d.body }] : [], at: updatedOf(item.kind, item.text) ?? '' }
  }
  if (sameContent(item.kind, item.text, now.text, today)) return null
  const [a, b] = [updatedOf(item.kind, now.text), updatedOf(item.kind, item.text)]
  // 不具合などで updated を変えずに書き換わったものは、ドライブの更新日時を使う
  const at = a && a !== b ? a : now.modifiedTime ? formatDateTime(new Date(now.modifiedTime)) : (a ?? '')
  const { fields, details } = fieldsOf(item.kind, now.text, item.text, today)
  const t = item.kind === 'task' && parseTask(item.text).status === 'todo' ? parseTask(now.text) : null
  const closed = t && t.status !== 'todo' ? { at: t.closed ?? at, status: t.status } : undefined
  return { item, kind: closed ? 'closed' : 'changed', title: describe({ ...item, text: now.text }).title, fields, details, at, ...(closed && { closed }) }
}

/** 戻すと変わるものがあるか(無視する違いだけなら同じ) */
export const sameContent = (kind: DocKind, a: string, b: string, today: DateStr) => canonical(kind, a, today) === canonical(kind, b, today)

/** くらべるときの形。updated と過ぎた進める日の違いは無視し、書き方だけの違い(項目の順など)もそろえる */
function canonical(kind: DocKind, text: string, today: DateStr): string {
  switch (kind) {
    case 'task':
      return serializeTask({ ...tidyProgress(parseTask(text), today), updated: '' })
    case 'repeat':
      return serializeRepeat({ ...parseRepeat(text), updated: '' })
    case 'memo':
      return serializeMemo({ ...parseMemo(text), updated: '' })
    case 'repeatDone':
      return serializeRepeatDone(parseRepeatDone(text))
    case 'repeatPartial':
      return serializeRepeatPartial(parseRepeatPartial(text))
    case 'focus':
      return serializeFocus(parseFocus(text))
    case 'themes':
      return serializeThemes(parseThemes(text))
    case 'repeatOrder':
      return serializeRepeatOrder(parseRepeatOrder(text))
    case 'taskOrder':
      return serializeTaskOrder(parseTaskOrder(text))
  }
}

function updatedOf(kind: DocKind, text: string): string | undefined {
  if (kind === 'task') return parseTask(text).updated
  if (kind === 'repeat') return parseRepeat(text).updated
  if (kind === 'memo') return parseMemo(text).updated
  if (kind === 'repeatDone') return parseRepeatDone(text).log?.at(-1)?.at
  return undefined
}

const lineCount = (s: string) => (s.trim() ? s.trimEnd().split('\n').length : 0)
const linesText = (s: string) => (lineCount(s) ? `${lineCount(s)}行` : 'なし')

/** 名前。無ければ空 */
const nameOf = ({ kind, text }: RestoreItem) => (kind === 'memo' ? memoTitle(parseMemo(text)) : describe({ key: '', kind, text }).title).trim()

/** 題名と、今は無いときの説明・中身 */
function describe({ kind, text }: RestoreItem): { title: string; note: string; body?: string } {
  switch (kind) {
    case 'task': {
      const t = parseTask(text)
      return { title: t.title, note: t.status === 'todo' ? (t.due ? `task · due ${dueText(t)}` : 'task') : `task · ${t.status}`, body: t.body.trimEnd() || undefined }
    }
    case 'repeat': {
      const r = parseRepeat(text)
      return { title: r.title, note: r.section, body: r.body.trimEnd() || undefined }
    }
    case 'memo': {
      const m = parseMemo(text)
      return { title: memoTitle(m) || '(空のメモ)', note: `メモ ${lineCount(m.body)}行`, body: m.body.trimEnd() || undefined }
    }
    case 'repeatDone': {
      const d = parseRepeatDone(text)
      return { title: d.title, note: `${show(d.date)} の完了${d.log ? ` ${logText(d.log)}` : ''}`, body: d.body.trimEnd() || undefined }
    }
    case 'repeatPartial': {
      const p = parseRepeatPartial(text)
      return { title: p.title, note: `${show(p.date)} の途中まで ${p.kids.length}件`, body: p.body.trimEnd() || undefined }
    }
    default:
      return { title: FILE_TITLE[kind], note: 'ファイル', body: kind === 'focus' || kind === 'themes' ? text.trimEnd() || undefined : undefined }
  }
}

const DATE = /^\d{4}-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/
const NONE = 'なし'
const logText = (log: LogEntry[]) => `${log.length}回 ${log.reduce((n, e) => n + e.min, 0)}分`
/** 繰り返しの子は、名前を「・」でつないで出す */
const kidsText = (kids: Kid[] | undefined) => kids?.map((k) => k.title).join('・')
const dueText = (t: Pick<Task, 'due' | 'due_time'>) => (t.due ? show(t.due) + (t.due_time ? ` ${t.due_time}` : '') : NONE)
const shortTime = (s: string) => show(s)

/** 値を短く: 日付は 3/26、日時は 3/26 14:02 */
function show(v: unknown): string {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return NONE
  if (typeof v === 'string') {
    const m = DATE.exec(v)
    return m && v.length >= 10 && !/\s/.test(v) ? `${Number(m[1])}/${Number(m[2])}${m[3] ? ` ${m[3]}` : ''}` : v
  }
  if (Array.isArray(v)) return v.map(show).join(' ')
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

/** 行に出す違い。本文は行数だけを出し、中身は ▾ の中に入れる */
function fieldsOf(kind: DocKind, nowText: string, thenText: string, today: DateStr): { fields: DiffField[]; details: DiffDetail[] } {
  if (isFile(kind)) {
    if (kind === 'taskOrder' || kind === 'repeatOrder') return { fields: [], details: [] }
    return { fields: [{ label: '行', now: linesText(nowText), then: linesText(thenText) }], details: [{ now: nowText.trimEnd(), then: thenText.trimEnd() }] }
  }
  const read = (text: string): Record<string, unknown> => {
    if (kind === 'task') {
      const t = tidyProgress(parseTask(text), today)
      // 締切の日と時刻は1つに。完了の日時は、状態が違うときは状態だけを出す
      return { ...t, due: t.due && dueText(t), due_time: undefined }
    }
    if (kind === 'repeat') return { ...parseRepeat(text), kids: kidsText(parseRepeat(text).kids) }
    if (kind === 'repeatPartial') return { ...parseRepeatPartial(text), kids: kidsText(parseRepeatPartial(text).kids) }
    if (kind === 'memo') return { ...parseMemo(text) }
    const d = parseRepeatDone(text)
    return { ...d, log: d.log && logText(d.log) }
  }
  const [n, t] = [read(nowText), read(thenText)].map(({ extra, ...rest }) => ({ ...rest, ...(extra as object | undefined) }) as Record<string, unknown>)
  const fields: DiffField[] = []
  for (const k of new Set([...Object.keys(t), ...Object.keys(n)])) {
    if (k === 'id' || k === 'updated' || k === 'body' || (k === 'closed' && n.status !== t.status)) continue
    if (JSON.stringify(n[k] ?? null) !== JSON.stringify(t[k] ?? null)) fields.push({ label: k, now: show(n[k]), then: show(t[k]) })
  }
  const [nb, tb] = [String(n.body ?? ''), String(t.body ?? '')]
  if (nb === tb) return { fields, details: [] }
  fields.push({ label: kind === 'memo' ? '中身' : 'メモ', now: linesText(nb), then: linesText(tb) })
  return { fields, details: [{ now: nb.trimEnd(), then: tb.trimEnd() }] }
}
