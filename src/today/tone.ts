// 日付の見出しの saturday・sunday(と祝日)の字に付ける色の class(今日画面・week・カレンダーの一覧で同じ。色は tokens.css)
import { dayTone } from '../model/dates'
import type { DateStr } from '../model/types'

export function toneClass(date: DateStr, holiday = false): string {
  const tone = dayTone(date, holiday)
  return tone ? `tone-${tone}` : ''
}
