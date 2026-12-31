// 設定の markdown に出す例。どれも mdParse が読める形だけ(テストで確かめる)。
export const MD_INLINE = ['**太字**', '*斜体*', '~~取り消し線~~', '`コード`', '[リンク](https://example.com)', 'https://example.com'] as const

export const MD_BLOCKS = [
  '# 見出し\n## 小さい見出し',
  '- 箇条書き\n- 箇条書き',
  '- 箇条書き\n\t- 字下げ',
  '1. 番号付き\n2. 番号付き',
  '- [ ] やること\n- [x] 済んだこと',
  '> 引用',
  '```\nコード\n```',
  '前の行\n\n---\n\n次の行',
] as const
