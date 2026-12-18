// 画面をまたいで下の帯に出す知らせ(同期で置き換わったときなど)。出すのは今開いている画面の帯。
type Fn = (text: string) => void
const sinks = new Set<Fn>()

export function showNotice(text: string) {
  for (const fn of sinks) fn(text)
}

export function onNotice(fn: Fn) {
  sinks.add(fn)
  return () => {
    sinks.delete(fn)
  }
}
