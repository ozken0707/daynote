// カレンダーの中の動き(四角・表)は、1度に1つだけ。次を始める前に前の動きを終わらせ、写しを片付ける。
let running: { anims: Animation[]; clean: () => void } | null = null

/** 前の動きをすぐ終わらせる(形は動き終わったあとのもの) */
export function finishCalendarMotion() {
  const r = running
  running = null
  r?.anims.forEach((a) => a.cancel())
  r?.clean()
}

/** clean は、終わったとき・途中で終わらせたときに1回だけ呼ぶ */
export function runCalendarMotion(anims: Animation[], clean: () => void) {
  finishCalendarMotion()
  const mine = { anims, clean }
  running = mine
  Promise.allSettled(anims.map((a) => a.finished)).then(() => {
    if (running === mine) finishCalendarMotion()
  })
}
