// 休止の表示と帯の文(仕様書「繰り返しの休止」)
import { md } from '../add/text'
import type { DateStr, Pause } from '../model/types'

/** 詳細シートの題名の下: paused · since 12/15 · resume 2/8 */
export const pausedLine = (p: Pause) => ['paused', `since ${md(p.from)}`, p.to && `resume ${md(p.to)}`].filter(Boolean).join(' · ')

/** 小さいシートの下の段 */
export const pauseNote = (to?: DateStr) => (to ? `${md(to)} にまた出ます` : '日を選ばなければ、再開を押すまで休みます')

export const pausedText = (to?: DateStr) => (to ? `繰り返しを休止しました(${md(to)} に再開)` : '繰り返しを休止しました')
export const resumeDayText = (to?: DateStr) => (to ? `再開の日を ${md(to)} にしました` : '再開の日を外しました')
export const RESUMED = '繰り返しを再開しました'
