import { describe, expect, it } from 'vitest'
import { parseRepeat, parseTask, parseThemes, serializeTask } from '../model/files'
import { SyncEngine } from '../sync/engine'
import { FakeDrive } from '../sync/fakeRemote'
import { activeRepeatsOfTheme, addRepeat, deleteRepeat, addTask, addTheme, closeTask, deleteTheme, openTasksOfTheme, renameTheme, restoreTheme, pauseRepeat, setResumeDay, themesOf } from '../sync/ops'
import { MemoryStore } from '../sync/store'
import { replaceThemeLine } from '../sync/themeLine'
import { schemeOf } from './appearance'
import { cannotDeleteText, lastSyncText, logoutKeptText, RENAME_ERROR, versionText } from './text'

const NOW = new Date('2026-12-17T12:00:00+09:00')

async function device(drive: FakeDrive, store = new MemoryStore()) {
  const e = new SyncEngine(store, drive, { now: () => NOW })
  await e.init()
  await e.sync()
  return { e, store }
}

/** 9月に終えた(手元には持っていない月の)タスクをドライブに置く */
function oldDone(drive: FakeDrive, id: string, theme: string, area = 'university') {
  drive.put(
    `done/2026-09/${id}.md`,
    serializeTask({
      id,
      title: `9月の${id}`,
      status: 'done',
      priority: 'soon',
      area: area as 'university',
      theme,
      created: '2026-09-01T10:00:00+09:00',
      updated: '2026-09-02T10:00:00+09:00',
      closed: '2026-09-02T10:00:00+09:00',
      body: '',
    }),
  )
}

async function setup() {
  const drive = new FakeDrive()
  const { e, store } = await device(drive)
  await addTheme(e, 'university', '線形代数')
  await addTheme(e, 'university', '英語')
  await addTheme(e, 'hobby', '線形代数') // 別のエリアの同じ名前は変えない
  const open = await addTask(e, { title: '課題', area: 'university', theme: '線形代数' }, NOW, 'open1')
  await addTask(e, { title: '終えた', area: 'university', theme: '線形代数' }, NOW, 'done1')
  await closeTask(e, 'done1', 'done', NOW)
  await addTask(e, { title: '趣味の', area: 'hobby', theme: '線形代数' }, NOW, 'hob1')
  await addRepeat(e, { title: '復習', section: 'everyday', area: 'university', theme: '線形代数' }, NOW, 'rep1')
  await e.push()
  oldDone(drive, 'old1', '線形代数')
  oldDone(drive, 'old2', '英語')
  await e.sync()
  return { drive, e, store, open }
}

const themeOf = (drive: FakeDrive, path: string) => parseTask(drive.find(path)!.text).theme

describe('テーマの名前を変える', () => {
  it('未完了・終わった(手元にない月も)・繰り返しのテーマ名を全部変え、別のエリアは変えない', async () => {
    const { drive, e } = await setup()
    expect(await renameTheme(e, 'university', '線形代数', ' 線形代数I ')).toBe('ok')
    // 手元はすぐ全部新しい名前
    expect(themesOf(e).university).toEqual(['線形代数I', '英語'])
    expect(parseTask(e.getDoc('task:open1')!.text!).theme).toBe('線形代数I')
    await e.push()
    expect(themeOf(drive, 'tasks/open1.md')).toBe('線形代数I')
    expect(themeOf(drive, 'done/2026-12/done1.md')).toBe('線形代数I')
    expect(themeOf(drive, 'done/2026-09/old1.md')).toBe('線形代数I')
    expect(themeOf(drive, 'done/2026-09/old2.md')).toBe('英語')
    expect(parseRepeat(drive.find('repeats/rep1.md')!.text).theme).toBe('線形代数I')
    expect(themeOf(drive, 'tasks/hob1.md')).toBe('線形代数')
    expect(parseThemes(drive.find('themes.yaml')!.text)).toEqual({ university: ['線形代数I', '英語'], study: [], hobby: ['線形代数'], life: [], order: ['university', 'study', 'hobby', 'life'] })
    expect(e.pendingRename()).toBeNull()
  })

  it('途中で電波が切れても themes.yaml は最後。次の同期で続きから終える', async () => {
    const { drive, e } = await setup()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    drive.writesLeft = 2 // 手元の3つのうち2つだけ送れる
    await e.push()
    expect(parseThemes(drive.find('themes.yaml')!.text).university).toEqual(['線形代数', '英語'])
    expect(e.pendingRename()).not.toBeNull()
    // 手元にない月の途中で切れる
    drive.writesLeft = 1
    await e.push()
    expect(themeOf(drive, 'done/2026-09/old1.md')).toBe('線形代数') // まだ
    expect(parseThemes(drive.find('themes.yaml')!.text).university).toEqual(['線形代数', '英語'])
    drive.writesLeft = Infinity
    await e.sync()
    expect(themeOf(drive, 'done/2026-09/old1.md')).toBe('線形代数I')
    expect(themeOf(drive, 'tasks/open1.md')).toBe('線形代数I')
    expect(parseThemes(drive.find('themes.yaml')!.text).university).toEqual(['線形代数I', '英語'])
    expect(e.pendingRename()).toBeNull()
  })

  it('アプリを開き直しても続きから進める(変え途中は端末に残る)', async () => {
    const { drive, e, store } = await setup()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    drive.offline = true
    await e.push()
    drive.offline = false
    const again = new SyncEngine(store, drive, { now: () => NOW })
    await again.init()
    expect(again.pendingRename()?.to).toBe('線形代数I')
    await again.sync()
    expect(themeOf(drive, 'done/2026-09/old1.md')).toBe('線形代数I')
    expect(parseThemes(drive.find('themes.yaml')!.text).university[0]).toBe('線形代数I')
  })

  it('変え途中にもう1台から前の名前のタスクが来たら、それも新しい名前にする', async () => {
    const { drive, e } = await setup()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    drive.offline = true
    await e.push()
    drive.offline = false
    const other = (await device(drive)).e
    await addTask(other, { title: 'もう1台で', area: 'university', theme: '線形代数' }, NOW, 'other1')
    await other.push()
    await e.sync()
    expect(themeOf(drive, 'tasks/other1.md')).toBe('線形代数I')
  })

  it('空・同じエリアにある名前・前と同じなら変えない', async () => {
    const { e } = await setup()
    expect(await renameTheme(e, 'university', '線形代数', '  ')).toBe('empty')
    expect(await renameTheme(e, 'university', '線形代数', '英語')).toBe('taken')
    expect(await renameTheme(e, 'university', '線形代数', '線形代数')).toBe('same')
    expect(themesOf(e).university).toEqual(['線形代数', '英語'])
    expect(e.pendingRename()).toBeNull()
  })
})

describe('テーマを消す', () => {
  it('未完了が残っていたら消さず、残りを返す', async () => {
    const { e } = await setup()
    expect(openTasksOfTheme(e, 'university', '線形代数').map((t) => t.id)).toEqual(['open1'])
    expect(await deleteTheme(e, 'university', '線形代数')).toBeNull()
    expect(themesOf(e).university).toContain('線形代数')
  })

  it('残りがなければ消え、元に戻すと同じ位置に戻る。終わったタスクの名前は文字のまま', async () => {
    const { e } = await setup()
    await addTheme(e, 'university', '統計')
    expect(await deleteTheme(e, 'university', '英語')).toBe(1)
    expect(themesOf(e).university).toEqual(['線形代数', '統計'])
    await restoreTheme(e, 'university', '英語', 1)
    expect(themesOf(e).university).toEqual(['線形代数', '英語', '統計'])
  })

  it('完了ややめたにし、繰り返しを消すと消せる', async () => {
    const { e } = await setup()
    await closeTask(e, 'open1', 'dropped', NOW)
    await deleteRepeat(e, 'rep1')
    expect(await deleteTheme(e, 'university', '線形代数')).toBe(0)
    expect(parseTask(e.getDoc('task:done1')!.text!).theme).toBe('線形代数')
  })
})

describe('設定シートの文', () => {
  it('last sync は今日なら時刻だけ、ほかの日は日付も。まだなら —', () => {
    const now = new Date('2026-12-18T15:00:00')
    expect(lastSyncText(new Date('2026-12-18T12:41:00').toISOString(), now)).toBe('last sync 12:41')
    expect(lastSyncText(new Date('2026-12-17T09:05:00').toISOString(), now)).toBe('last sync 12.17 09:05')
    expect(lastSyncText(undefined, now)).toBe('last sync —')
  })
  it('名前を変えられない理由・ログアウトしなかった理由(どちらもその場の赤い字)と、消せない理由', () => {
    expect(RENAME_ERROR.empty).toBe('テーマの名前を入れてください')
    expect(RENAME_ERROR.taken).toBe('同じ名前のテーマがあります')
    expect(RENAME_ERROR.ok).toBeUndefined()
    expect(RENAME_ERROR.same).toBeUndefined()
    expect(logoutKeptText(2)).toBe('送っていない変更が2件あるので、ログアウトしませんでした。つながってからもう一度押してください')
    expect(cannotDeleteText(2)).toBe('未完了が2件あるので消せません。完了か、やめたか、別のテーマに移すと消せます。')
  })
  it('見た目の auto は端末の設定に合わせ、light・dark はそのまま', () => {
    expect(schemeOf('auto', true)).toBe('dark')
    expect(schemeOf('auto', false)).toBe('light')
    expect(schemeOf('light', true)).toBe('light')
    expect(schemeOf('dark', false)).toBe('dark')
  })
})

describe('log out の前にすること', () => {
  it('送っていない変更が送れないうちは消さず、送れたら端末の写しを全部消せる', async () => {
    const drive = new FakeDrive()
    const { e, store } = await device(drive)
    await addTask(e, '送っていない', NOW, 'p1')
    drive.offline = true
    await e.push()
    expect(e.pendingCount()).toBe(1)
    drive.offline = false
    await e.push()
    expect(e.pendingCount()).toBe(0)
    await e.reset()
    expect(e.liveDocs()).toEqual([])
    expect(await store.loadAll()).toEqual([])
    expect(await store.getMeta('folders')).toBeUndefined()
  })
  it('テーマの名前の変え途中は、送っていない変更として数える', async () => {
    const { drive, e } = await setup()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    drive.offline = true
    await e.push()
    expect(e.pendingCount()).toBeGreaterThan(0)
  })
})

describe('名前を変えるときは theme の行だけ差し替える', () => {
  it('ほかの行・本文・updated は1文字も変えない。名前に記号があっても読み直せる形で書く', () => {
    const text = '---\nid: a\ntitle: レポート\nstatus: todo\npriority: soon\narea: university\ntheme: DS・AI第二\ncreated: 2026-12-01T10:00:00+09:00\nupdated: 2026-12-01T10:00:00+09:00\n---\ntheme: DS・AI第二 は本文なので変えない\n'
    const out = replaceThemeLine(text, 'university', 'DS・AI第二', 'DS: AI #2')!
    expect(out).toBe(text.replace('theme: DS・AI第二\ncreated', 'theme: "DS: AI #2"\ncreated'))
    expect(parseTask(out).theme).toBe('DS: AI #2')
    expect(replaceThemeLine(text, 'hobby', 'DS・AI第二', 'x')).toBeNull()
    expect(replaceThemeLine(text, 'university', '別', 'x')).toBeNull()
  })

  it('もう1台が後から直していても、送る前にドライブの最新を読み、その直しを残す(push だけのとき)', async () => {
    const { drive, e } = await setup()
    const other = (await device(drive)).e
    const t = parseTask(other.getDoc('task:open1')!.text!)
    await other.edit([{ key: 'task:open1', kind: 'task', text: serializeTask({ ...t, title: 'もう1台で直した', body: 'メモも足した', updated: '2026-12-17T13:00:00+09:00' }) }])
    await other.push()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    await e.push()
    const got = parseTask(drive.find('tasks/open1.md')!.text)
    expect(got.title).toBe('もう1台で直した')
    expect(got.body).toBe('メモも足した')
    expect(got.theme).toBe('線形代数I')
    expect(got.updated).toBe('2026-12-17T13:00:00+09:00')
    expect(parseTask(e.getDoc('task:open1')!.text!).title).toBe('もう1台で直した')
  })

  it('同期(読んでから送る)のときも、もう1台の直しを残す', async () => {
    const { drive, e } = await setup()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    const other = (await device(drive)).e
    const t = parseTask(other.getDoc('task:open1')!.text!)
    await other.edit([{ key: 'task:open1', kind: 'task', text: serializeTask({ ...t, do: '2026-12-20', updated: '2026-12-17T13:00:00+09:00' }) }])
    await other.push()
    await e.sync()
    const got = parseTask(drive.find('tasks/open1.md')!.text)
    expect(got.do).toBe('2026-12-20')
    expect(got.theme).toBe('線形代数I')
  })

  it('もう1台がテーマを別の名前に変えていたら、そちらを残す', async () => {
    const { drive, e } = await setup()
    const other = (await device(drive)).e
    const t = parseTask(other.getDoc('task:open1')!.text!)
    await other.edit([{ key: 'task:open1', kind: 'task', text: serializeTask({ ...t, theme: '英語', updated: '2026-12-17T13:00:00+09:00' }) }])
    await other.push()
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    await e.push()
    expect(themeOf(drive, 'tasks/open1.md')).toBe('英語')
    expect(e.pendingRename()).toBeNull()
  })

  it('手元にない月のファイルも、theme の行だけ差し替える', async () => {
    const { drive, e } = await setup()
    const before = drive.find('done/2026-09/old1.md')!.text
    await renameTheme(e, 'university', '線形代数', '線形代数I')
    await e.push()
    expect(drive.find('done/2026-09/old1.md')!.text).toBe(before.replace('theme: 線形代数\n', 'theme: 線形代数I\n'))
  })
})

describe('止めていない繰り返しが残っているテーマも消せない', () => {
  it('繰り返し(hobbies も)が残っていたら消さず、止めたものは数えない', async () => {
    const drive = new FakeDrive()
    const { e } = await device(drive)
    await addTheme(e, 'hobby', 'ギター')
    await addRepeat(e, { title: '練習', section: 'hobbies', target_min: 120, area: 'hobby', theme: 'ギター' }, NOW, 'h1')
    expect(activeRepeatsOfTheme(e, 'hobby', 'ギター').map((r) => r.id)).toEqual(['h1'])
    expect(await deleteTheme(e, 'hobby', 'ギター')).toBeNull()
    await pauseRepeat(e, 'h1', undefined, NOW)
    expect(activeRepeatsOfTheme(e, 'hobby', 'ギター', NOW)).toEqual([])
    expect(await deleteTheme(e, 'hobby', 'ギター', NOW)).toBe(0)
  })
  it('再開の日があれば残りに数え、消せない。日を外すと消せる', async () => {
    const { e } = await device(new FakeDrive())
    await addTheme(e, 'hobby', 'ギター')
    await addRepeat(e, { title: '練習', section: 'hobbies', target_min: 120, area: 'hobby', theme: 'ギター' }, NOW, 'h1')
    await pauseRepeat(e, 'h1', '2027-02-08', NOW)
    expect(activeRepeatsOfTheme(e, 'hobby', 'ギター', NOW).map((r) => r.id)).toEqual(['h1'])
    expect(await deleteTheme(e, 'hobby', 'ギター', NOW)).toBeNull()
    await setResumeDay(e, 'h1', undefined, NOW)
    expect(await deleteTheme(e, 'hobby', 'ギター', NOW)).toBe(0)
  })
  it('毎日・毎週の繰り返しも数える', async () => {
    const { e } = await setup()
    await closeTask(e, 'open1', 'done', NOW)
    expect(activeRepeatsOfTheme(e, 'university', '線形代数').map((r) => r.id)).toEqual(['rep1'])
    expect(await deleteTheme(e, 'university', '線形代数')).toBeNull()
  })
  it('再開の日が決まっているものだけが残っているときの文', () => {
    expect(cannotDeleteText(0, 1, 1)).toBe('再開の日が決まっている繰り返しが1件あるので消せません。再開の日を外すか、別のテーマに移すと消せます。')
    expect(cannotDeleteText(0, 2, 1)).toBe('止めていない繰り返しが2件あるので消せません。止めるか、別のテーマに移すと消せます。')
  })
  it('説明の文: タスクだけ・繰り返しだけ・両方', () => {
    expect(cannotDeleteText(2, 0)).toBe('未完了が2件あるので消せません。完了か、やめたか、別のテーマに移すと消せます。')
    expect(cannotDeleteText(0, 1)).toBe('止めていない繰り返しが1件あるので消せません。止めるか、別のテーマに移すと消せます。')
    expect(cannotDeleteText(1, 2)).toBe('未完了が1件、止めていない繰り返しが2件あるので消せません。完了か、やめたか、止めるか、別のテーマに移すと消せます。')
  })
})

describe('about の版', () => {
  it('package.json の version から出す', () => {
    expect(__APP_VERSION__).toBe('0.1.0')
    expect(versionText(__APP_VERSION__)).toBe('daynote v0.1')
    expect(versionText('0.2.3')).toBe('daynote v0.2.3')
  })
})

describe('上の帯の色(theme-color)', () => {
  it('地の色は tokens.css の --bg と、開いた直後の index.html と同じ', async () => {
    const { SCHEME_BG } = await import('./appearance')
    // テストは node で動く。アプリの型には node が無いので、名前を文字列にして読み込む(CSS の ?raw はテストでは空になる)
    const fsName = 'node:fs'
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: URL, enc: 'utf8'): string }
    const tokens = fs.readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')
    const bgs = [...tokens.matchAll(/--bg:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1].toLowerCase())
    expect(bgs).toEqual([SCHEME_BG.light, SCHEME_BG.dark])
    const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain(`dark ? '${SCHEME_BG.dark}' : '${SCHEME_BG.light}'`)
    expect(html).toContain(`<meta name="theme-color" content="${SCHEME_BG.light}" />`)
    expect(html).toContain('viewport-fit=cover')
  })
})
