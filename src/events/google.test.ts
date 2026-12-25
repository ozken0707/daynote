// events.list の呼び方: カレンダーの名前、続きのページ、失敗してもドライブのトークンに触らない(通信は作り物)
import { afterEach, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ currentToken: vi.fn(() => 'tok'), markExpired: vi.fn(), dropToken: vi.fn() }))
vi.mock('../auth', () => auth)
import { fetchPlans } from './google'

afterEach(() => vi.unstubAllGlobals())
const range = { from: '2026-12-01', to: '2026-12-31' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

it('primary と祝日を、続きのページまで読む', async () => {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    const url = new URL(u)
    urls.push(url)
    expect(init?.method).toBeUndefined()
    if (u.includes('holiday')) return reply({ items: [{ id: 'h', summary: '元日', description: '祝日', start: { date: '2027-01-01' } }] })
    const more = url.searchParams.get('pageToken')
    return reply({ items: [{ id: more ?? 'p1', summary: '見本', start: { date: '2026-12-02' }, end: { date: '2026-12-03' } }], nextPageToken: more ? undefined : 'p2' })
  })
  const got = await fetchPlans(range)
  expect(got.events.map((e) => e.id)).toEqual(['p1', 'p2'])
  expect(got.holidays).toEqual([{ date: '2027-01-01', name: '元日', off: true }])
  expect(urls.some((u) => u.href.includes('/calendars/ja.japanese%23holiday%40group.v.calendar.google.com/events?'))).toBe(true)
  expect(Object.fromEntries(urls[0].searchParams)).toMatchObject({ singleEvents: 'true', orderBy: 'startTime', timeMin: '2026-11-30T19:00:00.000Z', timeMax: '2026-12-31T19:00:00.000Z' })
})

it('401・403 でも、ドライブのトークンを切れたことにしない', async () => {
  for (const status of [401, 403]) {
    vi.stubGlobal('fetch', async () => reply({ error: { message: 'ひみつ' } }, status))
    await expect(fetchPlans(range)).rejects.toThrow(new Error(`Calendar ${status}`))
  }
  expect(auth.markExpired).not.toHaveBeenCalled()
  expect(auth.dropToken).not.toHaveBeenCalled()
})
