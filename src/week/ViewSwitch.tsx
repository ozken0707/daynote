// week の右上の、week とカレンダーの切り替え。今出している方は黒で、下の印(4pxの四角)は押した方へすべって移る。
import type { WeekPlace } from '../calendar/build'
import { TAB_SLIDE_MS } from '../app/tabSlide'
import { MOVE_EASE } from '../today/motion'
import { Icon } from '../ui/Icon'

const VIEWS = [
  { view: 'week', icon: 'rows-3' },
  { view: 'calendar', icon: 'calendar-days' },
] as const

/** off: まとめて選んでいる間は押せない(見た目は変えない) */
export function ViewSwitch({ view, onSwitch, off }: { view: WeekPlace['view']; onSwitch: (v: WeekPlace['view']) => void; off?: boolean }) {
  return (
    <div className="view-switch" role="group" aria-label="week と calendar の切り替え" inert={off}>
      {VIEWS.map((v) => (
        <button key={v.view} aria-label={v.view} aria-pressed={v.view === view} data-tip={v.view} onClick={() => onSwitch(v.view)}>
          <Icon name={v.icon} color={v.view === view ? 'ink' : 'sub'} />
        </button>
      ))}
      {/* 「視差効果を減らす」では、list.css の決まりで動かずに移る */}
      <span className="view-mark" aria-hidden style={{ transform: `translateX(${view === 'week' ? 0 : 44}px)`, transition: `transform ${TAB_SLIDE_MS}ms ${MOVE_EASE}` }} />
    </div>
  )
}
