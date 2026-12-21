// 戻ってきたときの同期を、続けて来ても1回にする(仕様書「形と同期」)。
// 前の同期(起動・戻ってきた・つながった・ログイン)から RETURN_GAP_MS たっていなければ、戻ってきたの同期は飛ばす。
// パソコンでは見えたまま別のウィンドウへ行き来するので、visibilitychange に加えて window の focus でも呼ぶ。
// visibilitychange と focus が続けて来たり、取り直しの窓が閉じて focus が戻ったりしても、ここで1回にまとまる。

export const RETURN_GAP_MS = 60_000

export type ReturnGate = {
  /** 起動・つながった・ログインで同期を始めた(いつでも行う。時刻だけ覚える) */
  mark: (now: number) => void
  /** 戻ってきた: 同期してよければ true を返し、時刻を覚える */
  allow: (now: number) => boolean
}

export function makeReturnGate(gap = RETURN_GAP_MS): ReturnGate {
  let last = -Infinity
  return {
    mark: (now) => {
      last = now
    },
    allow: (now) => {
      if (now - last < gap) return false
      last = now
      return true
    },
  }
}
