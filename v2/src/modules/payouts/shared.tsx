// Shared pieces for the v2 Payouts area. Business rules, stores and API calls are the current app's own
// (`@/data/payout`, `@/data/payoutApi`, `@/pages/payout/*/model|lib`); only the screens are new.
import { useNavigate } from 'react-router-dom'
import { Alert, Badge } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { apiEnabled, usePayoutData } from '@/data/payoutApi'
import type { LoadState } from '@/data/opsApi'

const IST = 'Asia/Kolkata'

/** ₹ with Indian grouping from paise; paise shown only when there are any. */
export function inr(paise: number | null | undefined) {
  if (paise == null || Number.isNaN(paise)) return '—'
  const neg = paise < 0
  const abs = Math.abs(Math.round(paise))
  const text = (abs / 100).toLocaleString('en-IN', { minimumFractionDigits: abs % 100 ? 2 : 0, maximumFractionDigits: 2 })
  return `${neg ? '−' : ''}₹${text}`
}

/** "2026-09" → "Sep 2026". */
export const monthName = (m?: string) => (m ? new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—')

/** Date only, IST. Accepts YYYY-MM-DD or ISO. */
export const dateOnly = (d?: string | null) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00+05:30` : d).toLocaleDateString('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' }) : '—'

/** Date and 24-hour time, IST. */
export const dateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'

export const today = () => new Date().toISOString().slice(0, 10)

type Tone = 'success' | 'danger' | 'warning' | 'info' | 'brand' | 'violet' | 'teal' | 'sky' | 'indigo' | 'neutral'

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'neutral',
  Uploaded: 'info',
  Validated: 'info',
  'Pending Approval': 'warning',
  Pending: 'warning',
  Approved: 'success',
  Released: 'info',
  Completed: 'success',
  Active: 'success',
  'On Hold': 'warning',
  Hold: 'warning',
  Rejected: 'danger',
  Failed: 'danger',
  Inactive: 'neutral',
  Superseded: 'neutral',
  Expired: 'neutral',
  Ready: 'brand',
  Paid: 'info',
  Reconciled: 'success',
}
const STATUS_LABEL: Record<string, string> = { 'Pending Approval': 'Waiting for approval', 'On Hold': 'On hold' }

export const toneOf = (status?: string): Tone => (status && STATUS_TONE[status]) || 'neutral'
export const labelOf = (status?: string) => (status ? STATUS_LABEL[status] ?? status : '—')

export function Status({ value, dot = true }: { value?: string; dot?: boolean }) {
  return (
    <Badge tone={toneOf(value)} dot={dot}>
      {labelOf(value)}
    </Badge>
  )
}

/** The Payouts area: one strip of direct links shared by every payout screen. */
export const AREA = [
  { value: '/finance/payouts', label: 'Overview', icon: 'dashboard' },
  // the current app's analytics page (was its "Payout Overview (AI)" tab): filters, KPIs, reconciliation, P&L, insights
  { value: '/finance/payouts/analytics', label: 'Analytics', icon: 'sparkles' },
  { value: '/finance/payouts/monthly', label: 'Payout runs', icon: 'banknote' },
  { value: '/finance/payouts/plans', label: 'Plans', icon: 'layers' },
  { value: '/finance/payouts/accounts/beneficiaries', label: 'Accounts', icon: 'landmark' },
  { value: '/finance/payouts/team-leader', label: 'Team leader', icon: 'users' },
  { value: '/finance/payouts/business', label: 'Business model', icon: 'building' },
  { value: '/finance/payouts/franchise', label: 'Registers', icon: 'list' },
  { value: '/finance/payouts/reports', label: 'Reports', icon: 'chart' },
] as const

/** `current` is the area tab to highlight; pages outside the strip (rules, audit) pass '' so no tab is selected. */
export function AreaTabs({ current }: { current: (typeof AREA)[number]['value'] | '' }) {
  const navigate = useNavigate()
  return <Tabs className="shrink-0" tabs={AREA.map((a) => ({ ...a }))} value={current} onChange={(to: string) => to !== current && navigate(to)} />
}

/** API mode: hydrates every payout store (same loaders as the current app's payout screens). */
export function PayoutDataNotice() {
  return <LoadNotice state={usePayoutData()} />
}

/** Load / error notice for a given load state (screens that load only part of the payout data). */
export function LoadNotice({ state: st }: { state: LoadState }) {
  if (!apiEnabled) return null
  if (st.error)
    return (
      <Alert tone="error" className="mb-3 shrink-0">
        Some payout data could not be loaded: {st.error}
      </Alert>
    )
  if (st.loading && !st.loaded)
    return (
      <Alert tone="info" className="mb-3 shrink-0">
        Loading payout data from the server…
      </Alert>
    )
  return null
}

/** True while the first API load has not finished (lists show skeletons instead of an empty state). */
export function useFirstLoad() {
  return isFirstLoad(usePayoutData())
}
export const isFirstLoad = (st: LoadState) => apiEnabled && !st.loaded && st.loading

export type SelectEvent = React.ChangeEvent<HTMLSelectElement>
export type InputEvent = React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
