// 押せる所の決まり(role=button、Enter・空白でも押せる)。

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
