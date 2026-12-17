// Markdown + frontmatter の読み書き。ブラウザで動く yaml だけを使う(Node 専用の部品は使わない)。
// YAML は 1.2 の core スキーマで読むので、日付や時刻は文字のまま残る。
import { parse, stringify } from 'yaml'

export class ParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ParseError'
  }
}

export type Fields = Record<string, unknown>

function normalize(text: string) {
  return text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

/** 本文の末尾の改行はそろえる(書くときに1つだけ付ける) */
function trimBody(body: string) {
  return body.replace(/\n+$/, '')
}

export function splitFrontmatter(text: string): { fields: Fields; body: string } {
  const t = normalize(text)
  if (!t.startsWith('---\n')) throw new ParseError('frontmatter がありません')
  const end = t.indexOf('\n---', 3)
  if (end < 0) throw new ParseError('frontmatter の終わりの --- がありません')
  const after = t.indexOf('\n', end + 4)
  const closing = t.slice(end + 1, after < 0 ? undefined : after)
  if (closing.trim() !== '---') throw new ParseError('frontmatter の終わりの --- がありません')
  const yamlText = t.slice(4, end + 1)
  let fields: unknown
  try {
    fields = yamlText.trim() === '' ? {} : parse(yamlText)
  } catch (e) {
    throw new ParseError(`frontmatter の YAML が読めません: ${(e as Error).message}`)
  }
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new ParseError('frontmatter が項目の並びになっていません')
  }
  const body = after < 0 ? '' : t.slice(after + 1)
  return { fields: fields as Fields, body: trimBody(body) }
}

/** fields は書く順に並べて渡す。undefined の項目は書かない */
export function joinFrontmatter(fields: Fields, body: string): string {
  const clean: Fields = {}
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) clean[k] = v
  const yamlText = Object.keys(clean).length ? stringify(clean, { lineWidth: 0 }) : ''
  const b = trimBody(body)
  return `---\n${yamlText}---\n${b ? b + '\n' : ''}`
}

export function parseYaml(text: string): unknown {
  try {
    return parse(normalize(text))
  } catch (e) {
    throw new ParseError(`YAML が読めません: ${(e as Error).message}`)
  }
}

export function stringifyYaml(value: unknown): string {
  return stringify(value, { lineWidth: 0 })
}
