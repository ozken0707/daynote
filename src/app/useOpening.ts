// 読み込み画面から今日画面へ切り替える段取り。
// loading(読み込み中) → landing(終わった。跳ねている字の着地を待つ) → turning(表紙をめくる。表紙のときだけ) → idle
// 表紙が出たあとでログインが要るとわかったら login(表紙のまま、上にログインのボタン)。ログインして読み込み直したら loading に戻る
import { useCallback, useState } from 'react'
import { motionOK } from '../ui/motion'
import { clearCoverIntro, commitCover, decideCover, endLoad, markCoverIntro } from './opening'

type Stage = 'idle' | 'loading' | 'landing' | 'turning' | 'login'

export function useOpening(loading: boolean, needLogin: boolean) {
  const [s, setS] = useState<{ stage: Stage; cover: boolean; prev: boolean }>({ stage: 'idle', cover: false, prev: false })
  // 読み込みの始まり・終わりで段取りを進める(描くときに合わせる)
  if (loading !== s.prev) {
    if (loading) {
      if (s.stage === 'login') {
        // ログインし終えて読み込み直す: 同じ表紙のまま
        setS({ stage: 'loading', cover: true, prev: true })
      } else {
        const cover = decideCover()
        if (cover) markCoverIntro()
        setS({ stage: 'loading', cover, prev: true })
      }
    } else if (needLogin && s.cover && s.stage === 'loading') {
      // 表紙が出たあとでログインが要るとわかった: 表紙のまま待つ
      setS({ stage: 'login', cover: true, prev: false })
    } else {
      endLoad()
      // 動きを減らす設定では、すぐ切り替える
      setS({ stage: s.stage === 'loading' && motionOK() ? 'landing' : 'idle', cover: s.cover, prev: false })
    }
  }
  const onLanded = useCallback(() => setS((x) => (x.stage === 'landing' ? { ...x, stage: x.cover ? 'turning' : 'idle' } : x)), [])
  const onTurned = useCallback(() => {
    commitCover()
    clearCoverIntro()
    setS((x) => (x.stage === 'turning' ? { ...x, stage: 'idle' } : x))
  }, [])
  const { stage, cover } = s
  return {
    /** 方眼の上の読み込み画面(表紙でないとき)を出す。着地を待つ間も出したまま */
    plain: !cover && (stage === 'loading' || stage === 'landing'),
    /** 表紙を今日画面の上に重ねる */
    cover: cover && stage !== 'idle',
    /** 表紙の上にログインのボタンを出す */
    login: stage === 'login',
    landing: stage === 'landing',
    turning: stage === 'turning',
    onLanded,
    onTurned,
  }
}
