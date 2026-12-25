// 今日画面の動き(仕様書「今日画面の動きと色」、試作「task-hub 今日画面の動き」の値)。
// 操作したときだけ動く。端末の「視差効果を減らす」がオンなら何も動かさない。

import { motionOK } from '../ui/motion'

export { motionOK }

// ---- 時間(ここだけで決める) ----
/** 四角を押してから線を引き終わるまで。list.css の値とそろえる */
export const PEN_MS = 460
/** ペンの線を引き終わってから一番下へ移るまで */
export const SINK_AFTER_PEN_MS = 600
export const MOVE_MS = 380
/** 日を変えたとき: 帯の黒い印・大きな日付・一覧の見出しが同時に動く時間(同じ MOVE_EASE で同時に終える) */
export const DAY_SWITCH_MS = 360
export const MOVE_EASE = 'cubic-bezier(.3,.7,.2,1)'
export { FOLD_MS } from '../ui/durations'

// ---- 方眼の位置(スクロールで少し遅れてずれる) ----
let gridY = 0
export function setGridOffset(y: number) {
  gridY = y
}
const GRID = 24

// ---- 方眼が光る(輪・波)。動いている間だけ描く ----

type Fx = { x: number; y: number; color: string; alpha: number; dur: number; max: number; width: number; line: number; t0: number }

let canvas: HTMLCanvasElement | null = null
let ctx: CanvasRenderingContext2D | null = null
const scratch = typeof document !== 'undefined' ? document.createElement('canvas') : null
const sctx = scratch?.getContext('2d') ?? null
let fxs: Fx[] = []
let raf = 0
let dpr = 1

function resize() {
  if (!canvas || !ctx || !scratch || !sctx) return
  dpr = devicePixelRatio || 1
  for (const c of [canvas, scratch]) {
    c.width = innerWidth * dpr
    c.height = innerHeight * dpr
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

/** 画面いっぱいの canvas を登録する(外すときは null) */
export function attachFxCanvas(el: HTMLCanvasElement | null) {
  canvas = el
  ctx = el?.getContext('2d') ?? null
  if (el) {
    resize()
    addEventListener('resize', resize)
  } else {
    removeEventListener('resize', resize)
  }
}

/** 箱の中の方眼の線(太さ line)を描き、grad が通す所だけ残す */
function lit(x0: number, y0: number, x1: number, y1: number, color: string, alpha: number, grad: CanvasGradient, line = 1) {
  if (!ctx || !sctx || !scratch) return
  x0 = Math.max(0, Math.floor(x0))
  y0 = Math.max(0, Math.floor(y0))
  x1 = Math.min(innerWidth, Math.ceil(x1))
  y1 = Math.min(innerHeight, Math.ceil(y1))
  const w = x1 - x0
  const h = y1 - y0
  if (w <= 0 || h <= 0 || alpha <= 0.002) return
  sctx.globalCompositeOperation = 'source-over'
  sctx.clearRect(x0, y0, w, h)
  sctx.fillStyle = color
  // 太い線も方眼の1pxの線の真ん中にそろえる
  const d = (line - 1) / 2
  for (let x = Math.ceil(x0 / GRID) * GRID; x < x1; x += GRID) sctx.fillRect(x - d, y0, line, h)
  const off = ((gridY % GRID) + GRID) % GRID
  for (let y = y0 + ((((off - y0) % GRID) + GRID) % GRID); y < y1; y += GRID) sctx.fillRect(x0, y - d, w, line)
  sctx.globalCompositeOperation = 'destination-in'
  sctx.fillStyle = grad
  sctx.fillRect(x0, y0, w, h)
  ctx.globalAlpha = alpha
  ctx.drawImage(scratch, x0 * dpr, y0 * dpr, w * dpr, h * dpr, x0, y0, w, h)
  ctx.globalAlpha = 1
}

function frame(now: number) {
  if (!ctx || !sctx) {
    raf = 0
    return
  }
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  fxs = fxs.filter((f) => now - f.t0 < f.dur)
  for (const f of fxs) {
    const k = (now - f.t0) / f.dur
    const e = 1 - (1 - k) ** 2.6
    const r = Math.max(1, f.max * e)
    const w = Math.min(r, f.width)
    const g = sctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r)
    const tail = 0.22 * (1 - k)
    g.addColorStop(0, `rgba(0,0,0,${tail * 0.4})`)
    g.addColorStop(Math.max(0, (r - w) / r), `rgba(0,0,0,${tail})`)
    g.addColorStop(Math.max(0, (r - w * 0.25) / r), '#000')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    lit(f.x - r, f.y - r, f.x + r, f.y + r, f.color, f.alpha * (1 - k) ** 1.4, g, f.line)
  }
  raf = fxs.length ? requestAnimationFrame(frame) : 0
}

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function farthest(x: number, y: number) {
  return Math.max(Math.hypot(x, y), Math.hypot(innerWidth - x, y), Math.hypot(x, innerHeight - y), Math.hypot(innerWidth - x, innerHeight - y))
}

export type Glow = 'progress' | 'check' | 'section' | 'day'

/**
 * 完了したときと進めたときだけ光らせる。濃さは 進めた < 完了 < 見出し全部 < 最後 の順。
 * progress: 進める日の四角を押したときの、完了より薄く小さい輪(約0.64秒)
 * check: その場所から小さな輪(約0.8秒)/ section: 見出しを全部終えた波(約1.6秒)/ day: その日の最後の1件の波(約1.9秒)
 * 色はどれもアイコンと同じ青(--accent。dark は dark の青)の1色
 */
export function glow(kind: Glow, x: number, y: number) {
  if (!motionOK() || !canvas) return
  const t0 = performance.now()
  if (kind === 'progress') fxs.push({ x, y, color: cssVar('--accent'), alpha: 0.3, dur: 640, max: 84, width: 30, line: 1, t0 })
  if (kind === 'check') fxs.push({ x, y, color: cssVar('--accent'), alpha: 0.48, dur: 770, max: Math.min(160, innerWidth * 0.42), width: 44, line: 1.5, t0 })
  if (kind === 'section') fxs.push({ x, y, color: cssVar('--accent'), alpha: 0.5, dur: 1580, max: farthest(x, y), width: 150, line: 1, t0 })
  if (kind === 'day') fxs.push({ x, y, color: cssVar('--accent'), alpha: 0.6, dur: 1925, max: farthest(x, y), width: 180, line: 1, t0 })
  if (!raf) raf = requestAnimationFrame(frame)
}
