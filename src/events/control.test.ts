// 予定を読むとき: 許可・読めないとき・写し・on と off・ログアウト(どれも作り物)
import { describe, expect, it, vi } from 'vitest'
import type { Range } from './build'
import { createEventsControl, type Copy, type Deps, type Setting } from './control'
import type { Plans } from './google'

const plans = (title = '見本', date = '2026-12-25'): Plans => ({ events: [{ id: title, title, kind: 'allday', first: date, last: date }], holidays: [] })

function setup(p: { setting?: Setting; granted?: boolean; copy?: Copy; ask?: Deps['ask']; read?: (r: Range) => Promise<Plans> } = {}) {
  const box = { setting: p.setting ?? null, granted: p.granted, copy: p.copy, account: 'a' as string | null, logs: [] as string[] }
  const fetchPlans = vi.fn(p.read ?? (async () => plans()))
  const c = createEventsControl({
    store: { get: async () => box.copy, set: async (x) => void (box.copy = x), clear: async () => void (box.copy = undefined) },
    setting: { get: () => box.setting, set: (s) => void (box.setting = s) },
    account: () => box.account,
    granted: () => box.granted,
    ask: p.ask ?? (async () => ((box.granted = true), true)),
    fetchPlans,
    today: () => '2026-12-25',
    log: (m) => box.logs.push(m),
  })
  const titles = () => c.getState().book.dayRows('2026-12-25').map((r) => r.title)
  return { c, box, fetchPlans, titles }
}
const saved = (account = 'a'): Copy => ({ account, base: { ...plans('前の写し'), range: { from: '2026-11-01', to: '2027-04-03' } }, months: {} })

describe('許可', () => {
  it('許可が無ければ黙って読まない(字も出さない)', async () => {
    const s = setup({ granted: false })
    await s.c.read()
    expect(s.fetchPlans).not.toHaveBeenCalled()
    expect([s.c.getState().on, s.c.getState().missing()]).toEqual([false, false])
  })
  it('前に許可した分が返ってきたら、この端末でも on になって読む', async () => {
    const s = setup({ granted: true })
    await s.c.read()
    expect([s.c.getState().on, s.titles()]).toEqual([true, ['見本']])
  })
  it('窓を閉じた・カレンダーだけ外したときは off のまま', async () => {
    for (const ask of [async () => Promise.reject(new Error('popup_closed')), async () => false]) {
      const s = setup({ granted: false, ask })
      await s.c.turnOn()
      expect([s.c.getState().on, s.box.setting, s.fetchPlans.mock.calls.length, s.c.getState().missing()]).toEqual([false, null, 0, false])
    }
  })
  it('許可したら on になって読む', async () => {
    const s = setup({ granted: false })
    await s.c.turnOn()
    expect([s.c.getState().on, s.titles(), s.c.getState().missing()]).toEqual([true, ['見本'], false])
  })
  it('off にした端末では、許可が返ってきても読まない', async () => {
    const s = setup({ setting: 'off', granted: true })
    await s.c.read()
    expect(s.fetchPlans).not.toHaveBeenCalled()
    expect(s.c.getState().on).toBe(false)
  })
})

describe('読めないとき', () => {
  const errors = [new TypeError('Failed to fetch'), new Error('Calendar 401'), new Error('Calendar 403')]
  it('写しがあれば写しを出し、字は出さない', async () => {
    for (const e of errors) {
      const s = setup({ setting: 'on', granted: true, copy: saved(), read: () => Promise.reject(e) })
      await s.c.init()
      await s.c.read()
      expect([s.titles(), s.c.getState().missing()]).toEqual([['前の写し'], false])
    }
  })
  it('写しも無ければ、読めていないと分かる。次に読めたら消える', async () => {
    for (const e of errors) {
      const s = setup({ setting: 'on', granted: true, read: () => Promise.reject(e) })
      expect(s.c.getState().missing()).toBe(false)
      await expect(s.c.read()).resolves.toBeUndefined()
      expect(s.c.getState().missing()).toBe(true)
      s.fetchPlans.mockResolvedValue(plans())
      await s.c.read()
      expect(s.c.getState().missing()).toBe(false)
    }
  })
  it('電波が無くて読みに行けなかったとき', async () => {
    const s = setup({ setting: 'on' })
    s.c.missed()
    expect(s.c.getState().missing()).toBe(true)
    const never = setup()
    never.c.missed()
    expect(never.c.getState().missing()).toBe(false)
  })
  it('ログに予定の名前を入れない', async () => {
    const s = setup({ setting: 'on', granted: true, read: async () => plans('ひみつの予定') })
    await s.c.read()
    s.fetchPlans.mockRejectedValue(new Error('ひみつの予定'))
    await s.c.read()
    expect(s.box.logs.length).toBe(2)
    expect(s.box.logs.join()).not.toContain('ひみつ')
  })
})

describe('写し', () => {
  it('読む前に、写しをすぐ出す', async () => {
    const s = setup({ setting: 'on', copy: saved() })
    await s.c.init()
    expect(s.titles()).toEqual(['前の写し'])
  })
  it('別のアカウントの写しは出さない', async () => {
    const s = setup({ setting: 'on', copy: saved('b') })
    await s.c.init()
    expect(s.titles()).toEqual([])
  })
  it('off とログアウトで写しを消す。途中で読んでいた答えも捨てる', async () => {
    for (const how of ['turnOff', 'clear'] as const) {
      let answer!: (p: Plans) => void
      const s = setup({ setting: 'on', granted: true, copy: saved(), read: () => new Promise((r) => (answer = r)) })
      await s.c.init()
      const reading = s.c.read()
      await s.c[how]()
      answer(plans('遅れて来た'))
      await reading
      expect([s.box.copy, s.titles(), s.box.setting]).toEqual([undefined, [], how === 'turnOff' ? 'off' : null])
    }
  })
})

describe('まだ読んでいない月', () => {
  it('範囲の外の月を開いたら、その月の分だけ読む。中の月では読まない', async () => {
    const s = setup({ setting: 'on', granted: true })
    await s.c.read()
    s.c.view('2027-03')
    expect(s.fetchPlans).toHaveBeenCalledTimes(1)
    s.fetchPlans.mockResolvedValue(plans('先の予定', '2027-05-10'))
    s.c.view('2027-05')
    await vi.waitFor(() => expect(s.c.getState().book.dayRows('2027-05-10')).toHaveLength(1))
    expect(s.fetchPlans).toHaveBeenLastCalledWith({ from: '2027-04-25', to: '2027-06-05' })
    expect(s.titles()).toEqual(['見本'])
    s.c.view('2027-05')
    expect(s.fetchPlans).toHaveBeenCalledTimes(2)
  })
  it('その月だけ読めなければ、その月でだけ分かる', async () => {
    const s = setup({ setting: 'on', granted: true })
    await s.c.read()
    s.fetchPlans.mockRejectedValue(new TypeError('Failed to fetch'))
    s.c.view('2027-05')
    await vi.waitFor(() => expect(s.c.getState().missing('2027-05')).toBe(true))
    expect([s.c.getState().missing(), s.c.getState().missing('2026-12')]).toEqual([false, false])
  })
})
