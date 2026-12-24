// 画面をまたいで使う時間の決まり。変えるときはここだけ。

/** 「元に戻す」を出しておく時間。趣味の時間を足したときもふくめ、すべてこれ(仕様書「共通の決まり」) */
export const UNDO_MS = 5000

/** シートは下からすべって上がり(約0.32秒)、閉じるときは下へ下りる(約0.24秒) */
export const SHEET_OPEN_MS = 320
export const SHEET_CLOSE_MS = 240
export const SHEET_OPEN_EASE = 'cubic-bezier(.2,.8,.2,1)'
export const SHEET_CLOSE_EASE = 'cubic-bezier(.4,0,1,1)'

/** たたむ・開く(約0.24秒)。カレンダーもこれ */
export const FOLD_MS = 240

/** 追加したものが少し上から落ちてきて止まる */
export const DROP_MS = 440
export const DROP_PX = 16
export const DROP_EASE = 'cubic-bezier(.2,.8,.3,1)'

/** 消すとき(メモ・focus の行・テーマ・繰り返し): 0.2秒で薄くなる */
export const FADE_OUT_MS = 200

/** 行を左へスライドして離したとき、開いた形・元の形へ動く時間 */
export const SLIDE_MS = 260
/** 日を選ぶシートの do: 押した日の塗りが見えてから閉じるまで */
export const PICK_CLOSE_MS = 220
/** 日を決めて行の日付が変わってから、並び直すまで(仕様書「進める日」の約0.9秒) */
export const PICK_SETTLE_MS = 900

/** 趣味の時間を足したとき、一覧の行で数字が数え上がり棒が伸びる時間 */
export const COUNT_MS = 600
