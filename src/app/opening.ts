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

// 表紙を出せるのは、開いた回の最初の読み込みと、ログインし終えたあとの読み込みだけ
let decided: boolean | null = null
let firstLoadEnded = false
let afterLogin = false
/** 表紙を出した印を残す前の値(ログインが要るとわかったら戻す) */
let markBefore: string | null = null

function readMark(): string | null {
  try {
    return localStorage.getItem(COVER_KEY)
  } catch {
    return null
  }
}
function writeMark(v: string | null) {
  try {
    if (v === null) localStorage.removeItem(COVER_KEY)
    else localStorage.setItem(COVER_KEY, v)
  } catch {
    /* 残せなくても動きは変えない */
  }
}

/** 今の読み込みが終わった(次の読み込みでもう一度決める) */
export function endLoad() {
  firstLoadEnded = true
  decided = null
}

/** ログインし終えた。このあとの読み込みで、その日まだ表紙を出していなければ表紙を出す */
export function allowCoverAfterLogin() {
  afterLogin = true
}

/** ログインし終えたあとの読み込みで表紙を出すか(出すならログインのあとも読み込み画面を出す) */
export function coverDue(now = new Date()): boolean {
  return motionOK() && isFirstOpenToday(readMark(), now)
}

/** 読み込みの始めに1回だけ決める(決めたら表紙を出した日を残す) */
export function decideCover(now = new Date()): boolean {
  if (decided !== null) return decided
  if (firstLoadEnded && !afterLogin) return (decided = false)
  afterLogin = false
  if (!motionOK()) return (decided = false)
  const last = readMark()
  decided = isFirstOpenToday(last, now)
  if (decided) {
    markBefore = last
    const today: DateStr = logicalDate(now)
    writeMark(today)
  }
  return decided
}

/** ログインが要るとわかった: 表紙はやめ、その日の表紙を出した印も残さない(ログインのあとで出す) */
export function cancelCover() {
  writeMark(markBefore)
  coverIntro = false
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
