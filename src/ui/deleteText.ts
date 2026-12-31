// 消すときの窓と帯の文(仕様書「消す(delete)」)。数え方もここで決める。
import type { DateStr, RepeatDone, Task } from '../model/types'

export type DeleteText = { title: string; note?: string }

/** タスク・子タスク。kids はいっしょに消える子(終わった子も)。進めた日は親と子を合わせ、同じ日は1日と数える */
export function taskDeleteText(task: Pick<Task, 'progressed'>, kids: Pick<Task, 'progressed'>[]): DeleteText {
  const days = new Set<DateStr>([task, ...kids].flatMap((t) => t.progressed ?? [])).size
  return {
    title: kids.length ? `このタスクと、子タスク${kids.length}件を消しますか` : 'このタスクを消しますか',
    note: days ? `進めた日の記録(${days}日)も消えます。` : '記録には残りません。',
  }
}

export const taskDeletedText = (kids: number) => (kids ? `タスクと子${kids}件を消しました` : 'タスクを消しました')

/** 繰り返し。やった日は手元で読めている分だけ数える */
export function repeatDeleteText(id: string, dones: Pick<RepeatDone, 'repeat' | 'date'>[]): DeleteText {
  const days = new Set(dones.filter((d) => d.repeat === id).map((d) => d.date)).size
  return { title: 'この繰り返しを消しますか', note: days ? `やった日の記録(${days}日)は見られなくなります。` : undefined }
}

export const MEMO_DELETE: DeleteText = { title: 'このメモを消しますか' }

/** focus の題名。中身があれば、一緒に消えることを出す */
export const focusDeleteText = (hasBody: boolean): DeleteText => ({ title: 'この題名を消しますか', note: hasBody ? '中身も消えます。' : undefined })

export const themeDeleteText = (name: string): DeleteText => ({ title: `テーマ「${name}」を消しますか` })
