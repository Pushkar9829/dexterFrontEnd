// Extra task helpers for the v2 list and record: rule-based risk (ported from the current app's riskOf, which is
// computed from SLA consumption, priority and status: no AI and no stored numbers), linked-record URLs,
// IST due-date buckets, @mentions and the client-side CSV of a filtered view.
import { type Task } from './taskTypes'

/* ------------------------------ risk (rule-based) ------------------------------ */

const PRIORITY_POINTS = { Critical: 18, High: 10, Medium: 4, Low: 0 } as const
/** 0 for closed tasks, otherwise 5-97: 62 × share of SLA used + priority points + waiting (12) / awaiting approval (8). */
export function riskOf(t: Pick<Task, 'status' | 'priority' | 'sla' | 'risk'>) {
  if (t.status === 'Closed') return 0
  if (typeof t.risk === 'number') return t.risk // the server's score (GET /tasks, same formula)
  const st = t.status === 'Waiting/Blocked' ? 12 : t.status === 'Pending Approval' ? 8 : 0
  return Math.max(5, Math.min(97, Math.round((t.sla?.pct ?? 0) * 62 + (PRIORITY_POINTS[t.priority] ?? 0) + st)))
}
export const riskBand = (r: number) => (r >= 70 ? 'High risk' : r >= 40 ? 'Medium risk' : 'Low risk')
export const riskTone = (r: number) => (r >= 70 ? 'danger' : r >= 40 ? 'warning' : 'success')
/** Plain-words reasons behind the score. */
export function riskDrivers(t: Task) {
  if (t.status === 'Closed') return ['Task closed: no breach risk remains.']
  const out = [`${Math.round((t.sla?.pct ?? 0) * 100)}% of the SLA used`, `${t.priority} priority`]
  if (t.status === 'Waiting/Blocked') out.push('waiting on a dependency')
  if (t.status === 'Pending Approval') out.push('approval pending')
  if (t.sla?.overdue) out.push('already past its due time')
  return out
}

/* ------------------------------ linked records ------------------------------ */

/** Page for a linked record id (site, project, franchise, complaint, legal document, finance record, …). */
export function entityHref(id?: string, label?: string): string | undefined {
  if (!id) return undefined
  const v = id.trim().toUpperCase()
  const enc = encodeURIComponent(v)
  if (/^WT-\d+$/.test(v) || /^TSK-\d+$/.test(v) || /^MNT-\d+$/.test(v)) return `/communication-hub/team-tasks/my/${enc}`
  if (/^SITE-/.test(v)) return `/projects/site-master/${enc}`
  if (/^PRJ-/.test(v)) return `/projects/active/${enc}`
  if (/^FR-APP-/.test(v)) return `/franchise/registrations/${enc}`
  if (/^FR-[A-Z]{2}-\d+$/.test(v)) return `/franchise/master-data/${enc}`
  if (/^CMP-\d+$/.test(v)) return `/operations/complaints/${enc}`
  if (/^CHQ-/.test(v)) return `/legal/cheques/${enc}`
  if (/^PVC-/.test(v)) return `/legal/pvc/${enc}`
  if (/^ODC-/.test(v)) return `/legal/other-documents/${enc}`
  if (/^LEG-\d+$/.test(v)) {
    // a legal document opens under its site; the site id is part of the label ("Franchise · SITE-…")
    const site = /SITE-[A-Z0-9-]+/i.exec(label ?? '')?.[0]
    return site ? `/legal/sites/${encodeURIComponent(site.toUpperCase())}/documents/${enc}` : undefined
  }
  if (/^(ATM|FIN|LEG)-\d{4}-\d+$/.test(v)) return `/communication-hub/email/case/${enc}` // tracker ids: the case mailbox
  if (/^BAT-/.test(v)) return `/finance/payouts/monthly/${enc}`
  if (/^BR-/.test(v)) return `/communication-hub/announcements/b/${enc}`
  if (/^EMP-\d+$/.test(v)) return `/hrms/employees/${enc}`
  return undefined
}

/* ------------------------------ due buckets (IST) ------------------------------ */

export type DueFilter = '' | 'today' | '48h' | 'week' | 'overdue'
export const DUE_FILTERS: { value: DueFilter; label: string }[] = [
  { value: '', label: 'Any due date' },
  { value: 'today', label: 'Due today' },
  { value: '48h', label: 'Next 48 hours' },
  { value: 'week', label: 'This week' },
  { value: 'overdue', label: 'Overdue' },
]
/** GET /tasks `due` value for a filter (the server computes the same IST buckets as matchesDue). */
export const dueParam = (f: DueFilter) => (f === '48h' ? 'next48h' : f || undefined)

/* ------------------------------ mentions ------------------------------ */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Split comment text into plain parts and @Name parts (for known names). */
export function splitMentions(text: string, names: string[]): { text: string; mention: boolean }[] {
  const known = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!known.length) return [{ text, mention: false }]
  const re = new RegExp(`(@(?:${known.map(esc).join('|')}))`, 'g')
  return text
    .split(re)
    .filter((p) => p !== '')
    .map((p) => ({ text: p, mention: p.startsWith('@') && known.includes(p.slice(1)) }))
}

/* ------------------------------ export ------------------------------ */
