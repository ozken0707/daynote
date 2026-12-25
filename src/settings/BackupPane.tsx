// backup のページ(設定の storage の行から。Mac の Chrome だけ)。themes と同じく右から入り、‹ で戻る。
// 選ぶ前は説明と choose folder、選んだあとは folder・last backup と、左下に stop。
// 長いときは真ん中だけをスクロールする(上の ‹ と ×、下の段は止めたまま)
import { useEffect } from 'react'
import { backup, useBackup } from '../app/backup'
import { fixWord } from '../backup/plan'
import { failureText, NO_BACKUP_TEXT, savedAt, savedDay, savedNotes, STOPPED_TEXT } from '../backup/text'
import { Calendar } from '../add/parts'
import type { DateStr } from '../model/types'
import type { RestoreControl } from './useRestore'
import { Icon } from '../ui/Icon'
import { showNotice } from '../ui/notice'
import { FieldError } from '../ui/SheetParts'

type Props = { today: DateStr; restore: RestoreControl; onBack: () => void; onClose: () => void; onRestore: () => void }

export function BackupPane({ today, restore, onBack, onClose, onRestore }: Props) {
  const { record, saving, note } = useBackup()
  // 別の窓で保存した分も出す
  useEffect(() => void backup.refresh(), [])
  // 選べる日は、フォルダにある zip から。保存し終えたら読み直す
  const { days, loadDays } = restore
  const folder = record?.folder
  const failure = record?.failure
  useEffect(() => {
    if (!saving) void loadDays()
  }, [folder, failure, saving, loadDays])

  const stop = async () => {
    const undo = await backup.stop()
    showNotice(STOPPED_TEXT, () => void undo())
  }
  const fix = { permission: backup.allow, notFound: backup.choose, other: backup.retry }

  // 隠すのは、フォルダを読めないときだけ。保存に失敗している日こそ、戻したいことが多い
  const showRestore = !!days

  return (
    <div className="st bk">
      <div className="st-head themes">
        <button className="st-back" aria-label="back" onClick={onBack}>
          <Icon name="back" color="sub" />
        </button>
        <div className="st-title">
          <p>backup</p>
        </div>
        <button className="st-close" aria-label="close" onClick={onClose}>
          <Icon name="x" color="sub" />
        </button>
      </div>
      <div className="bk-body">
        {!record ? (
          <>
            <p className="bk-lead">その日に初めて Mac で開いたとき、全部のタスクとメモを zip 1つにして、選んだフォルダへ残します。</p>
            <p className="bk-note">
              書類の中などに daynote-backup のような新しいフォルダを作って選んでください。Google ドライブと同期しているフォルダは避けます。zip は暗号化されません。
            </p>
            <FieldError text={note} />
          </>
        ) : (
          <>
            <section className="st-group">
              <p className="st-label">folder</p>
              <div className="st-row">
                <span className="st-row-text">{record.folder.name}</span>
                {failure?.reason !== 'notFound' && (
                  <button className="st-action" onClick={backup.choose} disabled={saving}>
                    change
                  </button>
                )}
              </div>
            </section>
            <section className={`st-group${showRestore ? '' : ' last'}`}>
              <p className="st-label">last backup</p>
              <div className="st-row">
                <span className={`st-row-text bk-at${failure ? ' warn' : ''}`}>{savedAt(record.lastSavedAt)}</span>
                {saving ? (
                  <span className="st-action" role="status" aria-label="saving">
                    <Icon name="refresh-cw" color="sub" className="busy-icon" />
                  </span>
                ) : (
                  <button className={`st-action${failure ? ' bk-fix' : ''}`} onClick={failure ? fix[failure.reason] : backup.saveNow}>
                    {failure ? fixWord(failure.reason) : 'save now'}
                  </button>
                )}
              </div>
              {failure ? <p className="bk-note warn">{failureText(failure)}</p> : savedNotes(record.last).map((t) => <p key={t} className="bk-note">{t}</p>)}
              <FieldError text={note} />
            </section>
            {days && (
              <section className="st-group last">
                <p className="st-label">restore</p>
                <p className="bk-note">{days.length ? '戻したい日を選ぶと、今と違うものが出ます。' : NO_BACKUP_TEXT}</p>
                {!!days.length && (
                  <Calendar
                    today={today}
                    values={[]}
                    only={days.map((d) => d.day)}
                    start={restore.view?.day.day}
                    onPick={(d) => {
                      restore.pick(d)
                      onRestore()
                    }}
                  />
                )}
              </section>
            )}
          </>
        )}
      </div>
      <div className="bk-foot">
        {record ? (
          <button className="st-action bk-stop" onClick={stop} disabled={saving}>
            stop
          </button>
        ) : (
          <button className="sheet-save bk-choose" onClick={backup.choose}>
            choose folder
          </button>
        )}
      </div>
    </div>
  )
}

/** 設定の storage に出す1行。使えない端末では出さない */
export function BackupRow({ onOpen }: { onOpen: () => void }) {
  const { account, record } = useBackup()
  if (!account) return null
  return (
    <button className="st-row press" onClick={onOpen}>
      <span className="st-row-text">{record ? `Mac / ${record.folder.name}` : 'バックアップの保存先を選ぶ'}</span>
      <span className={`st-row-end${record?.failure ? ' warn' : ''}`}>
        {record?.failure && <Icon name="triangle-alert" color="warn" />}
        {record && savedDay(record.lastSavedAt)}
        <Icon name="chevron-right-thin" color="sub" />
      </span>
    </button>
  )
}
