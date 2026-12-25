import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveConfig } from 'vite'
import { placeFor } from './place'

describe('置き場の名前', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('開発のときだけ、環境変数で試し用に変わる', () => {
    expect(placeFor({ devServer: true, test: '1' })).toEqual({ root: 'daynote-test', db: 'daynote-test', backup: 'daynote-test-backup', events: 'daynote-test-events' })
    expect(placeFor({ devServer: true })).toEqual({ root: 'daynote', db: 'daynote', backup: 'daynote-backup', events: 'daynote-events' })
  })
  it('公開するものでは、環境変数があっても本物の名前', () => {
    expect(placeFor({ devServer: false, test: '1' })).toEqual({ root: 'daynote', db: 'daynote', backup: 'daynote-backup', events: 'daynote-events' })
  })
  it('vite build は、環境変数や NODE_ENV があっても開発の印を付けない', async () => {
    vi.stubEnv('VITE_DAYNOTE_TEST', '1')
    vi.stubEnv('NODE_ENV', 'development')
    const devServer = async (command: 'build' | 'serve') => JSON.parse(String((await resolveConfig({ logLevel: 'silent' }, command)).define!.__DEV_SERVER__)) as boolean
    expect(placeFor({ devServer: await devServer('build'), test: '1' }).root).toBe('daynote')
    expect(await devServer('serve')).toBe(true)
  })
  it('同じ住所の knowledge-sources と名前がぶつからない', () => {
    for (const p of [placeFor({ devServer: false }), placeFor({ devServer: true, test: '1' })]) {
      for (const name of [p.db, p.backup, p.events]) expect(['knowledge-sources', 'knowledge-sources-backup', 'knowledge-sources-auto-backup']).not.toContain(name)
      expect(new Set([p.db, p.backup, p.events]).size).toBe(3)
    }
  })
})
