// たためる見出しの下(今日の focus、すべての soon・someday・repeats、week の no day)。動きは useFold.ts。
import { memo, type HTMLAttributes, type ReactNode } from 'react'
import { LEAVING } from '../ui/leaving'
import type { Fold } from './useFold'

/** 閉じる間は、前の中身を描き直さない(押した時点の形のまま縮める。長い一覧でも、押してすぐ動き出す) */
const Kept = memo(
  function Kept({ children }: { keep: boolean; children: ReactNode }) {
    return children
  },
  (_, next) => next.keep,
)

type Props = { fold: Fold; /** たたんだときの1行 */ line?: ReactNode; children: ReactNode } & HTMLAttributes<HTMLDivElement>

export function FoldBody({ fold: { closed, moving, bodyRef }, line, children, className, ...rest }: Props) {
  return (
    <div ref={bodyRef} className={`${className} fold-body`} {...rest}>
      {(!closed || moving) && (
        <div className="fold-inside" {...(closed && LEAVING)}>
          <Kept keep={closed}>{children}</Kept>
        </div>
      )}
      {line && (closed || moving) && (
        <div className="fold-line" {...(!closed && LEAVING)}>
          {line}
        </div>
      )}
    </div>
  )
}
