// 画面の中の行の名前(data-key)。タスクは task:<id>。今日画面で同じタスクを2か所に出すとき(essential でやる日が今日のものを
// do today にも出す)は、写しの行の名前に ~copy を付けて分ける(並べ替え・動き・行の特定がぶつからないように)
export const COPY_SUFFIX = '~copy'

export const copyKey = (key: string) => `${key}${COPY_SUFFIX}`

/** week 画面の行の名前。同じタスクが何回も出るので、出る所(日付か no day)を @ のあとに付けて分ける */
export const placeKey = (id: string, place: string) => `task:${id}@${place}`

/** week 画面の行の名前から @ のあとを外したもの(task:<id>)。ほかの画面の名前はそのまま */
export const baseKey = (key: string) => key.split('@')[0]

/** 行の名前から、タスクの id(写しの印・出る所は外す) */
export function taskIdOfKey(key: string): string {
  const id = baseKey(key).slice('task:'.length)
  return id.endsWith(COPY_SUFFIX) ? id.slice(0, -COPY_SUFFIX.length) : id
}
