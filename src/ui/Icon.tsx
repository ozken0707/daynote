// アイコン。Figma から書き出した形をそのまま使い、色だけ変数で塗る(ダークでも同じ形)。
import all from '../assets/icons/all.svg'
import calendar from '../assets/icons/calendar.svg'
import chevronLeft from '../assets/icons/chevron-left.svg'
import chevronRight from '../assets/icons/chevron-right.svg'
import chevronsRight from '../assets/icons/chevrons-right.svg'
import flag from '../assets/icons/flag.svg'
import layers from '../assets/icons/layers.svg'
import repeat from '../assets/icons/repeat.svg'
import rowCalendar from '../assets/icons/row-calendar.svg'
import tag from '../assets/icons/tag.svg'
import text from '../assets/icons/text.svg'
import up from '../assets/icons/up.svg'
import x from '../assets/icons/x.svg'
import xSmall from '../assets/icons/x-small.svg'
import grip from '../assets/icons/grip.svg'
import ban from '../assets/icons/ban.svg'
import cornerDownRight from '../assets/icons/corner-down-right.svg'
import slidersHorizontal from '../assets/icons/sliders-horizontal.svg'
import square from '../assets/icons/square.svg'
import pause from '../assets/icons/pause.svg'
import play from '../assets/icons/play.svg'
import trash from '../assets/icons/trash.svg'
import chevronRightSmall from '../assets/icons/chevron-right-small.svg'
import check from '../assets/icons/check.svg'
import chevronDown from '../assets/icons/chevron-down.svg'
import memo from '../assets/icons/memo.svg'
import plus from '../assets/icons/plus.svg'
import settings from '../assets/icons/settings.svg'
import house from '../assets/icons/house.svg'
import calendarDays from '../assets/icons/calendar-days.svg'
import rows3 from '../assets/icons/rows-3.svg'
import arrowUpRight from '../assets/icons/arrow-up-right.svg'
import back from '../assets/icons/back.svg'
import cloudOff from '../assets/icons/cloud-off.svg'
import triangleAlert from '../assets/icons/triangle-alert.svg'
import chevronRightThin from '../assets/icons/chevron-right-thin.svg'
import archive from '../assets/icons/archive.svg'
import circle from '../assets/icons/circle.svg'
import circleCheck from '../assets/icons/circle-check.svg'
import refreshCw from '../assets/icons/refresh-cw.svg'
import listFilter from '../assets/icons/list-filter.svg'
import history from '../assets/icons/history.svg'
import listChecks from '../assets/icons/list-checks.svg'
import list from '../assets/icons/list.svg'
import listOrdered from '../assets/icons/list-ordered.svg'
import listTodo from '../assets/icons/list-todo.svg'
import heading from '../assets/icons/heading.svg'
import bold from '../assets/icons/bold.svg'
import link from '../assets/icons/link.svg'
import italic from '../assets/icons/italic.svg'
import strikethrough from '../assets/icons/strikethrough.svg'
import code from '../assets/icons/code.svg'
import textQuote from '../assets/icons/text-quote.svg'
import squareCode from '../assets/icons/square-code.svg'
import minus from '../assets/icons/minus.svg'
import listIndentIncrease from '../assets/icons/list-indent-increase.svg'
import listIndentDecrease from '../assets/icons/list-indent-decrease.svg'
import ellipsis from '../assets/icons/ellipsis.svg'

// 書き出したときの大きさ(SVG の width/height)
const ICONS = {
  // タブの today・week(仕様書「画面」のタブの図柄)。名前は Lucide のもの
  house: { src: house, size: 20 },
  'calendar-days': { src: calendarDays, size: 20 },
  // week の右上の切り替えの、week の方
  'rows-3': { src: rows3, size: 20 },
  // すべて画面の右上(絞り込み)
  'list-filter': { src: listFilter, size: 20 },
  all: { src: all, size: 20 },
  memo: { src: memo, size: 20 },
  settings: { src: settings, size: 18 },
  plus: { src: plus, size: 22 },
  'chevron-down': { src: chevronDown, size: 16 },
  check: { src: check, size: 14 },
  // 追加シート
  calendar: { src: calendar, size: 15 },
  'row-calendar': { src: rowCalendar, size: 14 },
  'chevrons-right': { src: chevronsRight, size: 14 },
  flag: { src: flag, size: 14 },
  layers: { src: layers, size: 14 },
  tag: { src: tag, size: 14 },
  repeat: { src: repeat, size: 14 },
  text: { src: text, size: 14 },
  x: { src: x, size: 18 },
  up: { src: up, size: 15 },
  'chevron-left': { src: chevronLeft, size: 16 },
  'chevron-right': { src: chevronRight, size: 16 },
  // 詳細シート
  'corner-down-right': { src: cornerDownRight, size: 14 },
  'sliders-horizontal': { src: slidersHorizontal, size: 15 },
  square: { src: square, size: 14 },
  // 繰り返しの記録を開く印
  history: { src: history, size: 18 },
  // 日を選ぶシートの、まとめて選び始める印
  'list-checks': { src: listChecks, size: 18 },
  'chevron-right-small': { src: chevronRightSmall, size: 14 },
  pause: { src: pause, size: 15 },
  'pause-small': { src: pause, size: 12 },
  play: { src: play, size: 15 },
  trash: { src: trash, size: 15 },
  ban: { src: ban, size: 15 },
  // focus 編集シート・趣味の時間(取り消し)
  grip: { src: grip, size: 18 },
  'x-small': { src: xSmall, size: 16 },
  // 追加シートの event(Google カレンダーを開く)
  'arrow-up-right': { src: arrowUpRight, size: 12 },
  // 設定シート・テーマ一覧
  back: { src: back, size: 18 },
  'chevron-right-thin': { src: chevronRightThin, size: 14 },
  // 状態表示の帯
  'cloud-off': { src: cloudOff, size: 14 },
  archive: { src: archive, size: 14 },
  // 戻す画面の選ぶ印
  circle: { src: circle, size: 18 },
  'circle-check': { src: circleCheck, size: 18 },
  'triangle-alert': { src: triangleAlert, size: 14 },
  'refresh-cw': { src: refreshCw, size: 16 },
  // 終えたタスクの一覧で、古い月を読んでいる間
  'refresh-cw-small': { src: refreshCw, size: 14 },
  // Markdown のボタン。名前は Lucide のもの
  list: { src: list, size: 20 },
  'list-ordered': { src: listOrdered, size: 20 },
  'list-todo': { src: listTodo, size: 20 },
  heading: { src: heading, size: 20 },
  bold: { src: bold, size: 20 },
  link: { src: link, size: 20 },
  italic: { src: italic, size: 20 },
  strikethrough: { src: strikethrough, size: 20 },
  code: { src: code, size: 20 },
  'text-quote': { src: textQuote, size: 20 },
  'square-code': { src: squareCode, size: 20 },
  minus: { src: minus, size: 20 },
  'list-indent-increase': { src: listIndentIncrease, size: 20 },
  'list-indent-decrease': { src: listIndentDecrease, size: 20 },
  ellipsis: { src: ellipsis, size: 20 },
} as const

export type IconName = keyof typeof ICONS

/** size: 書き出したときと違う大きさで出すとき(設定の行の、今の4つ) */
export function Icon({ name, color, className, size = ICONS[name].size }: { name: IconName; color: string; className?: string; size?: number }) {
  const { src } = ICONS[name]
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
