// Markdown の記法の名前とアイコン(ボタンの列・⋯ の一覧・設定の buttons)
import type { IconName } from './Icon'
import type { MdAction } from './mdEdit'

/** 名前(aria-label と一覧)・カーソルを置くと出る英語の名前・アイコン */
export const MD_NAMES: Record<MdAction, { name: string; tip: string; icon: IconName }> = {
  list: { name: '箇条書き', tip: 'list', icon: 'list' },
  numbers: { name: '番号付き', tip: 'numbers', icon: 'list-ordered' },
  check: { name: 'チェック', tip: 'check', icon: 'list-todo' },
  heading: { name: '見出し', tip: 'heading', icon: 'heading' },
  bold: { name: '太字', tip: 'bold', icon: 'bold' },
  link: { name: 'リンク', tip: 'link', icon: 'link' },
  italic: { name: '斜体', tip: 'italic', icon: 'italic' },
  strike: { name: '取り消し線', tip: 'strike', icon: 'strikethrough' },
  code: { name: 'コード', tip: 'code', icon: 'code' },
  quote: { name: '引用', tip: 'quote', icon: 'text-quote' },
  codeblock: { name: '複数行コード', tip: 'code block', icon: 'square-code' },
  line: { name: '区切り線', tip: 'line', icon: 'minus' },
  indent: { name: '字下げ', tip: 'indent', icon: 'list-indent-increase' },
  outdent: { name: '字下げを戻す', tip: 'outdent', icon: 'list-indent-decrease' },
}

/** focus の5つ(設定に関係なく、いつもこの順) */
export const FOCUS_ACTIONS: readonly MdAction[] = ['bold', 'link', 'italic', 'strike', 'code']
