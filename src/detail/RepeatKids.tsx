// 繰り返しの詳細シートの subtasks の段(Figma「子タスクをたたむ・repeat の子」 スマホ 繰り返しの詳細)。
// 足す・名前を直す・外すは、どれも save で効く(親と同じファイルの中身なので、× で一緒に捨てられる)。中身の決まりは form.ts。
import { useLayoutEffect, useRef } from 'react'
import { isCommitEnter, type TaskForm } from '../add/form'
import { Line } from '../add/parts'
import { MovingItems } from '../list/Rows'
import { newKidId } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { expectDrop } from '../ui/motion'
import { addKid } from './form'

type Props = { form: TaskForm; setForm: React.Dispatch<React.SetStateAction<TaskForm>> }

export function RepeatKids({ form, setForm }: Props) {
  const kids = form.kids ?? []
  const text = form.kidText ?? ''
  const inputRef = useRef<HTMLInputElement>(null)
  const added = useRef(false)

  // 足すと欄が1行分下がるので、キーボードに隠れないように見える所まで送る
  useLayoutEffect(() => {
    if (!added.current) return
    added.current = false
    inputRef.current?.scrollIntoView({ block: 'nearest' })
  }, [kids.length])

  const add = () => {
    if (!text.trim()) return
    const id = newKidId(kids)
    expectDrop(`kid:${id}`)
    added.current = true
    setForm((f) => addKid(f, id))
  }

  return (
    <Line icon="corner-down-right" name="subtasks">
      {kids.length > 0 && (
        <MovingItems className="detail-kids">
          {kids.map((k) => (
            <div key={k.id} className="detail-kid" data-key={`kid:${k.id}`}>
              <input
                className="detail-kid-name"
                value={k.title}
                aria-label="subtask"
                enterKeyHint="done"
                onChange={(e) => {
                  const title = e.target.value
                  setForm((f) => ({ ...f, kids: f.kids?.map((x) => (x.id === k.id ? { ...x, title } : x)) }))
                }}
                onKeyDown={(e) => {
                  if (isCommitEnter(e)) e.currentTarget.blur()
                }}
              />
              <button className="detail-kid-remove" aria-label={`${k.title} を外す`} onClick={() => setForm((f) => ({ ...f, kids: f.kids?.filter((x) => x.id !== k.id) }))}>
                <Icon name="x-small" color="sub" />
              </button>
            </div>
          ))}
        </MovingItems>
      )}
      <div className="detail-add-kid of-repeat">
        <input
          ref={inputRef}
          className="detail-add-kid-input"
          placeholder="子タスクを追加"
          aria-label="new subtask"
          enterKeyHint="send"
          value={text}
          onChange={(e) => {
            const kidText = e.target.value
            setForm((f) => ({ ...f, kidText }))
          }}
          onKeyDown={(e) => {
            if (!isCommitEnter(e)) return
            e.preventDefault()
            add()
          }}
        />
        {/* 押しても欄から離れず、続けて打てる */}
        <button className="detail-add-kid-send" aria-label="add subtask" disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={add}>
          <span className="detail-add-kid-box">
            <Icon name="up" color={text.trim() ? 'onink' : 'faint'} />
          </span>
        </button>
      </div>
    </Line>
  )
}
