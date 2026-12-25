// 「戻す」の画面(backup のページで日を選ぶと右から入る)。その日のバックアップと今で違うものだけを並べ、選んだものだけを戻す。
// 選ぶ印は丸(daynote の四角は完了の意味なので使わない)。何を並べるかは src/backup/diff.ts が決める
import type { DiffField, DiffRow, DiffSection } from '../backup/diff'
import { busyText, dayTitle, sectionText } from '../backup/text'
import { Fold } from '../ui/Fold'
import { Icon } from '../ui/Icon'
import { FieldError } from '../ui/SheetParts'
import { rowsLeft, type RestoreControl, type RestoreView } from './useRestore'

type Props = { control: RestoreControl; onBack: () => void; onClose: () => void }

export function RestorePane({ control, onBack, onClose }: Props) {
  const { view } = control
  if (!view) return null
  const { diff, day, busy, done } = view
  const left = rowsLeft(view)
  const count = left.filter((r) => view.picked.has(r.id)).length

  return (
    <div className="st bk rs">
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack} disabled={busy}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>{dayTitle(day.day)}</p>
          {diff && <p className="rs-count">今と違うもの {left.length}件</p>}
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="bk-body rs-body">
        {day.zips.length > 1 && (
          <div className="st-seg rs-times" role="radiogroup" aria-label="time">
            {day.zips.map((z) => (
              <button key={z.name} role="radio" aria-checked={z.name === view.name} className={`st-seg-item${z.name === view.name ? ' on' : ''}`} onClick={() => control.pickZip(z.name)} disabled={busy}>
                {z.time}
              </button>
            ))}
          </div>
        )}
        {!diff && !view.error && (
          <p className="rs-loading" role="status" aria-label="loading">
            <Icon name="refresh-cw" color="sub" className="busy-icon" />
          </p>
        )}
        {!diff && <FieldError text={view.error} />}
        {diff && !left.length && <p className="bk-note rs-same">今と同じです。戻すものはありません。</p>}
        {diff?.sections.map((s) => <Section key={`${s.kind}${s.at ?? ''}`} section={s} view={view} control={control} />)}
        {!!diff?.added && <p className="rs-end">このあと足した{diff.added}件は、消さずに残します。</p>}
        {!!diff?.broken && <p className="rs-end">zip の中の読めないファイル{diff.broken}件は、くらべていません。</p>}
      </div>
      {diff && (
        <div className="bk-foot">
          {busy ? (
            <p className="rs-state">{busyText(!!view.undoing, view.progress)}</p>
          ) : done && !count ? (
            <p className="rs-state did" role="status">
              {done.count}件を戻しました
              <button className="rs-undo" onClick={done.undo}>
                undo
              </button>
            </p>
          ) : view.error ? (
            <FieldError text={view.error} />
          ) : (
            <p className="rs-state">{count ? `${count}件を選択` : left.length ? '戻すものを選びます' : ''}</p>
          )}
          {busy && (
            <span className="rs-busy" role="status" aria-label="restoring">
              <Icon name="refresh-cw" color="sub" className="busy-icon" />
            </span>
          )}
          <button className="sheet-save rs-restore" onClick={control.restore} disabled={!count || busy}>
            restore
          </button>
        </div>
      )}
    </div>
  )
}

function Section({ section, view, control }: { section: DiffSection; view: RestoreView; control: RestoreControl }) {
  const rows = section.rows.filter((r) => !view.gone.has(r.id))
  if (!rows.length) return null
  const { name, note } = sectionText(section, rows.length)
  const free = rows.filter((r) => !r.blocked).map((r) => r.id)
  const all = free.every((id) => view.picked.has(id))
  // ふだんの完了はたたんでおく。まとめて閉じた分は、最初から開いておく(diff.ts が決める)
  const folds = section.kind === 'closed'
  const id = section.at ?? section.kind
  const open = !folds || view.turned.has(id) === !!section.folded
  const list = rows.map((r) => <Row key={r.id} row={r} view={view} control={control} />)
  return (
    <section>
      <div className="rs-head">
        {folds ? (
          <button className="rs-fold" aria-expanded={open} onClick={() => control.toggle('turned', [id])}>
            <h4>{name}</h4>
            <p>{note}</p>
            <span className={`rs-chevron${open ? '' : ' shut'}`}>
              <Icon name="chevron-down" color="faint" />
            </span>
          </button>
        ) : (
          <>
            <h4>{name}</h4>
            <p>{note}</p>
          </>
        )}
        {open && !!free.length && (
          <button className="st-action rs-all" onClick={() => control.toggle('picked', free, !all)} disabled={view.busy}>
            {all ? 'none' : 'all'}
          </button>
        )}
      </div>
      {folds ? <Fold open={open}>{list}</Fold> : list}
    </section>
  )
}

/** 違う項目: due 今 3/26、戻すと 3/19 */
const Fields = ({ list }: { list?: DiffField[] }) =>
  list?.map((f) => (
    <span key={f.label} className="rs-diff">
      <span className="rs-label">{f.label}</span> 今 {f.now}、戻すと <b>{f.then}</b>
    </span>
  ))

function Row({ row, view, control }: { row: DiffRow; view: RestoreView; control: RestoreControl }) {
  const on = view.picked.has(row.id)
  const open = view.open.has(row.id)
  return (
    <div className={`rs-item${on ? ' on' : ''}${view.fading.has(row.id) ? ' fading' : ''}`}>
      <div className="rs-row">
        <button className="rs-pick" aria-pressed={on} onClick={() => control.toggle('picked', [row.id])} disabled={!!row.blocked}>
          <Icon name={on ? 'circle-check' : 'circle'} color={on ? 'ink' : 'faint'} />
          <span className="rs-text">
            <span className="rs-name">{row.title}</span>
            {row.blocked ? (
              <span className="rs-diff warn">{row.blocked}</span>
            ) : (
              <>
                {row.note && <span className="rs-diff">{row.note}</span>}
                <Fields list={row.fields} />
                {row.kids && <span className="rs-diff">{row.kids.only ? `子 ${row.kids.count}件` : `子 ${row.kids.count}件も一緒に`}</span>}
              </>
            )}
          </span>
        </button>
        {!row.blocked && !!row.details.length && (
          <button className="rs-see" aria-label="中身を見る" aria-expanded={open} onClick={() => control.toggle('open', [row.id])}>
            <span className={`rs-chevron${open ? ' up' : ''}`}>
              <Icon name="chevron-down" color="sub" />
            </span>
          </button>
        )}
      </div>
      <Fold open={open}>
        <div className="rs-details">
          {row.details.map((d, i) => (
            <div key={i} className="rs-detail">
              {d.title && (
                <div className="rs-kid">
                  <p className="rs-name">{d.title}</p>
                  {d.note && <p className="rs-diff">{d.note}</p>}
                  <Fields list={d.fields} />
                </div>
              )}
              {d.now !== undefined && (
                <div className="rs-side">
                  <small>今</small>
                  {d.now || 'なし'}
                </div>
              )}
              {d.then !== undefined && (
                <div className="rs-side then">
                  <small>戻すと</small>
                  {d.then || 'なし'}
                </div>
              )}
            </div>
          ))}
        </div>
      </Fold>
    </div>
  )
}
