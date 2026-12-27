// 画面の外枠: 方眼・方眼が光る所・タブを持ち、今日・week・すべて・メモの画面を入れ替える。#sync で同期を確かめる仮の画面を開く。
// 一番下の settings は、どの画面の上にも設定シート(半分)を開く。
import { matches, SIDE } from './ui/media'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import AllScreen from './all/AllScreen'
import { foldKey } from './all/build'
import { followThemes, NO_FILTER, type Filter } from './all/filter'
import MemoScreen from './memo/MemoScreen'
import SyncTest from './dev/SyncTest'
import { Tabs } from './list/Tabs'
import { backup, useBackup } from './app/backup'
import { FIX_FAILED } from './app/status'
import { frontBand } from './backup/control'
import type { BackupFailure } from './backup/plan'
import { showNotice } from './ui/notice'
import { BusySpinner } from './app/BusySpinner'
import { engine, loginAndSync, useStatus } from './app/sync'
import { Loading } from './app/Loading'
import { useOpening } from './app/useOpening'
import { StatusBand } from './app/StatusBand'
import { SettingsSheet } from './settings/SettingsSheet'
import type { DateStr } from './model/types'
import { themesOf } from './sync/ops'
import { openScroll } from './list/openScroll'
import { setFoldOpen } from './list/useFold'
import { TABS, type Tab } from './list/tabOrder'
import './list/list.css'
import { attachFxCanvas, motionOK } from './today/motion'
import { attachGrid, keepGrid, settleGrid } from './app/grid'
import { captureGhost, finishSlide, slideTabs, type Ghost } from './app/tabSlide'
import { freshPlace, placeAfterTab, type WeekPlace } from './calendar/build'
import { finishCalendarMotion } from './calendar/motion'
import TodayScreen from './today/TodayScreen'
import WeekScreen from './week/WeekScreen'
import { isTypingTarget, listKey } from './app/keys'
import { endSelecting, isSelecting } from './pick/selecting'
import { launchAddReady, takeAddParam } from './app/launch'
// 安全域はほかの決まりより後に読む
import './app/safe-area.css'


// ホーム画面のアイコンの「add」から開いた(読み込み画面のあとに今日画面の上で追加シートを開く)
const LAUNCH_ADD = typeof location !== 'undefined' && takeAddParam(location, (url) => history.replaceState(history.state, '', url))

/** バックアップの帯のボタン。許可とフォルダの窓は押した直後にしか開けないので、何も待たずに呼ぶ */
function fixBackup(reason: BackupFailure['reason']) {
  if (reason === 'permission') void backup.allow()
  else if (reason === 'notFound') void backup.choose()
  else
    void backup.retry().then((r) => {
      if (r?.kind !== 'saved') showNotice(FIX_FAILED.drive)
    })
}

/** すべて画面の repeats が見える位置(一番上から測る)。中身まで収まっていれば動かさず、収まらなければ見出しを画面の上から3分の1に */
function repeatsTop() {
  const section = document.querySelector('.all [data-period="repeats"]')
  if (!section) return 0
  const head = section.querySelector('.period-head')!.getBoundingClientRect()
  const limit = document.querySelector('.all .add-button')?.getBoundingClientRect().top ?? innerHeight
  return openScroll({ headTop: head.top, bodyBottom: section.getBoundingClientRect().bottom, limit, height: innerHeight })
}

export default function App() {
  return location.hash === '#sync' ? <SyncTest /> : <Shell />
}

function Shell() {
  const [tab, setTab] = useState<Tab>('today')
  // 今日画面で選んだ曜日は、タブを切り替えても覚えておく(アプリを開き直したら今日に戻る)
  const [picked, setPicked] = useState<DateStr | null>(null)
  // すべて画面の絞り込み。タブを移っても残り、アプリを開き直すと消える(端末には書かない)
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  // week とカレンダーのどちらか、見ている月と選んだ日。ほかのタブへ移ったら忘れる(いつも week から始まる)
  const [place, setPlace] = useState<WeekPlace>(freshPlace)
  // メモのタブをもう一度押した回数(入力欄にカーソルを置く合図)
  const [memoFocus, setMemoFocus] = useState(0)
  const { band, loading, fixing, busy, needLogin, initDone } = useStatus()
  const backupState = useBackup()
  const opening = useOpening(loading, needLogin)
  // テーマの名前の変更・削除は設定シートからどの画面でも起きるので、絞りはここで追いかける(useStatus が engine の変化で描き直す)
  const [renamesSeen, setRenamesSeen] = useState(0)
  const renames = engine.themeRenames
  if (renames.length !== renamesSeen) setRenamesSeen(renames.length)
  const followed = followThemes(filter, themesOf(engine), renames.slice(renamesSeen))
  if (followed !== filter) setFilter(followed)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = () => {
    endSelecting()
    setSettingsOpen(true)
  }
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const pageRef = useRef<HTMLDivElement>(null)
  // 切り替える直前の中身の写し(すべって抜けさせる)
  const ghostRef = useRef<Ghost | null>(null)
  const prevTab = useRef<Tab>(tab)
  // 次に出すすべて画面を、repeats の見える所から始める(今日画面の「休止中 N件」)
  const toRepeats = useRef(false)
  // 追加シートを開く合図(Control+N・アイコンの add)。今出ている画面が受け取って開く
  const [addSeq, setAddSeq] = useState(0)
  const [launchAdd, setLaunchAdd] = useState(LAUNCH_ADD)
  const listing = !(opening.plain || (loading && !opening.cover))
  // 読み込み画面・表紙が終わり、ログインが要るならログインと読み込みも済んで、今日画面が出てから開く
  // (出る前に合図を出すと、画面はその数から数え始めて開かない)
  const launchReady = launchAddReady({ pending: launchAdd, known: initDone, listing, cover: opening.cover, needLogin, syncing: engine.getState().syncing })
  useEffect(() => {
    if (!launchReady) return
    const t = requestAnimationFrame(() => {
      setLaunchAdd(false)
      setAddSeq((n) => n + 1)
    })
    return () => cancelAnimationFrame(t)
  }, [launchReady])

  // タブの切り替え: 方眼は止めたまま、中身だけが全幅ですべる。スマホは横、パソコンは縦。
  // 向きはタブの並び(今日→week→すべて→メモ)。先のタブへは今の中身が左へ(パソコンは上へ)抜け、新しい中身が右(下)から入る
  useLayoutEffect(() => {
    const from = prevTab.current
    prevTab.current = tab
    if (from === tab) return
    const ghost = ghostRef.current
    ghostRef.current = null
    // 新しい画面は一番上から。方眼は見えていた位置のまま動かさない
    scrollTo({ top: 0 })
    if (toRepeats.current) scrollTo({ top: repeatsTop() })
    toRepeats.current = false
    settleGrid()
    const page = pageRef.current
    if (!page || !motionOK()) return
    const dir = Math.sign(TABS.indexOf(tab) - TABS.indexOf(from))
    slideTabs(page, ghost, dir, matches(SIDE))
  }, [tab])

  const pick = (t: Tab) => {
    // まとめて日を変えるために選んでいたら、終えてから移る
    endSelecting()
    setPlace((p) => placeAfterTab(p, t === tab))
    // 同じタブをもう一度押すと、一番上までなめらかに戻る。印は動かない。メモは入力欄にカーソル
    if (t === tab) {
      scrollTo({ top: 0, behavior: motionOK() ? 'smooth' : 'auto' })
      if (t === 'memo') setMemoFocus((n) => n + 1)
    } else {
      // 途中で別のタブを押したら、前のすべりは終わらせてから今の中身の写しを取る
      finishSlide()
      finishCalendarMotion()
      ghostRef.current = motionOK() ? captureGhost(pageRef.current) : null
      keepGrid()
      setTab(t)
    }
  }

  // 今日画面の「あと◯件」と「休止中 N件」からは、絞りを外して全部を見せる
  const showAll = () => {
    setFilter(NO_FILTER)
    pick('all')
  }
  const showPaused = () => {
    setFoldOpen(foldKey('repeats'))
    toRepeats.current = true
    showAll()
  }

  // パソコンのキー: Control+N で追加、Control+T・W・A・M でタブ(押したときと同じ)。
  // 字を打てる所・シートが開いている・表紙が出ている・変換中・押しっぱなしでは反応しない
  const keyState = useRef({ pick, ready: false })
  useLayoutEffect(() => {
    keyState.current = { pick, ready: listing && !opening.cover }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!keyState.current.ready) return
      const sheetOpen = !!document.querySelector('.sheet, .half-root')
      const k = listKey(e, { typing: isTypingTarget(document.activeElement), sheetOpen })
      if (!k) return
      e.preventDefault()
      // まとめて日を変えるために選んでいる間は、追加しない
      if (k === 'add' && isSelecting()) return
      if (k === 'add') setAddSeq((n) => n + 1)
      else keyState.current.pick(k)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // 2回目以降: 方眼の上の読み込み画面。字が着地してから今日画面(並ぶ動き)へ
  if (opening.plain || (loading && !opening.cover)) {
    return (
      <div className="screen">
        <div className="grid-layer grid-bg" ref={attachGrid} aria-hidden />
        <StatusBand band={band} fixing={fixing} />
        <Loading landing={opening.landing} onLanded={opening.onLanded} />
      </div>
    )
  }

  return (
    <div className="screen">
      <div className="grid-layer grid-bg" ref={attachGrid} aria-hidden />
      <StatusBand band={frontBand(band, backupState)} fixing={band ? fixing : backupState.saving} onFixBackup={fixBackup} />
      <BusySpinner busy={busy} />
      <canvas className="fx" ref={attachFxCanvas} aria-hidden />
      <Tabs current={tab} onPick={pick} onSettings={openSettings} />
      <div className="page" ref={pageRef}>
        {tab === 'today' ? (
          <TodayScreen picked={picked} onPick={setPicked} onAll={showAll} onPaused={showPaused} addSeq={addSeq} />
        ) : tab === 'week' ? (
          <WeekScreen addSeq={addSeq} place={place} onPlace={setPlace} />
        ) : tab === 'all' ? (
          <AllScreen addSeq={addSeq} filter={filter} onFilter={setFilter} />
        ) : (
          <MemoScreen focusSeq={memoFocus} addSeq={addSeq} />
        )}
      </div>
      <SettingsSheet open={settingsOpen} engine={engine} onClose={closeSettings} />
      {/* その日最初に開いたとき: 今日画面の上に表紙を重ね、読み込みが終わったら右下の角からめくる */}
      {opening.cover && (
        <Loading cover landing={opening.landing} onLanded={opening.onLanded} turning={opening.turning} onTurned={opening.onTurned} onLogin={opening.login ? loginAndSync : undefined} />
      )}
    </div>
  )
}
