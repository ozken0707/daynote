// ホーム画面のアイコンを長押しして「add」から開いたとき(manifest の shortcuts の ./?add)。
// 一度だけ読み、アドレスからは消す(読み込み直しても追加シートを開き直さない)。開くのは読み込み画面のあと(App.tsx)
export function takeAddParam(loc: Pick<Location, 'search' | 'pathname' | 'hash'>, replace: (url: string) => void): boolean {
  const params = new URLSearchParams(loc.search)
  if (!params.has('add')) return false
  params.delete('add')
  const rest = params.toString()
  replace(`${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash}`)
  return true
}
