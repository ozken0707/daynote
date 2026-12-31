// Markdown のボタンの列と、⋯ の一覧(Figma「Markdown のボタン 実装前」の md/ボタン・md/一覧の1つ)。
// 押しても欄からカーソルが外れないよう mousedown を止める(スマホでキーボードが閉じないことも、これで守る)。
// 押せないときも disabled にはしない(disabled のボタンは mousedown が届かず、カーソルが外れるため)
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { MD_ACTIONS, type MdAction } from './mdEdit'
import { MD_NAMES } from './mdNames'
import type { MdTools } from './mdTools'
import { useKeyboardHeight } from './keyboard'
import './md-bar.css'

/** 押すたびに入れるだけで、効いている・いないが無いもの */
const PLAIN: readonly MdAction[] = ['line', 'indent', 'outdent']
const pressed = (a: MdAction, on: boolean) => (PLAIN.includes(a) ? undefined : on)

const keepCaret = (e: React.MouseEvent) => e.preventDefault()

export function MdBar({ tools, items, more = false }: { tools: MdTools; items: readonly MdAction[]; more?: boolean }) {
  const { usable } = tools
  return (
    <div className="md-bar" role="toolbar" aria-label="Markdown の記法" onMouseDown={keepCaret}>
      {items.map((a) => {
        const on = usable && tools.active.includes(a)
        const { name, tip, icon } = MD_NAMES[a]
        return (
          <button
            key={a}
            type="button"
            className={on ? 'md-button on' : 'md-button'}
            tabIndex={-1}
            aria-label={name}
            aria-pressed={pressed(a, on)}
            aria-disabled={!usable}
            data-tip={tip}
            onClick={() => usable && tools.run(a)}
          >
            <Icon name={icon} color={!usable ? 'faint' : on ? 'onink' : 'sub'} />
          </button>
        )
      })}
      {more && (
        <button
          type="button"
          className="md-button"
          tabIndex={-1}
          aria-label="ほかの記法"
          aria-expanded={tools.more}
          aria-disabled={!usable}
          data-tip="more"
          onClick={() => usable && tools.setMore(!tools.more)}
        >
          <Icon name="ellipsis" color={usable ? 'sub' : 'faint'} />
        </button>
      )}
    </div>
  )
}

/** ⋯ の一覧: 列に出していない記法(omit は、この欄で使わないもの)。1つ押したら閉じる */
export function MdMore({ tools, items, omit = [] }: { tools: MdTools; items: readonly MdAction[]; omit?: readonly MdAction[] }) {
  if (!tools.more) return null
  return (
    <div className="md-more" role="group" aria-label="ほかの記法" onMouseDown={keepCaret}>
      {MD_ACTIONS.filter((a) => !items.includes(a) && !omit.includes(a)).map((a) => {
        const on = tools.active.includes(a)
        return (
          <button
            key={a}
            type="button"
            className={on ? 'md-item on' : 'md-item'}
            tabIndex={-1}
            aria-pressed={pressed(a, on)}
            onClick={() => {
              tools.run(a)
              tools.setMore(false)
            }}
          >
            <Icon name={MD_NAMES[a].icon} color={on ? 'onink' : 'ink'} />
            <span>{MD_NAMES[a].name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** キーボードのすぐ上に、画面の幅いっぱいに置く(スマホの新しいメモ)。キーボードが出ていなければ(外付け・狭い窓)、下のタブのすぐ上 */
export function MdDock({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardHeight()
  // 打っている行が列の下に隠れないよう、画面が寄せる先を列の分だけ上げる
  useEffect(() => {
    const { style } = document.documentElement
    style.scrollPaddingBottom = '53px'
    return () => {
      style.scrollPaddingBottom = ''
    }
  }, [])
  return createPortal(
    <div className="md-dock" style={keyboard ? { bottom: keyboard } : undefined}>
      {children}
    </div>,
    document.body,
  )
}
