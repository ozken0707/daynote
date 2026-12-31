// 詳細・編集シートの決まり(仕様書「詳細・編集シート」「タスクの項目」)。画面から切り離して試せるようにする。
import { taskRank, type TaskOrder } from '../model/taskOrder'
import { canSubmit, emptyForm, targetMinutes, toNewRepeat, type TaskForm } from '../add/form'
import { logicalDate } from '../model/dates'
import { openProgress } from '../model/progress'
import type { Area, Kid, Repeat, Task } from '../model/types'
import { newKidId } from '../sync/ops'
import { kindAllowed } from '../model/kind'

/** 開いたときの中身。追加シートと同じ形を使い、同じ部品で直す。過ぎた進める日は出さない */
export function formFromTask(t: Task, today = logicalDate(new Date())): TaskForm {
  return {
    ...emptyForm(t.do),
    progress: openProgress(t, today),
    title: t.title,
    due: t.due,
    due_time: t.due ? t.due_time : undefined,
    priority: t.priority,
    area: t.area,
    theme: t.theme,
    kind: t.kind,
    body: t.body,
  }
}

/** 直した項目だけを入れたタスク。保存は題名があるときだけ(taskErrors)。日時(updated)はここでは変えない */
export function applyForm(t: Task, f: TaskForm): Task {
  const next: Task = {
    ...t,
    title: f.title.trim() || t.title,
    priority: f.priority,
    do: f.do,
    progress: f.progress.length ? f.progress : undefined,
    due: f.due,
    due_time: f.due ? f.due_time || undefined : undefined,
    area: f.area,
    theme: f.theme || undefined,
    kind: kindAllowed(f.area) ? f.kind : undefined,
    // 空白だけのメモは空にする。そうでなければ打ったまま
    body: f.body.trim() ? f.body : '',
  }
  for (const k of Object.keys(next) as (keyof Task)[]) if (next[k] === undefined) delete next[k]
  return next
}

/**
 * 親の詳細に出す子。締切に関係なく task-order.yaml の順で、並びに無い子は後ろに作った順(created、同じ秒なら id)。
 * 閉じた子もその場所に線を引いて出す。id は分までと乱数なので、id だけでは同じ分に作った子の順がわからない
 */
export function childrenOf(tasks: Task[], parentId: string, order?: TaskOrder): Task[] {
  const rank = taskRank(order)
  return tasks.filter((t) => t.parent === parentId).sort((a, b) => rank(a).localeCompare(rank(b)))
}

// ---- 繰り返し ----

/** 分を「時間」の欄の文字にする(180 → "3"、90 → "1.5") */
export function hoursText(min: number | undefined): string {
  if (!min) return ''
  return String(Math.round((min / 60) * 100) / 100)
}

/** 繰り返しの詳細を開いたときの中身。追加シートの repeat と同じ形 */
export function formFromRepeat(r: Repeat): TaskForm {
  return {
    ...emptyForm(),
    mode: 'repeat',
    title: r.title,
    section: r.section,
    days: r.days ?? [],
    targetHours: hoursText(r.target_min),
    goal: r.goal ?? '',
    tier: r.tier ?? 'main',
    area: r.area,
    theme: r.theme,
    body: r.body,
    kids: r.kids ?? [],
    kidText: '',
  }
}

/** 「子タスクを追加」に打った字を子にして、欄を空にする。空白だけなら変えない */
export function addKid(f: TaskForm, id = newKidId(f.kids ?? [])): TaskForm {
  const title = f.kidText?.trim()
  return title ? { ...f, kids: [...(f.kids ?? []), { id, title }], kidText: '' } : f
}

/** 残す子。名前を空にした子は外し、打ちかけの字も一緒に足す(hobbies では段が無いので足さない) */
function kidsOf(f: TaskForm): Kid[] | undefined {
  const kids = (f.section === 'hobbies' ? f : addKid(f)).kids?.flatMap((k) => (k.title.trim() ? [{ ...k, title: k.title.trim() }] : []))
  return kids?.length ? kids : undefined
}

/**
 * 直した項目だけを入れた繰り返し。保存は必須の欄がそろっているときだけ(repeatErrors)。
 * 念のため、名前が空・見出しの決まりを満たさないときは、その所を前のまま残す(保存では起きない)。
 * 見出しに合わない項目は書かない。休止(pauses)と子(kids)は見出しを変えても残す
 */
export function applyRepeatForm(r: Repeat, f: TaskForm): Repeat {
  const next: Repeat = {
    ...r,
    title: f.title.trim() || r.title,
    area: f.area,
    theme: f.theme || undefined,
    body: f.body.trim() ? f.body : '',
    kids: f.kids ? kidsOf(f) : r.kids,
  }
  if (canSubmit({ ...f, mode: 'repeat', title: 'x' })) {
    const n = toNewRepeat({ ...f, title: 'x' })
    const hobbies = n.section === 'hobbies'
    next.section = n.section
    next.days = n.section === 'weekly' ? n.days : undefined
    next.target_min = hobbies ? (targetMinutes(f.targetHours) ?? undefined) : undefined
    next.goal = hobbies ? n.goal?.trim() || undefined : undefined
    next.tier = hobbies ? n.tier : undefined
  }
  for (const k of Object.keys(next) as (keyof Repeat)[]) if (next[k] === undefined) delete next[k]
  return next
}

// ---- 保存するときの必須の欄(足りなければ保存せず、欄のすぐ下に赤い字で出す) ----

export type FormErrors = { title?: string; days?: string; target?: string }

export const ERROR_TEXT = {
  title: '題名を入れてください',
  days: '曜日を1つ以上選んでください',
  target: '週の目標時間を入れてください',
  memo: '題名か本文を入れてください',
} as const

/** task・subtask: 題名 */
export function taskErrors(f: TaskForm): FormErrors {
  return f.title.trim() ? {} : { title: ERROR_TEXT.title }
}

/** repeat: 題名と、繰り返しの決まり(weekly は曜日1つ以上、hobbies は週の目標時間) */
export function repeatErrors(f: TaskForm): FormErrors {
  const e: FormErrors = {}
  if (!f.title.trim()) e.title = ERROR_TEXT.title
  if (f.section === 'weekly' && f.days.length === 0) e.days = ERROR_TEXT.days
  if (f.section === 'hobbies' && targetMinutes(f.targetHours) === null) e.target = ERROR_TEXT.target
  return e
}

export const hasErrors = (e: FormErrors) => Object.keys(e).length > 0

/** 開いたときから変えたか(変えていれば、× で閉じるときに捨ててよいか聞く) */
/** 子タスクのシートの中身から、子に書くもの(やる日・進める日・締切・時刻・種類)。kind は親のエリアが university・study のときだけ */
export function subtaskFields(f: TaskForm, parentArea: Area | undefined): Pick<Task, 'do' | 'progress' | 'due' | 'due_time' | 'kind'> {
  return { do: f.do, progress: f.progress.length ? f.progress : undefined, due: f.due, due_time: f.due ? f.due_time : undefined, kind: kindAllowed(parentArea) ? f.kind : undefined }
}

/**
 * 子に引き継ぐもの(エリア・テーマ・priority)。親の保存済みの値で決める(詳細シートで save していない変更は使わない。
 * 親を × で捨てても子と親がずれないように)。kind の行を出すかどうかも、この area で決める
 */
export function kidBase(parent: Task): Pick<Task, 'id' | 'priority' | 'area' | 'theme'> {
  return { id: parent.id, priority: parent.priority, area: parent.area, theme: parent.theme }
}

/** 子タスクのシートの最初の中身。全部空(do も今日を入れない)で、題名は子タスクの欄に打っていた文字 */
export function subtaskForm(title: string): TaskForm {
  return { ...emptyForm(undefined), title }
}

export function sameForm(a: TaskForm, b: TaskForm) {
  return JSON.stringify(a) === JSON.stringify(b)
}
