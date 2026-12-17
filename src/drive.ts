// Drive API v3 を fetch で直接呼ぶ。
import { getToken, refresh } from './auth'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const send = (token: string) =>
    fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  let res = await send(await getToken())
  if (res.status === 401) {
    // 手元では有効なはずなのに切れていた場合も、1回だけ取り直す
    res = await send(await refresh())
  }
  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`)
  return res
}

export type DriveFile = { id: string; name: string; createdTime: string }

function q(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export async function findFolders(name: string, parentId: string): Promise<DriveFile[]> {
  const query = `name='${q(name)}' and mimeType='${FOLDER}' and '${q(parentId)}' in parents and trashed=false`
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,createdTime)',
    orderBy: 'createdTime',
    spaces: 'drive',
  })
  const res = await call(`${API}/files?${params}`)
  return (await res.json()).files as DriveFile[]
}

export async function createFolder(name: string, parentId: string): Promise<DriveFile> {
  const res = await call(`${API}/files?fields=id,name,createdTime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
  })
  return res.json()
}

export type EnsureResult =
  | { status: 'found' | 'created'; folder: DriveFile }
  | { status: 'multiple'; folders: DriveFile[] }

export async function ensureFolder(name: string, parentId: string): Promise<EnsureResult> {
  const found = await findFolders(name, parentId)
  if (found.length === 1) return { status: 'found', folder: found[0] }
  if (found.length > 1) return { status: 'multiple', folders: found }
  return { status: 'created', folder: await createFolder(name, parentId) }
}

export async function createTextFile(
  name: string,
  parentId: string,
  content: string,
): Promise<DriveFile> {
  const boundary = 'daynote' + Math.random().toString(16).slice(2)
  const meta = { name, parents: [parentId], mimeType: 'text/markdown' }
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`
  const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=id,name,createdTime`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return res.json()
}

export async function readTextFile(id: string): Promise<string> {
  const res = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)
  return res.text()
}

// drive.file でも読める。ログインしたアカウントのメールを login_hint に使う
export async function getUserEmail(): Promise<string> {
  const res = await call(`${API}/about?fields=user(emailAddress)`)
  return (await res.json()).user.emailAddress as string
}
