// 開いたときの読み込み画面の出し方(比べるページ「daynote 読み込みの形の比べ方」の mix「H2a + T3」「H2a + I3」)。
// - その日最初に開いたときだけ、読み込み画面をノートの表紙にする(終わったら右下の角からめくる。今日画面の並ぶ動きは出さない)
// - 2回目以降は方眼の上の読み込み画面で、終わったら今日画面の並ぶ動き
// - 「その日」はアプリの日付の決まり(朝4時で変わる)で数える。表紙を出した日を端末に残す
// - 動きを減らす設定では表紙を出さない
import { logicalDate } from '../model/dates'
import type { DateStr } from '../model/types'
import { motionOK } from '../ui/motion'

export const COVER_KEY = 'daynote.coverDate'

/** 字が跳ねる1周(ms)と、字ごとのずれ(ms)。字は 0〜6、青い「.」は 7 番目 */
export const PUNI_MS = 1900
export const PUNI_STEP_MS = 80
/** 1周のうち、跳ねて着地し終えるまで(キーフレームの 47%) */
export const PUNI_LAND_MS = Math.round(PUNI_MS * 0.47)
/** 表紙をめくる時間 */
export const CURL_MS = 800

/** 表紙を出すか: 最後に表紙を出した日(朝4時で変わる日)が今日でなければ出す */
export function isFirstOpenToday(lastCover: string | null, now: Date): boolean {
  return lastCover !== logicalDate(now)
}

let decided: boolean | null = null
let firstLoadEnded = false
/** 最初の読み込みが終わった。ログインし直しなどで読み込み画面がまた出ても、表紙にはしない */
export function endFirstLoad() {
  firstLoadEnded = true
}
/** 開いた回の中で1回だけ決める(決めたら表紙を出した日を残す) */
export function decideCover(now = new Date()): boolean {
  if (firstLoadEnded) return false
  if (decided !== null) return decided
  if (!motionOK()) return (decided = false)
  let last: string | null = null
  try {
    last = localStorage.getItem(COVER_KEY)
  } catch {
    /* 読めなければ出す */
  }
  decided = isFirstOpenToday(last, now)
  if (decided) {
    const today: DateStr = logicalDate(now)
    try {
      localStorage.setItem(COVER_KEY, today)
    } catch {
      /* 残せなくても表紙は出す */
    }
  }
  return decided
}

let coverIntro = false
/** 表紙をめくったあとは今日画面の並ぶ動きを出さない。表紙を出した回は true を1回だけ返す */
export function markCoverIntro() {
  coverIntro = true
}
export function takeCoverIntro(): boolean {
  const v = coverIntro
  coverIntro = false
  return v
}

/**
 * 読み込みが終わったとき、跳ねている途中の字が着地するまでの待ち(ms)。
 * elapsed はその字の動きが始まってからの時間(字ごとのずれを含む)。まだ跳ねていない・着地した字は 0
 */
export function landWait(elapsed: number, index: number): number {
  const t = elapsed - index * PUNI_STEP_MS
  if (t < 0) return 0
  const phase = t % PUNI_MS
  return phase < PUNI_LAND_MS ? PUNI_LAND_MS - phase : 0
}

/** 表紙のめくり: 進み(0〜1、ease-in-out)から、表紙の残り・折り返した角の形(clip-path) */
export function curlShapes(t: number, w: number, h: number) {
  const ez = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
  const p = ez * (w + h) * 1.02
  return {
    sheet: `polygon(0 0, ${w}px 0, ${w}px ${h - p}px, ${w - p}px ${h}px, 0 ${h}px)`,
    flap: `polygon(${w}px ${h - p}px, ${w - p}px ${h}px, ${w - p}px ${h - p}px)`,
  }
}
