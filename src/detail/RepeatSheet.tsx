// 繰り返しの詳細・編集シート(Figma「詳細・編集シート 決定版」 詳細シート/繰り返し)。
// 追加シートの repeat と同じ項目。task / repeat の切り替えと ↑ は無い。一番下に delete と pause。
// pause は小さいシート(PauseSheet)で再開の日を聞く。休止中は resume と、再開の日を変えるカレンダーの印に変わる。
// save で保存して閉じる(題名・繰り返しの決まりが足りなければ閉じずに、その欄の下に理由)。× は変更を捨てる(変更があれば聞く)。
// 下の pause・resume は、保存を待たず押した時点で効く(直しかけの内容も一緒に残す)。左端の delete は窓で確かめてから消す。
// 右上の × の左の印を押すと、記録(月の表)の半分のシートが上に重なる。直しかけの内容はそのまま残る。
import { useLayoutEffect, useRef, useState } from 'react'
import { AreaThemeLine, MemoLine, RepeatFields } from '../add/fields'
import { isCommitEnter, type TaskForm } from '../add/form'
import { LogSheet } from '../log/LogSheet'
import { useNow } from '../list/useNow'
import { logicalDate } from '../model/dates'
import { pauseOn } from '../model/pause'
import type { Pause, Repeat } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { repeatDonesOf, repeatsOf, saveRepeat, type UndoSave } from '../sync/ops'
import { showSaved, type Show } from '../ui/changed'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { applyRepeatForm, formFromRepeat, hasErrors, repeatErrors, sameForm } from './form'
import { RepeatKids } from './RepeatKids'
import { PauseSheet, type PauseAsk } from './PauseSheet'
import { pausedLine } from './pauseText'
import type { RepeatAction } from './repeatAction'
import { md } from '../add/text'
import { useDiscardGuard } from '../ui/discardGuard'
import { repeatDeleteText } from '../ui/deleteText'
import { DeleteConfirm, DiscardConfirm, FieldError, SheetFoot, SheetHead } from '../ui/SheetParts'
import '../add/add.css'
import './detail.css'

type Props = {
  /** 開いている繰り返し。null なら閉じている */
  repeatId: string | null
  engine: SyncEngine
  onClose: () => void
  /**
   * pause・resume・再開の日・delete を決めたとき。シートは閉じ、書き込みと動きは一覧の側でする(repeatAction.ts)。
   * delete のほかは直した中身を一緒に残してから呼ぶ(必須の欄が欠けていれば理由を出して効かせない)。delete は直した中身を捨てる
   */
  onAction: (id: string, action: RepeatAction) => void
  /** save で中身が変わったときの帯(pause・resume などと一緒に残したときは出さない) */
  show: Show
}

export function RepeatSheet({ repeatId, engine, onClose, onAction, show }: Props) {
  // 閉じる動きの間も中身を出しておく
  const [shown, setShown] = useState(repeatId)
  if (repeatId && repeatId !== shown) setShown(repeatId)
  const save = useRef<() => Promise<UndoSave | null>>(async () => null)
  const guard = useRef<(go: () => void) => void>((go) => go())
  const repeat = shown ? repeatsOf(engine).find((r) => r.id === shown) : undefined

  // 記録を開いている繰り返し。詳細シートが閉じる・別の繰り返しになる・その繰り返しが消えたら、一緒に閉じる
  const [logId, setLogId] = useState<string | null>(null)
  if (logId && (logId !== repeatId || !repeat)) setLogId(null)

  // 再開の日を聞く小さいシート。記録と同じく、詳細シートが閉じる・別の端末で休止が変わって合わなくなったら閉じる
  const today = logicalDate(useNow())
  const pause = repeat && pauseOn(repeat, today)
  const [asking, setAsking] = useState<Pick<PauseAsk, 'kind' | 'title'> | null>(null)
  if (asking && (!repeatId || !repeat || !!pause !== (asking.kind === 'resume day'))) setAsking(null)

  const act = (a: RepeatAction) => {
    if (!repeat) return
    const id = repeat.id
    setAsking(null)
    onClose()
    if (a.type === 'delete') onAction(id, a)
    else save.current().then(() => onAction(id, a))
  }

  // × ・Esc は変更を捨てて閉じる(変更があれば聞く)
  const close = () => guard.current(onClose)

  return (
    <>
      <Sheet open={!!repeatId} onRequestClose={close} label="repeat">
        {repeat && (
          <RepeatDetail
            key={repeat.id}
            repeat={repeat}
            engine={engine}
            saveRef={save}
            guardRef={guard}
            onClose={close}
            onSaved={(saved) => {
              onClose()
              showSaved(engine, saved, show)
            }}
            onLog={() => setLogId(repeatId)}
            pause={pause}
            onAsk={setAsking}
            onAction={act}
          />
        )}
      </Sheet>
      {/* 詳細シートのすべる動き(transform)に引きずられないよう、中ではなくすぐ後ろに置く */}
      <LogSheet repeat={logId && logId === repeatId && repeat ? repeat : null} engine={engine} onClose={() => setLogId(null)} />
      <PauseSheet
        ask={asking && { ...asking, to: pause?.to }}
        today={today}
        onClose={() => setAsking(null)}
        onDecide={(to) => asking && act({ type: asking.kind, to })}
      />
    </>
  )
}

type DetailProps = {
  repeat: Repeat
  engine: SyncEngine
  saveRef: React.RefObject<() => Promise<UndoSave | null>>
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  onSaved: (saved: Promise<UndoSave | null>) => void
  onLog: () => void
  /** 今日の休止(休んでいなければ無し) */
  pause: Pause | undefined
  /** 小さいシートを開く。題名は直しかけのもの(pause で一緒に残るので) */
  onAsk: (ask: Pick<PauseAsk, 'kind' | 'title'>) => void
  onAction: (a: RepeatAction) => void
}

function RepeatDetail({ repeat, engine, saveRef, guardRef, onClose, onSaved, onLog, pause, onAsk, onAction }: DetailProps) {
  const [initial] = useState<TaskForm>(() => formFromRepeat(repeat))
  const [form, setForm] = useState<TaskForm>(initial)
  const [tried, setTried] = useState(false)
  const errors = repeatErrors(form)
  const dirty = !sameForm(form, initial)
  const discard = useDiscardGuard(dirty)
  const [deleting, setDeleting] = useState(false)

  // 今の中身を残す(必須の欄が足りない・変えていないときは書かない)。save と pause のときに使う
  useLayoutEffect(() => {
    saveRef.current = () =>
      hasErrors(errors) || !dirty
        ? Promise.resolve(null)
        : saveRepeat(engine, applyRepeatForm(repeat, form)).then(
            (undo) => {
              if (undo) engine.push().catch((e) => console.error(e))
              return undo
            },
            (e) => {
              console.error(e)
              return null
            },
          )
    guardRef.current = discard.request
  })

  const onSave = () => {
    if (hasErrors(errors)) return setTried(true)
    onSaved(saveRef.current())
  }
  const shownErrors = tried ? errors : {}
  // pause・resume・再開の日も、必須の欄が欠けていたら save と同じく理由を出して効かせない(小さいシートも開かない)
  const ifValid = (go: () => void) => (hasErrors(errors) ? setTried(true) : go())

  return (
    <div className="add detail">
      <SheetHead
        kicker="repeat"
        onClose={onClose}
        beforeClose={
          <button className="detail-log" aria-label="log" data-tip="log" onClick={onLog}>
            <Icon name="history" color="sub" />
          </button>
        }
      />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <DeleteConfirm
        open={deleting}
        text={repeatDeleteText(repeat.id, deleting ? repeatDonesOf(engine) : [])}
        onCancel={() => setDeleting(false)}
        onOk={() => {
          setDeleting(false)
          onAction({ type: 'delete' })
        }}
      />

      <div className="add-title">
        <input
          className="add-title-input"
          value={form.title}
          aria-label="title"
          enterKeyHint="done"
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          onKeyDown={(e) => {
            if (isCommitEnter(e)) e.currentTarget.blur()
          }}
        />
      </div>
      <FieldError text={shownErrors.title} />
      {pause && (
        <p className="detail-paused">
          <Icon name="pause" color="sub" />
          {pausedLine(pause)}
        </p>
      )}

      <div className="add-rows">
        <RepeatFields form={form} setForm={setForm} errors={shownErrors} />
        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind={false} />
        <MemoLine form={form} setForm={setForm} />
        {form.section !== 'hobbies' && <RepeatKids form={form} setForm={setForm} />}
      </div>

      <SheetFoot onSave={onSave} onDelete={() => setDeleting(true)}>
        {pause ? (
          <div className="detail-resume">
            <button className="detail-state" onClick={() => ifValid(() => onAction({ type: 'resume' }))}>
              <Icon name="play" color="sub" />
              <span>resume</span>
            </button>
            <button className="detail-state" aria-label="resume day" data-tip="resume day" onClick={() => ifValid(() => onAsk({ kind: 'resume day', title: form.title }))}>
              <Icon name="calendar" color="sub" />
              {pause.to && <span className="detail-resume-day">{md(pause.to)}</span>}
            </button>
          </div>
        ) : (
          <button className="detail-state" onClick={() => ifValid(() => onAsk({ kind: 'pause', title: form.title }))}>
            <Icon name="pause" color="sub" />
            <span>pause</span>
          </button>
        )}
      </SheetFoot>
    </div>
  )
}
