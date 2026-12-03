// Operations master data (`/operations/masters`): the 15 operational masters with live record counts and a link
// to each, the Site Master relationship chain and the funding-model separation. Same sources as the current page.
import { Link } from 'react-router-dom'
import { fundingOf } from '@/data/workflow'
import { useComplaintMaster } from '@/pages/operations/intel/opsData'
import { useOpsSources } from '@/pages/operations/intel/sources'
import { Badge } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { MiniTable } from '../shared'
import { IntelFrame, Panel, SourceTag } from './common'

type MasterRow = { no: number; name: string; purpose: string; linked: string; count: number; detail: string; to: string }

export default function Masters() {
  const s = useOpsSources()
  const categories = useComplaintMaster()
  const frs = s.franchises.filter((f) => f.tier === 'Franchise')
  const groups = s.franchises.filter((f) => f.tier !== 'Franchise')
  const funding = s.sites.reduce<Record<string, number>>((m, x) => ({ ...m, [fundingOf(x.siteType)]: (m[fundingOf(x.siteType)] ?? 0) + 1 }), {})
  const rows: MasterRow[] = [
    { no: 1, name: 'Site Master', purpose: 'ATM site information', linked: 'All ERP modules', count: s.sites.length, detail: `${s.sites.filter((x) => x.operational).length} operational`, to: '/master-data/sites' },
    { no: 2, name: 'Franchise Master', purpose: 'Franchise information', linked: 'CBR, Cash loading, EOD, Complaint', count: frs.length, detail: `${frs.filter((f) => f.status === 'Active').length} active`, to: '/franchise/franchise' },
    { no: 3, name: 'Master Franchise / Group Master', purpose: 'Franchise group mapping', linked: 'Site Master, Forecasting, Reports', count: groups.length, detail: `${groups.filter((f) => f.tier === 'Super Master').length} super master · ${groups.filter((f) => f.tier === 'Master').length} master`, to: '/franchise/master' },
    { no: 4, name: 'CBR Master', purpose: 'Full Funding cash replacement records', linked: 'CBR, Monthly EOD, MIS', count: s.cbr.length + s.cbrDaily.length, detail: `${s.cbr.length} CBR / cash replacement records · ${s.cbrDaily.length} daily CBR rows`, to: '/cbr' },
    { no: 5, name: 'Cash Loading Master', purpose: 'Self Funding cash loading records', linked: 'Cash loading, Monthly EOD, MIS', count: s.cl.length + s.register.length, detail: `${s.cl.length} master records · ${s.register.length} register rows (register rows are sample data)`, to: '/operations/cash-loading' },
    { no: 6, name: 'ALF Master', purpose: 'Additional loading fund records', linked: 'Cash loading, Forecasting', count: s.alf.length, detail: `${s.alf.filter((a) => a.status === 'Approved').length} approved`, to: '/operations/alf-forecast' },
    { no: 7, name: 'EOD Master', purpose: 'Routine, cash audit & monthly EOD', linked: 'CBR, Cash loading, MIS', count: s.eod.length + s.monthly.length, detail: `${s.eod.filter((r) => r.type === 'Routine').length} routine · ${s.eod.filter((r) => r.type === 'Cash Audit').length} cash audit · ${s.monthly.length} monthly`, to: '/operations/eod' },
    { no: 8, name: 'Transaction Master', purpose: 'ATM transaction records', linked: 'Forecasting, Disputes, MIS', count: s.txn.length, detail: `${new Set(s.txn.map((t) => t.atmId)).size} sites · ${s.txn.filter((t) => t.status === 'Verified').length} verified`, to: '/operations/txn-data' },
    { no: 9, name: 'Complaint Master', purpose: 'Complaint records', linked: 'Operations, Task, Escalation', count: s.complaints.length, detail: `${s.complaints.filter((c) => c.status === 'Open').length} open · ${categories.filter((c) => c.active).length} categories`, to: '/operations/complaints' },
    { no: 10, name: 'Reconciliation / Dispute Master', purpose: 'Field & chargeback disputes', linked: 'CBR, Cash loading, Transaction', count: s.disputes.length + s.chargebacks.length, detail: `${s.disputes.length} field · ${s.chargebacks.length} chargeback`, to: '/operations/reconciliation' },
    { no: 11, name: 'Postal / Courier Master', purpose: 'Inward & outward dak', linked: 'Legal, Finance, HRMS', count: s.inward.length + s.outward.length, detail: `${s.inward.length} inward · ${s.outward.length} outward`, to: '/operations/daak' },
    { no: 12, name: 'WLA Statement Master', purpose: 'Uploaded bank statements', linked: 'Finance, Accounts', count: s.wla.length, detail: `${s.wla.filter((w) => w.status === 'Accepted').length} accepted · ${s.wla.filter((w) => w.status === 'Pending Verification').length} pending verification`, to: '/operations/wla-statement' },
    { no: 13, name: 'TDS Document Master', purpose: 'TDS letters', linked: 'Finance, Franchise app', count: s.tds.length, detail: `${s.tds.filter((w) => w.status === 'Active').length} active · ${new Set(s.tds.map((t) => t.fy)).size} financial years`, to: '/operations/tds' },
    { no: 14, name: 'DMS Dashboard Master', purpose: 'DMS operational records', linked: 'MIS & reports', count: s.monthly.length, detail: 'DMS vs physical closing per site-month (monthly EOD reconciliation)', to: '/operations/mis' },
    { no: 15, name: 'Address Master', purpose: 'Reusable address records', linked: 'Onboarding setup, Postal, Legal', count: s.addresses.length, detail: 'Snapshot frozen on each dispatch', to: '/operations/daak' },
  ]
  const chain = ['Dexter India Site Master', 'Master Franchise / Group', 'Master Franchise', 'Franchise', 'ATM sites']
  return (
    <IntelFrame
      title="Operations master data"
      active="/operations/masters"
      meta={<SourceTag kind="live" />}
      sub="Common entities (site, franchise, group) are referenced from the central masters; modules keep only their own transactions."
    >
      <Panel title="Required master data · 15 masters" sub="Record counts are read live from each module" flush>
        <MiniTable
          heads={['S.N.', 'Master data', 'Purpose', 'Linked modules', 'Records', 'Detail', '']}
          empty="No masters."
          rows={rows.map((r) => [
            <span className="text-muted">{r.no}</span>,
            <span className="font-semibold text-ink">{r.name}</span>,
            r.purpose,
            <span className="text-ink-soft">{r.linked}</span>,
            <span className="text-[14px] font-semibold text-brand-700 tabular-nums">{r.count.toLocaleString('en-IN')}</span>,
            <span className="text-[12px] text-muted">{r.detail}</span>,
            <Link to={r.to} className="inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap text-brand-700 hover:underline">
              Open <Icon name="arrowRight" size={13} />
            </Link>,
          ])}
        />
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Site Master: common data relationship" sub="Site ID / ATM ID is the primary reference; franchise ID, master franchise ID, funding model and operational status come from Site Master">
          <div className="flex flex-col items-start gap-1">
            {chain.map((c, i) => (
              <div key={c} className="flex flex-col items-start">
                <span className="rounded-md border border-line bg-sunken px-3 py-1.5 text-[13px] font-medium text-ink" style={{ marginLeft: i * 16 }}>
                  {c}
                </span>
                <span className="text-muted" style={{ marginLeft: i * 16 + 12 }}>
                  <Icon name="chevronDown" size={14} />
                </span>
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5" style={{ marginLeft: chain.length * 16 }}>
              {['CBR', 'Cash Loading', 'EOD', 'Transaction', 'Complaint', 'Dispute', 'Installation', 'Forecasting'].map((m) => (
                <Badge key={m} tone="brand">
                  {m}
                </Badge>
              ))}
            </div>
          </div>
          <p className="mt-3 text-[12px] text-muted">When a site's franchise changes, historical transactions keep their original mapping (history preserved in Site Master).</p>
        </Panel>
        <Panel title="Funding model separation" sub="CBR and cash loading financial records never mix">
          <div className="mb-3 flex flex-wrap gap-2">
            {Object.entries(funding).map(([k, v]) => (
              <Badge key={k} tone={k === 'Full Funding' ? 'info' : k === 'Self Funding' ? 'success' : 'neutral'}>
                {k}: {v} sites
              </Badge>
            ))}
          </div>
          <div className="space-y-2 text-[13px]">
            <div className="rounded-md border border-info-600/20 bg-info-50 px-3 py-2 text-info-700">
              <b>Full Funding:</b> Site Master → CBR Master → Full Funding EOD → Monthly CBR reconciliation → MIS
            </div>
            <div className="rounded-md border border-success-600/20 bg-success-50 px-3 py-2 text-success-700">
              <b>Self Funding:</b> Site Master → Cash Loading Master → Self Funding EOD → Monthly cash loading reconciliation → MIS
            </div>
            <div className="rounded-md border border-line bg-sunken px-3 py-2 text-ink-soft">
              <b>Common:</b> Transaction, Site and Franchise Masters are linked to both models through controlled references.
            </div>
          </div>
        </Panel>
      </div>
    </IntelFrame>
  )
}
