// ホーム画面のアイコンの「add」から開いたとき
import { describe, expect, it } from 'vitest'
import manifestText from '../../public/manifest.webmanifest?raw'
import { takeAddParam } from './launch'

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
