// Shared bits for the Sites & projects module (v2). Data, stores and business rules come from the current app's
// data layer (@/data/network, @/data/projects, @/data/siteInstallation) so both apps read and write the same records.
import { useEffect, useState, type ReactNode } from 'react'
import { loadSites } from '@/data/network'
import { apiEnabled } from '@/lib/api'
import { Badge, Card, CardHeader, Input } from '~/ds/ui'
import { fmtDate as istDate, fmtDateTime as istDateTime } from '~/lib/dates'

export const enc = encodeURIComponent
export const uniq = (xs: (string | undefined | null)[]) => [...new Set(xs.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b))

/** IST date / date-time that tolerates empty and invalid values. */
export const dDate = (iso?: string) => (iso && !Number.isNaN(new Date(iso).getTime()) ? istDate(iso) : '')
export const dTime = (iso?: string) => (iso && !Number.isNaN(new Date(iso).getTime()) ? istDateTime(iso) : '')
export const daysSince = (iso?: string) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400_000)) : 0)
export const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`
export const todayIso = () => new Date().toISOString().slice(0, 10)
/** Keeps report mode (?source=report) on a link when the page is in report mode. */
export const withReport = (to: string, isReport: boolean) => (isReport && !/[?&]source=report(&|$)/.test(to) ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)

// Status words → badge tone (one place, so a word looks the same on every tab).
const TONES: Record<string, string> = {
  Completed: 'success', Complete: 'success', Mapped: 'success', Approved: 'success', Verified: 'success', Active: 'success', Uploaded: 'success', Accepted: 'success',
  Pending: 'warning', Incomplete: 'warning', 'Approval Pending': 'warning', 'On Hold': 'warning', 'Correction Requested': 'warning', Reopened: 'warning', 'Pending Review': 'warning',
  'In Progress': 'info', 'Email Submitted': 'info', 'Submitted by Franchise': 'info', 'Pending Admin Approval': 'violet', Overdue: 'danger',
  Rejected: 'danger', Stopped: 'danger', 'Re-upload Required': 'danger', 'Rejected by Admin': 'danger', Cancelled: 'neutral',
  'Not Started': 'neutral', 'Not Submitted': 'neutral',
  // project lifecycle
  Pipeline: 'neutral', Closed: 'violet', Archived: 'neutral',
}
export const toneOf = (s?: string) => (s ? (TONES[s] ?? 'neutral') : 'neutral')

/** Empty core fields read "Pending" (they fill in as onboarding progresses). */
export function PendingText() {
  return <span className="text-[12px] font-medium text-warning-700">Pending</span>
}
export function Val({ v }: { v?: string | number | null }) {
  return v === undefined || v === null || v === '' ? <PendingText /> : <>{v}</>
}
export function Status({ s, dot = false }: { s?: string; dot?: boolean }) {
  return s ? <Badge tone={toneOf(s)} dot={dot}>{s}</Badge> : <PendingText />
}

export function Progress({ pct, className = '' }: { pct: number; className?: string }) {
  const fill = pct >= 100 ? 'bg-success-600' : pct >= 50 ? 'bg-brand-500' : 'bg-warning-600'
  return (
    <span className={`flex items-center gap-2 ${className}`} title={`${pct}% complete`}>
      <span className="h-1.5 w-full min-w-14 overflow-hidden rounded-full bg-sunken">
        <span className={`block h-full rounded-full ${fill}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className="w-9 shrink-0 text-right text-[11px] font-medium text-ink-soft tabular-nums">{pct}%</span>
    </span>
  )
}

/** Compact label / value grid for record summaries. */
export function Facts({ items, cols = 4 }: { items: ({ label: string; value: ReactNode; wide?: boolean } | null | false)[]; cols?: 2 | 3 | 4 | 6 }) {
  const grid = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 6: 'sm:grid-cols-3 lg:grid-cols-6' }[cols]
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-3 ${grid}`}>
      {items.filter(Boolean).map((it) => {
        const x = it as { label: string; value: ReactNode; wide?: boolean }
        return (
          <div key={x.label} className={`min-w-0 ${x.wide ? 'sm:col-span-full' : ''}`}>
            <dt className="text-[11px] text-muted">{x.label}</dt>
            <dd className="mt-0.5 text-[13px] break-words text-ink">{x.value ?? <span className="text-subtle">—</span>}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Card with a header; body padding left to the caller (Facts / DataTable bring their own). */
export function Panel({ title, description, icon, action, children, className = '' }: { title: string; description?: string; icon?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title={title} description={description} icon={icon} action={action ? <div className="flex flex-wrap items-center gap-1.5">{action}</div> : undefined} />
      {children}
    </Card>
  )
}

/** Small "x" chip for an active filter. */
export function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} className="inline-flex h-6 items-center gap-1 rounded-full bg-brand-50 px-2 text-[11px] font-medium text-brand-700 ring-1 ring-brand-600/20 ring-inset hover:bg-brand-100" aria-label={`Remove filter ${label}`}>
      {label}
      <span aria-hidden="true">×</span>
    </button>
  )
}

export const selectChange = (fn: (v: string) => void) => (e: { target: { value: string } }) => fn(e.target.value)

/**
 * Loads the Site Master once (cached GET /sites; a 403 for roles without Master Data access is fine) and says when
 * it has finished, so lists and records can tell "still loading" from "nothing there".
 */
export function useSitesReady() {
  const [loading, setLoading] = useState(apiEnabled)
  useEffect(() => {
    if (!apiEnabled) return
    let alive = true
    loadSites()
      .catch(() => undefined)
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])
  return loading
}

/** Whole-rupee amount input (site investment is stored in whole rupees, digits only, as in the current app). */
export function RupeeInput({ id, value, onChange, invalid }: { id?: string; value: number | null; onChange: (rupees: number | null) => void; invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[13px] text-muted">₹</span>
      <Input
        id={id}
        inputMode="numeric"
        className="pl-6 tabular-nums"
        placeholder="0"
        invalid={invalid}
        value={value == null ? '' : String(value)}
        onChange={(e: { target: { value: string } }) => {
          const digits = e.target.value.replace(/\D/g, '')
          onChange(digits ? Number(digits) : null)
        }}
      />
    </div>
  )
}
