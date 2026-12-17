// 同期が使うドライブの操作。本物は src/drive.ts、テストでは手元の偽物を使う。

export type RemoteFile = {
  id: string
  name: string
  modifiedTime: string
  folder: boolean
}

export interface Remote {
  /** マイドライブ直下の daynote フォルダ(アプリが作ったものだけ見える) */
  findRootFolders(name: string): Promise<RemoteFile[]>
  createFolder(name: string, parentId: string): Promise<RemoteFile>
  list(folderId: string): Promise<RemoteFile[]>
  read(fileId: string): Promise<string>
  create(parentId: string, name: string, text: string): Promise<RemoteFile>
  /** 中身を書き換える。move があれば別のフォルダへ移す */
  update(fileId: string, name: string, text: string, move?: { from: string; to: string }): Promise<RemoteFile>
  /** ドライブのゴミ箱へ送る */
  trash(fileId: string): Promise<void>
}
