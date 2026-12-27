// 詳細・編集シート(Figma「詳細・編集シート 決定版」)。1段目は task と subtask。
// save で保存して閉じる(題名が無ければ閉じずに題名の下に理由)。× は変更を捨てる(変更があれば聞く)。何も変えずに保存したら書かない。
// 下の done / dropped と子タスクの ↑ は、保存を待たず押した時点で効く。左端の delete は窓で確かめてから消す。
import { useLayoutEffect, useRef, useState } from 'react'
import { AreaThemeLine, DateLines, KindLine, MemoLine } from '../add/fields'
import { kindAllowed } from '../model/kind'
import { isCommitEnter, pickPriority, type TaskForm } from '../add/form'
import { Chip, Line } from '../add/parts'
import { makeId } from '../model/dates'
import type { DateStr, Status, Task } from '../model/types'
import { PRIORITIES } from '../model/types'
import type { SyncEngine } from '../sync/engine'
import { addSubtask, saveTask, setTaskStatus, taskOrderOf, tasksOf, type UndoSave } from '../sync/ops'
import { MovingItems, ReorderGrip } from '../list/Rows'
import { taskReorderOf, useReorder, type ReorderBind } from '../list/reorder'
import { ChipFace } from '../ui/ChipFace'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { showSaved, type Show } from '../ui/changed'
import { dropIn } from '../ui/motion'
import { applyForm, childrenOf, formFromTask, hasErrors, kidBase, sameForm, subtaskFields, taskErrors } from './form'
import { SubtaskSheet } from './SubtaskSheet'
import { SHEET_CLOSE_MS } from '../ui/durations'
import { useDiscardGuard } from '../ui/discardGuard'
import { taskDeleteText } from '../ui/deleteText'
import { DeleteConfirm, DiscardConfirm, FieldError, SheetFoot, SheetHead } from '../ui/SheetParts'
import '../add/add.css'
import './detail.css'

type Props = {
  /** 開いているタスク。null なら閉じている */
  taskId: string | null
  engine: SyncEngine
  today: DateStr
  onClose: () => void
  /**
   * done / dropped を押したとき。直した中身を一緒に残してから呼ぶ(題名が無ければ save と同じく題名の下に理由を出し、押した操作も効かせない)。
   * シートは閉じ、動きと書き込みは一覧の側でする
   */
  onStatus: (id: string, status: 'done' | 'dropped') => void
  /** delete を押して窓でも delete を選んだとき。シートは閉じ(子を消しても親へは戻らない)、直した中身は捨てる。動きと書き込みは一覧の側でする */
  onDelete: (id: string) => void
  /** save で中身が変わったときの帯(done・dropped と一緒に残したときは出さない) */
  show: Show
}

export function DetailSheet({ taskId, engine, today, onClose, onStatus, onDelete, show }: Props) {
  // 親・子へ移ったときは、シートを閉じずに中身だけ入れ替える
  const [shown, setShown] = useState(taskId)
  const [opened, setOpened] = useState(taskId)
  if (taskId !== opened) {
    setOpened(taskId)
    if (taskId) setShown(taskId)
  }
  const save = useRef<() => Promise<UndoSave | null>>(async () => null)
  // 変更を捨ててよいか確かめてから進む(中のシートが、変更があるかを知っている)
  const guard = useRef<(go: () => void) => void>((go) => go())

  // × ・Esc は変更を捨てて閉じる。親・子へ移るときも同じ(変更があれば聞く)
  const close = () => guard.current(onClose)
  const go = (id: string) => guard.current(() => setShown(id))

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
          guardRef={guard}
          onClose={close}
          onSaved={(saved) => {
            onClose()
            showSaved(engine, saved, show)
          }}
          onGo={go}
          onStatus={(s) => {
            const id = task.id
            onClose()
            save.current().then(() => onStatus(id, s))
          }}
          onDelete={() => {
            onClose()
            onDelete(task.id)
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
  saveRef: React.RefObject<() => Promise<UndoSave | null>>
  guardRef: React.RefObject<(go: () => void) => void>
  /** × を押したとき(変更があれば聞いてから閉じる) */
  onClose: () => void
  /** 保存して閉じる */
  onSaved: (saved: Promise<UndoSave | null>) => void
  onGo: (id: string) => void
  onStatus: (s: 'done' | 'dropped') => void
  onDelete: () => void
}

function TaskDetail({ task, engine, today, saveRef, guardRef, onClose, onSaved, onGo, onStatus, onDelete }: DetailProps) {
  const [initial] = useState<TaskForm>(() => formFromTask(task, today))
  const [form, setForm] = useState<TaskForm>(initial)
  // save を押して足りない欄があったら、その欄の下に理由を出す(直すと消える)
  const [tried, setTried] = useState(false)
  const errors = taskErrors(form)
  const dirty = !sameForm(form, initial)
  const discard = useDiscardGuard(dirty)
  const [deleting, setDeleting] = useState(false)
  const isSub = !!task.parent
  const all = tasksOf(engine)
  const parent = isSub ? all.find((t) => t.id === task.parent) : undefined
  const kids = isSub ? [] : childrenOf(all, task.id, taskOrderOf(engine))
  // kind の行はエリアが university・study のときだけ(子は親のエリアで決める)
  const kindArea = isSub ? (parent?.area ?? task.area) : form.area
  // 前からのファイルでエリアに合わない kind が書いてあれば、何も直さずに save しても消す
  const strayKind = !!task.kind && !kindAllowed(kindArea)

  // 今の中身を残す(題名が無い・変えていないときは書かない)。save と、done / dropped を押したときに使う
  useLayoutEffect(() => {
    saveRef.current = () =>
      hasErrors(errors) || !(dirty || strayKind)
        ? Promise.resolve(null)
        : saveTask(engine, applyForm(task, form)).then(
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
  // done / dropped も、必須の欄が欠けていたら save と同じく理由を出して効かせない(直した中身を黙って捨てない)
  const onState = (s: 'done' | 'dropped') => {
    if (hasErrors(errors)) return setTried(true)
    onStatus(s)
  }

  return (
    <div className="add detail">
      <SheetHead kicker={isSub ? 'subtask' : 'task'} onClose={onClose} />
      <DiscardConfirm open={discard.asking} onCancel={discard.cancel} onDiscard={discard.discard} />
      <DeleteConfirm
        open={deleting}
        text={taskDeleteText(task, kids)}
        onCancel={() => setDeleting(false)}
        onOk={() => {
          setDeleting(false)
          onDelete()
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
            // Enter では閉じない(名前を打ち終えるだけ)
            if (isCommitEnter(e)) e.currentTarget.blur()
          }}
        />
      </div>
      <FieldError text={tried ? errors.title : undefined} />

      <div className="add-rows">
        {isSub && parent && (
          <Line icon="corner-down-right" name="parent">
            <button className="detail-parent press" onClick={() => onGo(parent.id)}>
              <span className="detail-parent-title">{parent.title}</span>
              <Icon name="chevron-right-small" color="sub" />
            </button>
          </Line>
        )}

        <DateLines form={form} setForm={setForm} today={today} progressed={task.progressed} />

        {!isSub && (
          <Line icon="layers" name="priority">
            <div className="add-chips">
              {PRIORITIES.map((p) => (
                <Chip key={p} on={form.priority === p} onClick={() => setForm((f) => pickPriority(f, p))} label={p} />
              ))}
            </div>
          </Line>
        )}

        {/* 子のエリア・テーマは親と同じ(親を変えると子も変わる)ので、種類だけ */}
        {isSub ? kindAllowed(kindArea) && <KindLine form={form} setForm={setForm} /> : <AreaThemeLine form={form} setForm={setForm} engine={engine} withKind />}
        <MemoLine form={form} setForm={setForm} />

        {!isSub && <Subtasks engine={engine} today={today} kids={kids} parent={task} onGo={onGo} />}
      </div>

      <SheetFoot onSave={onSave} onDelete={() => setDeleting(true)}>
        <StatusButton status="done" current={task.status} onClick={() => onState('done')} />
        <StatusButton status="dropped" current={task.status} onClick={() => onState('dropped')} />
      </SheetFoot>
    </div>
  )
}

function StatusButton({ status, current, onClick }: { status: 'done' | 'dropped'; current: Status; onClick: () => void }) {
  const on = current === status
  return (
    <button className={`detail-state${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
      <ChipFace
        face={(onFill) => (
          <>
            <Icon name={status === 'done' ? 'square' : 'ban'} color={onFill ? 'onink' : 'sub'} />
            <span>{status}</span>
          </>
        )}
      />
    </button>
  )
}

type SubtasksProps = {
  engine: SyncEngine
  today: DateStr
  kids: Task[]
  parent: Task
  onGo: (id: string) => void
}

function Subtasks({ engine, today, kids, parent, onGo }: SubtasksProps) {
  const [title, setTitle] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  /** 足した子の id と、落ちてくるまでの待ち */
  const dropKey = useRef<{ id: string; delay: number } | null>(null)
  const sending = useRef(false)
  // 子どうしは締切に関係なく長押しで並べ替えられる(全部の画面に効く)。閉じた子は動かさないが、ほかの子はその上下へ動かせる
  const reorder = useReorder()
  const taskReorder = taskReorderOf(engine, reorder)
  const movable = kids.length > 1 && kids.some((k) => k.status === 'todo')

  // 足した子は、シートの中で少し上から落ちて止まる
  useLayoutEffect(() => {
    const drop = dropKey.current
    if (!drop) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-key="task:${drop.id}"]`)
    if (!el) return
    dropKey.current = null
    dropIn(el, drop.delay)
  })

  // details で開く、やる日・締切・時刻・種類も決めて作るシート
  const [detailOpen, setDetailOpen] = useState(false)

  /** 子を作る。シートから作ったときは、シートが下りきってから落ちてくる */
  const add = (t = title.trim(), fields: Parameters<typeof addSubtask>[5] = {}, delay = 0) => {
    if (!t || sending.current) return
    sending.current = true
    const now = new Date()
    const id = makeId(now)
    dropKey.current = { id, delay }
    setTitle('')
    // 端末に書き終えたら次を足せる(送るのは待たない)
    addSubtask(engine, kidBase(parent), t, now, id, fields)
      .finally(() => {
        sending.current = false
      })
      .then(() => engine.push())
      .catch((e) => console.error(e))
  }

  return (
    <Line icon="corner-down-right" name="subtasks">
      {kids.length > 0 && (
        <div ref={listRef}>
          <MovingItems className="detail-kids">
            {kids.map((k) => (
              <KidRow
                key={k.id}
                kid={k}
                engine={engine}
                onGo={onGo}
                reorder={movable ? taskReorder(`kids:${parent.id}`, `task:${k.id}`, { fixed: k.status !== 'todo' }) : undefined}
              />
            ))}
          </MovingItems>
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
        <button className="detail-add-kid-details" aria-label="details" title="details" onClick={() => setDetailOpen(true)}>
          <Icon name="sliders-horizontal" color="sub" />
        </button>
        <button className="detail-add-kid-send" aria-label="add subtask" disabled={!title.trim()} onClick={() => add()}>
          <span className="detail-add-kid-box">
            <Icon name="up" color={title.trim() ? 'onink' : 'faint'} />
          </span>
        </button>
      </div>
      <SubtaskSheet
        open={detailOpen}
        title={title}
        parentTitle={parent.title}
        parentArea={parent.area}
        today={today}
        onCancel={(t) => {
          setTitle(t)
          setDetailOpen(false)
        }}
        onSave={(f) => {
          setDetailOpen(false)
          add(f.title.trim(), subtaskFields(f, parent.area), SHEET_CLOSE_MS)
        }}
      />
    </Line>
  )
}

/** 子の行。四角を押すとその場で完了・取り消し、名前を押すと子の詳細へ */
function KidRow({ kid, engine, onGo, reorder }: { kid: Task; engine: SyncEngine; onGo: (id: string) => void; reorder?: ReorderBind }) {
  const closed = kid.status !== 'todo'
  return (
    <div
      className={`detail-kid${closed ? ' closed' : ''}${kid.status === 'done' ? ' done' : ''}${reorder?.grip ? ' reorderable' : ''}`}
      data-key={`task:${kid.id}`}
      {...reorder?.row}
    >
      {reorder?.grip && <ReorderGrip {...reorder.grip} />}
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
