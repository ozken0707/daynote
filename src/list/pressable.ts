// 押せる所の決まり(role=button・checkbox、Enter・空白でも押せる)。

/** Enter・空白でも押せるようにする */
export function pressable(onPress?: () => void) {
  if (!onPress) return {}
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onPress()
      }
    },
  }
}

/** 選んでいる間の行。全体が1つのチェックボックスになる */
export const checkable = (label: string, { on, press }: { on: boolean; press: () => void }) => ({ ...pressable(press), role: 'checkbox', 'aria-checked': on, 'aria-label': label })
