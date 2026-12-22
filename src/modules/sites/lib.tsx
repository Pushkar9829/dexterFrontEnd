// Shared bits for the Sites & projects module (v2). Data, stores and business rules come from the current app's
// data layer (@/data/network, @/data/projects, @/data/siteInstallation) so both apps read and write the same records.
import { useEffect, useState } from 'react'
import { loadSites } from '@/data/network'
import { apiEnabled } from '@/lib/api'
import { StatusBadge, statusTone } from '@/ds/StatusBadge'
import { fmtDate as istDate, fmtDateTime as istDateTime } from '@/lib/dates'
import { fromRupees } from '@/lib/format'

export { onSelect as selectChange } from '@/lib/helpers'

export const enc = encodeURIComponent
export const uniq = (xs: (string | undefined | null)[]) => [...new Set(xs.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b))

/** IST date / date-time that tolerates empty and invalid values. */
export const dDate = (iso?: string) => (iso && !Number.isNaN(new Date(iso).getTime()) ? istDate(iso) : '')
export const dTime = (iso?: string) => (iso && !Number.isNaN(new Date(iso).getTime()) ? istDateTime(iso) : '')
export const daysSince = (iso?: string) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400_000)) : 0)
export const inr = (rupees: number) => fromRupees(rupees || 0, 'none')
export { todayIso } from '@/lib/format'
/** Keeps report mode (?source=report) on a link when the page is in report mode. */
export const withReport = (to: string, isReport: boolean) =>
  isReport && !/[?&]source=report(&|$)/.test(to) ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to

// Status words → badge tone (one place, so a word looks the same on every tab).
// Only the words that mean something else for a site: an uploaded paper is done, a closed site is no longer in use.
const TONES: Record<string, string> = { Uploaded: 'success', Closed: 'neutral' }
export const toneOf = (s?: string) => statusTone(s, TONES)

/** Empty core fields read "Pending" (they fill in as onboarding progresses). */
export function PendingText() {
  return <span className="text-label font-medium text-warning-700">Pending</span>
}
export function Val({ v }: { v?: string | number | null }) {
  return v === undefined || v === null || v === '' ? <PendingText /> : <>{v}</>
}
export function Status({ s }: { s?: string; dot?: boolean }) {
  return <StatusBadge value={s} map={TONES} empty={<PendingText />} />
}

export function Progress({ pct, className = '' }: { pct: number; className?: string }) {
  const fill = pct >= 100 ? 'bg-success-600' : pct >= 50 ? 'bg-brand-500' : 'bg-warning-600'
  return (
    <span className={`flex items-center gap-2 ${className}`} title={`${pct}% complete`}>
      <span className="h-1.5 w-full min-w-14 overflow-hidden rounded-full bg-sunken">
        <span className={`block h-full rounded-full ${fill}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className="w-9 shrink-0 text-right text-caption font-medium text-ink-soft tabular-nums">{pct}%</span>
    </span>
  )
}

/** Small "x" chip for an active filter. */
export function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex h-6 items-center gap-1 rounded-full bg-brand-50 px-2 text-caption font-medium text-brand-700 ring-1 ring-brand-600/20 ring-inset hover:bg-brand-100"
      aria-label={`Remove filter ${label}`}
    >
      {label}
      <span aria-hidden="true">×</span>
    </button>
  )
}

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
