// Data helpers for the complaints list: which filters the server applies, which ones have to be applied
// here (the list API has no project, multi-state, sub-category, at-risk, escalation or live-breach filter),
// and the CSV export with the current app's columns.
import { downloadCsv } from '@/lib/export'
import { fmtDateTime } from '@/lib/dates'
import { fetchPages, slaOf, type ApiComplaint } from '../lib'
import type { Site } from '@/data/network'

export const QUICK = [
  { value: 'attention', label: 'Needs attention', hint: 'Critical, at risk or breached' },
  { value: 'risk', label: 'At risk' },
  { value: 'exposed', label: 'At risk or breached' },
  { value: 'escalated', label: 'Escalated' },
] as const

/** Rows read for filters the server cannot apply (and for the export). */
export const CLIENT_CAP = 5000
export const EXPORT_CAP = 20_000

export type LocalFilter = {
  states: string[]
  projects: string[]
  subcategory: string
  quick: string
  breachedLive: boolean
}

/** True when a filter needs the rows in the browser. */
export const needsClient = (f: LocalFilter) =>
  f.states.length > 1 || f.projects.length > 0 || Boolean(f.subcategory) || Boolean(f.quick) || f.breachedLive

/** Filters that only open complaints can match (so the server can pre-narrow to status Open). */
export const openOnly = (f: LocalFilter) => Boolean(f.quick) || f.breachedLive

export function matchLocal(c: ApiComplaint, f: LocalFilter, site: (atmId?: string) => Site | undefined, now: number) {
  if (f.states.length > 1 && !f.states.includes(c.state)) return false
  if (f.projects.length && !f.projects.includes(site(c.atmId)?.projectId ?? '')) return false
  if (f.subcategory && c.subcategory !== f.subcategory) return false
  if (f.breachedLive || f.quick) {
    if (c.status !== 'Open') return false
    const s = slaOf(c, now).state
    if (f.breachedLive && s !== 'Breached') return false
    if (f.quick === 'risk' && s !== 'At risk') return false
    if (f.quick === 'exposed' && s !== 'At risk' && s !== 'Breached') return false
    if (f.quick === 'attention' && c.priority !== 'Critical' && s !== 'At risk' && s !== 'Breached') return false
    if (f.quick === 'escalated' && c.escalationLevel < 2) return false
  }
  return true
}

export const statusLabel = (c: ApiComplaint) => (c.status === 'Resolved' ? 'Awaiting closure' : c.status)

/** Export with the current app's columns (ManagementDashboard complaintCsv), built from the list API. */
export async function exportComplaints(opts: {
  query: Record<string, string | undefined>
  local: LocalFilter
  site: (atmId?: string) => Site | undefined
  sort: string
  name: string
}) {
  const now = Date.now()
  const server: Record<string, string | undefined> = { ...opts.query, sort: opts.sort }
  if (openOnly(opts.local) && !server.status) server.status = 'Open'
  const { items, total, truncated } = await fetchPages<ApiComplaint>('/complaints', server, EXPORT_CAP)
  const rows = items.filter((c) => matchLocal(c, opts.local, opts.site, now))
  downloadCsv(
    opts.name,
    [
      'Complaint ID',
      'Received',
      'ATM ID',
      'Site',
      'State',
      'Category',
      'Subcategory',
      'Priority',
      'Owner',
      'Department',
      'SLA',
      'Escalation',
      'Status',
      'Docket',
    ],
    rows.map((c) => {
      const s = slaOf(c, now)
      return [
        c.complaintId,
        fmtDateTime(c.receivedAt),
        c.atmId,
        c.siteId || opts.site(c.atmId)?.siteId || '',
        c.state ?? '',
        c.category,
        c.subcategory,
        c.priority,
        c.ownerName ?? 'Unassigned',
        c.department,
        `${s.state} · ${s.text}`,
        `L${c.escalationLevel}`,
        statusLabel(c),
        c.docket ?? '',
      ]
    }),
  )
  return { count: rows.length, read: items.length, total, truncated }
}
