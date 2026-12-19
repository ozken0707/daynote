// 読み込み中の画面(比べるページ「daynote 読み込みの形の比べ方」の H2a)。
// DM Mono Regular の daynote が1字ずつぷにっと跳ね、最後に青い「.」も跳ねる(1周1.9秒、字ごとに0.08秒ずらす、強さ0.6)。
// 青い点は字の約0.23倍で字の下の線にそろえ、字の右に外す(真ん中にそろえるのは字だけ)。
// - landing: 読み込みが終わった。まだ跳ねていない字は跳ねさせず、跳ねている途中の字が着地したら onLanded
// - cover: その日最初に開いたときは表紙(方眼なしの紙と綴じの線)。turning で右下の角からめくり、終わったら onTurned
// - onLogin: 表紙が出たあとでログインが要るとわかったら、表紙のまま上にログインのボタンを出す
import { useEffect, useRef, type CSSProperties } from 'react'
import { CURL_MS, curlShapes, landWait } from './opening'
import './status.css'

const LETTERS = [...'daynote']

type Props = {
  cover?: boolean
  landing?: boolean
  onLanded?: () => void
  turning?: boolean
  onTurned?: () => void
  /** 表紙が出たあとでログインが要るとわかったとき: 表紙の上にログインのボタン */
  onLogin?: () => void
}

export function Loading({ cover, landing, onLanded, turning, onTurned, onLogin }: Props) {
  const nameRef = useRef<HTMLParagraphElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const flapRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)

  // 読み込みが終わった・表紙の上でログインを待つ: 字ごとに、跳ねている途中なら着地まで待ってから止める(待つのは最大0.9秒ほど)。
  // ログインを待つ間は何も読み込んでいないので動かさない。ログインして読み込みが始まったら、また跳ねさせる
  const resting = !!onLogin
  useEffect(() => {
    const els = [...(nameRef.current?.querySelectorAll<HTMLElement>('[data-i]') ?? [])]
    if (!landing && !resting) {
      if (!turning) els.forEach((el) => el.classList.remove('landed'))
      return
    }
    let longest = 0
    const timers = els.map((el) => {
      const anim = el.getAnimations()[0]
      const wait = anim ? landWait(Number(anim.currentTime ?? 0), Number(el.dataset.i)) : 0
      longest = Math.max(longest, wait)
      return window.setTimeout(() => el.classList.add('landed'), wait)
    })
    const done = landing ? window.setTimeout(() => onLanded?.(), longest) : undefined
    return () => {
      timers.forEach(clearTimeout)
      clearTimeout(done)
    }
  }, [landing, resting, turning, onLanded])

  // 表紙を右下の角からめくる: 表紙を対角に切り、折り返した角の三角を影つきで重ねる。下の今日画面には薄い影
  useEffect(() => {
    if (!turning) return
    const sheet = sheetRef.current
    const flap = flapRef.current
    if (!sheet || !flap) return
    const w = sheet.offsetWidth
    const h = sheet.offsetHeight
    const t0 = performance.now()
    let raf = 0
    shadeRef.current?.animate([{ opacity: 0.18 }, { opacity: 0 }], { duration: CURL_MS, easing: 'ease-out', fill: 'forwards' })
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / CURL_MS)
      const s = curlShapes(t, w, h)
      sheet.style.clipPath = s.sheet
      flap.style.clipPath = s.flap
      if (t < 1) raf = requestAnimationFrame(step)
      else onTurned?.()
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [turning, onTurned])

  const name = (
    <p className="loading-name" ref={nameRef} aria-hidden>
      {LETTERS.map((c, i) => (
        <span key={i} className="loading-ch" data-i={i} style={{ '--i': i } as CSSProperties}>
          {c}
        </span>
      ))}
      <span className="loading-dot" data-i={7} style={{ '--i': 7 } as CSSProperties} />
    </p>
  )

  if (!cover) {
    return (
      <div className="loading" role="status" aria-label="読み込み中">
        {name}
      </div>
    )
  }
  return (
    <div className={`opening${turning ? ' turning' : ''}`} role="status" aria-label="読み込み中">
      <div className="opening-shade" ref={shadeRef} />
      <div className="loading opening-cover" ref={sheetRef}>
        {name}
        {/* Figma 状態表示 決定版「表紙の上でログイン」。置く所はログイン画面と同じ下 */}
        {onLogin && (
          <div className="opening-login">
            <button className="login-button" onClick={onLogin}>
              Google でログイン
            </button>
            <p className="login-note">使うのはドライブの中の、このアプリのフォルダだけです</p>
          </div>
        )}
      </div>
      <div className="opening-flapw" aria-hidden>
        <div className="opening-flap" ref={flapRef} />
      </div>
    </div>
  )
}
