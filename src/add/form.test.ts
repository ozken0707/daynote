import { describe, expect, it } from 'vitest'
import type { Themes } from '../model/types'
import {
  canGoPrevMonth,
  canSubmit,
  defaultDo,
  newEventUrl,
  emptyForm,
  isCalendarDate,
  isCommitEnter,
  isSelectableDay,
  monthGrid,
  pickArea,
  pickDo,
  pickDue,
  pickProgress,
  pickPriority,
  pickSection,
  pickTheme,
  shiftMonth,
  themeChips,
  targetMinutes,
  toggle,
  toggleDay,
  toNewRepeat,
  toNewTask,
} from './form'

const THEMES: Themes = { university: ['複素解析', '論理回路'], study: [], hobby: ['ギター'], life: [], order: ['university', 'study', 'hobby', 'life'] }

describe('最初の値', () => {
  it('今日画面から開くとやる日は今日、メモ画面からは空。priority は soon', () => {
    expect(emptyForm('2026-12-17')).toMatchObject({ mode: 'task', title: '', do: '2026-12-17', priority: 'soon', body: '' })
    expect(emptyForm().do).toBeUndefined()
  })
  it('今日画面でほかの日を見ているときは、やる日はその日', () => {
    expect(defaultDo('today', '2026-12-17')).toBe('2026-12-17')
    expect(defaultDo('today', '2026-12-19')).toBe('2026-12-19')
    expect(defaultDo('memo', '2026-12-19')).toBeUndefined()
    expect(defaultDo('week', '2026-12-19')).toBeUndefined()
    expect(emptyForm(defaultDo('today', '2026-12-19')).do).toBe('2026-12-19')
  })
  it('カレンダーから足すときは選んでいる日。過ぎた日なら空', () => {
    const today = '2026-12-25'
    expect(defaultDo('calendar', today, today)).toBe(today)
    expect(defaultDo('calendar', '2026-12-28', today)).toBe('2026-12-28')
    expect(defaultDo('calendar', '2026-12-24', today)).toBeUndefined()
    // 前後の月の日
    expect(defaultDo('calendar', '2027-01-02', today)).toBe('2027-01-02')
    expect(defaultDo('calendar', '2026-11-30', today)).toBeUndefined()
  })
  it('名前が空なら追加できない', () => {
    expect(canSubmit(emptyForm())).toBe(false)
    expect(canSubmit({ ...emptyForm(), title: '   ' })).toBe(false)
    expect(canSubmit({ ...emptyForm(), title: 'a' })).toBe(true)
  })
})

describe('チップ', () => {
  it('もう一度押すと外れる', () => {
    expect(toggle(undefined, 'exam')).toBe('exam')
    expect(toggle('exam', 'exam')).toBeUndefined()
    expect(toggle('exam', 'assignment')).toBe('assignment')
  })
  it('priority は必須なので外れない', () => {
    const f = pickPriority(emptyForm(), 'soon')
    expect(f.priority).toBe('soon')
    expect(pickPriority(f, 'someday').priority).toBe('someday')
  })
  it('締切を外すと時刻も外れる', () => {
    let f = pickDue(emptyForm(), '2026-12-24')
    f = { ...f, due_time: '13:00' }
    expect(pickDue(f, '2026-12-25')).toMatchObject({ due: '2026-12-25', due_time: '13:00' })
    const off = pickDue(f, '2026-12-24')
    expect(off.due).toBeUndefined()
    expect(off.due_time).toBeUndefined()
  })
})

describe('エリアとテーマ', () => {
  it('テーマを選ぶとエリアが自動で付く。もう一度押すとテーマだけ外れる', () => {
    const f = pickTheme(emptyForm(), 'hobby', 'ギター')
    expect(f).toMatchObject({ area: 'hobby', theme: 'ギター' })
    const off = pickTheme(f, 'hobby', 'ギター')
    expect(off.area).toBe('hobby')
    expect(off.theme).toBeUndefined()
  })
  it('エリアだけも選べる。違うエリアにするとテーマは外れる', () => {
    const f = pickArea(emptyForm(), 'university', THEMES)
    expect(f).toMatchObject({ area: 'university' })
    const g = pickTheme(f, 'university', '複素解析')
    expect(pickArea(g, 'life', THEMES)).toMatchObject({ area: 'life', theme: undefined })
  })
  it('エリアをもう一度押すと、エリアもテーマも外れる(no area のチップは無い)', () => {
    const g = pickTheme(emptyForm(), 'university', '複素解析')
    expect(pickArea(g, 'university', THEMES)).toMatchObject({ area: undefined, theme: undefined })
  })
  it('出すテーマ: エリアを選んでいればそのエリアだけ、なければ全部', () => {
    expect(themeChips(THEMES, 'university').map((c) => c.name)).toEqual(['複素解析', '論理回路'])
    expect(themeChips(THEMES)).toEqual([
      { area: 'university', name: '複素解析' },
      { area: 'university', name: '論理回路' },
      { area: 'hobby', name: 'ギター' },
    ])
  })
})

describe('エリアの順', () => {
  it('テーマのチップは themes.yaml のエリアの順、その中はテーマの並びの順', () => {
    const t: Themes = { ...THEMES, study: ['TOEIC'], order: ['hobby', 'study', 'university', 'life'] }
    expect(themeChips(t).map((c) => c.name)).toEqual(['ギター', 'TOEIC', '複素解析', '論理回路'])
  })
})

describe('送る形', () => {
  it('kind はエリアが university・study のときだけ送る', () => {
    const f = { ...emptyForm('2026-12-17'), title: 'a', kind: 'exam' as const }
    expect(toNewTask({ ...f, area: 'university' }).kind).toBe('exam')
    expect(toNewTask({ ...f, area: 'study' }).kind).toBe('exam')
    expect(toNewTask({ ...f, area: 'hobby' }).kind).toBeUndefined()
    expect(toNewTask({ ...f, area: 'life' }).kind).toBeUndefined()
    expect(toNewTask(f).kind).toBeUndefined()
  })
  it('名前の前後の空白を除き、締切がなければ時刻は送らない', () => {
    const f = { ...emptyForm('2026-12-17'), title: ' a ', due_time: '13:00' }
    expect(toNewTask(f)).toMatchObject({ title: 'a', do: '2026-12-17', priority: 'soon', due_time: undefined })
  })
})

describe('カレンダー', () => {
  it('日曜始まり。2026年12月は火曜の1日から', () => {
    const g = monthGrid(2026, 12)
    expect(g[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    expect(g).toHaveLength(5)
    expect(g[4]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null])
  })
  it('2月(うるう年でない)は28日まで', () => {
    expect(monthGrid(2027, 2).flat().filter(Boolean)).toHaveLength(28)
  })
  it('今日より前の日は選べない。今日からは選べる', () => {
    expect(isSelectableDay('2026-12-16', '2026-12-17')).toBe(false)
    expect(isSelectableDay('2026-11-30', '2026-12-17')).toBe(false)
    expect(isSelectableDay('2026-12-17', '2026-12-17')).toBe(true)
    expect(isSelectableDay('2027-01-01', '2026-12-17')).toBe(true)
  })
  it('今月より前の月へは戻れない', () => {
    expect(canGoPrevMonth(2026, 12, '2026-12-17')).toBe(false)
    expect(canGoPrevMonth(2027, 1, '2026-12-17')).toBe(true)
    expect(canGoPrevMonth(2026, 11, '2026-12-17')).toBe(false)
  })
  it('月をまたぐ', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual([2027, 1])
    expect(shiftMonth(2027, 1, -1)).toEqual([2026, 12])
  })
  it('today / tomorrow 以外の日ならカレンダーのボタンにその日を出す', () => {
    expect(isCalendarDate('2026-12-17', '2026-12-17')).toBe(false)
    expect(isCalendarDate('2026-12-18', '2026-12-17')).toBe(false)
    expect(isCalendarDate('2026-12-24', '2026-12-17')).toBe(true)
    expect(isCalendarDate(undefined, '2026-12-17')).toBe(false)
  })
})

describe('Enter', () => {
  const ev = (o: { key?: string; isComposing?: boolean; keyCode?: number; shiftKey?: boolean }) => ({
    key: o.key ?? 'Enter',
    shiftKey: o.shiftKey,
    nativeEvent: { isComposing: o.isComposing, keyCode: o.keyCode },
  })
  it('日本語の変換を確定する Enter では追加しない', () => {
    expect(isCommitEnter(ev({}))).toBe(true)
    expect(isCommitEnter(ev({ isComposing: true }))).toBe(false)
    expect(isCommitEnter(ev({ keyCode: 229 }))).toBe(false)
    expect(isCommitEnter(ev({ shiftKey: true }))).toBe(false)
    expect(isCommitEnter(ev({ key: 'a' }))).toBe(false)
  })
})

describe('repeat', () => {
  const base = { ...emptyForm('2026-12-17'), mode: 'repeat' as const, title: '筋トレ' }
  it('見出しを選ぶまで追加できない。weekly は曜日が1つ以上、hobbies は目標時間が要る', () => {
    expect(canSubmit(base)).toBe(false)
    expect(canSubmit({ ...base, section: 'everyday' })).toBe(true)
    expect(canSubmit({ ...base, section: 'other' })).toBe(true)
    expect(canSubmit({ ...base, section: 'weekly' })).toBe(false)
    expect(canSubmit({ ...base, section: 'weekly', days: ['tue'] })).toBe(true)
    expect(canSubmit({ ...base, section: 'hobbies' })).toBe(false)
    expect(canSubmit({ ...base, section: 'hobbies', targetHours: '3' })).toBe(true)
    expect(canSubmit({ ...base, title: ' ', section: 'everyday' })).toBe(false)
  })
  it('hobbies を選ぶと、エリアが空なら hobby が入る。別のエリアならそのまま。あとから変えられる', () => {
    const f = pickSection(base, 'hobbies')
    expect(f).toMatchObject({ section: 'hobbies', area: 'hobby' })
    expect(pickArea(f, 'life', THEMES)).toMatchObject({ area: 'life' })
    expect(pickSection({ ...base, area: 'university' }, 'hobbies').area).toBe('university')
    expect(pickSection(base, 'weekly').area).toBeUndefined()
    // hobby を外したあと別の見出しを経てまた hobbies にしたら、空なのでまた入る
    expect(pickSection(pickArea(pickArea(f, 'life', THEMES), 'life', THEMES), 'hobbies').area).toBe('hobby')
  })
  it('区分は最初 main', () => {
    expect(emptyForm().tier).toBe('main')
  })
  it('曜日はいくつでも選べ、もう一度押すと外れる。並びは mon〜sun', () => {
    let d = toggleDay([], 'sun')
    d = toggleDay(d, 'tue')
    expect(d).toEqual(['tue', 'sun'])
    expect(toggleDay(d, 'sun')).toEqual(['tue'])
  })
  it('週の目標は時間で打ち、分にする', () => {
    expect(targetMinutes('3')).toBe(180)
    expect(targetMinutes('1.5')).toBe(90)
    expect(targetMinutes('２')).toBe(120)
    expect(targetMinutes(' 0 ')).toBeNull()
    expect(targetMinutes('')).toBeNull()
    expect(targetMinutes('abc')).toBeNull()
    expect(targetMinutes('-1')).toBeNull()
  })
  it('送る形', () => {
    const f = { ...base, section: 'hobbies' as const, targetHours: '3', goal: '1曲', tier: 'sub' as const, area: 'hobby' as const, theme: 'ギター' }
    expect(toNewRepeat(f)).toMatchObject({ title: '筋トレ', section: 'hobbies', target_min: 180, goal: '1曲', tier: 'sub', area: 'hobby', theme: 'ギター' })
  })
})

describe('進める日', () => {
  it('最初は空。何日でも選べ、もう一度押すと外れる。並びは古い順', () => {
    const a = pickProgress(pickProgress(emptyForm('2026-12-24'), '2026-12-30'), '2026-12-26')
    expect(emptyForm('2026-12-24').progress).toEqual([])
    expect(a.progress).toEqual(['2026-12-26', '2026-12-30'])
    expect(pickProgress(a, '2026-12-26').progress).toEqual(['2026-12-30'])
  })
  it('やる日と同じ日は選べず、やる日に選んだ日は進める日から外れる', () => {
    const a = pickProgress(emptyForm('2026-12-24'), '2026-12-24')
    expect(a.progress).toEqual([])
    const b = pickDo(pickProgress(a, '2026-12-26'), '2026-12-26')
    expect([b.do, b.progress]).toEqual(['2026-12-26', []])
    // やる日を外しただけなら進める日はそのまま
    expect(pickDo(pickProgress(a, '2026-12-26'), '2026-12-24')).toMatchObject({ do: undefined, progress: ['2026-12-26'] })
  })
  it('足すタスクに入る。空なら書かない', () => {
    expect(toNewTask({ ...emptyForm(), title: 'a' }).progress).toBeUndefined()
    expect(toNewTask({ ...emptyForm(), title: 'a', progress: ['2026-12-26'] }).progress).toEqual(['2026-12-26'])
  })
})

describe('event ↗ の開く先', () => {
  it('カレンダーで選んでいる日を、終わりを次の日にして渡す(月末・年末も)', () => {
    const base = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
    expect(newEventUrl()).toBe(base)
    expect(newEventUrl('2026-12-29')).toBe(`${base}&dates=20261229/20261230`)
    expect(newEventUrl('2026-12-31')).toBe(`${base}&dates=20261231/20270101`)
  })
})
