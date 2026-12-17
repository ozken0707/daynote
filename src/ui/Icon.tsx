// アイコン。Figma から書き出した形をそのまま使い、色だけ変数で塗る(ダークでも同じ形)。
import all from '../assets/icons/all.svg'
import check from '../assets/icons/check.svg'
import checkTask from '../assets/icons/check-task.svg'
import chevronDown from '../assets/icons/chevron-down.svg'
import memo from '../assets/icons/memo.svg'
import plus from '../assets/icons/plus.svg'
import settings from '../assets/icons/settings.svg'
import today from '../assets/icons/today.svg'

// 書き出したときの大きさ(SVG の width/height)
const ICONS = {
  today: { src: today, size: 20 },
  all: { src: all, size: 20 },
  memo: { src: memo, size: 20 },
  settings: { src: settings, size: 18 },
  plus: { src: plus, size: 22 },
  'chevron-down': { src: chevronDown, size: 16 },
  check: { src: check, size: 14 },
  'check-task': { src: checkTask, size: 14 },
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, color, className }: { name: IconName; color: string; className?: string }) {
  const { src, size } = ICONS[name]
  return (
    <span
      aria-hidden
      className={className}
      style={{
        display: 'block',
        flexShrink: 0,
        width: size,
        height: size,
        backgroundColor: `var(--${color})`,
        WebkitMask: `url("${src}") center / 100% 100% no-repeat`,
        mask: `url("${src}") center / 100% 100% no-repeat`,
      }}
    />
  )
}
