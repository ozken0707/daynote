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
  type Pause,
  type Repeat,
  type Kid,
  type RepeatDone,
  type RepeatPartial,
  type Task,
  type Themes,
} from './types'
import { logicalDate, parseDateTime } from './dates'
import { pauseOn, tidyPauses } from './pause'
import { sortDates } from './progress'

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
  /** YYYY-MM-DD の並び。古い順にそろえ、同じ日は1つにする */
  optDates(key: string): string[] | undefined {
    const v = this.optList(key)
    if (v === undefined) return undefined
    const bad = v.find((d) => typeof d !== 'string' || !DATE.test(d))
    if (bad !== undefined) this.fail(key, `YYYY-MM-DD の並びではありません(${String(bad)})`)
    return sortDates(v as string[])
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
    progress: r.optDates('progress'),
    progressed: r.optDates('progressed'),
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
        progress: t.progress?.length ? t.progress : undefined,
        progressed: t.progressed?.length ? t.progressed : undefined,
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

/**
 * 休止した期間。前の paused: true(期間なし)は、updated の日から決めずに休んでいるとして読む。
 * 読んだだけでは書き直さず、次に書くときに pauses になる。paused: false は無いのと同じ
 */
function readPauses(r: Reader, updated: string): Pause[] | undefined {
  const pauses = r.optList('pauses')?.map((e, i): Pause => {
    const pr = new Reader((e ?? {}) as Fields, `繰り返し の pauses ${i + 1}件目`)
    return { from: pr.date('from'), to: pr.optDate('to') }
  })
  if (r.optBool('paused')) {
    const from = logicalDate(parseDateTime(updated))
    if (!pauseOn({ pauses }, from)) return tidyPauses([...(pauses ?? []), { from }])
  }
  return tidyPauses(pauses)
}

function readKids(r: Reader, what: string): Kid[] | undefined {
  return r.optList('kids')?.map((e, i): Kid => {
    const kr = new Reader((e ?? {}) as Fields, `${what} の kids ${i + 1}件目`)
    return { id: kr.text('id'), title: kr.text('title') }
  })
}

const writeKids = (kids: Kid[] | undefined) => (kids?.length ? kids.map((k) => ({ id: k.id, title: k.title })) : undefined)

export function parseRepeat(text: string): Repeat {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, '繰り返し')
  const days = r.optList('days')
  if (days && !days.every((d) => WEEKDAYS.includes(d as never))) {
    throw new ParseError(`繰り返し の days: mon〜sun ではない値があります(${days.join(', ')})`)
  }
  const updated = r.dateTime('updated')
  const rep: Repeat = {
    id: r.text('id'),
    title: r.text('title'),
    section: r.oneOf('section', SECTIONS),
    days: days as Repeat['days'],
    target_min: r.optNumber('target_min'),
    goal: r.optText('goal'),
    tier: r.optOneOf('tier', TIERS),
    pauses: readPauses(r, updated),
    kids: readKids(r, '繰り返し'),
    area: r.optOneOf('area', AREAS),
    theme: r.optText('theme'),
    created: r.dateTime('created'),
    updated,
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
        pauses: tidyPauses(t.pauses),
        kids: writeKids(t.kids),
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

// ---- 繰り返しの途中まで(ファイルの名前は完了と同じ「繰り返しのid_日付.md」) ----

export function parseRepeatPartial(text: string): RepeatPartial {
  const { fields, body } = splitFrontmatter(text)
  const r = new Reader(fields, '繰り返しの途中まで')
  const partial: RepeatPartial = {
    repeat: r.text('repeat'),
    title: r.text('title'),
    date: r.date('date'),
    kids: readKids(r, '繰り返しの途中まで') ?? [],
    body,
  }
  const extra = r.extra()
  return extra ? { ...partial, extra } : partial
}

export function serializeRepeatPartial(p: RepeatPartial): string {
  return joinFrontmatter(withExtra({ repeat: p.repeat, title: p.title, date: p.date, kids: writeKids(p.kids) }, p.extra), p.body)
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

/** メモの1行目を題名の字にする: 「# 」から「###### 」の記号を外す。後ろに空白の無い「#旅行」はそのまま */
export function titleText(line: string): string {
  return line.replace(/^#{1,6}\s+(?=\S)/, '')
}

/** 書く欄で「# 題名」と打った行の題名。# はちょうど1つで、後ろの空白は無くてもよい。題名の行でなければ null、# だけなら空 */
export function typedTitle(line: string): string | null {
  return /^\s*#(?!#)\s*(.*?)\s*$/.exec(line)?.[1] ?? null
}

/** 本文の1行目が題名。題名なしのメモ(1行目が空)は、本文の最初の行を代わりに使う */
export function memoTitle(m: Memo): string {
  const lines = m.body.split('\n')
  return titleText(lines[0].trim() ? lines[0] : (lines.find((l) => l.trim()) ?? ''))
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
  return { university: [], study: [], hobby: [], life: [], order: [...AREAS] }
}

/**
 * themes.yaml に書いてあるエリアの順から、4つ全部の並びを作る。書いていないエリアは、最初の並び(AREAS)で
 * すぐ前にあるエリアのあとに入れる(前が無ければ先頭)。今までのファイル(study が無い)は university → study → hobby → life になる
 */
export function fullAreaOrder(written: Area[]): Area[] {
  const out = [...written]
  for (const a of AREAS) {
    if (out.includes(a)) continue
    const i = AREAS.indexOf(a)
    const prev = i > 0 ? out.indexOf(AREAS[i - 1]) : -1
    out.splice(prev + 1, 0, a)
  }
  return out
}

export function parseThemes(text: string): Themes {
  const v = text.trim() === '' ? {} : parseYaml(text)
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw new ParseError('themes.yaml がエリアごとの並びになっていません')
  }
  const themes = emptyThemes()
  const written: Area[] = []
  for (const [k, list] of Object.entries(v)) {
    if (!AREAS.includes(k as Area)) throw new ParseError(`themes.yaml: 知らないエリアです(${k})`)
    written.push(k as Area)
    if (list === null) continue
    if (!Array.isArray(list)) throw new ParseError(`themes.yaml の ${k}: 並びではありません`)
    themes[k as Area] = list.map((x) => String(x))
  }
  themes.order = fullAreaOrder(written)
  return themes
}

/**
 * エリアを t.order の順に書く(エリアの順は themes.yaml のエリアの順)。テーマの無いエリアは、
 * 書かなくても読み直して同じ順になるなら書かず、順が変わるなら空の並び([])で書く
 */
export function serializeThemes(t: Themes): string {
  const order = fullAreaOrder(t.order.filter((a, i) => AREAS.includes(a) && t.order.indexOf(a) === i))
  let keys = [...order]
  for (const a of order) {
    if (t[a].length) continue
    const without = keys.filter((k) => k !== a)
    if (fullAreaOrder(without).join() === order.join()) keys = without
  }
  if (!keys.length) return ''
  const out: Record<string, string[]> = {}
  for (const a of keys) out[a] = t[a]
  return stringifyYaml(out)
}

// ----

function dropUndefined<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]
  return o
}
