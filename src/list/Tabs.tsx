// タブ(スマホは下の帯、600px 以上は左の72pxの縦の列)。印(4pxの四角)は押したタブへすべって移る(約0.36秒)。
import { useLayoutEffect, useRef } from 'react'
import { motionOK, MOVE_EASE } from '../today/motion'
import { Icon, type IconName } from '../ui/Icon'
import { matches, SIDE } from '../ui/media'
import { TABS, type Tab } from './tabOrder'

/** タブの図柄(仕様書「画面」)。week の中の切り替えは rows-3 と calendar-days で、タブはいつも calendar-days */
const TAB_ICONS: Record<Tab, IconName> = { today: 'house', week: 'calendar-days', all: 'all', memo: 'memo' }

type Props = { current: Tab; onPick: (t: Tab) => void; onSettings: () => void }

export function Tabs({ current, onPick, onSettings }: Props) {
  const navRef = useRef<HTMLElement>(null)
  const markRef = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)

  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const mark = markRef.current
      const btn = navRef.current?.querySelector<HTMLElement>('.tab.current')
      if (!mark || !btn) return
      // スマホはアイコンの下、左の列ではアイコンの左(アイコンとの間を2pxあける)
      const pc = matches(SIDE)
      const x = btn.offsetLeft + (pc ? 4 : 20)
      const y = btn.offsetTop + (pc ? 20 : 36)
      mark.style.transition = animate && motionOK() ? `transform 360ms ${MOVE_EASE}` : 'none'
      mark.style.transform = `translate(${x}px, ${y}px)`
    }
    place(placed.current)
    placed.current = true
    const onResize = () => place(false)
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [current])

  return (
    <nav className="tabs" aria-label="tabs" ref={navRef}>
      <p className="logo">
        d<span>.</span>
      </p>
      {TABS.map((t) => (
        <button
          key={t}
          className={`tab${t === current ? ' current' : ''}`}
          aria-label={t}
          data-tip={t}
          aria-current={t === current ? 'page' : undefined}
          onClick={() => onPick(t)}
        >
          <Icon name={TAB_ICONS[t]} color={t === current ? 'ink' : 'sub'} />
        </button>
      ))}
      <span className="tab-mark" ref={markRef} aria-hidden />
      <span className="tabs-spacer" />
      <button className="tab" aria-label="settings" data-tip="settings" onClick={onSettings}>
        <Icon name="settings" color="sub" />
      </button>
    </nav>
  )
}
