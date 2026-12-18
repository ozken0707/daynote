// 端末に持つもの(写し・目次・送れていない変更・同期の覚え書き)の置き場。
import { openDB, type IDBPDatabase } from 'idb'
import type { Doc } from './docs'

export interface DocStore {
  loadAll(): Promise<Doc[]>
  put(docs: Doc[]): Promise<void>
  remove(keys: string[]): Promise<void>
  getMeta<T>(key: string): Promise<T | undefined>
  setMeta(key: string, value: unknown): Promise<void>
  /** 全部消す(ログアウトしたとき) */
  clear(): Promise<void>
}

export class IdbStore implements DocStore {
  private db: Promise<IDBPDatabase>
  constructor(name = 'daynote') {
    this.db = openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('docs', { keyPath: 'key' })
        db.createObjectStore('meta')
      },
    })
  }
  async loadAll() {
    return (await this.db).getAll('docs') as Promise<Doc[]>
  }
  async put(docs: Doc[]) {
    if (!docs.length) return
    const tx = (await this.db).transaction('docs', 'readwrite')
    await Promise.all([...docs.map((d) => tx.store.put(d)), tx.done])
  }
  async remove(keys: string[]) {
    if (!keys.length) return
    const tx = (await this.db).transaction('docs', 'readwrite')
    await Promise.all([...keys.map((k) => tx.store.delete(k)), tx.done])
  }
  async getMeta<T>(key: string) {
    return (await this.db).get('meta', key) as Promise<T | undefined>
  }
  async setMeta(key: string, value: unknown) {
    await (await this.db).put('meta', value, key)
  }
  async clear() {
    const db = await this.db
    await Promise.all([db.clear('docs'), db.clear('meta')])
  }
}

export class MemoryStore implements DocStore {
  docs = new Map<string, Doc>()
  meta = new Map<string, unknown>()
  async loadAll() {
    return [...this.docs.values()].map((d) => structuredClone(d))
  }
  async put(docs: Doc[]) {
    for (const d of docs) this.docs.set(d.key, structuredClone(d))
  }
  async remove(keys: string[]) {
    for (const k of keys) this.docs.delete(k)
  }
  async getMeta<T>(key: string) {
    return structuredClone(this.meta.get(key)) as T | undefined
  }
  async setMeta(key: string, value: unknown) {
    this.meta.set(key, structuredClone(value))
  }
  async clear() {
    this.docs.clear()
    this.meta.clear()
  }
}
