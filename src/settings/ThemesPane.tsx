// テーマ一覧(設定の themes から)。エリアごとに名前・未完了の件数・ゴミ箱の印を並べる。
// 名前を押すとその場で直せる。未完了のタスクか止めていない繰り返しが残っているテーマの印は、その行の下に残りを開く
// (タスクは詳細シート、繰り返しは繰り返しの詳細を開く)。件数はタスクと繰り返しを足したもの。
// 残りがないテーマは窓で確かめてから消し、「元に戻す」を5秒出す。
// エリアの見出しとテーマの行は、今日画面と同じ部品(useReorder)で並べ替えられる(パソコンはつまみ、スマホは長押し、↑↓キー)。
// テーマは同じエリアの中だけ。エリアの順もテーマの順も themes.yaml に書く。
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { isCommitEnter } from '../add/form'
import { useNow } from '../list/useNow'
import { logicalDate } from '../model/dates'
import { pauseOn } from '../model/pause'
import type { Area } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { activeRepeatsOfTheme, deleteTheme, openTasksOfTheme, renameTheme, restoreTheme, saveAreaOrder, saveThemeOrder, themesOf } from '../sync/ops'
import { ReorderGrip } from '../list/Rows'
import { takeSettle, useReorder } from '../list/reorder'
import '../list/list.css'
import { MOVE_EASE, MOVE_MS } from '../today/motion'
import { Fold } from '../ui/Fold'
import { Icon } from '../ui/Icon'
import { fadeOutGhost, motionOK } from '../ui/motion'
import { showNotice } from '../ui/notice'
import { themeDeleteText } from '../ui/deleteText'
import { DeleteConfirm, FieldError } from '../ui/SheetParts'
import { cannotDeleteText, RENAME_ERROR, THEME_DELETED } from './text'

type Props = {
  engine: SyncEngine
  onBack: () => void
  onClose: () => void
  onOpenTask: (id: string) => void
  onOpenRepeat: (id: string) => void
}

const rowKey = (area: Area, name: string) => `${area}:${name}`
const areaKey = (area: Area) => `area:${area}`

export function ThemesPane({ engine, onBack, onClose, onOpenTask, onOpenRepeat }: Props) {
  const themes = themesOf(engine)
  const today = logicalDate(useNow())
  const [editing, setEditing] = useState<string | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const push = () => engine.push().catch((e) => console.error(e))

  // 消した行の下の行は、上へすべって詰まる。並べ替えで離したときは、つまんだ行(エリア)だけを今の場所から収める
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const boxes = [list, ...list.querySelectorAll<HTMLElement>('.tm-area')]
    const settled = boxes.map((b) => takeSettle(b)).some(Boolean)
    const els = [...list.querySelectorAll<HTMLElement>('[data-key]')]
    const next = new Map<string, number>()
    for (const el of els) {
      const key = el.dataset.key!
      next.set(key, el.offsetTop)
      const before = tops.current.get(key)
      if (!settled && before !== undefined && before !== el.offsetTop && motionOK()) {
        el.animate([{ transform: `translateY(${before - el.offsetTop}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: MOVE_EASE })
      }
    }
    tops.current = next
  })

  // 空・同じ名前のときは、欄を残したまま名前の下に理由を出す(直すか Esc でやめるまで)。決まったら true
  const [renameError, setRenameError] = useState<string | undefined>()
  const commit = async (area: Area, from: string, name: string) => {
    const r = await renameTheme(engine, area, from, name)
    const error = RENAME_ERROR[r]
    setRenameError(error)
    if (error) return false
    setEditing(null)
    if (r === 'ok') push()
    return true
  }
  const stopEditing = () => {
    setEditing(null)
    setRenameError(undefined)
  }

  const [deleting, setDeleting] = useState<{ area: Area; name: string } | null>(null)
  const hasLeft = (area: Area, name: string) => openTasksOfTheme(engine, area, name).length + activeRepeatsOfTheme(engine, area, name).length > 0
  /** 印を押したとき: 残りがあれば行の下に開く(閉じる)。無ければ窓で聞く */
  const askRemove = (area: Area, name: string) => {
    const key = rowKey(area, name)
    if (hasLeft(area, name)) setOpened((o) => (o === key ? null : key))
    else setDeleting({ area, name })
  }
  const remove = async (area: Area, name: string) => {
    const key = rowKey(area, name)
    // 窓を開いている間に残りが増えていたら、消さずに残りを開く
    if (hasLeft(area, name)) return setOpened(key)
    const el = listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
    if (el) fadeOutGhost(el)
    const index = await deleteTheme(engine, area, name)
    if (index === null) return
    push()
    showNotice(THEME_DELETED, () => restoreTheme(engine, area, name, index).then(push))
  }

  // ---- 並べ替え ----
  const reorder = useReorder()
  const onAreaDrop = (keys: string[]) =>
    saveAreaOrder(
      engine,
      keys.map((k) => k.slice('area:'.length) as Area),
    )
      .then((wrote) => (wrote ? push() : undefined))
      .catch((e) => console.error(e))
  const onThemeDrop = (area: Area) => (keys: string[]) =>
    saveThemeOrder(
      engine,
      area,
      keys.map((k) => k.slice(area.length + 1)),
    )
      .then((wrote) => (wrote ? push() : undefined))
      .catch((e) => console.error(e))

  return (
    <div className="st">
      <DeleteConfirm
        open={!!deleting}
        outside
        text={themeDeleteText(deleting?.name ?? '')}
        onCancel={() => setDeleting(null)}
        onOk={() => {
          setDeleting(null)
          if (deleting) remove(deleting.area, deleting.name).catch((e) => console.error(e))
        }}
      />
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>themes</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="tm-list" ref={listRef}>
        {themes.order.map((area, ai) => {
          const areaBind = reorder('areas', areaKey(area), onAreaDrop)
          return (
          <div key={area} className="tm-area reorderable" data-key={areaKey(area)} {...areaBind.row}>
            <div className="tm-area-head">
              {areaBind.grip && <ReorderGrip {...areaBind.grip} />}
              <p>{area}</p>
              {ai === 0 && <p className="tm-open">open</p>}
            </div>
            {themes[area].length === 0 && <p className="tm-empty">まだありません</p>}
            {themes[area].map((name) => {
              const key = rowKey(area, name)
              const tasks = openTasksOfTheme(engine, area, name)
              const repeats = activeRepeatsOfTheme(engine, area, name)
              const count = tasks.length + repeats.length
              const isOpen = opened === key && count > 0
              const bind = reorder(`themes:${area}`, key, onThemeDrop(area))
              // 名前を直している間は、欄を長押ししても持ち上げない(つまみでは動かせる)
              const row = editing === key ? { 'data-group': bind.row['data-group'] } : bind.row
              return (
                <div key={key} data-key={key} className={`tm-item reorderable${isOpen ? ' open' : ''}`} {...row}>
                  {bind.grip && <ReorderGrip {...bind.grip} />}
                  <div className="tm-row">
                    {editing === key ? (
                      <NameInput name={name} onDone={(v) => commit(area, name, v)} onCancel={stopEditing} onEdit={() => setRenameError(undefined)} />
                    ) : (
                      <button className="tm-name" onClick={() => setEditing(key)}>
                        {name}
                      </button>
                    )}
                    {count > 0 && <span className="tm-count">{count}</span>}
                    <button className="tm-remove" aria-label={`${name} を消す`} aria-expanded={count ? isOpen : undefined} onClick={() => askRemove(area, name)}>
                      <Icon name="trash" color="faint" />
                    </button>
                  </div>
                  {editing === key && <FieldError text={renameError} />}
                  <Fold open={isOpen}>
                    <div className="tm-left">
                      <p className="tm-left-note">{cannotDeleteText(tasks.length, repeats.length, repeats.filter((r) => pauseOn(r, today)).length)}</p>
                      {tasks.map((t) => (
                        <button key={t.id} className="tm-task" data-task={t.id} onClick={() => onOpenTask(t.id)}>
                          {t.title}
                        </button>
                      ))}
                      {repeats.map((r) => (
                        <button key={r.id} className="tm-task" data-repeat={r.id} onClick={() => onOpenRepeat(r.id)}>
                          {r.title}
                        </button>
                      ))}
                    </div>
                  </Fold>
                </div>
              )
            })}
          </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 名前をその場で直す欄。Enter か外を押すと決まり、Esc で前のまま。日本語の変換を確定する Enter では決めない。
 * 空・同じ名前で決まらなかったときは、欄を残す(打ち直すと理由は消え、もう一度 Enter か外を押すと確かめ直す)
 */
type NameInputProps = { name: string; onDone: (v: string) => Promise<boolean>; onCancel: () => void; onEdit: () => void }
function NameInput({ name, onDone, onCancel, onEdit }: NameInputProps) {
  const [value, setValue] = useState(name)
  const done = useRef(false)
  const finish = (v: string | null) => {
    if (done.current) return
    done.current = true
    if (v === null) return onCancel()
    onDone(v).then((ok) => {
      if (!ok) done.current = false
    })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isCommitEnter(e)) {
      e.preventDefault()
      finish(value)
    } else if (e.key === 'Escape') {
      // シートは閉じず、直すのだけやめる
      e.stopPropagation()
      finish(null)
    }
  }
  return (
    <input
      className="tm-input"
      value={value}
      autoFocus
      aria-label="テーマの名前"
      enterKeyHint="done"
      onChange={(e) => {
        setValue(e.target.value)
        onEdit()
      }}
      onKeyDown={onKeyDown}
      onBlur={() => finish(value)}
      onFocus={(e) => e.currentTarget.select()}
    />
  )
}
