// スマホのキーボードの高さ。見えている範囲(visualViewport)の下端と、画面の下端の差をキーボードとみなす。
// シートの下の段(Sheet.tsx の --kb)と、Markdown のボタンの列が使う
import { useEffect, useState } from 'react'

/** これより小さい差はキーボードではない(アドレスバーの出入りなど) */
const KEYBOARD_MIN_PX = 120

/** 高さ(出ていなければ 0)を今すぐと、変わるたびに知らせる。返した関数でやめる */
export function watchKeyboard(onHeight: (px: number) => void): () => void {
  const vv = window.visualViewport
  if (!vv) return () => {}
  const update = () => {
    const gap = innerHeight - vv.height - vv.offsetTop
    onHeight(gap > KEYBOARD_MIN_PX ? Math.round(gap) : 0)
  }
  update()
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
  return () => {
    vv.removeEventListener('resize', update)
    vv.removeEventListener('scroll', update)
  }
}

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0)
  useEffect(() => watchKeyboard(setHeight), [])
  return height
}
