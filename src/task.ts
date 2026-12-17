// 仕様書「ファイルの形」: id は作った日時+4文字、日時は +09:00 付き、空の項目は書かない。

function jstParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') }
}

function random4() {
  const b = crypto.getRandomValues(new Uint8Array(2))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

// 例 20261216-2108-a3f9
export function makeId(now: Date) {
  const p = jstParts(now)
  return `${p.y}${p.m}${p.d}-${p.h}${p.min}-${random4()}`
}

// 例 2026-12-16T21:08:15+09:00(updated で後先を比べるため秒まで書く)
export function formatDateTime(now: Date) {
  const p = jstParts(now)
  return `${p.y}-${p.m}-${p.d}T${p.h}:${p.min}:${p.s}+09:00`
}

export function newTaskMarkdown(title: string, now = new Date()) {
  const id = makeId(now)
  const at = formatDateTime(now)
  const md = [
    '---',
    `id: ${id}`,
    `title: ${title}`,
    'status: todo',
    'priority: soon',
    `created: ${at}`,
    `updated: ${at}`,
    '---',
    '',
  ].join('\n')
  return { id, md }
}
