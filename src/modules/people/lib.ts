// Shared helpers for the People & communication module (HRMS, tasks, email, announcements).
import { api } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { fromPaise, todayIso } from '@/lib/format'

export { errMsg } from '@/lib/helpers'

/** Today's date in IST as yyyy-mm-dd. */
export const istToday = todayIso
/** yyyy-mm-dd → "02 Dec 2026" (date-only values are calendar days, no time zone shift). */
/** ISO → "09:24" (IST, 24-hour). */
export { fmtDay, fmtTime } from '@/lib/format'
/** IST wall-clock time on a date, sent with an explicit +05:30 offset. */
export const istIso = (date: string, hm: string) => `${date}T${hm.slice(0, 5)}:00+05:30`
/** datetime-local value (IST) for an instant. */
export const toLocalInput = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 16)
/** datetime-local value (IST) → ISO with offset. */
export const localInputToIso = (v: string) => `${v}:00+05:30`

/** Rupees with Indian grouping from paise. */
export const inr = (paise?: number | null) => fromPaise(paise)

export const me = () => getSession()

/** Download a server-side CSV export (authenticated) as a file. */
export async function downloadServerCsv(path: string, query: Record<string, string | number | boolean | undefined>, name: string) {
  const res = (await api<Response>(path, { query, raw: true } as never)) as Response
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[^\w.-]+/g, '_')}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/** Download an uploaded file (GET /files/:id/download; access is checked by the owning module). */
export async function downloadFileById(fileId: string, name: string) {
  const res = (await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true } as never)) as Response
  if (!res.ok) throw new Error(res.status === 403 ? 'Your role cannot open this file' : `Download failed (${res.status})`)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Toggle helpers for row selection on the current page. */
export function toggleIn(list: string[], id: string) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

export type Change<T> = React.ChangeEvent<T>
export type InputEv = Change<HTMLInputElement>
export type SelectEv = Change<HTMLSelectElement>
export type TextEv = Change<HTMLTextAreaElement>
