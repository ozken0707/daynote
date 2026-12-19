// 読み込み画面から今日画面へ切り替える段取り。
// loading(読み込み中) → landing(終わった。跳ねている字の着地を待つ) → turning(表紙をめくる。表紙のときだけ) → idle
import { useCallback, useState } from 'react'
import { motionOK } from '../ui/motion'
import { cancelCover, decideCover, endLoad, markCoverIntro, takeCoverIntro } from './opening'

type Stage = 'idle' | 'loading' | 'landing' | 'turning'

export function useOpening(loading: boolean, needLogin: boolean) {
  const [s, setS] = useState<{ stage: Stage; cover: boolean; prev: boolean }>({ stage: 'idle', cover: false, prev: false })
  // 読み込みの始まり・終わりで段取りを進める(描くときに合わせる)
  if (loading !== s.prev) {
    if (loading) {
      const cover = decideCover()
      if (cover) markCoverIntro()
      setS({ stage: 'loading', cover, prev: true })
    } else {
      endLoad()
      // ログインが要るとわかって終わったときは、表紙をやめて方眼の読み込み画面で着地させる(印も残さない)
      const cover = s.cover && !(needLogin && s.stage === 'loading')
      if (s.cover && !cover) cancelCover()
      // 動きを減らす設定では、すぐ切り替える
      setS({ stage: s.stage === 'loading' && motionOK() ? 'landing' : 'idle', cover, prev: false })
    }
  }
  const onLanded = useCallback(() => setS((x) => (x.stage === 'landing' ? { ...x, stage: x.cover ? 'turning' : 'idle' } : x)), [])
  const onTurned = useCallback(() => {
    // めくり終えるまでに今日画面が並ばなかった(ログインが要るなど)なら、あとの並ぶ動きは止めない
    takeCoverIntro()
    setS((x) => (x.stage === 'turning' ? { ...x, stage: 'idle' } : x))
  }, [])
  const { stage, cover } = s
  return {
    /** 方眼の上の読み込み画面(表紙でないとき)を出す。着地を待つ間も出したまま */
    plain: !cover && (stage === 'loading' || stage === 'landing'),
    /** 表紙を今日画面の上に重ねる */
    cover: cover && stage !== 'idle',
    landing: stage === 'landing',
    turning: stage === 'turning',
    onLanded,
    onTurned,
  }
}
