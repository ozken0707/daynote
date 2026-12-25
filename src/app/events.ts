// アプリ全体で1つの予定。ログイン(auth.ts)と端末の置き場につなぐ。
// 写しは、タスクの写しや送る待ち行列とは別の IndexedDB に置く。ドライブにもバックアップにも入れない。
import { openDB } from 'idb'
import { useSyncExternalStore } from 'react'
import { adoptToken, askCalendar, calendarGranted, getLoginHint } from '../auth'
import { emailOf } from '../drive'
import { createEventsControl, type Copy, type CopyStore, type Setting } from '../events/control'
import { fetchPlans } from '../events/google'
import { logicalDate } from '../model/dates'
import { place } from './place'

const SETTING_KEY = 'daynote.events'
const STORE = 'copy'

let opened: ReturnType<typeof openDB> | undefined
const db = () => (opened ??= openDB(place.events, 1, { upgrade: (d) => void d.createObjectStore(STORE) }))
const store: CopyStore = {
  get: async () => (await (await db()).get(STORE, STORE)) as Copy | undefined,
  set: async (c) => void (await (await db()).put(STORE, c, STORE)),
  clear: async () => (await db()).clear(STORE),
}

let log: (msg: string) => void = () => {}
export const setEventsLogger = (fn: typeof log) => {
  log = fn
}

/** 許可の窓。もらえたトークンは、今のアカウントのものと確かめてから使う(別のアカウントを選んでも、ドライブの同期先を変えない) */
async function ask(): Promise<boolean> {
  const account = getLoginHint()
  if (!account) return false
  const got = await askCalendar()
  if (!got || (await emailOf(got.token)) !== account) return false
  adoptToken(got)
  return true
}

export const events = createEventsControl({
  store,
  setting: {
    get: () => localStorage.getItem(SETTING_KEY) as Setting,
    set: (s) => (s ? localStorage.setItem(SETTING_KEY, s) : localStorage.removeItem(SETTING_KEY)),
  },
  account: getLoginHint,
  granted: calendarGranted,
  ask,
  fetchPlans,
  today: () => logicalDate(new Date()),
  log: (m) => log(m),
})

export const useEvents = () => useSyncExternalStore(events.subscribe, events.getState)
