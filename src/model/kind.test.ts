import { describe, expect, it } from 'vitest'
import { kindAllowed, withoutStrayKind } from './kind'

describe('種類を付けられるエリア', () => {
  it('university と study だけ', () => {
    expect(kindAllowed('university')).toBe(true)
    expect(kindAllowed('study')).toBe(true)
    expect(kindAllowed('hobby')).toBe(false)
    expect(kindAllowed('life')).toBe(false)
    expect(kindAllowed(undefined)).toBe(false)
  })
  it('合わない kind だけ外す', () => {
    expect(withoutStrayKind({ area: 'life' as const, kind: 'exam' })).toEqual({ area: 'life' })
    const ok = { area: 'study' as const, kind: 'exam' }
    expect(withoutStrayKind(ok)).toBe(ok)
  })
})
