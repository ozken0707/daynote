// 詳細・編集シートの決まり(仕様書「詳細・編集シート」「タスクの項目」)。画面から切り離して試せるようにする。
import { canSubmit, emptyForm, targetMinutes, toNewRepeat, type TaskForm } from '../add/form'
import type { Repeat, Task } from '../model/types'

/** 開いたときの中身。追加シートと同じ形を使い、同じ部品で直す */
export function formFromTask(t: Task): TaskForm {
  return {
    ...emptyForm(t.do),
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

/** 直した項目だけを入れたタスク。名前が空なら前の名前に戻す。日時(updated)はここでは変えない */
export function applyForm(t: Task, f: TaskForm): Task {
  const next: Task = {
    ...t,
    title: f.title.trim() || t.title,
    priority: f.priority,
    do: f.do,
    due: f.due,
    due_time: f.due ? f.due_time || undefined : undefined,
    area: f.area,
    theme: f.theme || undefined,
    kind: f.kind,
    // 空白だけのメモは空にする。そうでなければ打ったまま
    body: f.body.trim() ? f.body : '',
  }
  for (const k of Object.keys(next) as (keyof Task)[]) if (next[k] === undefined) delete next[k]
  return next
}

/**
 * 親の詳細に出す子。作った順(created、同じ秒なら id)。閉じた子もその場所に線を引いて出す。
 * id は分までと乱数なので、id だけでは同じ分に作った子の順がわからない
 */
export function childrenOf(tasks: Task[], parentId: string): Task[] {
  return tasks
    .filter((t) => t.parent === parentId)
    .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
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
  }
}

/**
 * 決まりを満たさずに閉じて、見出しまわりを前のままにするときの理由(帯に5秒出す)。前のままにしないなら null
 */
export function repeatRevertReason(f: TaskForm): string | null {
  if (canSubmit({ ...f, mode: 'repeat', title: 'x' })) return null
  if (f.section === 'weekly') return '曜日がないので、見出しは前のままにしました'
  if (f.section === 'hobbies') return '目標時間がないので、見出しは前のままにしました'
  return null
}

/**
 * 直した項目だけを入れた繰り返し。名前が空なら前の名前に戻す。
 * 見出しの決まりを満たさないとき(weekly で曜日なし・hobbies で目標なし)は、
 * 見出し・曜日・target・goal・tier は前のまま残す。見出しに合わない項目は書かない。
 * 休止(paused)は hobbies のときだけ残す
 */
export function applyRepeatForm(r: Repeat, f: TaskForm): Repeat {
  const next: Repeat = {
    ...r,
    title: f.title.trim() || r.title,
    area: f.area,
    theme: f.theme || undefined,
    body: f.body.trim() ? f.body : '',
  }
  if (canSubmit({ ...f, mode: 'repeat', title: 'x' })) {
    const n = toNewRepeat({ ...f, title: 'x' })
    const hobbies = n.section === 'hobbies'
    next.section = n.section
    next.days = n.section === 'weekly' ? n.days : undefined
    next.target_min = hobbies ? (targetMinutes(f.targetHours) ?? undefined) : undefined
    next.goal = hobbies ? n.goal?.trim() || undefined : undefined
    next.tier = hobbies ? n.tier : undefined
    next.paused = hobbies ? r.paused : undefined
  }
  for (const k of Object.keys(next) as (keyof Repeat)[]) if (next[k] === undefined) delete next[k]
  return next
}
