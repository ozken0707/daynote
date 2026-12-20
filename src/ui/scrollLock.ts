// 開いているシートの間、後ろ(画面全体)をスクロールさせない。Sheet・HalfSheet(重ねて開く子タスクのシートも)が使う。
// 開いているシートの数を数え、1つ目で止め、最後の1つが閉じたら(0になったら)戻す。
// 前の値を覚えて戻す形にすると、シートが重なったり effect がやり直されたりしたとき、後のシートが 'hidden' を覚えて残ってしまうのでやめた
import { useEffect } from 'react'

type Root = { style: { overflow: string } }

let count = 0

/** 止める。返した関数で1回だけ外す(2回呼んでも数は1つしか減らない) */
export function lockScroll(root: Root = document.documentElement): () => void {
  count++
  root.style.overflow = 'hidden'
  let done = false
  return () => {
    if (done) return
    done = true
    count = Math.max(0, count - 1)
    if (count === 0) root.style.overflow = ''
  }
}

/** 今いくつ止めているか(テスト用) */
export const scrollLocks = () => count

/** active の間だけ止める。active が変わったときだけ数え直す */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    return lockScroll()
  }, [active])
}
