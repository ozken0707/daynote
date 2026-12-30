// メモの四角を押した行の印: 印がある間だけ、チェック・線・色が動く(仕様書「押したときに開く・閉じる」)。
// 印は押した所でだけ付けるので、メモを開いたとき・同期で済みに変わったときは動かない。

/** 押した行の字。行の番号は、上の行が増えると別の行を指すので、字も合わせて見る */
export type CheckMark = { task: string } | null

/** 四角を押した。動かさない設定なら印を付けない */
export const pressCheck = (task: string, moves: boolean): CheckMark => (moves ? { task } : null)

/** いまの行に印があるか。押した後で行の字が外から変わったら、別の行なので動かさない */
export const isMarked = (mark: CheckMark, task: string) => mark?.task === task
