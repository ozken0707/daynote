// 趣味の時間の数字の形(仕様書「趣味の時間は…分で打ち、表示は時間(h)」)。
import { hours } from '../today/sections'

/** 打った分を数に直す。足せないもの(空・0・上限より上)は null */
export function parseMinutes(text: string, max: number): number | null {
  if (!/^\d+$/.test(text)) return null
  const n = Number(text)
  return n > 0 && n <= max ? n : null
}

/** 足した1回の形: +30m */
export const logText = (min: number) => `+${min}m`

/** 足した時刻の形: 10:12(at は 2026-12-17T10:12:30+09:00 の形) */
export const atText = (at: string) => at.slice(11, 16)

/** 今週の合計が目標に届いたか(届いた1回だけ輪を出す) */
export function reachedGoal(before: number, after: number, target: number) {
  return target > 0 && before < target && after >= target
}

/** 足したあとの「元に戻す」の帯の文: 45分を記録しました */
export const addedText = (min: number) => `${min}分を記録しました`

/** 打っている間の今週の合計(一覧・今週の合計と同じ小数1桁): this week 1.5h → 2.3h */
export const previewText = (weekMin: number, min: number) => `this week ${hours(weekMin)}h → ${hours(weekMin + min)}h`
