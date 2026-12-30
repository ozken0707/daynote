// Drive API v3 を fetch で直接呼ぶ。トークンは取り直さない(切れていたら TokenExpiredError)。
import { TokenExpiredError, currentToken, markExpired } from './auth'
import { rateRetryDelay } from './sync/rateRetry'
import type { Remote, RemoteFile } from './sync/remote'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'
const FIELDS = 'id,name,mimeType,modifiedTime'

/** ドライブから返事が来たら呼ぶ(開いたときに「つながった」とみなす。sync.ts の10秒の決まり) */
const answeredListeners = new Set<() => void>()
export function onDriveAnswered(fn: () => void) {
  answeredListeners.add(fn)
  return () => answeredListeners.delete(fn)
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = currentToken()
    const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
    answeredListeners.forEach((fn) => fn())
    if (res.status === 401) {
      markExpired()
      throw new TokenExpiredError()
    }
    if (res.ok) return res
    const body = await res.text()
    // 同時に聞きすぎて断られたら、少し待って取り直す(何度か断られたら、いつもの失敗として投げる)
    const wait = rateRetryDelay(res.status, body, attempt)
    if (wait === null) throw new Error(`Drive ${res.status}: ${body}`)
    await new Promise((r) => setTimeout(r, wait + Math.random() * 250))
  }
}

type DriveItem = { id: string; name: string; mimeType: string; modifiedTime: string }

const toRemote = (f: DriveItem): RemoteFile => ({
  id: f.id,
  name: f.name,
  modifiedTime: f.modifiedTime,
  folder: f.mimeType === FOLDER,
})

function q(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

async function query(qs: string): Promise<RemoteFile[]> {
  const out: RemoteFile[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({
      q: qs,
      fields: `nextPageToken,files(${FIELDS})`,
      pageSize: '1000',
      spaces: 'drive',
      orderBy: 'createdTime',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const json = await (await call(`${API}/files?${params}`)).json()
    out.push(...(json.files as DriveItem[]).map(toRemote))
    pageToken = json.nextPageToken
  } while (pageToken)
  return out
}

function mimeFor(name: string) {
  return name.endsWith('.md') ? 'text/markdown' : 'text/plain'
}

function multipart(meta: object, text: string, mime: string) {
  const boundary = 'daynote' + Math.random().toString(16).slice(2)
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mime}; charset=UTF-8\r\n\r\n${text}\r\n` +
    `--${boundary}--`
  return { body, contentType: `multipart/related; boundary=${boundary}` }
}

export const driveRemote: Remote = {
  findRootFolders: (name) =>
    query(`name='${q(name)}' and mimeType='${FOLDER}' and 'root' in parents and trashed=false`),

  async createFolder(name, parentId) {
    const res = await call(`${API}/files?fields=${FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
    })
    return toRemote(await res.json())
  },

  list: (folderId) => query(`'${q(folderId)}' in parents and trashed=false`),

  async read(fileId) {
    return (await call(`${API}/files/${encodeURIComponent(fileId)}?alt=media`)).text()
  },

  async create(parentId, name, text) {
    const m = multipart({ name, parents: [parentId], mimeType: mimeFor(name) }, text, mimeFor(name))
    const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': m.contentType },
      body: m.body,
    })
    return toRemote(await res.json())
  },

  async update(fileId, name, text, move) {
    const params = new URLSearchParams({ uploadType: 'media', fields: FIELDS })
    if (move) {
      params.set('addParents', move.to)
      params.set('removeParents', move.from)
    }
    const res = await call(`${UPLOAD}/files/${encodeURIComponent(fileId)}?${params}`, {
      method: 'PATCH',
      headers: { 'Content-Type': `${mimeFor(name)}; charset=UTF-8` },
      body: text,
    })
    return toRemote(await res.json())
  },

  async trash(fileId) {
    await call(`${API}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    })
  },
}

/** 渡したトークンがどのアカウントのものか(手元のトークンは使わず、触らない) */
export async function emailOf(token: string): Promise<string> {
  const res = await fetch(`${API}/about?fields=user(emailAddress)`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`Drive ${res.status}`)
  return (await res.json()).user.emailAddress as string
}

/** drive.file でも読める。ログインしたアカウントのメールを login_hint に使う */
export async function getUserEmail(): Promise<string> {
  const res = await call(`${API}/about?fields=user(emailAddress)`)
  return (await res.json()).user.emailAddress as string
}
