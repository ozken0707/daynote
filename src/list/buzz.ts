// 震わせられる端末(Android)を短く震わせる。iPhone は何もしない
const BUZZ_MS = 10

export function buzz() {
  // 一度も画面に触れていないページでは Chrome が止めるので呼ばない
  if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(BUZZ_MS)
}
