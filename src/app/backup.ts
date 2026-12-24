// アプリ全体で1つのバックアップ。同期(app/sync.ts)とブラウザの機能につなぐ
import { useEffect, useSyncExternalStore } from 'react'
import { getLoginHint } from '../auth'
import { backupLock, backupStoreFor, backupSupportedHere, pickBackupFolder, usedByOther, whenIdle } from '../backup/browser'
import { createBackupControl } from '../backup/control'
import { engine, log } from './sync'

export const backup = createBackupControl({
  engine,
  account: getLoginHint,
  supported: backupSupportedHere,
  storeFor: backupStoreFor,
  usedByOther,
  pick: pickBackupFolder,
  lock: backupLock,
  idle: whenIdle,
  log,
})

export function useBackup() {
  useEffect(() => backup.start(), [])
  return useSyncExternalStore(backup.subscribe, backup.getState)
}
