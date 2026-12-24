import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { crc32, readZip, writeZip } from './zip'

const files = [
  { path: 'tasks/20261224-1000-aaaa.md', text: '---\ntitle: 日本語の題名 🗒\n---\n本文\n', note: 'f1 2026-12-24T01:00:00.000Z' },
  { path: 'done/2026-10/x.md', text: 'x'.repeat(5000) },
  { path: 'focus.md', text: '' },
]

/** 縮めた zip を手で組む(Finder と同じく、大きさは目次にだけ書き、フォルダの行と __MACOSX が混ざる) */
function deflated(list: { path: string; data: Uint8Array }[]) {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const dir: Uint8Array[] = []
  let at = 0
  for (const f of list) {
    const name = enc.encode(f.path)
    const isDir = f.path.endsWith('/')
    const packed = isDir ? new Uint8Array() : new Uint8Array(deflateRawSync(f.data))
    const l = new DataView(new ArrayBuffer(30))
    l.setUint32(0, 0x04034b50, true)
    l.setUint16(6, 8, true)
    l.setUint16(8, isDir ? 0 : 8, true)
    l.setUint16(26, name.length, true)
    l.setUint16(28, 4, true) // 追加の欄
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true)
    c.setUint16(10, isDir ? 0 : 8, true)
    c.setUint32(16, crc32(f.data), true)
    c.setUint32(20, packed.length, true)
    c.setUint32(24, f.data.length, true)
    c.setUint16(28, name.length, true)
    c.setUint32(42, at, true)
    const part = [new Uint8Array(l.buffer), name, new Uint8Array(4), packed, new Uint8Array(16)]
    chunks.push(...part)
    at += part.reduce((n, p) => n + p.length, 0)
    dir.push(new Uint8Array(c.buffer), name)
  }
  const size = dir.reduce((n, p) => n + p.length, 0)
  const e = new DataView(new ArrayBuffer(22))
  e.setUint32(0, 0x06054b50, true)
  e.setUint16(8, list.length, true)
  e.setUint16(10, list.length, true)
  e.setUint32(12, size, true)
  e.setUint32(16, at, true)
  const all = [...chunks, ...dir, new Uint8Array(e.buffer)]
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of all) {
    out.set(p, o)
    o += p.length
  }
  return out
}

describe('zip', () => {
  it('書いたものを読むと、名前・中身・控え書きが同じ', async () => {
    expect(await readZip(writeZip(files))).toEqual(files)
    expect(await readZip(writeZip([]))).toEqual([])
  })
  it('crc は決まりの値', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('中身が1字でも壊れていれば投げる。途中で切れていても投げる', async () => {
    const bytes = writeZip(files)
    const bad = bytes.slice()
    bad[60] ^= 1
    await expect(readZip(bad)).rejects.toThrow(/壊れて/)
    await expect(readZip(bytes.slice(0, -40))).rejects.toThrow(/壊れて/)
    await expect(readZip(new Uint8Array())).rejects.toThrow(/壊れて/)
  })
  it('Finder で作り直した縮めた zip も読む(フォルダの行と Finder の控えは飛ばす)', async () => {
    const enc = new TextEncoder()
    const z = deflated([
      { path: 'daynote-2026-12-24/', data: new Uint8Array() },
      { path: 'daynote-2026-12-24/focus.md', data: enc.encode('毎日1問\n'.repeat(100)) },
      { path: '__MACOSX/daynote-2026-12-24/._focus.md', data: new Uint8Array([0, 5, 22, 7, 255]) },
      { path: 'daynote-2026-12-24/.DS_Store', data: new Uint8Array([0, 0, 0, 1, 255]) },
    ])
    expect(await readZip(z)).toEqual([{ path: 'daynote-2026-12-24/focus.md', text: '毎日1問\n'.repeat(100) }])
  })
})
