// Operations master data (`/operations/masters`): the 15 operational masters with live record counts and a link
// to each, the Site Master relationship chain and the funding-model separation. Same sources as the current page.
import { useSearchParams } from 'react-router-dom'
import { NAV, matchLink } from '@/shell/nav'
import { fundingOf } from '@/data/workflow'
import { useComplaintMaster } from './opsData'
import { useOpsSources } from './sources'
import { Badge } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { Tabs } from '@/ds/kit'
import { IntelFrame, Panel, SourceTag } from './common'

type MasterRow = { no: number; name: string; purpose: string; linked: string; count: number; detail: string; to: string }

const VIEWS = ['masters', 'relationship', 'funding'] as const

export default function Masters() {
  const [params] = useSearchParams()
  const view = VIEWS.find((v) => v === params.get('view')) ?? 'masters'
  const s = useOpsSources()
  const categories = useComplaintMaster()
  const frs = s.franchises.filter((f) => f.tier === 'Franchise')
  const groups = s.franchises.filter((f) => f.tier !== 'Franchise')
  const funding = s.sites.reduce<Record<string, number>>(
    (m, x) => ({ ...m, [fundingOf(x.siteType)]: (m[fundingOf(x.siteType)] ?? 0) + 1 }),
    {},
  )
  const rows: MasterRow[] = [
    {
      no: 1,
      name: 'Site Master',
      purpose: 'ATM site information',
      linked: 'All ERP modules',
      count: s.sites.length,
      detail: `${s.sites.filter((x) => x.operational).length} operational`,
      to: '/projects/site-master',
    },
    {
      no: 2,
      name: 'Franchise Master',
      purpose: 'Franchise information',
      linked: 'CBR, Cash loading, EOD, Complaint',
      count: frs.length,
      detail: `${frs.filter((f) => f.status === 'Active').length} active`,
      to: '/franchise/franchise',
    },
    {
      no: 3,
      name: 'Master Franchise / Group Master',
      purpose: 'Franchise group mapping',
      linked: 'Site Master, Forecasting, Reports',
      count: groups.length,
      detail: `${groups.filter((f) => f.tier === 'Super Master').length} super master · ${groups.filter((f) => f.tier === 'Master').length} master`,
      to: '/franchise/master',
    },
    {
      no: 4,
      name: 'CBR Master',
      purpose: 'Full Funding cash replacement records',
      linked: 'CBR, Monthly EOD, MIS',
      count: s.cbr.length + s.cbrDaily.length,
      detail: `${s.cbr.length} CBR / cash replacement records · ${s.cbrDaily.length} daily CBR rows`,
      to: '/operations/cbr-overview',
    },
    {
      no: 5,
      name: 'Cash Loading Master',
      purpose: 'Self Funding cash loading records',
      linked: 'Cash loading, Monthly EOD, MIS',
      count: s.cl.length + s.register.length,
      detail: `${s.cl.length} master records · ${s.register.length} register rows (register rows are sample data)`,
      to: '/operations/cash-loading-overview',
    },
    {
      no: 6,
      name: 'ALF Master',
      purpose: 'Additional loading fund records',
      linked: 'Cash loading, Forecasting',
      count: s.alf.length,
      detail: `${s.alf.filter((a) => a.status === 'Approved').length} approved`,
      to: '/operations/alf-forecast',
    },
    {
      no: 7,
      name: 'EOD Master',
      purpose: 'Routine, cash audit & monthly EOD',
      linked: 'CBR, Cash loading, MIS',
      count: s.eod.length + s.monthly.length,
      detail: `${s.eod.filter((r) => r.type === 'Routine').length} routine · ${s.eod.filter((r) => r.type === 'Cash Audit').length} cash audit · ${s.monthly.length} monthly`,
      to: '/operations/eod',
    },
    {
      no: 8,
      name: 'Transaction Master',
      purpose: 'ATM transaction records',
      linked: 'Forecasting, Disputes, MIS',
      count: s.txn.length,
      detail: `${new Set(s.txn.map((t) => t.atmId)).size} sites · ${s.txn.filter((t) => t.status === 'Verified').length} verified`,
      to: '/operations/transaction-data',
    },
    {
      no: 9,
      name: 'Complaint Master',
      purpose: 'Complaint records',
      linked: 'Operations, Task, Escalation',
      count: s.complaints.length,
      detail: `${s.complaints.filter((c) => c.status === 'Open').length} open · ${categories.filter((c) => c.active).length} categories`,
      to: '/operations/complaints',
    },
    {
      no: 10,
      name: 'Reconciliation / Dispute Master',
      purpose: 'Field & chargeback disputes',
      linked: 'CBR, Cash loading, Transaction',
      count: s.disputes.length + s.chargebacks.length,
      detail: `${s.disputes.length} field · ${s.chargebacks.length} chargeback`,
      to: '/operations/reconciliation',
    },
    {
      no: 11,
      name: 'Postal / Courier Master',
      purpose: 'Inward & outward dak',
      linked: 'Legal, Finance, HRMS',
      count: s.inward.length + s.outward.length,
      detail: `${s.inward.length} inward · ${s.outward.length} outward`,
      to: '/operations/postal-courier',
    },
    {
      no: 12,
      name: 'WLA Statement Master',
      purpose: 'Uploaded bank statements',
      linked: 'Finance, Accounts',
      count: s.wla.length,
      detail: `${s.wla.filter((w) => w.status === 'Accepted').length} accepted · ${s.wla.filter((w) => w.status === 'Pending Verification').length} pending verification`,
      to: '/operations/wla-statements',
    },
    {
      no: 13,
      name: 'TDS Document Master',
      purpose: 'TDS letters',
      linked: 'Finance, Franchise app',
      count: s.tds.length,
      detail: `${s.tds.filter((w) => w.status === 'Active').length} active · ${new Set(s.tds.map((t) => t.fy)).size} financial years`,
      to: '/operations/tds-letters',
    },
    {
      no: 14,
      name: 'DMS Dashboard Master',
      purpose: 'DMS operational records',
      linked: 'MIS & reports',
      count: s.monthly.length,
      detail: 'DMS vs physical closing per site-month (monthly EOD reconciliation)',
      to: '/operations/mis',
    },
    {
      no: 15,
      name: 'Address Master',
      purpose: 'Reusable address records',
      linked: 'Onboarding setup, Postal, Legal',
      count: s.addresses.length,
      detail: 'Snapshot frozen on each dispatch',
      to: '/operations/postal-courier',
    },
  ]
  const chain = ['Dexter India Site Master', 'Master Franchise / Group', 'Master Franchise', 'Franchise', 'ATM sites']
  return (
    <IntelFrame
      title="Operations master data"
      active="/operations/masters"
      meta={<SourceTag kind="live" />}
      sub="Common entities (site, franchise, group) are referenced from the central masters; modules keep only their own transactions."
    >
      <Tabs
        chips
        param="view"
        tabs={[
          { value: 'masters', label: 'All masters', icon: 'database', count: rows.length },
          { value: 'relationship', label: 'Site Master relationship', icon: 'layers' },
          { value: 'funding', label: 'Funding model separation', icon: 'banknote' },
        ]}
      />
      {view === 'masters' && (
        <>
          <p className="text-label text-muted">
            Record counts are read live from each module. Each master is kept in the page named on its box; open that page from its own area
            in the sidebar.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {rows.map((r) => (
              <div key={r.no} className="flex min-w-0 flex-col rounded-lg border border-line bg-paper px-3.5 py-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 text-body leading-snug font-semibold text-ink">
                    <span className="mr-1 text-muted tabular-nums">{r.no}.</span>
                    {r.name}
                  </span>
                </div>
                <span className="mt-1.5 text-page leading-none font-semibold text-brand-700 tabular-nums">
                  {r.count.toLocaleString('en-IN')}
                </span>
                <span className="mt-1 truncate text-label text-muted">{r.detail}</span>
                <span className="mt-2 truncate border-t border-line pt-1.5 text-label text-ink-soft">
                  {r.purpose} · <span className="text-muted">{r.linked}</span>
                </span>
                {(() => {
                  const home = matchLink(NAV, r.to.split('?')[0])
                  return home ? (
                    <span className="mt-1 truncate text-caption text-muted">
                      Managed in {home.group.title} › {home.link.label}
                    </span>
                  ) : null
                })()}
              </div>
            ))}
          </div>
        </>
      )}
      {view === 'relationship' && (
        <Panel
          title="Site Master: common data relationship"
          sub="Site ID / ATM ID is the primary reference; franchise ID, master franchise ID, funding model and operational status come from Site Master"
        >
          <div className="flex flex-col items-start gap-1">
            {chain.map((c, i) => (
              <div key={c} className="flex flex-col items-start">
                <span
                  className="rounded-md border border-line bg-sunken px-3 py-1.5 text-body font-medium text-ink"
                  style={{ marginLeft: i * 16 }}
                >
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
          <p className="mt-3 text-label text-muted">
            When a site's franchise changes, historical transactions keep their original mapping (history preserved in Site Master).
          </p>
        </Panel>
      )}
      {view === 'funding' && (
        <Panel title="Funding model separation" sub="CBR and cash loading financial records never mix">
          <div className="mb-3 flex flex-wrap gap-2">
            {Object.entries(funding).map(([k, v]) => (
              <Badge key={k} tone={k === 'Full Funding' ? 'info' : k === 'Self Funding' ? 'success' : 'neutral'}>
                {k}: {v} sites
              </Badge>
            ))}
          </div>
          <div className="space-y-2 text-body">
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
      )}
    </IntelFrame>
  )
}
