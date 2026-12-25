// シートが重なっているとき、Esc と ⌘(Ctrl)+Enter をどのシートが受けるか。

/** 開いているシート(全画面と半分)。閉じる動きの途中のものは数えない */
const OPEN_SHEETS = '.sheet:not([data-closing]), .half-root:not([data-closing])'

/**
 * 1回のキーにつき、一番上(一番後ろに並んでいるもの)を1度だけ決める関数を作る。
 * キーはシートごとに順に届き、先に受けたシートが閉じると、その間に画面が描き直されることがある。
 * そのつど数えると、1回の Esc で下のシートまで一番上になって閉じてしまうため、最初に決めたものを使い続ける
 */
export function makeTopSheet<T>(openSheets: () => ArrayLike<T>) {
  const tops = new WeakMap<object, { sheet: T | undefined }>()
  return (event: object): T | undefined => {
    let top = tops.get(event)
    if (!top) {
      const list = openSheets()
      top = { sheet: list[list.length - 1] }
      tops.set(event, top)
    }
    return top.sheet
  }
}

export const topSheet = makeTopSheet<Element>(() => document.querySelectorAll(OPEN_SHEETS))
