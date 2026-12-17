import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import type { Doc } from './docs'
import { IdbStore } from './store'

describe('IndexedDB の置き場', () => {
  it('写し・送れていない変更・覚え書きが開き直しても残る', async () => {
    const doc: Doc = { key: 'task:a', kind: 'task', text: 'x', base: null, remote: null, dirty: true, editedAt: '2026-12-17T03:00:00.000Z' }
    const a = new IdbStore('t1')
    await a.put([doc])
    await a.setMeta('lastSync', '2026-12-17T03:00:00.000Z')
    const b = new IdbStore('t1')
    expect(await b.loadAll()).toEqual([doc])
    expect(await b.getMeta('lastSync')).toBe('2026-12-17T03:00:00.000Z')
    await b.remove(['task:a'])
    expect(await b.loadAll()).toEqual([])
  })
})
