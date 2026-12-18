// 右上の小さなくるくる(仕様書「開き直したときは…戻ってきたときの合わせと書き込み中は、1秒以上続いたら右上に小さなくるくる」)。
// 色は字と同じ(--ink)、形は Lucide の refresh-cw。置き場所は Figma に無いので仮(右上、帯があれば帯の下)
import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icon'
import { BUSY_AFTER_MS } from './status'

export function BusySpinner({ busy }: { busy: boolean }) {
  // 合わせ終わったら消し、次に始まったらまた1秒数え直す
  return busy ? <Delayed /> : null
}

function Delayed() {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShown(true), BUSY_AFTER_MS)
    return () => clearTimeout(t)
  }, [])
  if (!shown) return null
  return (
    <div className="busy" role="status" aria-label="syncing">
      <Icon name="refresh-cw" color="ink" className="busy-icon" />
    </div>
  )
}
