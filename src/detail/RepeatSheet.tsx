// 繰り返しの詳細・編集シート(Figma「詳細・編集シート 決定版」 詳細シート/繰り返し)。
// 追加シートの repeat と同じ項目。task / repeat の切り替えと ↑ は無い。一番下に pause / delete(pause は hobbies だけ)。
// 閉じると保存する。何も変えずに閉じたら何も書かない。
import { useLayoutEffect, useRef, useState } from 'react'
import { AreaThemeLine, MemoLine, RepeatFields } from '../add/fields'
import { isCommitEnter, type TaskForm } from '../add/form'
import type { Repeat } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { repeatsOf, saveRepeat } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { applyRepeatForm, formFromRepeat, repeatRevertReason } from './form'
import '../add/add.css'
import './detail.css'

export type RepeatAction = 'pause' | 'resume' | 'delete'

type Props = {
  /** 開いている繰り返し。null なら閉じている */
  repeatId: string | null
  engine: SyncEngine
  onClose: () => void
  /** pause / delete を押したとき。直した中身を残し終えてから呼ぶ。シートは閉じ、書き込みと動きは一覧の側でする */
  onAction: (id: string, action: RepeatAction) => void
  /** 決まりを満たさずに閉じて見出しまわりを前のままにしたとき、その理由(下の帯に出す) */
  onNotice: (text: string) => void
}

export function RepeatSheet({ repeatId, engine, onClose, onAction, onNotice }: Props) {
  // 閉じる動きの間も中身を出しておく
  const [shown, setShown] = useState(repeatId)
  if (repeatId && repeatId !== shown) setShown(repeatId)
  const save = useRef<() => Promise<string | null>>(async () => null)
  const repeat = shown ? repeatsOf(engine).find((r) => r.id === shown) : undefined

  const close = () => {
    save.current().then((reason) => {
      if (reason) onNotice(reason)
    })
    onClose()
  }

  return (
    <Sheet open={!!repeatId} onRequestClose={close} label="repeat">
      {repeat && (
        <RepeatDetail
          key={repeat.id}
          repeat={repeat}
          engine={engine}
          saveRef={save}
          onClose={close}
          onAction={(a) => {
            const id = repeat.id
            onClose()
            save.current().then(() => onAction(id, a))
          }}
        />
      )}
    </Sheet>
  )
}

type DetailProps = {
  repeat: Repeat
  engine: SyncEngine
  saveRef: React.RefObject<() => Promise<string | null>>
  onClose: () => void
  onAction: (a: RepeatAction) => void
}

function RepeatDetail({ repeat, engine, saveRef, onClose, onAction }: DetailProps) {
  const [form, setForm] = useState<TaskForm>(() => formFromRepeat(repeat))

  // 閉じるときに今の中身を残す(変えていなければ何も書かない)
  useLayoutEffect(() => {
    saveRef.current = () =>
      saveRepeat(engine, applyRepeatForm(repeat, form)).then(
        (wrote) => {
          if (wrote) engine.push().catch((e) => console.error(e))
          return repeatRevertReason(form)
        },
        (e) => {
          console.error(e)
          return null
        },
      )
  })

  // pause は保存した見出しが hobbies のときだけ(見出しを変えて閉じる前は出さない)
  const hobbies = repeat.section === 'hobbies' && form.section === 'hobbies'

  return (
    <div className="add detail">
      <div className="add-head">
        <p className="add-kicker">repeat</p>
        <button className="add-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>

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

      <div className="add-rows">
        <RepeatFields form={form} setForm={setForm} />
        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind={false} />
        <MemoLine form={form} setForm={setForm} />
      </div>

      <div className="detail-status">
        {hobbies && (
          <button
            className={`detail-state${repeat.paused ? ' on' : ''}`}
            aria-pressed={!!repeat.paused}
            onClick={() => onAction(repeat.paused ? 'resume' : 'pause')}
          >
            <Icon name="pause" color={repeat.paused ? 'onink' : 'sub'} />
            <span>pause</span>
          </button>
        )}
        <button className="detail-state" onClick={() => onAction('delete')}>
          <Icon name="trash" color="sub" />
          <span>delete</span>
        </button>
      </div>
    </div>
  )
}
