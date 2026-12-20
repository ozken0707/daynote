// 画面の中の行の名前(data-key)。タスクは task:<id>。今日画面で同じタスクを2か所に出すとき(essential でやる日が今日のものを
// do today にも出す)は、写しの行の名前に ~copy を付けて分ける(並べ替え・動き・行の特定がぶつからないように)
export const COPY_SUFFIX = '~copy'

export const copyKey = (key: string) => `${key}${COPY_SUFFIX}`

/** 行の名前から、タスクの id(写しの印は外す) */
export function taskIdOfKey(key: string): string {
  const id = key.slice('task:'.length)
  return id.endsWith(COPY_SUFFIX) ? id.slice(0, -COPY_SUFFIX.length) : id
}
