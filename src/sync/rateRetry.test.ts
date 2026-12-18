import { afterEach, describe, expect, it, vi } from 'vitest'
import { isRateLimited, RATE_RETRY_DELAYS_MS, rateRetryDelay } from './rateRetry'

vi.mock('../auth', () => ({
  currentToken: () => 'token',
  markExpired: () => {},
  TokenExpiredError: class extends Error {},
}))

describe('ドライブに同時に聞きすぎて断られたとき', () => {
  it('429 と、403 の rate limit だけを「待って取り直す」とみなす', () => {
    expect(isRateLimited(429, '')).toBe(true)
    expect(isRateLimited(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}')).toBe(true)
    expect(isRateLimited(403, '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}')).toBe(true)
    expect(isRateLimited(403, '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}')).toBe(false)
    expect(isRateLimited(404, '')).toBe(false)
    expect(isRateLimited(500, '')).toBe(false)
  })

  it('取り直すのは決めた回数まで。待つ時間はだんだん長く', () => {
    expect(RATE_RETRY_DELAYS_MS.map((_, i) => rateRetryDelay(429, '', i))).toEqual([500, 1500, 4000])
    expect(rateRetryDelay(429, '', RATE_RETRY_DELAYS_MS.length)).toBeNull()
    expect(rateRetryDelay(404, '', 0)).toBeNull()
  })
})

describe('ドライブを呼ぶところ', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const respond = (status: number, body: string) => new Response(body, { status })

  it('断られても待って取り直し、通ればその中身を返す', async () => {
    vi.useFakeTimers()
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(429, 'slow down'))
      .mockResolvedValueOnce(respond(403, '{"reason":"userRateLimitExceeded"}'))
      .mockResolvedValueOnce(respond(200, '中身'))
    vi.stubGlobal('fetch', fetch)
    const { driveRemote } = await import('../drive')
    const reading = driveRemote.read('f1')
    await vi.runAllTimersAsync()
    expect(await reading).toBe('中身')
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('何度も断られたら、いつもの失敗として投げる(「保存できない」の扱いに任せる)', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockImplementation(async () => respond(429, 'rateLimitExceeded'))
    vi.stubGlobal('fetch', fetch)
    const { driveRemote } = await import('../drive')
    const reading = driveRemote.read('f1').catch((e: Error) => e)
    await vi.runAllTimersAsync()
    const err = await reading
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/^Drive 429/)
    expect(fetch).toHaveBeenCalledTimes(RATE_RETRY_DELAYS_MS.length + 1)
    const { classifyError } = await import('./engine')
    expect(classifyError(err)).toMatchObject({ kind: 'drive', transient: true })
  })

  it('断られたのでなければ取り直さない', async () => {
    const fetch = vi.fn().mockResolvedValue(respond(404, 'not found'))
    vi.stubGlobal('fetch', fetch)
    const { driveRemote } = await import('../drive')
    await expect(driveRemote.read('f1')).rejects.toThrow(/Drive 404/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
