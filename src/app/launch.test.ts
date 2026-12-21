// ホーム画面のアイコンの「add」から開いたとき
import { describe, expect, it } from 'vitest'
import manifestText from '../../public/manifest.webmanifest?raw'
import { launchAddReady, takeAddParam } from './launch'

describe('アイコンの add から開く', () => {
  it('?add があれば true を返し、アドレスから消す(ほかの値とハッシュは残す)', () => {
    const urls: string[] = []
    expect(takeAddParam({ pathname: '/daynote/', search: '?add', hash: '' }, (u) => urls.push(u))).toBe(true)
    expect(takeAddParam({ pathname: '/daynote/', search: '?x=1&add', hash: '#a' }, (u) => urls.push(u))).toBe(true)
    expect(urls).toEqual(['/daynote/', '/daynote/?x=1#a'])
  })
  it('無ければ false で、アドレスはそのまま', () => {
    const urls: string[] = []
    expect(takeAddParam({ pathname: '/daynote/', search: '', hash: '' }, (u) => urls.push(u))).toBe(false)
    expect(urls).toEqual([])
  })
  it('manifest の shortcuts に add があり、./?add を開く', () => {
    const m = JSON.parse(manifestText)
    expect(m.shortcuts).toEqual([expect.objectContaining({ name: 'add', url: './?add' })])
  })
})

describe('アイコンの add で追加シートを開くとき', () => {
  const base = { pending: true, known: true, listing: true, cover: false, needLogin: false, syncing: false }
  it('読み込み画面・表紙が終わっていれば開く', () => {
    expect(launchAddReady(base)).toBe(true)
    expect(launchAddReady({ ...base, listing: false })).toBe(false)
    expect(launchAddReady({ ...base, cover: true })).toBe(false)
    expect(launchAddReady({ ...base, pending: false })).toBe(false)
  })
  it('端末の写しを読み終えるまでは、ログインが要るか分からないので開かない', () => {
    expect(launchAddReady({ ...base, known: false })).toBe(false)
  })
  it('ログインが要るなら先にログイン。済んでも読み込み(同期)が終わるまで待つ', () => {
    const steps = [
      { ...base, needLogin: true },
      { ...base, needLogin: false, syncing: true },
      { ...base, needLogin: false, syncing: false },
    ]
    expect(steps.map(launchAddReady)).toEqual([false, false, true])
  })
})
