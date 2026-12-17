// 今の時刻。朝4時をまたいだら日付を変えるため、1分ごとに見る。
import { useEffect, useState } from 'react'

export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}
