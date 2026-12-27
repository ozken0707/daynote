// 今の画面が、まとめて日を変えるためにタスクを選んでいる間か。外枠(App)が、タブ・設定・キーのときに聞いて終わらせる。
let ender: (() => void) | null = null

/** 選び始めた画面が、終わらせ方を置く。返した関数で外す */
export function holdSelecting(end: () => void) {
  ender = end
  return () => {
    if (ender === end) ender = null
  }
}

export const isSelecting = () => ender !== null

/** 選んでいれば終える(日は変わらない) */
export const endSelecting = () => ender?.()
