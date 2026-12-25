// Calendar API v3 の events.list を fetch で直接呼ぶ。読むだけで、書く処理は置かない。
// トークンは取り直さず、401 でも手元のトークンに触らない(ドライブの同期を巻き込まない)。失敗の文に予定の中身を入れない。
import { currentToken } from '../auth'
import { rangeTimes, toHoliday, toPlan, type Holiday, type PlanEvent, type Range, type RawEvent } from './build'

const API = 'https://www.googleapis.com/calendar/v3/calendars'
const OWN = 'primary'
const HOLIDAYS = 'ja.japanese#holiday@group.v.calendar.google.com'
const FIELDS = 'nextPageToken,items(id,status,summary,description,eventType,htmlLink,start(date,dateTime),end(date,dateTime),attendees(self,responseStatus))'
const TIMEOUT_MS = 20_000

export type Plans = { events: PlanEvent[]; holidays: Holiday[] }

async function list(calendar: string, range: Range): Promise<RawEvent[]> {
  const out: RawEvent[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', ...rangeTimes(range), maxResults: '2500', maxAttendees: '1', fields: FIELDS })
    if (pageToken) params.set('pageToken', pageToken)
    const res = await fetch(`${API}/${encodeURIComponent(calendar)}/events?${params}`, {
      headers: { Authorization: `Bearer ${currentToken()}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`Calendar ${res.status}`)
    const json = (await res.json()) as { items?: RawEvent[]; nextPageToken?: string }
    out.push(...(json.items ?? []))
    pageToken = json.nextPageToken
  } while (pageToken)
  return out
}

const kept = <T>(x: T | null): x is T => x !== null

export async function fetchPlans(range: Range): Promise<Plans> {
  const [own, holidays] = await Promise.all([list(OWN, range), list(HOLIDAYS, range)])
  return { events: own.map(toPlan).filter(kept), holidays: holidays.map(toHoliday).filter(kept) }
}
