// テスト用の偽のフォルダ(FileSystemDirectoryHandle の代わり)と、記録の置き場。
import type { BackupFolder, BackupRecord, BackupStore } from './run'

type Bytes = Uint8Array<ArrayBuffer>

export class FakeFolder implements BackupFolder {
  files = new Map<string, Bytes>()
  permission: 'granted' | 'denied' | 'prompt' = 'granted'
  gone = false
  /** 書き込みで投げるもの(空き容量が足りないなど)。何回目の書き込みからか */
  failWrite: { from: number; error: Error } | null = null
  /** 書き終えたあと、中身が壊れる */
  corrupt = false
  writes: string[] = []
  readonly name: string
  constructor(name = 'daynote-backup') {
    this.name = name
  }
  private guard() {
    if (this.gone) throw new DOMException('gone', 'NotFoundError')
  }
  async queryPermission() {
    return this.permission
  }
  async requestPermission() {
    return this.permission
  }
  async isSameEntry(o: BackupFolder): Promise<boolean> {
    return o === this
  }
  async *values() {
    this.guard()
    for (const name of [...this.files.keys()]) yield { kind: 'file' as const, name }
  }
  async removeEntry(name: string) {
    this.guard()
    this.files.delete(name)
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    this.guard()
    if (!this.files.has(name)) {
      if (!o?.create) throw new DOMException('none', 'NotFoundError')
      this.files.set(name, new Uint8Array())
    }
    return {
      getFile: async () => ({ arrayBuffer: async () => this.files.get(name)!.slice().buffer }),
      createWritable: async () => {
        let buf: Bytes = new Uint8Array()
        return {
          write: async (d: Bytes) => {
            this.writes.push(name)
            if (this.failWrite && this.writes.length >= this.failWrite.from) throw this.failWrite.error
            buf = d.slice()
          },
          close: async () => {
            if (this.corrupt) buf[Math.floor(buf.length / 3)] ^= 0xff
            this.files.set(name, buf)
          },
          abort: async () => {},
        }
      },
    }
  }
  names() {
    return [...this.files.keys()].sort()
  }
}

export class FakeStore implements BackupStore {
  record: BackupRecord | null
  constructor(record: BackupRecord | null = null) {
    this.record = record
  }
  async get() {
    return this.record && { ...this.record }
  }
  async set(r: BackupRecord) {
    this.record = { ...r }
  }
  async clear() {
    this.record = null
  }
}

/** navigator.locks の代わり: 1つずつ順番に動かす */
export function fakeLock() {
  let queue: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task)
    queue = run.catch(() => {})
    return run
  }
}
