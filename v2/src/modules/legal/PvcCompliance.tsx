import { Link } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, PageHeader, StatCard } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { PageSwitch } from '~/shell/PageSwitch'
import { PVC_API, PVC_PAGES, usePvcPolicy, usePvcRoles } from './pvc'
import { enc, errText } from './shared'

type Group = { key: string; label: string; total: number; compliant: number; nonCompliant: number; expiring: number; expired: number; rate: number }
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
    { key: 'l', header: label, cell: (g: Group) => (link(g) ? <Link to={link(g)!} className="font-medium text-ink hover:text-brand-700">{g.label}</Link> : <span className="font-medium text-ink">{g.label}</span>) },
    { key: 't', header: 'Total', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.total}</span> },
    { key: 'c', header: 'Compliant', align: 'right', cell: (g: Group) => <span className="tabular-nums text-success-700">{g.compliant}</span> },
    { key: 'n', header: 'Non-compliant', align: 'right', cell: (g: Group) => <span className="tabular-nums text-danger-700">{g.nonCompliant}</span> },
    { key: 'e', header: 'Expiring', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.expiring}</span> },
    { key: 'x', header: 'Expired', align: 'right', cell: (g: Group) => <span className="tabular-nums">{g.expired}</span> },
    { key: 'r', header: 'Rate', align: 'right', cell: (g: Group) => <Badge tone={g.rate >= 95 ? 'success' : g.rate >= 80 ? 'warning' : 'danger'}>{g.rate.toFixed(1)}%</Badge> },
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: 'Legal documents', to: '/legal' }]}
        title="PVC compliance"
        meta={d ? <Badge tone={d.rate >= 95 ? 'success' : d.rate >= 80 ? 'warning' : 'danger'}>{d.rate.toFixed(2)}% compliant</Badge> : null}
        actions={can.admin ? <Button variant="secondary" size="sm" icon="refresh" onClick={runNow}>Run PVC check now</Button> : null}
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/compliance" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard loading={loading} label="Compliant" value={d?.compliant} icon="checkCircle" tone="success" to={`${P}?compliance=COMPLIANT`} hint={d ? `of ${d.applicable} PVC-mandatory persons` : undefined} />
        <StatCard loading={loading} label="Non-compliant" value={d?.nonCompliant} icon="alertTriangle" to={`${P}?compliance=NON_COMPLIANT`} hint="Missing, pending, rejected or expired" />
        <StatCard loading={loading} label="Expiring (≤ 30 days)" value={d?.expiring} icon="clock" tone="warning" to={`${P}?reason=PVC_EXPIRING_SOON`} />
        <StatCard loading={loading} label="Expired" value={d?.expired} icon="ban" to={`${P}?reason=PVC_EXPIRED`} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <StatCard loading={loading} label="Pending upload" value={d?.pendingUpload} to={`${P}?reason=PVC_NOT_SUBMITTED`} />
        <StatCard loading={loading} label="Pending verification" value={d?.pendingVerification} to={`${P}?reason=PVC_PENDING_VERIFICATION`} />
        <StatCard loading={loading} label="Approval pending" value={d?.pendingApproval} to={`${P}?reason=PVC_PENDING_APPROVAL`} />
        <StatCard loading={loading} label="Modification required" value={d?.modificationRequired} to={`${P}?reason=PVC_MODIFICATION_REQUIRED`} />
        <StatCard loading={loading} label="7-day critical" value={d?.critical7} to={`${P}?reason=PVC_EXPIRING_SOON`} />
        <StatCard loading={loading} label="Acknowledgement pending" value={d?.ackPending} to="/legal/pvc/reminders?open=1" />
        <StatCard loading={loading} label="Escalated" value={d?.escalated} to="/legal/pvc/reminders?escalated=true" />
        <StatCard loading={loading} label="Active overrides" value={d?.overridesActive} to="/legal/pvc/overrides?status=Active" />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Expiry report" icon="calendar" description="Current approved PVCs by days left" />
          <ul className="divide-y divide-line text-[13px]">
            {(['0-7', '8-15', '16-30', '31-60', 'expired'] as const).map((b) => (
              <li key={b} className="flex items-center justify-between px-4 py-2">
                <span className="text-ink-soft">{b === 'expired' ? 'Expired' : `${b} days`}</span>
                <span className={`font-semibold tabular-nums ${b === 'expired' || b === '0-7' ? 'text-danger-700' : 'text-ink'}`}>{d ? d.buckets[b] : '—'}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Compliance by franchise" icon="building" description="Franchisee, master franchisee and franchise staff records" />
          <DataTable loading={loading} rows={d?.byFranchise ?? []} rowKey={(g: Group) => g.key} minWidth={640} empty={<EmptyState icon="building" title="No franchise persons yet" />} columns={groupCols('Franchise', (g) => `${P}?frId=${enc(g.key)}`)} />
        </Card>
      </div>
      <Card className="mt-4 overflow-hidden">
        <CardHeader title="Compliance by person type" icon="users" />
        <DataTable loading={loading} rows={d?.byPersonType ?? []} rowKey={(g: Group) => g.key} minWidth={640} empty={<EmptyState icon="users" title="No PVC-mandatory persons yet" />} columns={groupCols('Person type', (g) => `${P}?personType=${enc(g.key)}`)} />
      </Card>
    </div>
  )
}
