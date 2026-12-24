// 状態表示の帯(Figma「状態表示 決定版」の 状態/オフラインの帯・状態/保存できない帯)。
// 画面の上に出し、中身を帯の高さぶん押し下げる。上から0.2秒で下り、消えるときは逆(仕様書「動き」)。
// パソコンは左のタブの列を除いた幅。
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icon'
import { motionOK } from '../ui/motion'
import { failText, fixLabel, offlineText, type Band } from './status'
import { bandText, fixWord, type BackupBand } from '../backup/plan'
import { fixSaving } from './sync'
import './status.css'

const BAND_MS = 200

type Props = {
  band: Band | BackupBand | null
  fixing: boolean
  /** バックアップの帯のボタン(押した直後に許可の窓・フォルダを選ぶ窓を開くので、待たずに呼ぶ) */
  onFixBackup?: (reason: BackupBand['reason']) => void
}

export function StatusBand({ band, fixing, onFixBackup }: Props) {
  // 消える動きの間も中身を出しておく
  const [shown, setShown] = useState(band)
  const [leaving, setLeaving] = useState(false)
  if (band && (band !== shown || leaving)) {
    if (JSON.stringify(band) !== JSON.stringify(shown)) setShown(band)
    if (leaving) setLeaving(false)
  }
  if (!band && shown && !leaving) setLeaving(true)
  const ref = useRef<HTMLDivElement>(null)
  const wasShown = useRef(false)

  // 中身を押し下げる高さ(body の上の余白)。動きは CSS の transition
  useEffect(() => {
    document.documentElement.style.setProperty('--band-h', band ? '34px' : '0px')
  }, [band])
  useEffect(() => () => document.documentElement.style.setProperty('--band-h', '0px'), [])

  useLayoutEffect(() => {
    const el = ref.current
    if (!shown) return
    if (!leaving) {
      if (!wasShown.current && el && motionOK()) el.animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: BAND_MS, easing: 'ease-out' })
      wasShown.current = true
      return
    }
    wasShown.current = false
    if (!el || !motionOK()) {
      const t = requestAnimationFrame(() => setShown(null))
      return () => cancelAnimationFrame(t)
    }
    const a = el.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: BAND_MS, easing: 'ease-in', fill: 'forwards' })
    a.onfinish = () => setShown(null)
    return () => a.cancel()
  }, [shown, leaving])

  if (!shown) return null
  if (shown.kind === 'offline') {
    return (
      <div className="band" ref={ref} role="status">
        <Icon name="cloud-off" color="sub" />
        <p className="band-text mono">{offlineText(shown.pending)}</p>
      </div>
    )
  }
  // バックアップが止まっている: 元のデータはドライブで無事なので、電波なしと同じ灰色
  if (shown.kind === 'backup') {
    return (
      <div className="band quiet" ref={ref} role="status">
        <Icon name="archive" color="sub" />
        <p className="band-text">{bandText(shown)}</p>
        <button className="band-fix" onClick={() => onFixBackup?.(shown.reason)} disabled={fixing} aria-busy={fixing}>
          {fixing ? '…' : fixWord(shown.reason)}
        </button>
      </div>
    )
  }
  const head = failText(shown, false)
  const tail = failText(shown, true).slice(head.length)
  return (
    <div className="band warn" ref={ref} role="alert">
      <Icon name="triangle-alert" color="warn" />
      <p className="band-text">
        {head}
        {tail && <span className="band-pc">{tail}</span>}
      </p>
      <button className="band-fix" onClick={() => fixSaving(shown.kind)} disabled={fixing} aria-busy={fixing}>
        {fixing ? '…' : fixLabel(shown)}
      </button>
    </div>
  )
}
