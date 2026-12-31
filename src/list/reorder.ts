// 行を並べ替える部品(今日画面・すべて画面の繰り返しとタスク、詳細シートの子、focus 編集シート)。
// つまんだ行が少し浮き、ほかの行がよけ、離すとその場に収まる。
// - 長押し(0.45秒)で持ち上がる。その前に 8px 動いたらやめる。その前に離したら、ふだんのタップ(詳細を開く)
// - 指を左へ動かしたら、長押しではなくスライド(slide を付けた行だけ)。右へ引いたら選び始める(onSelect を付けた行だけ)。同じ指の行き先(長押し・スライド・スクロール)は gesture.ts に聞いて、ここの1か所で決める
// - 四角(完了)は長押しの対象にしない
// - 持ち上がったら、震わせられる端末(Android)は短く震わせる
// - 動かせるのは同じまとまり(data-group が同じ行: 繰り返しは未完了どうし・完了どうし、hobbies は同じ区分。
//   タスクは締切とやる日が同じ行)の中だけ。持ち上げたら、まとまりの外の行を薄くする
// - すべて画面の親の行は、子といっしょに包み(data-move)ごと動く。今日画面の親の行は、下の子の行(data-child)を連れて動く
// - パソコンは行の左の余白に出る grip をつかめばすぐ動かせる(↑↓キーでも動かせる)。マウスの長押しでも動かせる
// - 端より先まで引いて離したら端へ入る。行き先は離したときの位置で決める(途中の動きを取りこぼしても合う)
// - 持ち上げている間は、行の入れ物のスクロール(シートの中なら シート、ほかは画面)の上下の端に近づくと自動でスクロールする
import { useEffect, useRef, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react'
import type { SyncEngine } from '../sync/engine'
import { saveTaskOrder } from '../sync/ops'
import { taskIdOfKey } from './rowKey'
import { clearOfEdge, gestureOf, SLIDE_START_PX } from './gesture'
import { buzz } from './buzz'
import { beginPull, beginSlide, endSlide, isClosingTap, isOpenRow, moveSlide } from './slide'
import { matches, MOUSE } from '../ui/media'
import { beginLift, clearLift, edgeStep, move, placeLift, returnLift, settleLift, type Lift } from './lift'

export const HOLD_MS = 450

/** 行の入れ物をスクロールさせているもの(シートの中ならシート)。無ければ画面(null) */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY
    if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) return n
  }
  return null
}
const scrollTopOf = (s: HTMLElement | null) => (s ? s.scrollTop : scrollY)
/** スクロールするものの、画面の中で見えている上下 */
function viewOf(s: HTMLElement | null): [number, number] {
  if (!s) return [0, innerHeight]
  const r = s.getBoundingClientRect()
  return [Math.max(0, r.top), Math.min(innerHeight, r.bottom)]
}

/** 並べ替えたあと、並びが新しい順になって描き直されたときに、つまんだ行だけを今の場所から収める(MovingItems が使う) */
type Settle = { key: string; fromTop: number; expect: string[]; timer: number }
const settles = new WeakMap<HTMLElement, Settle>()

/** 動かす単位の名前。子といっしょに包んだ親(すべて画面)は包みの data-move */
const keyOf = (el: HTMLElement) => (el.dataset.move ?? el.dataset.key)!

const itemsOf = (box: HTMLElement) =>
  [...box.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!(c.dataset.key || c.dataset.move))

const clearItems = (box: HTMLElement) => clearLift(itemsOf(box))

/** 包み(data-move)のまとまりは、中の先頭の行のもの */
const groupOf = (el: HTMLElement) => el.dataset.group ?? (el.dataset.move ? (el.firstElementChild as HTMLElement | null)?.dataset.group : undefined)

/** 今日画面の親の行が連れて動く、すぐ下の子の行 */
function followersOf(el: HTMLElement): HTMLElement[] {
  if (el.dataset.child !== undefined) return []
  const out: HTMLElement[] = []
  for (let n = el.nextElementSibling; n instanceof HTMLElement && n.dataset.child !== undefined; n = n.nextElementSibling) out.push(n)
  return out
}

/** 押した行の、動かす単位(包みがあれば包み)と、同じまとまりの単位(画面の順) */
function rangeOf(row: HTMLElement) {
  const wrap = row.parentElement
  const item = wrap && wrap.dataset.move && wrap.dataset.move === row.dataset.key ? wrap : row
  const box = item.parentElement
  if (!box) return null
  const group = row.dataset.group
  const els = itemsOf(box).filter((el) => groupOf(el) === group)
  return { item, box, els }
}

/** 持ち上げている間、まとまりの外の行を薄くする */
function dim(box: HTMLElement, blocks: HTMLElement[][]) {
  const area = box.closest<HTMLElement>('.section') ?? box
  area.classList.add('reordering')
  for (const el of blocks.flat()) el.classList.add('in-range')
  return () => {
    area.classList.remove('reordering')
    for (const el of blocks.flat()) el.classList.remove('in-range')
    // 完了した行も、待たずにほかの行と一緒に戻す
    area.classList.add('reordered')
    window.setTimeout(() => area.classList.remove('reordered'), 400)
  }
}

/**
 * MovingItems の描き直しで呼ぶ。並びが離したときの順になっていれば、ほかの行はもうよけた位置にいるので動かさず、
 * つまんだ行だけを今の見た目の場所から収める。true なら、この回はすべらせない
 */
export function takeSettle(box: HTMLElement): boolean {
  const s = settles.get(box)
  if (!s) return false
  const keys = itemsOf(box).map(keyOf)
  const inOrder = keys.filter((k) => s.expect.includes(k))
  if (inOrder.join('\n') !== s.expect.join('\n')) return false
  settles.delete(box)
  clearTimeout(s.timer)
  settleLift(itemsOf(box), s.key, s.fromTop, followersOf)
  return true
}

type Drag = {
  box: HTMLElement
  key: string
  pointerId: number
  /** まとまりの行(画面の順) */
  els: HTMLElement[]
  /** els のそれぞれと、いっしょに動く子の行 */
  blocks: HTMLElement[][]
  /** 薄くしたのを戻す */
  undim: () => void
  from: number
  /** 持ち上げてから */
  lift: Lift | null
  x0: number
  y0: number
  y: number
  /** 行の入れ物をスクロールさせているもの(null は画面) */
  scroller: HTMLElement | null
  scroll0: number
  raf: number
  onDrop: (keys: string[]) => void
}

/** 行に置いた指。長押し・スライド・スクロールのどれになるかが決まるまで */
type Press = {
  row: HTMLElement
  pointerId: number
  x0: number
  y0: number
  /** 置いた時刻 */
  t0: number
  slide: boolean
  onSelect?: () => void
  /** 長押しになるまで(長押しできない行・四角では 0) */
  timer: number
}

/** 離したあとの1回のクリック(詳細を開く)を止める */
function swallowNextClick() {
  const stop = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
  }
  window.addEventListener('click', stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 400)
}

export type ReorderRow = {
  'data-group'?: string
  onPointerDown?: (e: RPointerEvent<HTMLElement>) => void
  onContextMenu?: (e: React.MouseEvent) => void
}
export type ReorderGrip = {
  onPointerDown: (e: RPointerEvent<HTMLElement>) => void
  onKeyDown: (e: RKeyboardEvent<HTMLElement>) => void
}
/** grip が無いのは、まとまりには入るが自分は持ち上がらない行(詳細シートの閉じた子) */
export type ReorderBind = { row: ReorderRow; grip?: ReorderGrip }

/** fixed: まとまりには入るが、自分は持ち上がらない(ほかの行はその上下へ動かせる)。slide: 左へスライドできる。onSelect: 右へ引いて選び始める(slide の行だけ) */
type BindOptions = { fixed?: boolean; slide?: boolean; onSelect?: () => void }

/**
 * 並べ替えの部品。bind(group, key, onDrop) を行に付ける。onDrop にはまとまりの新しい並び(key)を渡す。
 * group が無い行は並べ替えられない(スライドだけ)
 */
export function useReorder() {
  const press = useRef<Press | null>(null)
  const sliding = useRef<number | null>(null)
  const drag = useRef<Drag | null>(null)
  const lift = useRef<(d: Drag) => void>(() => {})

  useEffect(() => {
    const place = () => {
      const d = drag.current
      if (d?.lift) placeLift(d.lift, d.y - d.y0 + (scrollTopOf(d.scroller) - d.scroll0))
    }

    /** 離した。y は離したときの位置(pointercancel では無い) */
    const finish = (y?: number) => {
      const d = drag.current
      if (!d) return
      // 行き先は離したときの位置で決める(端より先で離したら端)
      if (d.lift && y !== undefined) {
        d.y = y
        place()
      }
      drag.current = null
      cancelAnimationFrame(d.raf)
      d.undim()
      const l = d.lift
      if (!l) return
      swallowNextClick()
      if (l.to === l.from) {
        returnLift(l)
        return
      }
      const fromTop = l.els[l.from].getBoundingClientRect().top
      const keys = move(l.els.map(keyOf), l.from, l.to)
      // 描き直しが来なければ(書けなかったなど)、そのまま元に戻す
      const timer = window.setTimeout(() => {
        settles.delete(d.box)
        clearItems(d.box)
      }, 2000)
      settles.set(d.box, { key: d.key, fromTop, expect: keys, timer })
      d.onDrop(keys)
    }

    // 上下の端に近づいたら自動でスクロールする
    const edge = () => {
      const d = drag.current
      if (!d?.lift) return
      const by = edgeStep(d.y, ...viewOf(d.scroller))
      if (by) {
        if (d.scroller) d.scroller.scrollBy(0, by)
        else scrollBy(0, by)
        place()
      }
      d.raf = requestAnimationFrame(edge)
    }

    const onMove = (e: PointerEvent) => {
      if (sliding.current === e.pointerId) {
        moveSlide(e.clientX)
        return
      }
      const p = press.current
      if (p && p.pointerId === e.pointerId) {
        const g = gestureOf(e.clientX - p.x0, e.clientY - p.y0, { slide: p.slide, opened: isOpenRow(p.row), pull: !!p.onSelect })
        if (g === 'hold') return
        // もう長押しにはならない
        clearTimeout(p.timer)
        if (g === 'wait') return
        press.current = null
        // 始まりは10px動いた所(速い指でも、拾った場所によって動く量が変わらないように)
        const from = p.x0 + Math.sign(e.clientX - p.x0) * SLIDE_START_PX
        if (g === 'slide' ? beginSlide(p.row, from, { x: p.x0, t: p.t0 }) : g === 'pull' && beginPull(p.row, from, p.onSelect!)) {
          sliding.current = e.pointerId
          moveSlide(e.clientX)
        }
        return
      }
      const d = drag.current
      if (!d || e.pointerId !== d.pointerId) return
      e.preventDefault()
      d.y = e.clientY
      place()
    }
    /** 決まる前に離した(ふだんのタップ)・スライドを離した */
    const release = (e: PointerEvent, cancelled: boolean) => {
      if (press.current?.pointerId === e.pointerId) {
        clearTimeout(press.current.timer)
        press.current = null
      }
      if (sliding.current === e.pointerId) {
        sliding.current = null
        endSlide(cancelled, e.clientX)
      }
    }
    const onUp = (e: PointerEvent) => {
      release(e, false)
      if (drag.current && e.pointerId === drag.current.pointerId) finish(e.clientY)
    }
    const onCancel = (e: PointerEvent) => {
      release(e, true)
      if (drag.current && e.pointerId === drag.current.pointerId) finish()
    }
    // 持ち上げている間は、文字の選択とドラッグを始めない
    const onSelect = (e: Event) => {
      if (drag.current?.lift) e.preventDefault()
    }
    // 持ち上げている間・スライドしている間は、指でのスクロールを止める
    const onTouchMove = (e: TouchEvent) => {
      if ((drag.current?.lift || sliding.current !== null) && e.cancelable) e.preventDefault()
    }
    const onScroll = () => place()
    addEventListener('pointermove', onMove, { passive: false })
    addEventListener('pointerup', onUp)
    addEventListener('pointercancel', onCancel)
    // シートの中のスクロールも拾う
    addEventListener('scroll', onScroll, { capture: true, passive: true })
    document.addEventListener('touchmove', onTouchMove, { passive: false })
    document.addEventListener('selectstart', onSelect)
    document.addEventListener('dragstart', onSelect)
    lift.current = (d: Drag) => {
      d.lift = beginLift(d.els, d.from, d.blocks)
      d.undim = dim(d.box, d.blocks)
      d.scroll0 = scrollTopOf(d.scroller)
      buzz()
      d.raf = requestAnimationFrame(edge)
    }
    return () => {
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onCancel)
      removeEventListener('scroll', onScroll, { capture: true })
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('selectstart', onSelect)
      document.removeEventListener('dragstart', onSelect)
      clearTimeout(press.current?.timer)
      press.current = null
      if (sliding.current !== null) endSlide(true)
      sliding.current = null
      const d = drag.current
      if (d) {
        cancelAnimationFrame(d.raf)
        d.undim()
        clearItems(d.box)
      }
      drag.current = null
    }
  }, [])

  const busy = (e: RPointerEvent<HTMLElement>) =>
    !!press.current || !!drag.current || sliding.current !== null || (e.pointerType === 'mouse' && e.button !== 0)

  /** 行に指を置いた。長押し・スライド・スクロールのどれになるかは、動きを見て決める(onMove) */
  const down = (e: RPointerEvent<HTMLElement>, slide: boolean, onHold?: () => void, onSelect?: () => void) => {
    if (busy(e)) return
    const p: Press = { row: e.currentTarget, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), slide, onSelect, timer: 0 }
    press.current = p
    if (onHold) {
      p.timer = window.setTimeout(() => {
        if (press.current !== p) return
        press.current = null
        onHold()
      }, HOLD_MS)
    }
  }

  /** 持ち上げる。押した行の見出しの中で、同じまとまりの行を集める */
  const start = (e: { pointerId: number; clientX: number; clientY: number }, row: HTMLElement, key: string, onDrop: (keys: string[]) => void) => {
    const r = rangeOf(row)
    if (!r) return
    const { item, box, els } = r
    const from = els.indexOf(item)
    if (from < 0 || els.length < 2) return
    const d: Drag = {
      box,
      key,
      pointerId: e.pointerId,
      els,
      blocks: els.map((el) => [el, ...followersOf(el)]),
      undim: () => {},
      from,
      lift: null,
      x0: e.clientX,
      y0: e.clientY,
      y: e.clientY,
      scroller: scrollerOf(box),
      scroll0: 0,
      raf: 0,
      onDrop,
    }
    drag.current = d
    lift.current(d)
  }

  return (group: string | undefined, key: string, onDrop: (keys: string[]) => void, { fixed = false, slide = false, onSelect }: BindOptions = {}): ReorderBind => {
    const liftable = !!group && !fixed
    if (!liftable && !slide) return { row: { 'data-group': group } }
    return {
      row: {
        'data-group': group,
        onPointerDown: (e) => {
          // grip は別に受ける。中の別の行(子)から来たものは、その行が受ける
          const t = e.target as HTMLElement
          // 子をたたむ ▾ の上からは、長押しもスライドも始めない
          if (t.closest('.reorder-grip, .kid-fold') || t.closest('[data-key]') !== e.currentTarget) return
          // スライドは指だけ(パソコンは行の右に出るボタン)。画面の端から始めた指には反応しない
          const slides = slide && e.pointerType !== 'mouse' && !matches(MOUSE) && clearOfEdge(e.clientX, innerWidth)
          // 四角(完了)とスライドで出るボタンは長押しの対象にしない。開いた行を閉じるために置いた指も
          const holds = liftable && !t.closest('.check, .detail-kid-check, .row-acts') && !isClosingTap(e.pointerId)
          if (!slides && !holds) return
          const { currentTarget: row, pointerId, clientX, clientY } = e
          down(e, slides, holds ? () => start({ pointerId, clientX, clientY }, row, key, onDrop) : undefined, onSelect)
        },
        // Android の長押しのメニューを出さない
        onContextMenu: (e) => {
          if (drag.current) e.preventDefault()
        },
      },
      grip: liftable ? {
        onPointerDown: (e) => {
          e.preventDefault()
          const row = e.currentTarget.closest<HTMLElement>('[data-key]')
          if (row && !busy(e)) start(e, row, key, onDrop)
        },
        onKeyDown: (e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          const row = e.currentTarget.closest<HTMLElement>('[data-key]')
          const r = row && rangeOf(row)
          if (!r) return
          const keys = r.els.map(keyOf)
          const i = r.els.indexOf(r.item)
          const to = e.key === 'ArrowUp' ? i - 1 : i + 1
          if (i < 0 || to < 0 || to >= keys.length) return
          e.preventDefault()
          onDrop(move(keys, i, to))
          // 行が動いたあとも grip にとどまる
          const box = r.box
          requestAnimationFrame(() => box.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .reorder-grip`)?.focus())
        },
      } : undefined,
    }
  }
}

/** タスクの行を並べ替える bind。離したら範囲の新しい並びを task-order.yaml に書く */
export function taskReorderOf(engine: SyncEngine, reorder: ReturnType<typeof useReorder>) {
  return (range: string | undefined, key: string, options?: BindOptions) =>
    reorder(
      range,
      key,
      (keys) => {
        saveTaskOrder(
          engine,
          keys.map(taskIdOfKey),
        )
          .then((wrote) => (wrote ? engine.push() : undefined))
          .catch((e) => console.error(e))
      },
      options,
    )
}
