// 日付の見出しの saturday・sunday の字に付ける色の class(今日画面・week・カレンダーの一覧で同じ。色は tokens.css)
import { dayTone } from '../model/dates'
import type { DateStr } from '../model/types'

export function toneClass(date: DateStr): string {
  const tone = dayTone(date)
  return tone ? `tone-${tone}` : ''
}
