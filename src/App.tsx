// 画面の外枠: 方眼・方眼が光る所・タブを持ち、今日・すべて・メモの画面を入れ替える。#sync で同期を確かめる仮の画面を開く。
// 一番下の settings は、どの画面の上にも設定シート(半分)を開く。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import AllScreen from './all/AllScreen'
import MemoScreen from './memo/MemoScreen'
import SyncTest from './dev/SyncTest'
import { Tabs } from './list/Tabs'
import { BusySpinner } from './app/BusySpinner'
import { engine, useStatus } from './app/sync'
import { Loading } from './app/Loading'
import { StatusBand } from './app/StatusBand'
import { SettingsSheet } from './settings/SettingsSheet'
import type { DateStr } from './model/types'
import { TABS, type Tab } from './list/tabOrder'
import './list/list.css'
import { attachFxCanvas, motionOK, MOVE_EASE, setGridOffset } from './today/motion'
import TodayScreen from './today/TodayScreen'
// 安全域はほかの決まりより後に読む
import './app/safe-area.css'

const PC_QUERY = '(min-width: 900px)'
/** タブを切り替えたとき方眼が流れる長さ(方眼4つ分)と時間 */
const FLOW_PX = 96
const FLOW_MS = 420

export default function App() {
  return location.hash === '#sync' ? <SyncTest /> : <Shell />
}

function Shell() {
  const [tab, setTab] = useState<Tab>('today')
  // 今日画面で選んだ曜日は、タブを切り替えても覚えておく(アプリを開き直したら今日に戻る)
  const [picked, setPicked] = useState<DateStr | null>(null)
  // メモのタブをもう一度押した回数(入力欄にカーソルを置く合図)
  const [memoFocus, setMemoFocus] = useState(0)
  const { band, loading, fixing, busy } = useStatus()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const gridRef = useRef<HTMLDivElement>(null)
  const prevTab = useRef<Tab>(tab)

  // 方眼はスクロールで少し遅れてずれる(今日・すべてで同じ)
  useEffect(() => {
    let ticking = false
    const apply = () => {
      ticking = false
      const grid = gridRef.current
      if (!grid) return
      if (!motionOK()) {
        grid.style.transform = ''
        setGridOffset(0)
        return
      }
      const gy = -((Math.max(0, scrollY) * 0.18) % 24)
      grid.style.transform = `translateY(${gy}px)`
      setGridOffset(gy)
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(apply)
    }
    apply()
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [])

  // タブの切り替え: 中身は入れ替わり、方眼だけつながったまま流れる。スマホは横、パソコンは縦。
  // 向きはタブの並び(今日→すべて→メモ)に合わせる
  useLayoutEffect(() => {
    const from = prevTab.current
    prevTab.current = tab
    if (from === tab) return
    // 新しい画面は一番上から
    scrollTo({ top: 0 })
    const grid = gridRef.current
    if (!grid || !motionOK()) return
    const dir = Math.sign(TABS.indexOf(tab) - TABS.indexOf(from))
    const d = dir * FLOW_PX
    const start = matchMedia(PC_QUERY).matches ? `0 ${d}px` : `${d}px 0`
    grid.animate([{ translate: start }, { translate: '0 0' }], { duration: FLOW_MS, easing: MOVE_EASE })
  }, [tab])

  const pick = (t: Tab) => {
    // 同じタブをもう一度押すと、一番上までなめらかに戻る。印は動かない。メモは入力欄にカーソル
    if (t === tab) {
      scrollTo({ top: 0, behavior: motionOK() ? 'smooth' : 'auto' })
      if (t === 'memo') setMemoFocus((n) => n + 1)
    } else setTab(t)
  }

  if (loading) {
    return (
      <div className="screen">
        <div className="grid-layer grid-bg" ref={gridRef} aria-hidden />
        <StatusBand band={band} fixing={fixing} />
        <Loading />
      </div>
    )
  }

  return (
    <div className="screen">
      <div className="grid-layer grid-bg" ref={gridRef} aria-hidden />
      <StatusBand band={band} fixing={fixing} />
      <BusySpinner busy={busy} />
      <canvas className="fx" ref={attachFxCanvas} aria-hidden />
      <Tabs current={tab} onPick={pick} onSettings={() => setSettingsOpen(true)} />
      {tab === 'today' ? (
        <TodayScreen picked={picked} onPick={setPicked} />
      ) : tab === 'all' ? (
        <AllScreen />
      ) : (
        <MemoScreen focusSeq={memoFocus} />
      )}
      <SettingsSheet open={settingsOpen} engine={engine} onClose={closeSettings} />
    </div>
  )
}
