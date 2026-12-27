// すべて画面の右上の印と、選んだものの黒い札(仕様書「絞り込み」)。
import { Icon } from '../ui/Icon'
import { NO_FILTER, type Filter, type Tag } from './filter'
import './filter.css'

/** off: まとめて選んでいる間は押せない(薄くするのは select.css) */
export function FilterButton({ on, onOpen, off }: { on: boolean; onOpen: () => void; off?: boolean }) {
  return (
    <button className="flt-button" aria-label="filter" data-tip="filter" onClick={onOpen} inert={off}>
      <Icon name="list-filter" color={on ? 'ink' : 'sub'} />
    </button>
  )
}

/** 札の字を押すとシートが開き、× でその1つだけ外れる。2つ以上なら最後に clear */
export function FilterTags({ tags, onChange, onOpen, off }: { tags: Tag[]; onChange: (f: Filter) => void; onOpen: () => void; off?: boolean }) {
  if (!tags.length) return null
  return (
    <div className="flt-tags" inert={off}>
      {tags.map((t) => (
        <span key={t.key} className="flt-tag">
          <button className="flt-tag-name" onClick={onOpen}>
            <span className="flt-tag-text">{t.label}</span>
          </button>
          <button className="flt-tag-x" aria-label={`${t.label} の絞り込みを外す`} onClick={() => onChange(t.remove)}>
            <Icon name="x-small" color="onink" />
          </button>
        </span>
      ))}
      {tags.length > 1 && (
        <button className="flt-tags-clear" onClick={() => onChange(NO_FILTER)}>
          clear
        </button>
      )}
    </div>
  )
}
