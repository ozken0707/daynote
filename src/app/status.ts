// 状態表示(仕様書「状態表示」、Figma「状態表示 決定版」)で、何を出すかを決める。描くのは src/app/StatusBand.tsx・Loading.tsx。
import type { SyncFailure } from '../sync/engine'

/** ドライブが混んでいるなど、待てば直りそうな失敗は、続けてこの回数うまくいかなかったら帯を出す(それまでは黙ってやり直す) */
export const DRIVE_RETRIES = 3
/** 黙ってやり直すまでの待ち時間(1回目・2回目・3回目) */
export const RETRY_DELAYS_MS = [5_000, 15_000, 45_000]

/**
 * 同期を1回終えたあとの、待てば直りそうなドライブの失敗の数え方。delay があれば、その時間だけ待って黙ってやり直す。
 * 続けて DRIVE_RETRIES 回だめなら(retry を押して直らなかったときも)黙ってやり直すのは止め、帯を出したままにする。
 * そのあとも、アプリに戻ってきたとき・電波が戻ったときの同期で1回ずつやり直し、うまくいけば 0 に戻って帯が消える
 */
export function nextDriveFails(fails: number, failure: SyncFailure | undefined): { fails: number; delay?: number } {
  if (failure?.kind === 'drive' && failure.transient) {
    const n = fails + 1
    return n < DRIVE_RETRIES ? { fails: n, delay: RETRY_DELAYS_MS[n - 1] } : { fails: n }
  }
  // 待っても直らない失敗は数を変えない(帯は失敗そのもので出る)。電波・ログインの失敗も、うまくいったときも 0 に戻す
  return { fails: failure?.kind === 'drive' ? fails : 0 }
}

export type StatusInput = {
  /** 端末が電波ありと言っているか(navigator.onLine) */
  online: boolean
  /** 電波が戻ったあと、まだ送り終えていない(送っていない変更があるときだけ、送り終わるまで電波なしの帯を残す) */
  reconnecting: boolean
  /** つなぎ直している最中(トークンの取り直しから同期が終わるまで) */
  connecting: boolean
  /** 開いたとき3秒待ってもつながらず前の分を出し、まだ合わせ終えていない */
  slowConnect: boolean
  /** つなぎ直し始めて ANSWER_WAIT_MS たっても、ドライブから返事が無い */
  noAnswer: boolean
  /** 最後につなぎに行ったとき、電波の理由で失敗した(トークンの取り直しも同期も) */
  unreachable: boolean
  /** ログインしたことがある(この端末にアカウントを覚えている) */
  loggedIn: boolean
  /** 起動・戻ってきたときにトークンを取り直せなかった */
  needLogin: boolean
  pending: number
  failure?: SyncFailure
  /** 待てば直りそうな失敗が続いた回数 */
  driveFails: number
}

export type Band =
  | { kind: 'offline'; pending: number }
  | { kind: 'auth'; pending: number }
  | { kind: 'drive'; pending: number; reason: 'quota' | 'folder' | 'other' }

/** 出す帯。2本になるときは保存できないほうだけ */
export function bandOf(s: StatusInput): Band | null {
  const f = s.failure
  // ログインが切れていても、送っていない変更がなければ失うものはないので出さない(次に戻ってきたときに取り直す)
  if (s.loggedIn && s.pending > 0 && (f?.kind === 'auth' || s.needLogin)) return { kind: 'auth', pending: s.pending }
  if (f?.kind === 'drive' && (!f.transient || s.driveFails >= DRIVE_RETRIES)) return { kind: 'drive', pending: s.pending, reason: f.reason }
  return looksCut(s) ? { kind: 'offline', pending: s.pending } : null
}

/**
 * 電波なしの帯を出すか。端末に電波があり、送っていない変更が無ければ、つなぎ直している間は出さない(前の失敗も見ない)。
 * 端末に電波が無いとき・返事が無いまま10秒たったときは、いつでも出す
 */
function looksCut(s: StatusInput) {
  if (!s.online || s.noAnswer) return true
  if (s.pending > 0) return s.reconnecting || s.slowConnect || s.unreachable
  return s.unreachable && !s.connecting
}

/** 電波なしの帯の字(Figma: offline · 3 changes waiting) */
export function offlineText(pending: number) {
  if (!pending) return 'offline'
  return `offline · ${pending} ${pending === 1 ? 'change' : 'changes'} waiting`
}

const DRIVE_REASON = {
  quota: 'ドライブの容量がいっぱいで、保存できていません',
  folder: 'daynote フォルダが2つあり、保存できていません。ドライブで片方を消してから retry を押してください',
  other: 'ドライブに保存できていません',
} as const

/** 保存できない帯の字。パソコンは送っていない変更の数を足す(Figma のパソコン) */
export function failText(band: Exclude<Band, { kind: 'offline' }>, pc: boolean) {
  const head = band.kind === 'auth' ? 'ログインが切れて、保存できていません' : DRIVE_REASON[band.reason]
  // フォルダが2つのときは、すでに何をすればよいかまで書いているので足さない
  if (!pc || !band.pending || (band.kind === 'drive' && band.reason === 'folder')) return head
  return `${head}。変更 ${band.pending} 件はこの端末に残っています。`
}

/** 直すボタンの語 */
export function fixLabel(band: Exclude<Band, { kind: 'offline' }>) {
  return band.kind === 'auth' ? 'log in' : 'retry'
}

/** 直すボタンを押しても直らなかったとき(下の帯に5秒) */
export const FIX_FAILED = { auth: 'ログインできませんでした。もう一度押してください', drive: 'まだ保存できません。少し待ってからもう一度押してください' } as const

/**
 * 読み込み中の画面を出すか。開いたとき(開き直したときも)は、ドライブと合わせ終わるまで出す。
 * 終わったか(loadingDone)は loadingEndsAfterSync / offline のときに決める
 */
export function showLoading(s: { initDone: boolean; loggedIn: boolean; needLogin: boolean; loadingDone: boolean }) {
  return s.initDone && s.loggedIn && !s.needLogin && !s.loadingDone
}

/**
 * 開いたときの同期を1回終えたら、読み込み中の画面をやめるか。
 * つながらなかったとき(電波なし)は、写しがあればやめて前の分を出す(帯は bandOf が決める)。写しが1つもなければ、つながるまで出したまま
 */
export function loadingEndsAfterSync(s: { failure?: SyncFailure; hasCopy: boolean }) {
  return s.failure?.kind !== 'network' || s.hasCopy
}

/** 開いたとき、これだけ待ってもドライブとつながらなければ、読み込み中の画面をやめて前の分を出す */
export const CONNECT_WAIT_MS = 3000

/** つなぎ直し始めて、これだけ待ってもドライブから返事が無ければ、電波なしの帯を出す */
export const ANSWER_WAIT_MS = 10_000

/** 3秒待ったときに読み込み中の画面をやめるか。つながっていなくて、写しがあるときだけ(写しが無ければ出すものがないので待つ) */
export function giveUpLoading(s: { connected: boolean; hasCopy: boolean }) {
  return !s.connected && s.hasCopy
}

/** 右上のくるくる: 裏で合わせている・書き込んでいるのが、これより長く続いたときだけ出す */
export const BUSY_AFTER_MS = 1000

/** くるくるを出してよいか。トークンの取り直し中も入れる(読み込み中の画面のときは出さない) */
export function busyNow(s: { syncing: boolean; connecting: boolean; loading: boolean }) {
  return (s.syncing || s.connecting) && !s.loading
}
