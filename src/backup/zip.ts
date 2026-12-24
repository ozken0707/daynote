// zip を書く・読む(部品は使わない)。書くのは縮めない形(store)だけ。
// 読むほうは、Finder で作り直した縮めた zip(deflate)も読む。中身はすべて UTF-8 の字のファイル
export type ZipFile = {
  path: string
  text: string
  /** 1件ごとの控え書き(zip の決まりにある欄。ふつうの解凍では出てこない) */
  note?: string
  /** 直した日時(Finder に出る) */
  at?: Date
}
type Bytes = Uint8Array<ArrayBuffer>

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const END = 0x06054b50
const UTF8 = 0x0800
const MAX_FILES = 0xffff - 1

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** zip の日時(2秒きざみ・時間帯なし)。日本時間で書く */
function dosTime(at: Date): { time: number; date: number } {
  const d = new Date(at.getTime() + 9 * 3600_000)
  const y = Math.max(1980, d.getUTCFullYear())
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((y - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  }
}

export function writeZip(files: readonly ZipFile[], now = new Date()): Bytes {
  if (files.length > MAX_FILES) throw new Error(`ファイルが多すぎて zip にできません(${files.length}件)`)
  const enc = new TextEncoder()
  const parts = files.map((f) => {
    const name = enc.encode(f.path)
    const data = enc.encode(f.text)
    return { name, data, note: enc.encode(f.note ?? ''), crc: crc32(data), ...dosTime(f.at ?? now) }
  })
  const size = parts.reduce((n, p) => n + 30 + p.name.length + p.data.length + 46 + p.name.length + p.note.length, 22)
  const out = new Uint8Array(size)
  const v = new DataView(out.buffer)
  let at = 0
  const u16 = (n: number) => {
    v.setUint16(at, n, true)
    at += 2
  }
  const u32 = (n: number) => {
    v.setUint32(at, n >>> 0, true)
    at += 4
  }
  const put = (b: Uint8Array) => {
    out.set(b, at)
    at += b.length
  }
  /** ローカルと目次で同じ並びの所(版〜追加の欄の長さ) */
  const common = (p: (typeof parts)[number]) => {
    u16(20)
    u16(UTF8)
    u16(0)
    u16(p.time)
    u16(p.date)
    u32(p.crc)
    u32(p.data.length)
    u32(p.data.length)
    u16(p.name.length)
    u16(0)
  }
  const offsets = parts.map((p) => {
    const start = at
    u32(LOCAL)
    common(p)
    put(p.name)
    put(p.data)
    return start
  })
  const dir = at
  parts.forEach((p, i) => {
    u32(CENTRAL)
    u16((3 << 8) | 20) // 作ったのは unix。下の権限(ふつうのファイル 644)を効かせる
    common(p)
    u16(p.note.length)
    u16(0)
    u16(0)
    u32(0o100644 << 16)
    u32(offsets[i])
    put(p.name)
    put(p.note)
  })
  const dirSize = at - dir
  u32(END)
  u16(0)
  u16(0)
  u16(parts.length)
  u16(parts.length)
  u32(dirSize)
  u32(dir)
  u16(0)
  return out
}

async function inflate(data: Bytes): Promise<Bytes> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 全部の中身を読む。1件でも壊れていれば投げる(フォルダだけの行は返さない) */
export async function readZip(bytes: Bytes): Promise<ZipFile[]> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const broken = (why: string) => new Error(`zip が壊れています(${why})`)
  let end = bytes.length - 22
  while (end >= 0 && v.getUint32(end, true) !== END) end--
  if (end < 0) throw broken('終わりの印がありません')
  const count = v.getUint16(end + 10, true)
  let at = v.getUint32(end + 16, true)
  const dec = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const out: ZipFile[] = []
  try {
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== CENTRAL) throw broken('目次が読めません')
      const method = v.getUint16(at + 10, true)
      const crc = v.getUint32(at + 16, true)
      const packed = v.getUint32(at + 20, true)
      const size = v.getUint32(at + 24, true)
      const nameLen = v.getUint16(at + 28, true)
      const extraLen = v.getUint16(at + 30, true)
      const noteLen = v.getUint16(at + 32, true)
      const local = v.getUint32(at + 42, true)
      const nameAt = at + 46
      const path = dec.decode(bytes.subarray(nameAt, nameAt + nameLen))
      const noteAt = nameAt + nameLen + extraLen
      const note = dec.decode(bytes.subarray(noteAt, noteAt + noteLen))
      at = noteAt + noteLen
      if (path.endsWith('/')) continue
      if (v.getUint32(local, true) !== LOCAL) throw broken(path)
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
      const raw = bytes.slice(from, from + packed)
      if (method !== 0 && method !== 8) throw broken(`${path} の縮め方が分かりません`)
      const data = method === 8 ? await inflate(raw) : raw
      if (data.length !== size || crc32(data) !== crc) throw broken(path)
      // Finder が付ける控え(__MACOSX・.DS_Store)は字ではないので、読まずに飛ばす
      if (isFinderExtra(path)) continue
      out.push(note ? { path, text: dec.decode(data), note } : { path, text: dec.decode(data) })
    }
  } catch (e) {
    if (e instanceof RangeError) throw broken('途中で切れています')
    if (e instanceof TypeError) throw broken('中身が読めません')
    throw e
  }
  return out
}

const isFinderExtra = (path: string) => path.startsWith('__MACOSX/') || /(^|\/)(\.DS_Store|Icon\r)$/.test(path)
