import { describe, expect, it } from 'vitest'
import { addDays, logicalDate } from '../model/dates'
import { backupName, bandFor, bandText, beforeName, dailyBackups, fixWord, freeBeforeName, isBackupSupported, KEEP_COUNT, parseName, removable, shouldTell, suddenDrop, withoutTopFolder } from './plan'

const range = (last: string, n: number) => Array.from({ length: n }, (_, i) => backupName(addDays(last, -i)))

describe('残す数', () => {
  it('30個までは消さず、31個目は消す', () => {
    // 1月30日までの30個はすべて1月
    expect(removable(range('2027-01-30', 30), '2027-01-30')).toEqual([])
    expect(removable(range('2027-01-31', 31), '2027-01-31')).toEqual([backupName('2027-01-01')])
  })
  it('月をまたいだら、古い月は最後の1個だけ残す', () => {
    const names = range('2027-03-10', 100) // 2026-12-01 〜 2027-03-10
    const kept = names.filter((n) => !removable(names, '2027-03-10').includes(n))
    expect(kept).toEqual([...range('2027-03-10', 30), backupName('2027-01-31'), backupName('2026-12-31')])
    expect(kept).toContain(backupName('2027-02-28'))
  })
  it('毎日1つずつ足して消していっても、月ごとに最後の1個が残る', () => {
    let names: string[] = []
    for (let i = 0; i < 400; i++) {
      const day = addDays('2026-01-01', i)
      names.push(backupName(day))
      const drop = removable(names, day)
      names = names.filter((n) => !drop.includes(n))
    }
    expect(names).toHaveLength(KEEP_COUNT + 12) // 2/4 までの30個は1/6から。2026年の12か月分
    expect(names).toContain(backupName('2026-02-28'))
  })
  it('同じ月に1つしか無ければ残す。しばらく開いていなくても、日数では消さない', () => {
    const names = [...range('2026-12-30', 30), backupName('2026-09-14'), backupName('2026-07-02')]
    expect(removable(names, '2027-08-01')).toEqual([])
  })
  it('自分のものでない名前は消さない', () => {
    const others = ['daynote-2020-01-01 2.zip', 'daynote-2020-13-01.zip', 'daynote-2020-02-31.zip', 'my-daynote-2020-01-01.zip', 'daynote-2020-01-01.zip.txt', 'daynote-2020-01-01-before-9999.zip', 'knowledge-sources-auto-2020-01-01.json', 'メモ.txt']
    expect(removable([...others, ...range('2027-03-10', 60)], '2027-03-10').some((n) => others.includes(n))).toBe(false)
    expect(others.map(parseName).every((n) => n === null)).toBe(true)
  })
  it('別名の zip は30日たったら消し、30個には数えない', () => {
    const names = [...range('2027-01-30', 30), beforeName('2027-01-01', '2114'), beforeName('2026-12-31', '2114'), beforeName('2026-12-30', '0905')]
    expect(removable(names, '2027-01-30')).toEqual([beforeName('2026-12-30', '0905')])
    expect(dailyBackups(names)).toHaveLength(30)
  })
})

describe('名前', () => {
  it('朝4時で日が変わる', () => {
    expect(backupName(logicalDate(new Date('2026-12-25T03:59:59+09:00')))).toBe('daynote-2026-12-24.zip')
    expect(backupName(logicalDate(new Date('2026-12-25T04:00:00+09:00')))).toBe('daynote-2026-12-25.zip')
  })
  it('別名は時計の時刻。同じ分にもうあれば次の分', () => {
    const at = new Date('2026-12-24T21:14:30+09:00')
    expect(freeBeforeName(at, [])).toBe('daynote-2026-12-24-before-2114.zip')
    expect(freeBeforeName(at, ['daynote-2026-12-24-before-2114.zip'])).toBe('daynote-2026-12-24-before-2115.zip')
    expect(freeBeforeName(new Date('2026-12-25T01:05:00+09:00'), [])).toBe('daynote-2026-12-24-before-0105.zip')
  })
})

describe('急に減った', () => {
  it('1割以上かつ10件以上のときだけ', () => {
    expect(suddenDrop(90, [100])).toBe(10)
    expect(suddenDrop(91, [100])).toBe(0)
    expect(suddenDrop(185, [200])).toBe(0) // 15件だが1割に届かない
    expect(suddenDrop(2, [11, 5])).toBe(0) // 9件
    expect(suddenDrop(50, [])).toBe(0)
    expect(suddenDrop(20, [100, 20, 20])).toBe(80) // 一番多かった回とくらべる
  })
})

describe('帯', () => {
  const lost = { reason: 'notFound', message: 'フォルダが見つかりません' } as const
  it('許可切れはその日、ほかは3日目', () => {
    expect(shouldTell({ failure: { reason: 'permission', message: '' }, failedDays: ['2026-12-24'] })).toBe(true)
    expect(shouldTell({ failure: lost, failedDays: ['2026-12-23', '2026-12-24'] })).toBe(false)
    expect(shouldTell({ failure: lost, failedDays: ['2026-12-22', '2026-12-23', '2026-12-24'] })).toBe(true)
    expect(shouldTell({ failure: null, failedDays: [] })).toBe(false)
    expect(shouldTell(null)).toBe(false)
  })
  it('文とボタン', () => {
    expect(bandText(bandFor({ reason: 'permission', message: 'x' }, 5))).toBe('Chrome の許可が切れて、バックアップが止まっています')
    expect(bandText(bandFor(lost, 3))).toBe('3日続けてバックアップできていません。フォルダが見つかりません')
    expect(bandText(bandFor(lost, 5))).toBe('5日続けてバックアップできていません。フォルダが見つかりません')
    expect((['permission', 'notFound', 'other'] as const).map(fixWord)).toEqual(['allow', 'choose', 'retry'])
  })
})

describe('保存先を選べる端末', () => {
  const chrome = { mobile: false, platform: 'macOS', brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }] }
  it('Mac の Chrome だけ', () => {
    expect(isBackupSupported({ hasPicker: true, maxTouchPoints: 0, uaData: chrome })).toBe(true)
    expect(isBackupSupported({ hasPicker: false, maxTouchPoints: 0, uaData: chrome })).toBe(false)
    expect(isBackupSupported({ hasPicker: true, maxTouchPoints: 5, uaData: { ...chrome, mobile: true, platform: 'Android' } })).toBe(false)
    // Android の「パソコン版サイト」・iPad・ほかのブラウザ
    expect(isBackupSupported({ hasPicker: true, maxTouchPoints: 5, uaData: { ...chrome, platform: 'Linux' } })).toBe(false)
    expect(isBackupSupported({ hasPicker: false, maxTouchPoints: 5 })).toBe(false)
    expect(isBackupSupported({ hasPicker: true, maxTouchPoints: 0, uaData: { ...chrome, platform: 'Windows' } })).toBe(false)
    expect(isBackupSupported({ hasPicker: true, maxTouchPoints: 0, uaData: { ...chrome, brands: [{ brand: 'Microsoft Edge' }] } })).toBe(false)
  })
})

describe('Finder で作り直した zip', () => {
  it('全部を包む1段だけ外す', () => {
    const f = (...p: string[]) => p.map((path) => ({ path }))
    expect(withoutTopFolder(f('daynote-2026-12-24/focus.md', 'daynote-2026-12-24/tasks/a.md'))).toEqual(f('focus.md', 'tasks/a.md'))
    expect(withoutTopFolder(f('focus.md', 'tasks/a.md'))).toEqual(f('focus.md', 'tasks/a.md'))
    expect(withoutTopFolder(f('tasks/a.md', 'tasks/b.md'))).toEqual(f('tasks/a.md', 'tasks/b.md'))
  })
})
