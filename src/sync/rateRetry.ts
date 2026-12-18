// ドライブに同時に聞きすぎて断られたとき(429、または 403 の rate limit)は、少し待って取り直す。
// 決まった回数を超えたら取り直さず、いつもの失敗として扱う(「保存できない」の帯とやり直しに任せる)
export const RATE_RETRY_DELAYS_MS = [500, 1500, 4000] as const

export function isRateLimited(status: number, body: string) {
  return status === 429 || (status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(body))
}

/** attempt 回目(0から)に断られたとき、待つ時間。取り直さないなら null */
export function rateRetryDelay(status: number, body: string, attempt: number): number | null {
  if (!isRateLimited(status, body)) return null
  return RATE_RETRY_DELAYS_MS[attempt] ?? null
}
