// Shared helpers for the Service module (complaints, disputes, franchise uploads, postal & courier).
import { useEffect, useSyncExternalStore } from 'react'
import { get } from '@/lib/api'
import { downloadAuthed } from '@/data/docsApi'

export const BASE = '/operations/complaints'
export const H = 3_600_000

/* ------------------------------------------------------------------ complaints (backend shape) */

export type Priority = 'Critical' | 'High' | 'Medium' | 'Low'
export type CStatus = 'Open' | 'Resolved' | 'Closed'
export type CUpdate = { at: string; by: string; byRole: string; kind: string; text: string; subStatus?: string; fileIds?: string[] }
export type CHist = { at: string; by: string; text: string; diff?: { field: string; from: unknown; to: unknown }[] }
export type Contact = { name: string; mobile?: string; email?: string; type?: string }
/** GET /complaints/site-context/:atmOrSite — what the Log complaint form fills once the ATM is picked (UAT 15.12.2026). */
export type SiteContext = {
  siteId: string
  atmId: string
  frId: string
  frName: string
  frMobile?: string
  frEmail?: string
  state?: string
  project: string
  siteType?: string
  machineType?: string
  location?: string
  contacts: { rh?: Contact; ssm?: Contact; rm?: Contact; engineer?: Contact }
  missing: string[]
}
export const contactText = (c?: Contact) => (c ? `${c.name}${c.mobile ? ` · ${c.mobile}` : ''}` : undefined)
export type ApiComplaint = {
  complaintId: string
  receivedAt: string
  reportingAuthority: string
  channel: string
  raisedVia?: 'Staff' | 'Franchise'
  raisedByName?: string
  atmId: string
  siteId: string
  frId: string
  franchiseName: string
  state: string
  component: string
  category: string
  subcategory: string
  priority: Priority
  slaHours: number
  slaStartAt: string
  slaDueAt: string
  responseDueAt?: string
  respondedAt?: string
  title: string
  details: string
  attachments: string[]
  department: string
  docket: string
  /** External ticket no. (bank / vendor e-mail); alert to CRM when missing 4 h after raising. */
  ticketNo?: string
  ticketAlertAt?: string
  flm?: 'Done' | 'Not Done'
  /** UAT 15.12.2026: FR contact (franchise mapping), project (HPY-WLA / HPY-BM) and the routing contacts at registration. */
  frMobile?: string
  frEmail?: string
  project?: string
  machineType?: string
  contacts?: { rh?: Contact; ssm?: Contact; rm?: Contact; engineer?: Contact }
  /** App-raised complaints wait for the CRM Executive (Pending) until submitted; absent on older records. */
  crmCheck?: 'Pending' | 'Submitted'
  /** UAT 16.12.2026: saved from the Log complaint form, not yet submitted. */
  draft?: boolean
  submittedAt?: string
  submittedByName?: string
  evidenceGeo?: { fileId?: string; kind: 'photo' | 'video'; lat: number; lng: number; accuracyM?: number; at: string }[]
  owner?: string
  ownerName?: string
  assignedAt?: string
  status: CStatus
  subStatus: string
  impact: 'Down' | 'Degraded' | 'None'
  updates: CUpdate[]
  proposedFix: string
  resolution?: { outcome: string; note: string; at: string; by: string; replacement?: string; downtimeH?: number }
  frSignOff: boolean
  hdValidation: boolean
  closedAt?: string
  closedBy?: string
  slaMet?: boolean
  slaBreached: boolean
  escalationLevel: number
  escalations: { level: number; at: string; note: string; to?: string }[]
  reopens: { at: string; by: string; reason: string }[]
  history?: CHist[]
  slaState?: 'Breached' | 'At risk' | 'Within SLA' | 'Missed' | 'Met'
  repeatCount?: number
}

export type ComplaintMeta = {
  priorities: Priority[]
  /** Resolution SLA per priority: Setup › SLA rules (category `slaRuleCategory`) over the built-in defaults. */
  slaHours: Record<Priority, number>
  defaultSlaHours?: Record<Priority, number>
  slaRuleCategory?: string
  departments: string[]
  escalationMatrix: Record<string, [string, string, string]>
  /** Setup › Complaint Type Master: ACTIVE rows as Record<category, type[]> (what new complaints may use). */
  categories: Record<string, string[]>
  /** The active master rows (FLM required, routing department, engineer type). Older servers: absent. */
  types?: { typeId: string; category: string; type: string; flmRequired: boolean; department: string; engineerType: 'ATM' | 'Network' | 'UPS'; priority?: Priority }[]
  /** Inactive / pre-master values that existing complaints may still carry (valid as a complaint's current value). */
  legacyCategories?: Record<string, string[]>
  engineerTypes?: string[]
  components: string[]
  reportingAuthorities: string[]
  legacyReportingAuthorities?: string[]
  subStatuses: string[]
  outcomes: string[]
  impacts: string[]
  updateKinds: string[]
}

// Response targets by priority (minutes). Same values as the backend (complaints/model.ts RESPONSE_MIN).
export const RESPONSE_MIN: Record<Priority, number> = { Critical: 30, High: 60, Medium: 120, Low: 240 }
export const AT_RISK_HOURS = 12

export const PRIORITY_TONE: Record<string, string> = { Critical: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }
export const STATUS_TONE: Record<string, string> = { Open: 'info', Resolved: 'violet', Closed: 'success' }
export const SLA_TONE: Record<string, string> = { Breached: 'danger', 'At risk': 'warning', 'Within SLA': 'info', Missed: 'danger', Met: 'success' }

/** Live SLA state (the list answer carries it; recomputed here so open records tick on screen). */
export function slaOf(c: Pick<ApiComplaint, 'status' | 'slaDueAt' | 'slaMet' | 'resolution' | 'closedAt'>, now = Date.now()) {
  const due = new Date(c.slaDueAt).getTime()
  if (c.status === 'Open') {
    const left = due - now
    const state = left < 0 ? 'Breached' : left < AT_RISK_HOURS * H ? 'At risk' : 'Within SLA'
    return { state, left, due, text: left < 0 ? `${dur(-left)} overdue` : `${dur(left)} left` }
  }
  const end = new Date(c.resolution?.at ?? c.closedAt ?? c.slaDueAt).getTime()
  const met = c.slaMet ?? end <= due
  return { state: met ? 'Met' : 'Missed', left: due - end, due, text: met ? 'Resolved within SLA' : `Missed by ${dur(end - due)}` }
}

/** "3h 20m", "2d 4h". */
export function dur(ms: number) {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60_000))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export const istDay = (d: string | number | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(d))
export const daysAgo = (n: number) => istDay(Date.now() - n * 86_400_000)

/** Escalation chain (L1 → L3) for a department, from the server's matrix. */
export function chainFor(meta: ComplaintMeta | null, department: string) {
  const roles = meta?.escalationMatrix[department] ?? ['Owner', 'Regional Manager', 'Operations Head']
  return roles.map((role, i) => ({ level: i + 1, role: role === 'RM' ? 'Regional Manager' : role }))
}

/* --------------------------------------------------------------------------- cached lookups */

/**
 * Shared lookup with a module-level cache. `ttlMs`: a use after that age refetches (the old value stays on screen until
 * the new one arrives). `refetchOnFocus`: the window regaining focus / becoming visible refetches when the value is
 * older than a few seconds. `invalidate()` marks it stale and refetches now if a screen is showing it.
 */
function cached<T>(load: () => Promise<T>, opts: { ttlMs?: number; refetchOnFocus?: boolean } = {}) {
  const ttl = opts.ttlMs ?? Infinity
  let value: T | null = null
  let at = 0
  let pending: Promise<void> | null = null
  const subs = new Set<() => void>()
  const stale = (maxAge: number) => value === null || Date.now() - at >= maxAge
  const start = (maxAge = ttl) => {
    if (pending || !stale(maxAge)) return
    pending = load()
      .then((v) => {
        value = v
        at = Date.now()
        subs.forEach((f) => f())
      })
      .catch(() => undefined)
      .finally(() => {
        pending = null
      })
  }
  function use(): T | null {
    start()
    useEffect(() => {
      if (!opts.refetchOnFocus) return
      const onFocus = () => {
        if (document.visibilityState === 'visible') start(FOCUS_MIN_AGE)
      }
      window.addEventListener('focus', onFocus)
      document.addEventListener('visibilitychange', onFocus)
      return () => {
        window.removeEventListener('focus', onFocus)
        document.removeEventListener('visibilitychange', onFocus)
      }
    }, [])
    return useSyncExternalStore(
      (f) => (subs.add(f), () => subs.delete(f)),
      () => value,
    )
  }
  const invalidate = () => {
    at = 0
    if (subs.size) start(0)
  }
  return Object.assign(use, { invalidate })
}
/** Focus refetch skips a value fetched within this window (focus and visibilitychange often fire together). */
const FOCUS_MIN_AGE = 5_000

/** Complaint meta (departments, categories, `slaHours`, escalation matrix). Refetched after 60 s and on window focus;
 *  /setup/sla-rules calls `useComplaintMeta.invalidate()` after a save so new SLA hours show without a reload. */
export const useComplaintMeta = cached(() => get<ComplaintMeta>('/complaints/meta'), { ttlMs: 60_000, refetchOnFocus: true })

export type Person = { employeeId: string; name: string; designation?: string; department?: string }
/** Active employees for assignment (same picker the task screens use). */
export const useEmployees = cached(() => get<{ items: Person[] }>('/employees/picker', { limit: 500 }).then((r) => r.items))

/* ------------------------------------------------------------------------------- misc */

export const errMsg = (e: unknown, fallback = 'Something went wrong') => (e instanceof Error && e.message ? e.message : fallback)

/** Signed download of a server file / CSV export. */
export const download = (path: string, name: string) => downloadAuthed(path, name)

/** Fetch every page (max 200 per page) up to `cap` rows. */
export async function fetchPages<T>(path: string, query: Record<string, string | number | boolean | undefined>, cap = 1000) {
  const out: T[] = []
  let page = 1
  let total = 0
  for (;;) {
    const r = await get<{ items: T[]; total: number; pages: number }>(path, { ...query, page, limit: 200 })
    out.push(...r.items)
    total = r.total
    if (page >= r.pages || out.length >= cap) break
    page++
  }
  return { items: out, total, truncated: out.length < total }
}

export const percentile = (xs: number[], p: number) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const i = (s.length - 1) * p
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return s[lo] + (s[hi] - s[lo]) * (i - lo)
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
