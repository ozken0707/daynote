// focus 編集シート(Figma「focus編集シート 決定版」「focus の題名と中身 実装前」、決まりは仕様書「focus 編集シート」)。全画面、パソコンは真ん中の縦長。
// 一覧(上の行と題名)と、1つの題名の中身を書く画面を、シートの中で行き来する。2つは1つの書きかけを一緒に持つ。
// save でまとめて focus.md に書いて閉じる(何も変えなければ書かない。全部消したら空の focus.md)。× は変更を捨てる(変更があれば聞く)。
import { useLayoutEffect, useRef, useState } from 'react'
import { makeId } from '../model/dates'
import { mergeFocus } from '../model/mergeFocus'
import type { Focus } from '../model/types'
import { useMdFour } from '../settings/mdButtons'
import type { SyncEngine } from '../sync/engine'
import { focusOf, saveFocus } from '../sync/ops'
import { focusDeleteText } from '../ui/deleteText'
import { useDiscardGuard } from '../ui/discardGuard'
import { MdBar, MdMore } from '../ui/MdBar'
import type { MdAction } from '../ui/mdEdit'
import { FOCUS_ACTIONS } from '../ui/mdNames'
import { useMdTools } from '../ui/mdTools'
import { SIDE, useMatches } from '../ui/media'
import { Sheet } from '../ui/Sheet'
import { DeleteConfirm, DiscardConfirm, SheetFoot } from '../ui/SheetParts'
import { FocusList } from './FocusList'
import { FocusTopicPane } from './FocusTopicPane'
import { finish, isDirty, openDraft, type TopicRow } from './rows'
import { rememberTopic } from './seenTopic'
import { LIST, usePanes } from './usePanes'
import { findTopic, refOf, type TopicRef } from './view'
import '../add/add.css'
import './focus-sheet.css'

type Props = {
  open: boolean
  /** 今日画面で中身を押したとき、その題名の画面から始める */
  topic?: TopicRef
  engine: SyncEngine
  onClose: () => void
}

export function FocusSheet({ open, topic, engine, onClose }: Props) {
  const guard = useRef<(go: () => void) => void>((go) => go())
  // 開くたびに今の focus.md から作り直す
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((n) => n + 1)
  }
  // × ・Esc は変更を捨てて閉じる(変更があれば聞く)
  const close = () => guard.current(onClose)
  return (
    <Sheet open={open} onRequestClose={close} label="focus">
      <FocusEditor key={session} initial={focusOf(engine)} topic={topic} engine={engine} guardRef={guard} onClose={close} onSaved={onClose} />
    </Sheet>
  )
}

let seq = 0
const newKey = () => `f${++seq}-${makeId(new Date())}`

/** 中身の欄では、チェックのボタンだけ出さない */
const NO_CHECK: readonly MdAction[] = ['check']

type EditorProps = {
  initial: Focus
  topic?: TopicRef
  engine: SyncEngine
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  onSaved: () => void
}

function FocusEditor({ initial, topic, engine, guardRef, onClose, onSaved }: EditorProps) {
  /** 開いたときの focus */
  const [opened] = useState(initial)
  const [first] = useState(() => openDraft(initial, newKey))
  const [draft, setDraft] = useState(first)
  const stageRef = useRef<HTMLDivElement>(null)
  const { pane, leaving, go } = usePanes(stageRef, (topic && first.topics[findTopic(initial.topics, topic)]?.key) ?? LIST)
  /** 足したばかりで、中身の欄にカーソルを入れる題名 */
  const [writing, setWriting] = useState<string | null>(null)
  /** 題名が空のまま save を押した題名 */
  const [tried, setTried] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  /** 消した題名。右へ出ていく間だけ出しておく */
  const [gone, setGone] = useState<TopicRow | null>(null)

  // 記法のボタン: 一覧は飾りの5つ、中身は設定の4つと ⋯(どちらもチェックは無し)。600px 以上は欄の上にいつも、スマホは打つ間だけ下の段の左に
  const rootRef = useRef<HTMLDivElement>(null)
  const tools = useMdTools(rootRef)
  const four = useMdFour().filter((a) => !NO_CHECK.includes(a))
  const wide = useMatches(SIDE)
  const listBar = <MdBar tools={tools} items={FOCUS_ACTIONS} />
  const bodyBar = <MdBar tools={tools} items={four} more />
  const more = <MdMore tools={tools} items={four} omit={NO_CHECK} />

  const discard = useDiscardGuard(isDirty(draft, first))
  useLayoutEffect(() => {
    guardRef.current = discard.request
  })

  const show = (key: string, write = false) => {
    setWriting(write ? key : null)
    go(key)
  }

  // まとめて書いて閉じる(何も変えていなければ書かない)。題名が空で中身があれば、閉じずにその題名の画面で理由を出す
  const onSave = () => {
    const { focus, keys, noTitle } = finish(draft)
    if (noTitle) {
      setTried(noTitle)
      return show(noTitle)
    }
    if (isDirty(draft, first)) {
      // 開いている間に別の端末の直しが届いていたら、題名ごとに合わせる(同じ題名は、今 save したほう)
      saveFocus(engine, mergeFocus(opened, focus, focusOf(engine), true).focus)
        .then((wrote) => (wrote ? engine.push() : undefined))
        .catch((e) => console.error(e))
    }
    // 中身の画面で save したら、今日画面でもその題名を見ている形にする
    const at = keys.indexOf(pane)
    if (at >= 0) rememberTopic(refOf(focus.topics, at))
    onSaved()
  }

  const current = draft.topics.find((t) => t.key === pane)
  const remove = () => {
    setDeleting(false)
    setGone(current ?? null)
    setDraft((d) => ({ ...d, topics: d.topics.filter((t) => t.key !== pane) }))
    show(LIST)
  }

  const render = (p: string) => {
    if (p === LIST) return <FocusList draft={draft} setDraft={setDraft} newKey={newKey} onClose={onClose} onTopic={show} bar={wide && listBar} />
    const t = draft.topics.find((x) => x.key === p) ?? gone
    if (!t) return null
    return (
      <FocusTopicPane
        topic={t}
        onChange={(change) => setDraft((d) => ({ ...d, topics: d.topics.map((x) => (x.key === p ? { ...x, ...change } : x)) }))}
        write={writing === p}
        error={tried === p && !t.title.trim() ? '題名を入れてください' : undefined}
        onBack={() => show(LIST)}
        onClose={onClose}
        bar={
          wide && (
            <>
              {bodyBar}
              {more}
            </>
          )
        }
      />
    )
  }

  return (
    <div className="fs" ref={rootRef}>
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <DeleteConfirm open={deleting} text={focusDeleteText(!!current?.body.trim())} onCancel={() => setDeleting(false)} onOk={remove} />
      <div className={`fs-stage${leaving ? ' moving' : ''}`} ref={stageRef}>
        {[pane, leaving].map(
          (p) =>
            p && (
              <div key={p} className={`fs-pane${p === leaving ? ` ghost${pane === LIST ? ' out' : ''}` : ''}`} inert={p === leaving}>
                {render(p)}
              </div>
            ),
        )}
      </div>
      <SheetFoot
        onSave={onSave}
        onDelete={current && (() => setDeleting(true))}
        bar={!wide && tools.field && (tools.field === 'memo' ? bodyBar : listBar)}
        more={!wide && tools.field === 'memo' && more}
      />
    </div>
  )
}
