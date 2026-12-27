// 選ぶ丸の形。行を右へ引いている間の丸(list/slide.ts)は React の外で作るので、ここに分けて両方で使う。
export const CHECK_PATH = 'M5.3 9.2L7.7 11.6L12.7 6.6'

/** 引いている間の丸 */
export function makePickDot(): HTMLElement {
  const dot = document.createElement('span')
  dot.className = 'pick-dot pulling'
  dot.setAttribute('aria-hidden', 'true')
  dot.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="${CHECK_PATH}"/></svg>`
  return dot
}
