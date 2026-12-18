// repeat を消して「元に戻す」: ドライブへ消す途中・消し終えたあと・送る前のどの時点で戻しても、戻ったまま残る
import { describe, expect, it } from 'vitest'
import { SyncEngine } from './engine'
import { FakeDrive } from './fakeRemote'
import { addRepeat, deleteRepeat, repeatsOf, restoreRepeat } from './ops'
import { MemoryStore } from './store'

const NOW = new Date('2026-12-18T10:00:00+09:00')

async function setup() {
  const drive = new FakeDrive()
  const e = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e.init()
  await e.sync()
  await addRepeat(e, { title: 'ギター', section: 'hobbies', target_min: 120, tier: 'main' }, NOW, 'r1')
  await e.push()
  return { drive, e }
}

/** もう1台で一から読んだときの repeat */
async function otherDevice(drive: FakeDrive) {
  const e2 = new SyncEngine(new MemoryStore(), drive, { now: () => NOW })
  await e2.init()
  await e2.sync()
  return repeatsOf(e2).map((r) => r.title)
}

describe('repeat を消して元に戻す', () => {
  it('ドライブのゴミ箱へ送っている途中に戻しても、消えずに残る', async () => {
    const { drive, e } = await setup()
    // ゴミ箱へ送るのを、戻すまで待たせる
    let release!: () => void
    const trash = drive.trash.bind(drive)
    drive.trash = async (id) => {
      await new Promise<void>((r) => (release = r))
      return trash(id)
    }
    const text = await deleteRepeat(e, 'r1')
    const pushing = e.push()
    await new Promise((r) => setTimeout(r, 0))
    await restoreRepeat(e, 'r1', text)
    const again = e.push()
    release()
    await pushing
    await again
    expect(repeatsOf(e).map((r) => r.title)).toEqual(['ギター'])
    await e.sync()
    expect(repeatsOf(e).map((r) => r.title)).toEqual(['ギター'])
    expect(await otherDevice(drive)).toEqual(['ギター'])
  })

  it('ゴミ箱へ送り終えてから戻しても、ドライブに作り直して残る', async () => {
    const { drive, e } = await setup()
    const text = await deleteRepeat(e, 'r1')
    await e.push()
    expect(await otherDevice(drive)).toEqual([])
    await restoreRepeat(e, 'r1', text)
    await e.push()
    await e.sync()
    expect(repeatsOf(e).map((r) => r.title)).toEqual(['ギター'])
    expect(await otherDevice(drive)).toEqual(['ギター'])
  })

  it('送る前に戻したら、ドライブのファイルはそのまま残る', async () => {
    const { drive, e } = await setup()
    const text = await deleteRepeat(e, 'r1')
    await restoreRepeat(e, 'r1', text)
    await e.push()
    await e.sync()
    expect(repeatsOf(e).map((r) => r.title)).toEqual(['ギター'])
    expect(await otherDevice(drive)).toEqual(['ギター'])
  })
})
