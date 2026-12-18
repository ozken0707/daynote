// 画面をまたいで下の帯に出す知らせ(同期で置き換わったとき・設定の中で消したときなど)。出すのは今開いている画面の帯。
type Fn = (text: string, undo?: () => void) => void
const sinks = new Set<Fn>()

export function showNotice(text: string, undo?: () => void) {
  for (const fn of sinks) fn(text, undo)
}

export function onNotice(fn: Fn) {
  sinks.add(fn)
  return () => {
    sinks.delete(fn)
  }
}
