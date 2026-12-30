// 追加シートと詳細シートで同じ並びの行(do date・progress・deadline、repeat の行、area & theme、memo)。中身は TaskForm で持つ。
import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { DateStr, Kind, Section } from '../model/types'
import { KINDS, SECTIONS, TIERS, WEEKDAYS } from '../model/types'
import { kindAllowed } from '../model/kind'
import type { SyncEngine } from '../sync/engine'
import { addTheme, themesOf } from '../sync/ops'
import { pickArea, pickDo, pickDue, pickProgress, pickSection, pickTheme, themeChips, toggle, toggleDay, type TaskForm } from './form'
import { Chip, DateChips, Line, ThemeChips, TimeChip } from './parts'
import type { FormErrors } from '../detail/form'
import { FieldError } from '../ui/SheetParts'
import { grow, progressedText } from './text'

type FieldProps = { form: TaskForm; setForm: Dispatch<SetStateAction<TaskForm>> }

/**
 * do date・progress・deadline の行。カレンダーは1つずつ開く。progress は何日でも選べ、do の日は選べない。
 * progressed: 進めた日(詳細シートだけ)。progress の行の下に小さく1行で、新しい順に出す(入らない古い分は CSS で …)
 */
export function DateLines({ form, setForm, today, progressed }: FieldProps & { today: DateStr; progressed?: DateStr[] }) {
  const [calendar, setCalendar] = useState<'do' | 'progress' | 'due' | null>(null)
  const row = (which: 'do' | 'progress' | 'due') => {
    const pick = { do: pickDo, progress: pickProgress, due: pickDue }[which]
    return (
      <DateChips
        today={today}
        values={[form[which] ?? []].flat()}
        locked={which === 'progress' && form.do ? [form.do] : undefined}
        onPick={(d) => setForm((f) => pick(f, d))}
        calendarOpen={calendar === which}
        onToggleCalendar={() => setCalendar((c) => (c === which ? null : which))}
      />
    )
  }
  return (
    <>
      <Line icon="row-calendar" name="do date">
        {row('do')}
      </Line>

      <Line icon="chevrons-right" name="progress">
        {row('progress')}
        {!!progressed?.length && <p className="add-progressed">{progressedText(progressed)}</p>}
      </Line>

      <Line icon="flag" name="deadline">
        {row('due')}
        {form.due && <TimeChip value={form.due_time} onChange={(t) => setForm((f) => ({ ...f, due_time: t }))} />}
      </Line>
    </>
  )
}

/** 見出しを選んだときの説明。weekly・hobbies は Figma の文、everyday・other は仮 */
const SECTION_HINT: Record<Section, string> = {
  everyday: '毎日出ます。',
  weekly: '選んだ曜日に出ます。',
  hobbies: '曜日は決めず、週の目標時間で進めます。',
  other: '曜日は決めず、余裕があるときにやるものとして出ます。',
}

/** repeat の行(見出し・曜日)と、hobbies の中の行(target・goal・tier) */
/** errors: 詳細シートで save を押して足りなかった欄(曜日・目標時間)。その欄のすぐ下に出す */
export function RepeatFields({ form, setForm, errors = {} }: FieldProps & { errors?: FormErrors }) {
  return (
    <>
      <Line icon="repeat" name="repeat">
        <div className="add-chips">
          {SECTIONS.map((sec) => (
            // 必須なので、もう一度押しても外れない
            <Chip key={sec} on={form.section === sec} onClick={() => setForm((f) => pickSection(f, sec))} label={sec} />
          ))}
        </div>
        {form.section && <p className="add-hint">{SECTION_HINT[form.section]}</p>}
        {form.section === 'weekly' && (
          <div className="add-chips">
            {WEEKDAYS.map((d) => (
              <Chip key={d} on={form.days.includes(d)} onClick={() => setForm((f) => ({ ...f, days: toggleDay(f.days, d) }))} label={d} />
            ))}
          </div>
        )}
        {form.section === 'weekly' && <FieldError text={errors.days} />}
      </Line>
      {form.section === 'hobbies' && (
        <div className="add-inner add-inner-rows">
          <div className="add-line">
            <p className="add-inner-name">target</p>
            <label className="add-target">
              <input
                className="add-target-input"
                inputMode="decimal"
                aria-label="target hours per week"
                value={form.targetHours}
                size={Math.max(1, form.targetHours.length)}
                onChange={(e) => setForm((f) => ({ ...f, targetHours: e.target.value }))}
              />
              <span className="add-target-unit">時間</span>
            </label>
          </div>
          <FieldError text={errors.target} />
          <div className="add-line">
            <p className="add-inner-name">goal</p>
            <input
              className="add-line-input"
              placeholder="任意(例: 1曲通して弾けるように)"
              aria-label="goal"
              value={form.goal}
              onChange={(e) => setForm((f) => ({ ...f, goal: e.target.value }))}
            />
          </div>
          <div className="add-line">
            <p className="add-inner-name">tier</p>
            <div className="add-chips">
              {TIERS.map((t) => (
                <Chip key={t} on={form.tier === t} onClick={() => setForm((f) => ({ ...f, tier: t }))} label={t} />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** area & theme(task でエリアが university・study なら kind も)。テーマの最後の「+ new」で、そのエリアにテーマを作る */
export function AreaThemeLine({ form, setForm, engine, withKind }: FieldProps & { engine: SyncEngine; withKind: boolean }) {
  const themes = themesOf(engine)
  const chips = themeChips(themes, form.area)
  return (
    <Line icon="tag" name="area & theme">
      <div className="add-inner">
        <p className="add-inner-name">area</p>
        <div className="add-chips">
          {themes.order.map((a) => (
            <Chip key={a} on={form.area === a} onClick={() => setForm((f) => pickArea(f, a, themes))} label={a} />
          ))}
        </div>

        {(chips.length > 0 || form.area) && (
          <>
            <p className="add-inner-name">theme</p>
            <ThemeChips
              chips={chips}
              area={form.area}
              theme={form.theme}
              onPick={(area, name) => setForm((f) => pickTheme(f, area, name))}
              onCreate={async (name) => {
                const area = form.area
                if (!area) return
                const made = await addTheme(engine, area, name)
                if (made) setForm((f) => ({ ...f, area, theme: made }))
                // 追加・保存しないで閉じても、作ったテーマはドライブへ送る
                engine.push().catch((e) => console.error(e))
              }}
            />
          </>
        )}

        {withKind && kindAllowed(form.area) && (
          // 追加シートで task と repeat を替えたとき、ほかの項目と同じく薄くなって入れ替わる(useModeSwap.ts)
          <div className="add-swap add-kind">
            <p className="add-inner-name">kind</p>
            <div className="add-chips">
              {KINDS.map((k: Kind) => (
                <Chip key={k} on={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: toggle(f.kind, k) }))} label={k} />
              ))}
            </div>
          </div>
        )}
      </div>
    </Line>
  )
}

/** 種類だけの行(子タスクの詳細。エリア・テーマは親と同じなので出さない) */
export function KindLine({ form, setForm }: FieldProps) {
  return (
    <Line icon="tag" name="kind">
      <div className="add-chips">
        {KINDS.map((k: Kind) => (
          <Chip key={k} on={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: toggle(f.kind, k) }))} label={k} />
        ))}
      </div>
    </Line>
  )
}

/** memo。中身に合わせて伸びる(開いたときも中身の高さにする) */
export function MemoLine({ form, setForm }: FieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => grow(ref.current), [])
  return (
    <Line icon="text" name="memo">
      <textarea
        ref={ref}
        className="add-memo"
        placeholder="メモ"
        value={form.body}
        onChange={(e) => {
          setForm((f) => ({ ...f, body: e.target.value }))
          grow(e.currentTarget)
        }}
      />
    </Line>
  )
}
