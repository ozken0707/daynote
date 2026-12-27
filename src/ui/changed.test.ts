// 「変更しました」の帯: 書いて、シートが下りてから出す。何も変わらなければ出さない
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SyncEngine } from '../sync/engine'
import { showSaved } from './changed'
import { SHEET_CLOSE_MS } from './durations'

vi.mock('./motion', () => ({ motionOK: () => true }))
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const push = vi.fn(async () => {})
const engine = { push } as unknown as SyncEngine

it('シートが下りるまで待って出し、undo を押すと戻して送る', async () => {
  const show = vi.fn()
  const undo = vi.fn(async () => {})
  showSaved(engine, Promise.resolve(undo), show)
  await vi.advanceTimersByTimeAsync(SHEET_CLOSE_MS - 1)
  expect(show).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(show).toHaveBeenCalledWith('変更しました', expect.any(Function))
  show.mock.calls[0][1]()
  await vi.runAllTimersAsync()
  expect(undo).toHaveBeenCalledTimes(1)
  expect(push).toHaveBeenCalledTimes(1)
})

it('何も変わらなければ出さない', async () => {
  const show = vi.fn()
  showSaved(engine, Promise.resolve(null), show)
  await vi.runAllTimersAsync()
  expect(show).not.toHaveBeenCalled()
})
