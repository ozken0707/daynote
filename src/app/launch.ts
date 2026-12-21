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

/**
 * アイコンの add から開いた追加シートを、今開いてよいか。
 * 読み込み画面・表紙が終わり、ログインが要るなら先にログインを済ませ、そのあとの読み込み(同期)も終わってから。
 * known: 端末の写しを読み終えた(それまではログインが要るかが分からないので開かない)
 */
export function launchAddReady(s: { pending: boolean; known: boolean; listing: boolean; cover: boolean; needLogin: boolean; syncing: boolean }) {
  return s.pending && s.known && s.listing && !s.cover && !s.needLogin && !s.syncing
}
