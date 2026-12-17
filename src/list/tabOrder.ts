// タブの並び。方眼が流れる向きもこの順(今日→すべて→メモ)。

export const TABS = ['today', 'all', 'memo'] as const
export type Tab = (typeof TABS)[number]
