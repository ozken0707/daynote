// 絞り込みのシート(仕様書「絞り込み」、Figma「絞り込み・終えたタスクの一覧 実装前」)。
// チップは追加・詳細シートと同じ部品。押すたびに後ろの一覧が変わり、シートは閉じない。
import { useState } from 'react'
import { Chip, DateChips, Line } from '../add/parts'
import { themeChips } from '../add/form'
import { KINDS, PRIORITIES, type DateStr, type Themes } from '../model/types'
import { HalfSheet } from '../ui/HalfSheet'
import { Icon } from '../ui/Icon'
import type { Group } from './build'
import { flipArea, flipDate, flipKind, flipPriority, flipTheme, hasTheme, isFiltered, NO_FILTER, type DateField, type Filter } from './filter'
import '../add/add.css'
import '../settings/settings.css'
import './filter.css'

const MODES = ['todo', 'done'] as const
export type ListMode = (typeof MODES)[number]

type Props = {
  open: boolean
  onClose: () => void
  filter: Filter
  onChange: (f: Filter) => void
  themes: Themes
  today: DateStr
  /** 後ろに出している一覧。done は終えたタスクの一覧 */
  mode: ListMode
  onMode: (m: ListMode) => void
  /** 下の段の右(12件・12月に25件)。数がまだ分からなければ無し */
  count?: string
}

export function FilterSheet({ open, onClose, ...body }: Props) {
  return (
    <HalfSheet open={open} onRequestClose={onClose} label="filter">
      <Body onClose={onClose} {...body} />
    </HalfSheet>
  )
}

const DATE_LINES = [
  { field: 'do', icon: 'row-calendar', name: 'do date' },
  { field: 'progress', icon: 'chevrons-right', name: 'progress' },
  { field: 'due', icon: 'flag', name: 'deadline' },
] as const

function Body({ onClose, filter, onChange, themes, today, mode, onMode, count }: Omit<Props, 'open'>) {
  // カレンダーは1つずつ開く(追加・詳細シートと同じ)
  const [calendar, setCalendar] = useState<DateField | null>(null)
  const areas: Group[] = [...themes.order, 'no area']
  const chips = themeChips(themes)
  return (
    <div className="flt">
      <div className="st-head">
        <p className="st-title">filter</p>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="add-rows flt-rows">
        <div className="st-seg flt-mode" role="radiogroup" aria-label="list">
          {MODES.map((m) => (
            <button key={m} role="radio" aria-checked={m === mode} className={`st-seg-item${m === mode ? ' on' : ''}`} onClick={() => onMode(m)}>
              {m}
            </button>
          ))}
        </div>
        {DATE_LINES.map(({ field, icon, name }) => (
          <Line key={field} icon={icon} name={name}>
            <DateChips
              today={today}
              values={filter[field]}
              onPick={(d) => onChange(flipDate(filter, field, d))}
              calendarOpen={calendar === field}
              onToggleCalendar={() => setCalendar((c) => (c === field ? null : field))}
              past
            />
          </Line>
        ))}
        <Line icon="layers" name="priority">
          <div className="add-chips">
            {PRIORITIES.map((p) => (
              <Chip key={p} on={filter.priority.includes(p)} onClick={() => onChange(flipPriority(filter, p))} label={p} />
            ))}
          </div>
        </Line>
        <Line icon="tag" name="area & theme">
          <div className="add-inner">
            <p className="add-inner-name">area</p>
            <div className="add-chips">
              {areas.map((a) => (
                <Chip key={a} on={filter.area.includes(a)} onClick={() => onChange(flipArea(filter, a))} label={a} />
              ))}
            </div>
            {chips.length > 0 && (
              <>
                <p className="add-inner-name">theme</p>
                <div className="add-chips add-themes">
                  {chips.map((t) => (
                    <Chip key={`${t.area}/${t.name}`} on={hasTheme(filter, t)} onClick={() => onChange(flipTheme(filter, t))} label={t.name} />
                  ))}
                </div>
              </>
            )}
            <p className="add-inner-name">kind</p>
            <div className="add-chips">
              {KINDS.map((k) => (
                <Chip key={k} on={filter.kind.includes(k)} onClick={() => onChange(flipKind(filter, k))} label={k} />
              ))}
            </div>
          </div>
        </Line>
      </div>
      <div className="flt-foot">
        <button className="flt-clear" disabled={!isFiltered(filter)} onClick={() => onChange(NO_FILTER)}>
          clear
        </button>
        <p className="flt-count" aria-live="polite">
          {count}
        </p>
      </div>
    </div>
  )
}
