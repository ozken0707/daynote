// ファイルの形ごとの読み込み(parse)と書き出し(serialize)。
// 項目の順は仕様書「ファイルの形」の並び。空の項目は書かない。知らない項目は後ろに残す。
import { ParseError, joinFrontmatter, parseYaml, splitFrontmatter, stringifyYaml, type Fields } from './frontmatter'
import {
  AREAS,
  KINDS,
  PRIORITIES,
  SECTIONS,
  STATUSES,
  TIERS,
  WEEKDAYS,
  type Area,
  type Extra,
  type FocusLine,
  type LogEntry,
  type Memo,
  type Repeat,
  type RepeatDone,
  type Task,
  type Themes,
} from './types'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/

class Reader {
  private used = new Set<string>()
  private f: Fields
  private what: string
  constructor(f: Fields, what: string) {
    this.f = f
    this.what = what
  }

  private raw(key: string) {
    this.used.add(key)
    const v = this.f[key]
    return v === null || v === '' ? undefined : v
  }
  private fail(key: string, msg: string): never {
    throw new ParseError(`${this.what} の ${key}: ${msg}`)
  }
  private need<T>(key: string, v: T | undefined): T {
    if (v === undefined) this.fail(key, 'ありません')
    return v
  }

  optText(key: string): string | undefined {
    const v = this.raw(key)
    if (v === undefined) return undefined
    // 手で書いた 123 や true も題名として受け取る
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v)
    this.fail(key, '文字ではありません')
  }
  text(key: string) {
    return this.need(key, this.optText(key))
  }
  private optPattern(key: string, re: RegExp, label: string) {
    const v = this.raw(key)
    if (v === undefined) return undefined
    if (typeof v !== 'string' || !re.test(v)) this.fail(key, `${label}の形ではありません(${String(v)})`)
    return v
  }
  optDate(key: string) {
    return this.optPattern(key, DATE, 'YYYY-MM-DD ')
  }
  date(key: string) {
    return this.need(key, this.optDate(key))
  }
  optTime(key: string) {
    return this.optPattern(key, TIME, 'HH:MM ')
  }
  optDateTime(key: string) {
    return this.optPattern(key, DATETIME, 'YYYY-MM-DDTHH:MM:SS+09:00 ')
  }
  dateTime(key: string) {
    return this.need(key, this.optDateTime(key))
  }
  optOneOf<T extends string>(key: string, values: readonly T[]): T | undefined {
    const v = this.raw(key)
    if (v === undefined) return undefined
    if (!values.includes(v as T)) this.fail(key, `${values.join('・')} のどれでもありません(${String(v)})`)
    return v as T
  }
  oneOf<T extends string>(key: string, values: readonly T[]): T {
    return this.need(key, this.optOneOf(key, values))
  }
  optNumber(key: string) {
    const v = this.raw(key)
    if (v === undefined) return undefined
    if (typeof v !== 'number' || !Number.isFinite(v)) this.fail(key, '数ではありません')
    return v
  }
  optBool(key: string) {
    const v = this.raw(key)
    if (v === undefined) return undefined
    if (typeof v !== 'boolean') this.fail(key, 'true か false ではありません')
    return v
  }
  optList(key: string): unknown[] | undefined {
    const v = this.raw(key)
    if (v === undefined) return undefined
    if (!Array.isArray(v)) this.fail(key, '並びではありません')
    return v.length ? v : undefined
  }
  extra(): Extra | undefined {
    const rest = Object.entries(this.f).filter(([k]) => !this.used.has(k))
    return rest.length ? Object.fromEntries(rest) : undefined
  }
}

function withExtra(fields: Fields, extra?: Extra): Fields {
  if (!extra) return fields
  const out = { ...fields }
  for (const [k, v] of Object.entries(extra)) if (!(k in out)) out[k] = v
  return out
}

// ---- タスク ----

export function parseTask(text: string): Task {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, 'タスク')
  const task: Task = {
    id: r.text('id'),
    title: r.text('title'),
    status: r.oneOf('status', STATUSES),
    priority: r.oneOf('priority', PRIORITIES),
    do: r.optDate('do'),
    due: r.optDate('due'),
    due_time: r.optTime('due_time'),
    area: r.optOneOf('area', AREAS),
    theme: r.optText('theme'),
    kind: r.optOneOf('kind', KINDS),
    parent: r.optText('parent'),
    created: r.dateTime('created'),
    updated: r.dateTime('updated'),
    closed: r.optDateTime('closed'),
    body,
  }
  const extra = r.extra()
  return dropUndefined(extra ? { ...task, extra } : task)
}

export function serializeTask(t: Task): string {
  return joinFrontmatter(
    withExtra(
      {
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        do: t.do,
        due: t.due,
        due_time: t.due_time,
        area: t.area,
        theme: t.theme,
        kind: t.kind,
        parent: t.parent,
        created: t.created,
        updated: t.updated,
        closed: t.closed,
      },
      t.extra,
    ),
    t.body,
  )
}

// ---- 繰り返し ----

export function parseRepeat(text: string): Repeat {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, '繰り返し')
  const days = r.optList('days')
  if (days && !days.every((d) => WEEKDAYS.includes(d as never))) {
    throw new ParseError(`繰り返し の days: mon〜sun ではない値があります(${days.join(', ')})`)
  }
  const rep: Repeat = {
    id: r.text('id'),
    title: r.text('title'),
    section: r.oneOf('section', SECTIONS),
    days: days as Repeat['days'],
    target_min: r.optNumber('target_min'),
    goal: r.optText('goal'),
    tier: r.optOneOf('tier', TIERS),
    paused: r.optBool('paused'),
    area: r.optOneOf('area', AREAS),
    theme: r.optText('theme'),
    created: r.dateTime('created'),
    updated: r.dateTime('updated'),
    body,
  }
  const extra = r.extra()
  return dropUndefined(extra ? { ...rep, extra } : rep)
}

export function serializeRepeat(t: Repeat): string {
  return joinFrontmatter(
    withExtra(
      {
        id: t.id,
        title: t.title,
        section: t.section,
        days: t.days?.length ? t.days : undefined,
        target_min: t.target_min,
        goal: t.goal,
        tier: t.tier,
        paused: t.paused,
        area: t.area,
        theme: t.theme,
        created: t.created,
        updated: t.updated,
      },
      t.extra,
    ),
    t.body,
  )
}

// ---- 繰り返しの完了 ----

export function repeatDoneFileName(repeatId: string, date: string) {
  return `${repeatId}_${date}.md`
}

export function parseRepeatDone(text: string): RepeatDone {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, '繰り返しの完了')
  const rawLog = r.optList('log')
  const log = rawLog?.map((e, i): LogEntry => {
    const lr = new Reader((e ?? {}) as Fields, `繰り返しの完了 の log ${i + 1}件目`)
    const min = lr.optNumber('min')
    if (min === undefined) throw new ParseError(`繰り返しの完了 の log ${i + 1}件目 の min: ありません`)
    return { at: lr.dateTime('at'), min }
  })
  const done: RepeatDone = {
    repeat: r.text('repeat'),
    title: r.text('title'),
    date: r.date('date'),
    log,
    body,
  }
  const extra = r.extra()
  return dropUndefined(extra ? { ...done, extra } : done)
}

export function serializeRepeatDone(d: RepeatDone): string {
  return joinFrontmatter(
    withExtra(
      {
        repeat: d.repeat,
        title: d.title,
        date: d.date,
        log: d.log?.length ? d.log.map((e) => ({ at: e.at, min: e.min })) : undefined,
      },
      d.extra,
    ),
    d.body,
  )
}

// ---- メモ ----

export function parseMemo(text: string): Memo {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, 'メモ')
  const memo: Memo = { id: r.text('id'), created: r.dateTime('created'), updated: r.dateTime('updated'), body }
  const extra = r.extra()
  return extra ? { ...memo, extra } : memo
}

export function serializeMemo(m: Memo): string {
  return joinFrontmatter(withExtra({ id: m.id, created: m.created, updated: m.updated }, m.extra), m.body)
}

/** 本文の1行目が題名 */
export function memoTitle(m: Memo): string {
  return m.body.split('\n')[0] ?? ''
}

// ---- focus ----

export function parseFocus(text: string): FocusLine[] {
  return text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '')
    .map((l) =>
      l.startsWith('#') ? { heading: true, text: l.replace(/^#+\s*/, '') } : { heading: false, text: l },
    )
}

export function serializeFocus(lines: FocusLine[]): string {
  const out = lines.filter((l) => l.text.trim() !== '').map((l) => (l.heading ? `# ${l.text}` : l.text))
  return out.length ? out.join('\n') + '\n' : ''
}

// ---- テーマ ----

export function emptyThemes(): Themes {
  return { university: [], hobby: [], life: [] }
}

export function parseThemes(text: string): Themes {
  const v = text.trim() === '' ? {} : parseYaml(text)
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw new ParseError('themes.yaml がエリアごとの並びになっていません')
  }
  const themes = emptyThemes()
  for (const [k, list] of Object.entries(v)) {
    if (!AREAS.includes(k as Area)) throw new ParseError(`themes.yaml: 知らないエリアです(${k})`)
    if (list === null) continue
    if (!Array.isArray(list)) throw new ParseError(`themes.yaml の ${k}: 並びではありません`)
    themes[k as Area] = list.map((x) => String(x))
  }
  return themes
}

export function serializeThemes(t: Themes): string {
  const out: Record<string, string[]> = {}
  for (const a of AREAS) if (t[a].length) out[a] = t[a]
  return Object.keys(out).length ? stringifyYaml(out) : ''
}

// ----

function dropUndefined<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]
  return o
}
