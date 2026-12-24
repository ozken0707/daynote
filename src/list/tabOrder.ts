// タブの並び。方眼が流れる向きもこの順(今日→week→すべて→メモ)。

export const TABS = ['today', 'week', 'all', 'memo'] as const
export type Tab = (typeof TABS)[number]
