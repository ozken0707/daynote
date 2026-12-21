// 繰り返しの詳細・編集シート(Figma「詳細・編集シート 決定版」 詳細シート/繰り返し)。
// 追加シートの repeat と同じ項目。task / repeat の切り替えと ↑ は無い。一番下に pause / delete(pause は hobbies だけ)。
// save で保存して閉じる(題名・繰り返しの決まりが足りなければ閉じずに、その欄の下に理由)。× は変更を捨てる(変更があれば聞く)。
// 下の pause / delete は、保存を待たず押した時点で効く。
import { useLayoutEffect, useRef, useState } from 'react'
import { AreaThemeLine, MemoLine, RepeatFields } from '../add/fields'
import { isCommitEnter, type TaskForm } from '../add/form'
import type { Repeat } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { repeatsOf, saveRepeat } from '../sync/ops'
import { ChipFace } from '../ui/ChipFace'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { applyRepeatForm, formFromRepeat, hasErrors, repeatErrors, sameForm } from './form'
import { useDiscardGuard } from '../ui/discardGuard'
import { DiscardConfirm, FieldError, SheetFoot, SheetHead } from '../ui/SheetParts'
import '../add/add.css'
import './detail.css'

export type RepeatAction = 'pause' | 'resume' | 'delete'

type Props = {
  /** 開いている繰り返し。null なら閉じている */
  repeatId: string | null
  engine: SyncEngine
  onClose: () => void
  /**
   * pause / delete を押したとき。シートは閉じ、書き込みと動きは一覧の側でする。
   * pause は直した中身を一緒に残してから呼ぶ(必須の欄が欠けていれば理由を出して効かせない)。delete は直した中身を捨てる
   */
  onAction: (id: string, action: RepeatAction) => void
}

export function RepeatSheet({ repeatId, engine, onClose, onAction }: Props) {
  // 閉じる動きの間も中身を出しておく
  const [shown, setShown] = useState(repeatId)
  if (repeatId && repeatId !== shown) setShown(repeatId)
  const save = useRef<() => Promise<void>>(async () => {})
  const guard = useRef<(go: () => void) => void>((go) => go())
  const repeat = shown ? repeatsOf(engine).find((r) => r.id === shown) : undefined

  // × ・Esc は変更を捨てて閉じる(変更があれば聞く)
  const close = () => guard.current(onClose)

  return (
    <Sheet open={!!repeatId} onRequestClose={close} label="repeat">
      {repeat && (
        <RepeatDetail
          key={repeat.id}
          repeat={repeat}
          engine={engine}
          saveRef={save}
          guardRef={guard}
          onClose={close}
          onSaved={onClose}
          onAction={(a) => {
            const id = repeat.id
            onClose()
            if (a === 'delete') onAction(id, a)
            else save.current().then(() => onAction(id, a))
          }}
        />
      )}
    </Sheet>
  )
}

type DetailProps = {
  repeat: Repeat
  engine: SyncEngine
  saveRef: React.RefObject<() => Promise<void>>
  guardRef: React.RefObject<(go: () => void) => void>
  onClose: () => void
  onSaved: () => void
  onAction: (a: RepeatAction) => void
}

function RepeatDetail({ repeat, engine, saveRef, guardRef, onClose, onSaved, onAction }: DetailProps) {
  const [initial] = useState<TaskForm>(() => formFromRepeat(repeat))
  const [form, setForm] = useState<TaskForm>(initial)
  const [tried, setTried] = useState(false)
  const errors = repeatErrors(form)
  const dirty = !sameForm(form, initial)
  const discard = useDiscardGuard(dirty)

  // 今の中身を残す(必須の欄が足りない・変えていないときは書かない)。save と pause のときに使う
  useLayoutEffect(() => {
    saveRef.current = () =>
      hasErrors(errors) || !dirty
        ? Promise.resolve()
        : saveRepeat(engine, applyRepeatForm(repeat, form)).then(
            (wrote) => {
              if (wrote) engine.push().catch((e) => console.error(e))
            },
            (e) => console.error(e),
          )
    guardRef.current = discard.request
  })

  const onSave = () => {
    if (hasErrors(errors)) return setTried(true)
    saveRef.current()
    onSaved()
  }
  const shownErrors = tried ? errors : {}
  // pause も、必須の欄が欠けていたら save と同じく理由を出して効かせない。delete は直した中身を捨てて消す
  const act = (a: RepeatAction) => {
    if (a !== 'delete' && hasErrors(errors)) return setTried(true)
    onAction(a)
  }

  // pause は保存した見出しが hobbies のときだけ(見出しを変えて閉じる前は出さない)
  const hobbies = repeat.section === 'hobbies' && form.section === 'hobbies'

  return (
    <div className="add detail">
      <SheetHead kicker="repeat" onClose={onClose} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />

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

      <div className="add-rows">
        <RepeatFields form={form} setForm={setForm} errors={shownErrors} />
        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind={false} />
        <MemoLine form={form} setForm={setForm} />
      </div>

      <SheetFoot onSave={onSave} canSave={!hasErrors(errors)} onDelete={() => act('delete')}>
        {hobbies && (
          <button
            className={`detail-state${repeat.paused ? ' on' : ''}`}
            aria-pressed={!!repeat.paused}
            onClick={() => act(repeat.paused ? 'resume' : 'pause')}
          >
            <ChipFace
              face={(onFill) => (
                <>
                  <Icon name="pause" color={onFill ? 'onink' : 'sub'} />
                  <span>pause</span>
                </>
              )}
            />
          </button>
        )}
      </SheetFoot>
    </div>
  )
}
