// Operations (`/operations`): the current hub of 18 tiles + "Quick access" as one grouped directory. Every tile
// and quick link is kept (same targets and descriptions); links your role cannot open (routeBlock) are hidden.
// The tile badges ("16 Reports", "8 Reports"…) were fixed text, not data, so they are not shown.
import { Link } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { CRISP_SCOPE, Card, CardHeader, PageHeader } from '@/ds/ui'
import { Icon } from '@/ds/icons'

type Item = { to: string; label: string; icon: string; sub: string }
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Cash and ATM',
    items: [
      // client 14.12.2026: every sub-box directly here, in sequence (no box opens more boxes)
      { to: '/operations/cbr-overview', label: 'CBR overview', icon: 'banknote', sub: 'Datewise consolidated cash balance reports.' },
      { to: '/operations/cbr-register', label: 'CBR', icon: 'refresh', sub: 'Replenishment cycles, indents and loading schedules.' },
      // client spec 14.11.2026
      {
        to: '/operations/axis-indent',
        label: 'Axis Indent',
        icon: 'send',
        sub: 'Axis cash indents with denominations: save, submit, approve, issue and withdraw.',
      },
      {
        to: '/operations/eod',
        label: 'EOD consolidated report / overview',
        icon: 'listChecks',
        sub: 'Datewise consolidated CBR balances and daily cash movements.',
      },
      { to: '/operations/monthly-eod', label: 'Monthly EOD', icon: 'calendar', sub: 'Full calendar month EOD submissions.' },
      {
        to: '/operations/crm-eod-request',
        label: 'CRM EOD request',
        icon: 'smartphone',
        sub: 'Cash recycler machine EOD clearances and requests.',
      },
      {
        to: '/operations/cash-loading-overview',
        label: 'Cash loading overview',
        icon: 'truck',
        sub: 'Self funding (SF) CBR and counter verification.',
      },
      {
        to: '/operations/cash-loading-register',
        label: 'Cash loading register',
        icon: 'wallet',
        sub: 'Maintain cash loading records and transactions.',
      },
      {
        to: '/operations/bm-cash-forecast',
        label: 'BM cash forecast',
        icon: 'trendingUp',
        sub: 'Daily BM site cash forecast and required revised indent.',
      },
      // client UAT 16.12.2026: "SF Forecast" renamed "ALF Forecast" and merged with the ALF register tile (one module)
      {
        to: '/operations/alf-forecast',
        label: 'ALF Forecast',
        icon: 'trendingUp',
        sub: 'ALF form → view → submit → email; SF daily forecast, approvals and the ALF register (disbursal and recovery).',
      },
      {
        to: '/finance/site-expenses',
        label: 'Site expenses (BM)',
        icon: 'receipt',
        sub: 'Rent, electricity, housekeeping, staff and other expenses of Business Model sites with bills.',
      },
    ],
  },
  {
    title: 'Statements and data',
    items: [
      { to: '/operations/wla-statements', label: 'WLA statement', icon: 'fileText', sub: 'View and manage WLA statement records.' },
      { to: '/operations/tds-letters', label: 'TDS letters', icon: 'file', sub: 'Manage TDS letters and related documents.' },
      {
        to: '/operations/transaction-data',
        label: 'Transaction data',
        icon: 'database',
        sub: 'Track transaction dates and manage records.',
      },
      { to: '/operations/rp-rolls', label: 'RP rolls', icon: 'printer', sub: 'Receipt paper roll requests and stock.' },
      { to: '/operations/hamp-report', label: 'HAMP report', icon: 'chart', sub: 'HAMP report.' },
      // client UAT 16.12.2026
      {
        to: '/operations/calling-module',
        label: 'Calling Module',
        icon: 'phone',
        sub: 'Track franchisee / site calling, status, follow-up and final remarks.',
      },
      // client spec 14.11.2026
      {
        to: '/operations/non-txn-sites-penalty',
        label: 'Non-TXN Sites & Penalty',
        icon: 'ban',
        sub: 'Zero-transaction ATM days from Daily TXN, complaint dockets, monthly penalties with approval, final and AI reports.',
      },
      {
        to: '/operations/dms-database',
        label: 'DMS Database',
        icon: 'database',
        sub: 'Daily DMS dispense, ICD, disputes, indents and 11 PM cash balance per ATM; Franchisee ATM Report e-mail.',
      },
    ],
  },
  {
    title: 'Service',
    items: [
      { to: '/operations/complaints', label: 'Complaints', icon: 'message', sub: 'View, manage and resolve customer complaints.' },
      {
        to: '/operations/failed-txns-dispute',
        label: 'Failed txns dispute',
        icon: 'alertTriangle',
        sub: 'Customer disputes for failed ATM cash withdrawals and reversals.',
      },
      {
        to: '/operations/charge-back-dispute',
        label: 'Charge back dispute',
        icon: 'refresh',
        sub: 'Charge-back notifications raised by issuing banks.',
      },
      {
        to: '/operations/postal-courier',
        label: 'Postal and courier',
        icon: 'mail',
        sub: 'Manage daak (mail) records and related activities.',
      },
      {
        to: '/franchise/uploads',
        label: 'Franchise uploads',
        icon: 'image',
        sub: 'Site photos, documents and KYC sent from the franchise app: verify, approve or reject.',
      },
    ],
  },
  {
    title: 'Intelligence and setup',
    items: [
      {
        to: '/operations/ai-overview',
        label: 'Operations AI overview',
        icon: 'sparkles',
        sub: 'Pending CBR / EOD, open disputes, overdue tasks and AI observations (never approves).',
      },
      {
        to: '/operations/mis',
        label: 'Operations MIS and reports',
        icon: 'chart',
        sub: 'Four consolidated report categories with funding-model filters, charts and export.',
      },
      {
        to: '/operations/masters',
        label: 'Operations masters and permissions',
        icon: 'database',
        sub: 'The 15 operational masters, funding-model separation and the module × role permission matrix.',
      },
    ],
  },
]

export default function OperationsHome() {
  const role = useRole()
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !routeGate(i.to, role)) })).filter((g) => g.items.length)
  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader info="Day-to-day operations, transactions and service activities." title="Operations" />
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <Card key={g.title}>
            <CardHeader title={g.title} />
            <ul className="divide-y divide-line">
              {g.items.map((i) => (
                <li key={i.to}>
                  <Link to={i.to} className="flex items-start gap-3 px-4 py-2.5 transition hover:bg-brand-50/50">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-600">
                      <Icon name={i.icon} size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium text-ink">{i.label}</span>
                      <span className="block text-label text-muted">{i.sub}</span>
                    </span>
                    <Icon name="chevronRight" size={14} className="mt-2 shrink-0 text-subtle" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  )
}
