// 見た目(auto・light・dark)。端末ごとに持つ(仕様書「形と同期」)。<html data-scheme> に light / dark を付け、色の変数を切り替える。
// 開いた直後に色が一瞬変わらないよう、同じことを index.html でも先にしている。
export const APPEARANCES = ['auto', 'light', 'dark'] as const
export type Appearance = (typeof APPEARANCES)[number]

const KEY = 'daynote.appearance'
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function getAppearance(): Appearance {
  const v = localStorage.getItem(KEY)
  return (APPEARANCES as readonly string[]).includes(v ?? '') ? (v as Appearance) : 'auto'
}

/** auto のときの色は、端末の設定から決める */
export function schemeOf(a: Appearance, systemDark: boolean): 'light' | 'dark' {
  return a === 'auto' ? (systemDark ? 'dark' : 'light') : a
}

function apply() {
  document.documentElement.dataset.scheme = schemeOf(getAppearance(), matchMedia(DARK_QUERY).matches)
}

export function setAppearance(a: Appearance) {
  if (a === 'auto') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, a)
  apply()
}

let started = false
/** 起動したときに1回。auto のまま端末の設定が変わったら付いていく */
export function startAppearance() {
  if (started) return
  started = true
  apply()
  matchMedia(DARK_QUERY).addEventListener('change', apply)
}
