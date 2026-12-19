// Shared pieces for the Business Model operations screens (BM / FFM cash forecast, ALF forecast, site expenses).
// Data: the current app's payout stores (`@/data/payout`) and the BM page-local metadata (`@/pages/payout/business/bmStore`).
// API mode: PayoutDataNotice hydrates every payout store (same loaders as the current app's withPayoutData gate), so the
// routes do not need the gate around them. Roles outside the server's payout readers (canReadPayout) load only the
// forecast store instead, with a neutral note. Server calls go through the current `mirror` helpers in `@/data/payoutApi`,
// which show the error toast and reload the store; the screens await them and toast success only when they resolve true.
import { useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { inrP } from '@/data/payout'
import { forecastLoader } from '@/data/payoutApi'
import { useRole } from '@/lib/rbac'
import { CRISP_SCOPE, Badge, Input, PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { LoadNotice, PayoutDataNotice } from '~/modules/payouts/shared'
import { PAYOUT_HIDDEN_NOTE, canReadPayout } from '~/shell/serverGates'

/** The signed-in role can read /payout/* (BM site register, payouts, expenses). Other roles (Operations Team,
 *  Engineer…) still use the forecasts (/forecast/*), so those pages load only the forecast store for them. */
export const useCanReadPayout = () => canReadPayout(useRole())

/** Roles without payout access: load only the forecasts (no /payout/* call, so no "limited to" error) and say,
 *  without alarm, that payout figures are left out. */
function ForecastOnlyNotice() {
  return (
    <>
      <LoadNotice state={forecastLoader.use()} />
      <p className="mb-2 shrink-0 truncate text-[12px] text-muted" title={`${PAYOUT_HIDDEN_NOTE} Site lists here come from the Site Master.`}>
        {PAYOUT_HIDDEN_NOTE} Site lists here come from the Site Master.
      </p>
    </>
  )
}

export { inrP }
/** Whole-rupee amount from paise ("₹1,24,560"). */
export const rs = (p: number) => inrP(p, 0)
export const tableNum = (p: number) => <span className="whitespace-nowrap tabular-nums">{inrP(p)}</span>

/** "24 Nov 2026" for yyyy-mm-dd or an ISO time. */
export const dmy = (d?: string) => {
  if (!d) return '—'
  const t = new Date(d.length > 10 ? d : `${d}T00:00:00`)
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
export const dmyTime = (d?: string) =>
  d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'

const TONE: Record<string, string> = {
  Draft: 'neutral',
  Submitted: 'info',
  Approved: 'success',
  Rejected: 'danger',
  Reversed: 'neutral',
  Recorded: 'info',
  Due: 'warning',
  'Partially Paid': 'warning',
  Paid: 'success',
  Overdue: 'danger',
  '—': 'neutral',
}
export function StatusTag({ status }: { status: string }) {
  return (
    <Badge tone={TONE[status] ?? 'neutral'} dot>
      {status}
    </Badge>
  )
}

/** Rupee text input (typed in rupees, validated by the caller with parseRupees, stored in paise). */
export function RupeeInput({ value, onChange, invalid, className = '', ...rest }: { value: string; onChange: (v: string) => void; invalid?: boolean; className?: string; placeholder?: string; disabled?: boolean; 'aria-label'?: string; id?: string }) {
  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[13px] text-muted">₹</span>
      <Input inputMode="decimal" className="pl-6 text-right tabular-nums" value={value} invalid={invalid} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} {...rest} />
    </div>
  )
}

/** BM / FFM / ALF switch (as in the current screens): BM and FFM are views of the cash forecast, ALF its own page. */
export function ForecastSwitch({ value, onChange }: { value: 'BM' | 'SF' | 'FFM' | 'ALF'; onChange?: (v: 'BM' | 'SF' | 'FFM') => void }) {
  const navigate = useNavigate()
  return (
    <Tabs
      inline
      chips
      className="!mb-0"
      value={value}
      onChange={(v: 'BM' | 'SF' | 'FFM' | 'ALF') => {
        if (v === value) return
        if (v === 'ALF') navigate('/operations/alf-forecast')
        else if (onChange) onChange(v)
        else navigate(v === 'FFM' ? '/operations/bm-cash-forecast?kind=ffm' : v === 'SF' ? '/operations/sf-cash-forecast' : '/operations/bm-cash-forecast')
      }}
      tabs={[
        { value: 'BM', label: 'BM' },
        { value: 'SF', label: 'SF' },
        { value: 'FFM', label: 'FFM' },
        { value: 'ALF', label: 'ALF' },
      ]}
    />
  )
}

/** Page frame: Operations breadcrumb, title, actions, payout data notice (API mode).
 *  `fill`: list layout — the page fills the viewport and the last child (a table card) takes the rest, so only its rows scroll. */
export function OpsFrame({ title, crumb, meta, actions, sub, fill = false, children }: { title: ReactNode; crumb: string; meta?: ReactNode; actions?: ReactNode; sub?: ReactNode; fill?: boolean; children: ReactNode }) {
  const payout = useCanReadPayout()
  return (
    <div {...(fill ? { 'data-fill': true } : {})} data-crisp-page className={`${fill ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'} ${CRISP_SCOPE}`}>
      {payout ? <PayoutDataNotice /> : <ForecastOnlyNotice />}
      <PageHeader title={title} breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: crumb }]} meta={meta} actions={actions} singleLine={fill} />
      {sub ? (
        <p className={fill ? '-mt-1 mb-2 shrink-0 truncate text-[12px] text-muted' : '-mt-2 mb-3 text-[13px] text-muted'} title={fill && typeof sub === 'string' ? sub : undefined}>
          {sub}
        </p>
      ) : null}
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>{children}</div>
    </div>
  )
}

/** Header-row checkbox + row checkbox helpers for a selectable DataTable. */
export function selectColumn<T extends { id: string }>(rows: T[], sel: Set<string>, setSel: (s: Set<string>) => void, label: (r: T) => string) {
  const all = rows.length > 0 && rows.every((r) => sel.has(r.id))
  return {
    key: 'sel',
    header: <input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} />,
    cell: (r: T) => (
      <input
        type="checkbox"
        aria-label={`Select ${label(r)}`}
        checked={sel.has(r.id)}
        onChange={() => {
          const n = new Set(sel)
          if (n.has(r.id)) n.delete(r.id)
          else n.add(r.id)
          setSel(n)
        }}
      />
    ),
  }
}

/** Totals strip shown under a table (the current screens show these in a table footer row). */
export function TotalsBar({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="flex shrink-0 items-center gap-x-6 overflow-x-auto border-t border-brand-100 bg-brand-50 px-4 py-1.5 text-[12px] font-semibold whitespace-nowrap text-brand-800">
      {items.map(([l, v]) => (
        <span key={l}>
          {l}: <span className="tabular-nums text-ink">{v}</span>
        </span>
      ))}
    </div>
  )
}
