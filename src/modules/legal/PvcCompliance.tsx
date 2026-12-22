import { Link } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { CRISP_SCOPE, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { PageSwitch } from '@/shell/PageSwitch'
import { PVC_API, PVC_PAGES, usePvcPolicy, usePvcRoles } from './pvc'
import { enc, errText } from './shared'

type Group = {
  key: string
  label: string
  total: number
  compliant: number
  nonCompliant: number
  expiring: number
  expired: number
  rate: number
}
type Dash = {
  today: string
  applicable: number
  compliant: number
  nonCompliant: number
  expiring: number
  expired: number
  rate: number
  pendingUpload: number
  pendingVerification: number
  pendingApproval: number
  modificationRequired: number
  rejected: number
  critical7: number
  ackPending: number
  escalated: number
  overridesActive: number
  exited: number
  buckets: Record<'0-7' | '8-15' | '16-30' | '31-60' | 'expired', number>
  byFranchise: Group[]
  byPersonType: Group[]
}
const P = '/legal/pvc/persons'

/** PVC compliance dashboard (spec §30-32): compliant / non-compliant / expiring / expired, rate, buckets, per franchise. */
export default function PvcCompliance() {
  const toast = useToast()
  const res = useApi(() => get<Dash>(`${PVC_API}/dashboard`), [])
  const pol = usePvcPolicy()
  const can = usePvcRoles(pol.data)
  const d = res.data
  const loading = res.loading && !d
  const runNow = async () => {
    try {
      const r = await post<Record<string, number>>(`${PVC_API}/run-daily`)
      toast.success('PVC check run', `${r.expired ?? 0} expired · ${r.reminders ?? 0} reminders · ${r.escalated ?? 0} escalations`)
      res.reload()
    } catch (e) {
      toast.error('Could not run the PVC check', errText(e))
    }
  }
  if (res.error && !d) return <ErrorState title="Could not load the PVC dashboard" message={res.error} onRetry={res.reload} />
  const groupCols = (label: string, link: (g: Group) => string | null) => [
    {
      key: 'l',
      header: label,
      cell: (g: Group) =>
        link(g) ? (
          <Link to={link(g)!} className="block max-w-[16rem] truncate font-medium text-ink hover:text-brand-700" title={g.label}>
            {g.label}
          </Link>
        ) : (
          <span className="block max-w-[16rem] truncate font-medium text-ink" title={g.label}>
            {g.label}
          </span>
        ),
    },
    { key: 't', header: 'Total', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.total}</span> },
    {
      key: 'c',
      header: 'Compliant',
      align: 'right',
      cell: (g: Group) => <span className="tabular-nums text-success-700">{g.compliant}</span>,
    },
    {
      key: 'n',
      header: 'Non-compliant',
      align: 'right',
      cell: (g: Group) => <span className="tabular-nums text-danger-700">{g.nonCompliant}</span>,
    },
    { key: 'e', header: 'Expiring', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.expiring}</span> },
    { key: 'x', header: 'Expired', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.expired}</span> },
    {
      key: 'r',
      header: 'Rate',
      align: 'right',
      cell: (g: Group) => (
        <span className="whitespace-nowrap">
          <Badge tone={g.rate >= 95 ? 'success' : g.rate >= 80 ? 'warning' : 'danger'}>{g.rate.toFixed(1)}%</Badge>
        </span>
      ),
    },
  ]
  // One slim KPI strip (each cell opens the matching filtered list); red / amber only when the number is not zero.
  const kpis: { label: string; value?: number; to: string; tone?: 'success' | 'warning' | 'danger'; hint?: string }[] = [
    {
      label: 'Compliant',
      value: d?.compliant,
      to: `${P}?compliance=COMPLIANT`,
      tone: 'success',
      hint: d ? `of ${d.applicable} PVC-mandatory persons` : undefined,
    },
    {
      label: 'Non-compliant',
      value: d?.nonCompliant,
      to: `${P}?compliance=NON_COMPLIANT`,
      tone: 'danger',
      hint: 'Missing, pending, rejected or expired',
    },
    { label: 'Expiring ≤ 30 days', value: d?.expiring, to: `${P}?reason=PVC_EXPIRING_SOON`, tone: 'warning' },
    { label: 'Expired', value: d?.expired, to: `${P}?reason=PVC_EXPIRED`, tone: 'danger' },
    { label: 'Pending upload', value: d?.pendingUpload, to: `${P}?reason=PVC_NOT_SUBMITTED` },
    { label: 'Pending verification', value: d?.pendingVerification, to: `${P}?reason=PVC_PENDING_VERIFICATION` },
    { label: 'Approval pending', value: d?.pendingApproval, to: `${P}?reason=PVC_PENDING_APPROVAL` },
    { label: 'Modification required', value: d?.modificationRequired, to: `${P}?reason=PVC_MODIFICATION_REQUIRED` },
    { label: '7-day critical', value: d?.critical7, to: `${P}?reason=PVC_EXPIRING_SOON`, tone: 'danger' },
    { label: 'Acknowledgement pending', value: d?.ackPending, to: '/legal/pvc/reminders?open=1', tone: 'warning' },
    { label: 'Escalated', value: d?.escalated, to: '/legal/pvc/reminders?escalated=true', tone: 'danger' },
    { label: 'Active overrides', value: d?.overridesActive, to: '/legal/pvc/overrides?status=Active' },
  ]
  const toneText = { success: 'text-success-700', warning: 'text-warning-700', danger: 'text-danger-700' }
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Police Verification Report (PVC)', to: '/legal/pvc' }]}
        title="Compliance dashboard"
        meta={
          d ? <Badge tone={d.rate >= 95 ? 'success' : d.rate >= 80 ? 'warning' : 'danger'}>{d.rate.toFixed(2)}% compliant</Badge> : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={res.reload}>
              Refresh
            </Button>
            {can.admin ? (
              <Button variant="secondary" size="sm" icon="shield" onClick={runNow}>
                Run PVC check now
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/compliance" />
      <Card className="mb-3 grid shrink-0 grid-cols-6 divide-x divide-line overflow-hidden">
        {kpis.map((k) => (
          <Link
            key={k.label}
            to={k.to}
            title={k.hint ? `${k.label} · ${k.hint}` : k.label}
            className="min-w-0 px-2.5 py-1.5 transition hover:bg-sunken"
          >
            <span className="block truncate text-caption text-muted">{k.label}</span>
            <span className={`block text-title leading-5 font-semibold tabular-nums ${k.value && k.tone ? toneText[k.tone] : 'text-ink'}`}>
              {loading ? '—' : (k.value ?? '—')}
            </span>
          </Link>
        ))}
      </Card>
      {/* 21.12.2026: expiry and person type side by side, franchises full width below (no empty column beside the tables) */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <CardHeader title="Expiry report" icon="calendar" description="By days left" />
          <ul className="divide-y divide-line text-body">
            {(['0-7', '8-15', '16-30', '31-60', 'expired'] as const).map((b) => (
              <li key={b} className="flex items-center justify-between px-4 py-1.5">
                <span className="text-ink-soft">{b === 'expired' ? 'Expired' : `${b} days`}</span>
                <span
                  className={`font-semibold tabular-nums ${(b === 'expired' || b === '0-7') && d?.buckets[b] ? 'text-danger-700' : 'text-ink'}`}
                >
                  {d ? d.buckets[b] : '—'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="flex min-h-56 flex-col overflow-hidden">
          <CardHeader title="Compliance by person type" icon="users" />
          <DataTable
            loading={loading}
            rows={d?.byPersonType ?? []}
            rowKey={(g: Group) => g.key}
            minWidth={640}
            empty={<EmptyState icon="users" title="No PVC-mandatory persons yet" />}
            columns={groupCols('Person type', (g) => `${P}?personType=${enc(g.key)}`)}
          />
        </Card>
        <Card className="flex min-h-56 flex-col overflow-hidden lg:col-span-2">
          <CardHeader
            title="Compliance by franchise"
            icon="building"
            description="Franchisee, master franchisee and franchise staff records"
          />
          <DataTable
            loading={loading}
            rows={d?.byFranchise ?? []}
            rowKey={(g: Group) => g.key}
            minWidth={640}
            empty={<EmptyState icon="building" title="No franchise persons yet" />}
            columns={groupCols('Franchise', (g) => `${P}?frId=${enc(g.key)}`)}
          />
        </Card>
      </div>
    </div>
  )
}
