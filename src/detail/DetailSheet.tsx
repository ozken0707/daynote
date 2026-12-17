// 詳細・編集シート(Figma「詳細・編集シート 決定版」)。1段目は task と subtask。
// 閉じると保存する(保存ボタンは無い)。何も変えずに閉じたら何も書かない。
import { useLayoutEffect, useRef, useState } from 'react'
import { AreaThemeLine, MemoLine } from '../add/fields'
import { isCommitEnter, pickDue, pickPriority, toggle, type TaskForm } from '../add/form'
import { Chip, DateChips, Line, TimeChip } from '../add/parts'
import { makeId } from '../model/dates'
import type { DateStr, Status, Task } from '../model/types'
import { PRIORITIES } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addSubtask, saveTask, setTaskStatus, tasksOf } from '../sync/ops'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { dropIn } from '../ui/motion'
import { applyForm, childrenOf, formFromTask } from './form'
import '../add/add.css'
import './detail.css'

type Props = {
  /** 開いているタスク。null なら閉じている */
  taskId: string | null
  engine: SyncEngine
  today: DateStr
  onClose: () => void
  /**
   * done / dropped を押したとき。直した中身を残し終えてから呼ぶ。
   * シートは閉じ、動きと書き込みは一覧の側でする
   */
  onStatus: (id: string, status: 'done' | 'dropped') => void
}

export function DetailSheet({ taskId, engine, today, onClose, onStatus }: Props) {
  // 親・子へ移ったときは、シートを閉じずに中身だけ入れ替える
  const [shown, setShown] = useState(taskId)
  const [opened, setOpened] = useState(taskId)
  if (taskId !== opened) {
    setOpened(taskId)
    if (taskId) setShown(taskId)
  }
  const save = useRef<() => Promise<void>>(async () => {})

  const close = () => {
    save.current()
    onClose()
  }
  const go = (id: string) => {
    save.current()
    setShown(id)
  }

  const task = shown ? tasksOf(engine).find((t) => t.id === shown) : undefined

  return (
    <Sheet open={!!taskId} onRequestClose={close} label={task?.parent ? 'subtask' : 'task'}>
      {task && (
        <TaskDetail
          key={task.id}
          task={task}
          engine={engine}
          today={today}
          saveRef={save}
          onClose={close}
          onGo={go}
          onStatus={(s) => {
            const id = task.id
            onClose()
            save.current().then(() => onStatus(id, s))
          }}
        />
      )}
    </Sheet>
  )
}

type DetailProps = {
  task: Task
  engine: SyncEngine
  today: DateStr
  saveRef: React.RefObject<() => Promise<void>>
  onClose: () => void
  onGo: (id: string) => void
  onStatus: (s: 'done' | 'dropped') => void
}

function TaskDetail({ task, engine, today, saveRef, onClose, onGo, onStatus }: DetailProps) {
  const [form, setForm] = useState<TaskForm>(() => formFromTask(task))
  const [calendar, setCalendar] = useState<'do' | 'due' | null>(null)
  const isSub = !!task.parent
  const all = tasksOf(engine)
  const parent = isSub ? all.find((t) => t.id === task.parent) : undefined
  const kids = isSub ? [] : childrenOf(all, task.id)

  // 閉じる・親や子へ移るときに、今の中身を残す(変えていなければ何も書かない)
  useLayoutEffect(() => {
    saveRef.current = () =>
      saveTask(engine, applyForm(task, form)).then(
        (wrote) => {
          if (wrote) engine.push().catch((e) => console.error(e))
        },
        (e) => console.error(e),
      )
  })

  const dateRow = (which: 'do' | 'due') => (
    <DateChips
      today={today}
      value={form[which]}
      onPick={(d) => setForm((f) => (which === 'due' ? pickDue(f, d) : { ...f, do: toggle(f.do, d) }))}
      calendarOpen={calendar === which}
      onToggleCalendar={() => setCalendar((c) => (c === which ? null : which))}
    />
  )

  return (
    <div className="add detail">
      <div className="add-head">
        <p className="add-kicker">{isSub ? 'subtask' : 'task'}</p>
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
            // Enter では閉じない(名前を打ち終えるだけ)
            if (isCommitEnter(e)) e.currentTarget.blur()
          }}
        />
      </div>

      <div className="add-rows">
        {isSub && parent && (
          <Line icon="corner-down-right" name="parent">
            <button className="detail-parent press" onClick={() => onGo(parent.id)}>
              <span className="detail-parent-title">{parent.title}</span>
              <Icon name="chevron-right-small" color="sub" />
            </button>
          </Line>
        )}

        <Line icon="row-calendar" name="do date">
          {dateRow('do')}
        </Line>

        <Line icon="flag" name="deadline">
          {dateRow('due')}
          {form.due && <TimeChip value={form.due_time} onChange={(t) => setForm((f) => ({ ...f, due_time: t }))} />}
        </Line>

        {!isSub && (
          <Line icon="layers" name="priority">
            <div className="add-chips">
              {PRIORITIES.map((p) => (
                <Chip key={p} on={form.priority === p} onClick={() => setForm((f) => pickPriority(f, p))} label={p} />
              ))}
            </div>
          </Line>
        )}

        <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind />
        <MemoLine form={form} setForm={setForm} />

        {!isSub && <Subtasks engine={engine} kids={kids} parent={task} form={form} onGo={onGo} />}
      </div>

      <div className="detail-status">
        <StatusButton status="done" current={task.status} onClick={() => onStatus('done')} />
        <StatusButton status="dropped" current={task.status} onClick={() => onStatus('dropped')} />
      </div>
    </div>
  )
}

function StatusButton({ status, current, onClick }: { status: 'done' | 'dropped'; current: Status; onClick: () => void }) {
  const on = current === status
  return (
    <button className={`detail-state${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
      <Icon name={status === 'done' ? 'square' : 'ban'} color={on ? 'onink' : 'sub'} />
      <span>{status}</span>
    </button>
  )
}

type SubtasksProps = {
  engine: SyncEngine
  kids: Task[]
  parent: Task
  /** 子は、シートで今選んでいるエリア・テーマ・時期を引き継ぐ */
  form: TaskForm
  onGo: (id: string) => void
}

function Subtasks({ engine, kids, parent, form, onGo }: SubtasksProps) {
  const [title, setTitle] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const dropKey = useRef<string | null>(null)
  const sending = useRef(false)

  // 足した子は、シートの中で少し上から落ちて止まる
  useLayoutEffect(() => {
    const key = dropKey.current
    if (!key) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-key="${key}"]`)
    if (!el) return
    dropKey.current = null
    dropIn(el, 0)
  })

  const add = () => {
    const t = title.trim()
    if (!t || sending.current) return
    sending.current = true
    const now = new Date()
    const id = makeId(now)
    dropKey.current = id
    setTitle('')
    // 端末に書き終えたら次を足せる(送るのは待たない)
    addSubtask(engine, { id: parent.id, priority: form.priority, area: form.area, theme: form.theme }, t, now, id)
      .finally(() => {
        sending.current = false
      })
      .then(() => engine.push())
      .catch((e) => console.error(e))
  }

  return (
    <Line icon="corner-down-right" name="subtasks">
      {kids.length > 0 && (
        <div className="detail-kids" ref={listRef}>
          {kids.map((k) => (
            <KidRow key={k.id} kid={k} engine={engine} onGo={onGo} />
          ))}
        </div>
      )}
      <div className="detail-add-kid">
        <input
          className="detail-add-kid-input"
          placeholder="子タスクを追加"
          aria-label="new subtask"
          enterKeyHint="send"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (!isCommitEnter(e)) return
            e.preventDefault()
            add()
          }}
        />
        <button className="detail-add-kid-send" aria-label="add subtask" disabled={!title.trim()} onClick={add}>
          <span className="detail-add-kid-box">
            <Icon name="up" color={title.trim() ? 'onink' : 'faint'} />
          </span>
        </button>
      </div>
    </Line>
  )
}

/** 子の行。四角を押すとその場で完了・取り消し、名前を押すと子の詳細へ */
function KidRow({ kid, engine, onGo }: { kid: Task; engine: SyncEngine; onGo: (id: string) => void }) {
  const closed = kid.status !== 'todo'
  return (
    <div className={`detail-kid${closed ? ' closed' : ''}${kid.status === 'done' ? ' done' : ''}`} data-key={kid.id}>
      <button
        className="detail-kid-check"
        aria-pressed={kid.status === 'done'}
        aria-label={kid.title}
        onClick={() => {
          setTaskStatus(engine, kid.id, closed ? 'todo' : 'done')
            .then(() => engine.push())
            .catch((e) => console.error(e))
        }}
      >
        <Icon name="check" color="onink" className="mark" />
      </button>
      <button className="detail-kid-title press" onClick={() => onGo(kid.id)}>
        <span>{kid.title}</span>
      </button>
    </div>
  )
}
