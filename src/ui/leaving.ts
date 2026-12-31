// 閉じる動きの間だけ残しているもの。押せず、読み上げず、画面に出ているものとして数えない。

/** 残しているものに付ける。画面を移るときの写しにも残さない(app/tabSlide.ts) */
export const LEAVING = { inert: true, 'aria-hidden': true, 'data-leaving': '' } as const

/** 画面に出ているものだけを探す(閉じる途中の行は、もう無いものとする) */
export const shownAll = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.closest('[data-leaving]'))
export const shownOne = (selector: string): HTMLElement | undefined => shownAll(selector)[0]
