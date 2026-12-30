// 設定シート(Figma「趣味の時間・設定・ログイン 決定版」の設定シート・テーマ一覧シート)。
// タブの列の一番下の settings から、画面の半分のシートで開く。パソコンは真ん中の小窓で後ろを暗くする。
// themes の行を押すと、シートの中でテーマ一覧が右から入り、‹ で右へ戻る。保存先は表示だけ(change は今は出さない)。
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { getLoginHint } from '../auth'
import { useEvents } from '../app/events'
import { logout, toggleEvents } from '../app/sync'
import { DetailSheet } from '../detail/DetailSheet'
import { removeTask } from '../detail/removeTask'
import { runRepeatAction } from '../detail/repeatAction'
import { RepeatSheet } from '../detail/RepeatSheet'
import { useNow } from '../list/useNow'
import { logicalDate } from '../model/dates'
import { AREAS } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { closeTask, reopenTask, restoreTask, switchClosed, tasksOf, themesOf } from '../sync/ops'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import { motionOK } from '../ui/motion'
import { showNotice } from '../ui/notice'
import { APPEARANCES, getAppearance, setAppearance, type Appearance } from './appearance'
import { lastSyncText, logoutKeptText, versionText } from './text'
import { ButtonsPane } from './ButtonsPane'
import { useMdFour } from './mdButtons'
import { MD_NAMES } from '../ui/mdNames'
import { MarkdownPane } from './MarkdownPane'
import { ThemesPane } from './ThemesPane'
import './settings.css'
import { FieldError } from '../ui/SheetParts'
import { matches, MOUSE } from '../ui/media'
import { KeysPane } from './KeysPane'
import { BackupPane, BackupRow } from './BackupPane'
import { RestorePane } from './RestorePane'
import { useRestore } from './useRestore'
import { place } from '../app/place'

type Props = { open: boolean; engine: SyncEngine; onClose: () => void }
type Pane = 'main' | 'themes' | 'buttons' | 'markdown' | 'keys' | 'backup' | 'restore'
/** 右へ入っていく深さ。浅いほうへ行くときは「戻る」動き */
const DEPTH: Record<Pane, number> = { main: 0, themes: 1, buttons: 1, markdown: 1, keys: 1, backup: 1, restore: 2 }

const STATUS_TEXT = { done: '完了にしました', dropped: '取りやめにしました' } as const

export function SettingsSheet({ open, engine, onClose }: Props) {
  const [pane, setPane] = useState<Pane>('main')
  // 開き直したら設定から
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setPane('main')
  }
  const [detailId, setDetailId] = useState<string | null>(null)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const [repeatId, setRepeatId] = useState<string | null>(null)
  const closeRepeat = useCallback(() => setRepeatId(null), [])
  // 詳細シートを開いている間の Esc は、詳細だけ閉じる
  const requestClose = useCallback(() => {
    if (!detailId && !repeatId) onClose()
  }, [detailId, repeatId, onClose])
  const now = useNow()

  const stageRef = useRef<HTMLDivElement>(null)
  const from = useRef<{ pane: Pane; height: number } | null>(null)
  const [leaving, setLeaving] = useState<Pane | null>(null)
  const back = !!leaving && DEPTH[pane] < DEPTH[leaving]
  const restore = useRestore()

  const go = (next: Pane) => {
    const half = stageRef.current?.closest<HTMLElement>('.half')
    from.current = { pane, height: half?.offsetHeight ?? 0 }
    if (motionOK()) setLeaving(pane)
    setPane(next)
  }

  // 入れ替わるとき: テーマ一覧・markdown は右から入り、戻るときは右へ出る。シートの高さもなめらかに変わる
  useLayoutEffect(() => {
    const f = from.current
    from.current = null
    const stage = stageRef.current
    if (!f) return
    if (!stage || !motionOK()) {
      const t = requestAnimationFrame(() => setLeaving(null))
      return () => cancelAnimationFrame(t)
    }
    const half = stage.closest<HTMLElement>('.half')
    const forward = DEPTH[pane] > DEPTH[f.pane]
    const moving = stage.querySelector<HTMLElement>(forward ? '.st-pane.in' : '.st-pane.out')
    const anims: Animation[] = []
    if (moving) {
      const k = forward ? [{ transform: 'translateX(100%)' }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'translateX(100%)' }]
      anims.push(moving.animate(k, { duration: MOVE_MS, easing: MOVE_EASE, fill: 'forwards' }))
    }
    if (half) {
      const to = half.offsetHeight
      if (to !== f.height) anims.push(half.animate([{ height: `${f.height}px` }, { height: `${to}px` }], { duration: MOVE_MS, easing: MOVE_EASE }))
    }
    if (anims[0]) anims[0].onfinish = () => setLeaving(null)
    else {
      const t = requestAnimationFrame(() => setLeaving(null))
      return () => cancelAnimationFrame(t)
    }
  }, [pane])

  // くらべ終えて中身が出たとき・zip を選び直したときも、小窓の高さをなめらかに変える
  const height = useRef(0)
  const shownKey = pane === 'restore' ? `${restore.view?.name} ${!!restore.view?.diff || !!restore.view?.error}` : pane
  const lastKey = useRef(shownKey)
  useLayoutEffect(() => {
    const half = stageRef.current?.closest<HTMLElement>('.half')
    if (!half) return
    const to = half.offsetHeight
    if (pane === 'restore' && lastKey.current !== shownKey && lastKey.current !== 'backup' && height.current && height.current !== to && motionOK())
      half.animate([{ height: `${height.current}px` }, { height: `${to}px` }], { duration: MOVE_MS, easing: MOVE_EASE })
    lastKey.current = shownKey
    height.current = to
  }, [pane, shownKey])

  const today = logicalDate(now)
  const onStatus = (id: string, status: 'done' | 'dropped') => {
    const before = tasksOf(engine).find((t) => t.id === id)?.status
    if (!before) return
    const run = (p: Promise<unknown>) => p.then(() => engine.push()).catch((e) => console.error(e))
    if (before === 'todo') {
      run(closeTask(engine, id, status))
      showNotice(STATUS_TEXT[status], () => run(reopenTask(engine, id)))
    } else if (before === status) run(reopenTask(engine, id))
    else {
      const files = switchClosed(engine, id, status)
      run(files)
      showNotice(STATUS_TEXT[status], () => run(files.then((f) => restoreTask(engine, f))))
    }
  }

  const render = (p: Pane) =>
    p === 'main' ? (
      <MainPane engine={engine} onClose={onClose} onThemes={() => go('themes')} onButtons={() => go('buttons')} onMarkdown={() => go('markdown')} onKeys={() => go('keys')} onBackup={() => go('backup')} />
    ) : p === 'backup' ? (
      <BackupPane today={today} restore={restore} onBack={() => go('main')} onClose={onClose} onRestore={() => go('restore')} />
    ) : p === 'restore' ? (
      <RestorePane control={restore} onBack={() => go('backup')} onClose={onClose} />
    ) : p === 'keys' ? (
      <KeysPane onBack={() => go('main')} onClose={onClose} />
    ) : p === 'buttons' ? (
      <ButtonsPane onBack={() => go('main')} onClose={onClose} />
    ) : p === 'markdown' ? (
      <MarkdownPane onBack={() => go('main')} onClose={onClose} />
    ) : (
      <ThemesPane engine={engine} onBack={() => go('main')} onClose={onClose} onOpenTask={setDetailId} onOpenRepeat={setRepeatId} />
    )

  return (
    <>
      <HalfSheet open={open} onRequestClose={requestClose} label="settings">
        <div className="st-stage" ref={stageRef}>
          {/* 戻るとき: 設定が下にあり、その上をテーマ一覧が右へ出ていく */}
          <div className={`st-pane${leaving && !back ? ' in' : ''}`} key={pane}>
            {render(pane)}
          </div>
          {leaving && leaving !== pane && (
            <div className={`st-pane ghost${back ? ' out' : ''}`} aria-hidden inert>
              {render(leaving)}
            </div>
          )}
        </div>
      </HalfSheet>
      <DetailSheet taskId={detailId} engine={engine} today={today} onClose={closeDetail} onStatus={onStatus} onDelete={(id) => removeTask(engine, id, showNotice)} show={showNotice} />
      <RepeatSheet repeatId={repeatId} engine={engine} onClose={closeRepeat} onAction={(id, a) => runRepeatAction(engine, id, a, { show: showNotice })} show={showNotice} />
    </>
  )
}

/** Google カレンダーの予定を出すか(off で押すと許可の窓が開く) */
function EventsGroup() {
  const { on } = useEvents()
  const [busy, setBusy] = useState(false)
  const onToggle = async () => {
    if (busy) return
    setBusy(true)
    await toggleEvents()
    setBusy(false)
  }
  return (
    <section className="st-group">
      <p className="st-label">calendar</p>
      <button className="st-row press" role="switch" aria-checked={on} onClick={onToggle}>
        <span className="st-row-text">Google カレンダーの予定</span>
        <span className="st-row-end">{on ? 'on' : 'off'}</span>
      </button>
    </section>
  )
}

type MainProps = { engine: SyncEngine; onClose: () => void; onThemes: () => void; onButtons: () => void; onMarkdown: () => void; onKeys: () => void; onBackup: () => void }
function MainPane({ engine, onClose, onThemes, onButtons, onMarkdown, onKeys, onBackup }: MainProps) {
  const four = useMdFour()
  const [appearance, setLocal] = useState<Appearance>(getAppearance)
  const [busy, setBusy] = useState(false)
  const [logoutError, setLogoutError] = useState<string | undefined>()
  const now = useNow()
  const themes = themesOf(engine)
  const count = AREAS.reduce((n, a) => n + themes[a].length, 0)

  const pick = (a: Appearance) => {
    setAppearance(a)
    setLocal(a)
  }
  const onLogout = async () => {
    if (busy) return
    setBusy(true)
    const left = await logout()
    setBusy(false)
    // 送れなかったら log out の行の下に理由を出す(下の帯には出さない)
    setLogoutError(left ? logoutKeptText(left) : undefined)
    if (!left) onClose()
  }

  return (
    <div className="st">
      <div className="st-head">
        <div className="st-title">
          <Icon name="settings" color="sub" />
          <p>settings</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <section className="st-group">
        <p className="st-label">appearance</p>
        <div className="st-seg" role="radiogroup" aria-label="appearance">
          {APPEARANCES.map((a) => (
            <button key={a} role="radio" aria-checked={a === appearance} className={`st-seg-item${a === appearance ? ' on' : ''}`} onClick={() => pick(a)}>
              {a}
            </button>
          ))}
        </div>
      </section>
      <section className="st-group">
        <p className="st-label">themes</p>
        <button className="st-row press" onClick={onThemes}>
          <span className="st-row-text">テーマの名前を変える・消す</span>
          <span className="st-row-end">
            <span className="st-count">{count}</span>
            <Icon name="chevron-right-thin" color="sub" />
          </span>
        </button>
      </section>
      <section className="st-group">
        <p className="st-label">markdown</p>
        <button className="st-row press" onClick={onButtons}>
          <span className="st-row-text">ボタンに出す4つ</span>
          <span className="st-row-end">
            <span className="st-four" role="img" aria-label={four.map((a) => MD_NAMES[a].name).join('・')}>
              {four.map((a) => (
                <Icon key={a} name={MD_NAMES[a].icon} color="sub" size={16} />
              ))}
            </span>
            <Icon name="chevron-right-thin" color="sub" />
          </span>
        </button>
        <button className="st-row press" onClick={onMarkdown}>
          <span className="st-row-text">書ける形の例</span>
          <span className="st-row-end">
            <Icon name="chevron-right-thin" color="sub" />
          </span>
        </button>
      </section>
      {matches(MOUSE) && (
        // パソコン(マウスで使う画面)だけ。スマホでは出さない
        <section className="st-group">
          <p className="st-label">keys</p>
          <button className="st-row press" onClick={onKeys}>
            <span className="st-row-text">使えるキーの一覧</span>
            <span className="st-row-end">
              <Icon name="chevron-right-thin" color="sub" />
            </span>
          </button>
        </section>
      )}
      <section className="st-group">
        <p className="st-label">storage</p>
        <div className="st-row">
          <span className="st-row-text">マイドライブ / {place.root}</span>
        </div>
        <BackupRow onOpen={onBackup} />
      </section>
      <EventsGroup />
      <section className="st-group">
        <p className="st-label">account</p>
        <div className="st-row">
          <span className="st-row-text">{getLoginHint() ?? 'Googleアカウント'}</span>
          <button className="st-action" onClick={onLogout} disabled={busy}>
            log out
          </button>
        </div>
        <FieldError text={logoutError} />
      </section>
      <section className="st-group last">
        <p className="st-label">about</p>
        <div className="st-about">
          <p className="st-version">{versionText(__APP_VERSION__)}</p>
          <p className="st-sync">{lastSyncText(engine.getState().lastSync, now)}</p>
        </div>
      </section>
    </div>
  )
}
