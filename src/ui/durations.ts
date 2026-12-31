// 画面をまたいで使う時間の決まり。変えるときはここだけ。

/** 「元に戻す」を出しておく時間。趣味の時間を足したときもふくめ、すべてこれ(仕様書「共通の決まり」) */
export const UNDO_MS = 5000

/** シートは下からすべって上がり(約0.32秒)、閉じるときは下へ下りる(約0.24秒) */
export const SHEET_OPEN_MS = 320
export const SHEET_CLOSE_MS = 240
export const SHEET_OPEN_EASE = 'cubic-bezier(.2,.8,.2,1)'
export const SHEET_CLOSE_EASE = 'cubic-bezier(.4,0,1,1)'

/** 今日画面の予定の開閉: 下にあるものがどいて、行が見えてくる */
export const PLANS_OPEN_MS = 240
export const PLANS_CLOSE_MS = 200

/**
 * たたむ・開く: 動く長さで時間を変える。FOLD_SHORT_PX までは FOLD_SHORT_MS、FOLD_LONG_PX からは FOLD_LONG_MS、間はまっすぐ増える(ui/seen.ts の foldMs)。
 * 速さを変えるときは、この4つの数字だけを直す
 */
export const FOLD_SHORT_MS = 240
export const FOLD_LONG_MS = 500
export const FOLD_SHORT_PX = 120
export const FOLD_LONG_PX = 720
/** 閉じる終わりに、前の中身をたたんだ1行に入れ替える時間(FOLD_SHORT_MS の半分より短くする) */
export const FOLD_SWAP_MS = 100

/** カレンダーの月を替える・week の時間割の日付へ送る(約0.24秒。長さでは変えない) */
export const GLIDE_MS = 240

/** week の時間割の札: 面の側へずれた所から浮き上がり、閉じるときは逆 */
export const CARD_OPEN_MS = 160
export const CARD_CLOSE_MS = 120
export const CARD_RISE_PX = 6

/** 追加したものが少し上から落ちてきて止まる */
export const DROP_MS = 440
export const DROP_PX = 16
export const DROP_EASE = 'cubic-bezier(.2,.8,.3,1)'

/** まとめて選ぶときの下の段: 下から上がり、下へ下がる。+ が薄くなる・戻る時間は閉じるほうと同じで、select.css に書く */
export const SELECT_OPEN_MS = 200
export const SELECT_CLOSE_MS = 140

/** 消すとき(メモ・focus の行・テーマ・繰り返し): 0.2秒で薄くなる */
export const FADE_OUT_MS = 200

/** 追加シートの task と repeat: 残る欄がすべる・消える項目・新しい項目(少し待ってから) */
export const SWAP_MOVE_MS = 240
export const SWAP_OUT_MS = 100
export const SWAP_IN_DELAY_MS = 60
export const SWAP_IN_MS = 140

/** 日を決めて行の日付が変わってから、並び直すまで(仕様書「進める日」の約0.9秒) */
export const PICK_SETTLE_MS = 900

/** メモのチェックの四角: 押してから字の色が変わり終わるまで(0.46秒待って0.3秒)。それぞれの時間は memo.css に書く */
export const MEMO_CHECK_MS = 760

/** 趣味の時間を足したとき、一覧の行で数字が数え上がり棒が伸びる時間 */
export const COUNT_MS = 600
