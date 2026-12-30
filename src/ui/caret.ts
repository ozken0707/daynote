// 長い本文で、打っている所を見失わないための手伝い。
// 欄の高さを測り直すと一瞬縮み、スクロールが上へ戻る。ブラウザが打った所へ寄せ直すのは、キーで打ったときだけ

const scrollerOf = (el: Element) => el.closest('.sheet') ?? document.scrollingElement

/** 高さを測り直す間、スクロールの位置を動かさない */
export function keepScroll(el: Element | null, measure: () => void) {
  const scroller = el && scrollerOf(el)
  const top = scroller?.scrollTop ?? 0
  measure()
  if (scroller && scroller.scrollTop !== top) scroller.scrollTop = top
}

const COPIED = ['font', 'letterSpacing', 'padding', 'border', 'boxSizing', 'tabSize', 'whiteSpace', 'overflowWrap', 'wordBreak', 'lineBreak'] as const

/** カーソルのある行が隠れていたら、見える所まで動かす。同じ字組みの見えない写しで場所を測る */
export function revealCaret(el: HTMLTextAreaElement) {
  const copy = document.createElement('div')
  const from = getComputedStyle(el)
  for (const k of COPIED) copy.style[k] = from[k]
  Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px` })
  const caret = document.createElement('span')
  caret.textContent = '\u200b'
  copy.append(el.value.slice(0, el.selectionEnd), caret)
  el.after(copy)
  const line = caret.getBoundingClientRect()
  copy.remove()
  // 上は張り付いた列、下は下の段かキーボードの上の列に隠れる分を除いた所が、見える範囲
  const bar = el.parentElement?.querySelector('.md-top')
  const foot = el.closest('.sheet')?.querySelector('.sheet-foot') ?? document.querySelector('.md-dock')
  const top = Math.max(0, bar?.getBoundingClientRect().bottom ?? 0) + 8
  const bottom = (foot?.getBoundingClientRect().top ?? innerHeight) - 8
  const by = line.bottom > bottom ? line.bottom - bottom : line.top < top ? line.top - top : 0
  if (by) scrollerOf(el)?.scrollBy({ top: by, behavior: 'instant' })
}
