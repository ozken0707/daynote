// バックアップが使うブラウザの機能: フォルダを選ぶ窓・記録の置き場(IndexedDB)・窓どうしの順番待ち。
// knowledge-sources と同じ住所なので、名前は src/app/place.ts の daynote だけのものを使う
import { openDB } from 'idb'
import { place } from '../app/place'
import { isBackupSupported } from './plan'
import type { BackupFolder, BackupRecord, BackupStore } from './run'

type PickerWindow = Window & {
  showDirectoryPicker?: (o: { id: string; mode: 'readwrite'; startIn: 'documents' }) => Promise<BackupFolder>
}
type UaData = { mobile: boolean; platform: string; brands: { brand: string }[] }

export function backupSupportedHere(): boolean {
  return isBackupSupported({
    hasPicker: typeof (window as PickerWindow).showDirectoryPicker === 'function',
    maxTouchPoints: navigator.maxTouchPoints,
    uaData: (navigator as Navigator & { userAgentData?: UaData }).userAgentData,
  })
}

/** フォルダを選ぶ。選ばずに閉じたら null。ボタンを押した直後にだけ呼べる */
export async function pickBackupFolder(): Promise<BackupFolder | null> {
  try {
    return await (window as PickerWindow).showDirectoryPicker!({ id: place.backup, mode: 'readwrite', startIn: 'documents' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}

const STORE = 'folders'
let opened: ReturnType<typeof openDB> | undefined
const db = () => (opened ??= openDB(place.backup, 1, { upgrade: (d) => void d.createObjectStore(STORE) }))

/** 記録はアカウントごと。端末の写し(ログアウトで消える)とは別の IndexedDB に置く */
export function backupStoreFor(account: string): BackupStore {
  return {
    get: async () => ((await (await db()).get(STORE, account)) as BackupRecord | undefined) ?? null,
    set: async (r) => void (await (await db()).put(STORE, r, account)),
    clear: async () => void (await (await db()).delete(STORE, account)),
  }
}

/** この端末の別のアカウントが、同じフォルダを保存先にしているか(同じ名前の zip を上書きし合わないように) */
export async function usedByOther(account: string, folder: BackupFolder): Promise<boolean> {
  const d = await db()
  for (const key of await d.getAllKeys(STORE)) {
    if (key === account) continue
    const r = (await d.get(STORE, key)) as BackupRecord
    if (await r.folder.isSameEntry(folder)) return true
  }
  return false
}

export const backupLock = <T>(task: () => Promise<T>): Promise<T> => navigator.locks.request(place.backup, task) as Promise<T>

/** 画面を出し終えてから(3秒おいて)、手が空いたときに動かす。返り値は取り消し */
export function whenIdle(run: () => void): () => void {
  let idle = 0
  const timer = window.setTimeout(() => {
    idle = requestIdleCallback(run, { timeout: 5000 })
  }, 3000)
  return () => {
    clearTimeout(timer)
    if (idle) cancelIdleCallback(idle)
  }
}
