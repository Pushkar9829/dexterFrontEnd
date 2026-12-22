import { atmById, istDay, type Complaint } from '@/data/complaints'
import { apiEnabled } from '@/lib/api'
import { MONTHS } from '@/lib/format'
import { daysAgo } from '@/modules/service/lib'

export { percentile } from '@/lib/helpers'

export type RangeFilter = { from: string; to: string }
export type DashFilter = RangeFilter & { projects: string[]; states: string[] }

const parts = (d: string) => {
  const [y, m, dd] = d.split('-')
  return { y, m: MONTHS[Number(m) - 1], d: dd }
}
export function rangeLabel({ from, to }: RangeFilter) {
  const a = parts(from)
  const b = parts(to)
  if (from === to) return `${a.d} ${a.m} ${a.y}`
  if (a.m === b.m && a.y === b.y) return `${a.d}–${b.d} ${b.m} ${b.y}`
  return `${a.d} ${a.m}–${b.d} ${b.m} ${b.y}`
}
export const shortRange = (r: RangeFilter) => rangeLabel(r).replace(/ \d{4}$/, '')

/** API mode works on live data, so presets are relative to today; mock mode keeps the frozen design period. */
export const RANGE_PRESETS: { label: string; from: string; to: string }[] = apiEnabled
  ? [
      { label: 'Last 7 days', from: daysAgo(6), to: daysAgo(0) },
      { label: 'Last 3 days', from: daysAgo(2), to: daysAgo(0) },
      { label: 'Today', from: daysAgo(0), to: daysAgo(0) },
      { label: 'Prior 7 days', from: daysAgo(13), to: daysAgo(7) },
      { label: 'Last 30 days', from: daysAgo(29), to: daysAgo(0) },
    ]
  : [
      { label: 'Reporting period', from: '2026-10-01', to: '2026-10-06' },
      { label: 'Last 3 days', from: '2026-10-04', to: '2026-10-06' },
      { label: 'Latest day', from: '2026-10-06', to: '2026-10-06' },
      { label: 'Prior period', from: '2026-09-25', to: '2026-09-30' },
      { label: 'Last 30 days', from: '2026-09-07', to: '2026-10-06' },
    ]

export const projectKey = (c: Complaint) => {
  const a = atmById(c.atmId)
  return a ? `${a.project} · ${a.projectId}` : ''
}
export const stateOf = (c: Complaint) => atmById(c.atmId)?.state ?? ''

/** Days between two YYYY-MM-DD dates, inclusive list. */
export function daysBetween(from: string, to: string) {
  const out: string[] = []
  let t = Date.parse(`${from}T12:00:00+05:30`)
  const end = Date.parse(`${to}T12:00:00+05:30`)
  while (t <= end && out.length < 62) {
    out.push(istDay(t))
    t += 86_400_000
  }
  return out
}

export function priorRange({ from, to }: RangeFilter): RangeFilter {
  const len = daysBetween(from, to).length
  const start = Date.parse(`${from}T12:00:00+05:30`)
  return { from: istDay(start - len * 86_400_000), to: istDay(start - 86_400_000) }
}
