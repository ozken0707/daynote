// テスト用の偽のドライブ。2台の端末から同じものを見られる。
import { TokenExpiredError } from '../auth'
import type { Remote, RemoteFile } from './remote'

type Item = { id: string; name: string; parent: string; folder: boolean; text: string; modified: number; trashed: boolean }

export class FakeDrive implements Remote {
  items = new Map<string, Item>()
  private seq = 0
  private clock = Date.parse('2026-12-17T00:00:00Z')
  reads = 0
  expired = false
  offline = false

  private tick() {
    this.clock += 1000
    return this.clock
  }
  private guard() {
    if (this.offline) throw new Error('Failed to fetch')
    if (this.expired) throw new TokenExpiredError()
  }
  private out(i: Item): RemoteFile {
    return { id: i.id, name: i.name, modifiedTime: new Date(i.modified).toISOString(), folder: i.folder }
  }
  private add(name: string, parent: string, folder: boolean, text = ''): Item {
    const i: Item = { id: `f${++this.seq}`, name, parent, folder, text, modified: this.tick(), trashed: false }
    this.items.set(i.id, i)
    return i
  }

  async findRootFolders(name: string) {
    this.guard()
    return [...this.items.values()].filter((i) => i.folder && i.parent === 'root' && i.name === name && !i.trashed).map((i) => this.out(i))
  }
  async createFolder(name: string, parentId: string) {
    this.guard()
    return this.out(this.add(name, parentId, true))
  }
  async list(folderId: string) {
    this.guard()
    return [...this.items.values()].filter((i) => i.parent === folderId && !i.trashed).map((i) => this.out(i))
  }
  async read(fileId: string) {
    this.guard()
    this.reads++
    return this.items.get(fileId)!.text
  }
  async create(parentId: string, name: string, text: string) {
    this.guard()
    return this.out(this.add(name, parentId, false, text))
  }
  async update(fileId: string, _name: string, text: string, move?: { from: string; to: string }) {
    this.guard()
    const i = this.items.get(fileId)
    if (!i || i.trashed) throw new Error('Drive 404: not found')
    i.text = text
    if (move) i.parent = move.to
    i.modified = this.tick()
    return this.out(i)
  }
  async trash(fileId: string) {
    this.guard()
    this.items.get(fileId)!.trashed = true
  }

  // ---- テストで外から触る ----
  /** パス(daynote/ からの)でファイルを探す */
  find(path: string): Item | undefined {
    const parts = path.split('/')
    let parent = [...this.items.values()].find((i) => i.folder && i.parent === 'root' && i.name === 'daynote' && !i.trashed)?.id
    for (let n = 0; n < parts.length && parent; n++) {
      const hit = [...this.items.values()].find((i) => i.parent === parent && i.name === parts[n] && !i.trashed)
      if (!hit) return undefined
      if (n === parts.length - 1) return hit
      parent = hit.id
    }
    return undefined
  }
  /** ほかの道具(手・AI)で書き換えた */
  touch(path: string, text: string) {
    const i = this.find(path)!
    i.text = text
    i.modified = this.tick()
  }
  restore(fileId: string) {
    this.items.get(fileId)!.trashed = false
  }
  paths(): string[] {
    const root = [...this.items.values()].find((i) => i.folder && i.parent === 'root' && i.name === 'daynote' && !i.trashed)
    if (!root) return []
    const out: string[] = []
    const walk = (id: string, prefix: string) => {
      for (const i of this.items.values()) {
        if (i.parent !== id || i.trashed) continue
        if (i.folder) walk(i.id, `${prefix}${i.name}/`)
        else out.push(`${prefix}${i.name}`)
      }
    }
    walk(root.id, '')
    return out.sort()
  }
}
