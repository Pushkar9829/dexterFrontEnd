// Postal & courier (`/operations/daak`, `/operations/daak/:sub`): six tabs — dashboard, inward dak, outward dak,
// address master, linked expenses, cheques in custody. Same data layer as the current hub (`@/data/daakData`,
// daakLoader → /courier/* in API mode) and the same rights (canManageDak: Postal / Courier Executive or Admin;
// approve: Admin). The tab comes from the path (`/operations/daak/inward`) or `?tab=` with the old aliases
// (register / received → inward, sent → outward, branch → dashboard, addresses → address-master), as before.
import { useMemo } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { DELIVERY_STATUSES, INWARD_STATUSES, daakLoader, useDaakLoad, useDaakState, type ChequeRecord } from '@/data/daakData'
import { apiEnabled } from '@/data/opsApi'
import { canManageDak, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, PageHeader, StatCard } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import AddressTab from './AddressTab'
import ExpensesTab from './ExpensesTab'
import InwardTab from './InwardTab'
import OutwardTab from './OutwardTab'
import { BASE, SignedInAs, deliveryTone, fmtDt, inwardTone, rupees } from './ui'

const TABS = [
  { value: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { value: 'inward', label: 'Inward dak', icon: 'arrowLeft' },
  { value: 'outward', label: 'Outward dak', icon: 'arrowRight' },
  { value: 'address-master', label: 'Address master', icon: 'mapPin' },
  { value: 'expenses', label: 'Linked expenses', icon: 'receipt' },
  { value: 'cheques', label: 'Cheques in custody', icon: 'landmark' },
] as const
type TabKey = (typeof TABS)[number]['value']
// older links used ?tab=register / received / sent
const ALIAS: Record<string, TabKey> = { register: 'inward', received: 'inward', sent: 'outward', branch: 'dashboard', addresses: 'address-master' }

function Dashboard() {
  const { inward, outward, expenses } = useDaakState()
  const pendingInward = inward.filter((r) => r.status === 'Received' || r.status === 'Inwarded').length
  const inTransit = outward.filter((r) => r.deliveryStatus === 'Dispatched' || r.deliveryStatus === 'In Transit').length
  const noExpense = outward.filter((r) => r.charges > 0 && !r.expenseRef).length
  const spend = outward.reduce((s, r) => s + r.charges, 0)
  const recent = useMemo(
    () =>
      [...inward.flatMap((r) => r.history.map((h) => ({ ...h, ref: r.id }))), ...outward.flatMap((r) => r.history.map((h) => ({ ...h, ref: r.id })))]
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .slice(0, 10),
    [inward, outward],
  )
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inward dak" value={inward.length} hint={`${pendingInward} awaiting assignment / storage`} icon="arrowLeft" to={`${BASE}/inward`} />
        <StatCard label="Outward dak" value={outward.length} hint={`${inTransit} dispatched / in transit`} icon="arrowRight" to={`${BASE}/outward`} />
        <StatCard label="Courier spend" value={rupees(spend)} hint={`${expenses.length} linked HRMS expense(s)`} icon="receipt" to={`${BASE}/expenses`} />
        <StatCard label="Expense not raised" value={noExpense} hint="Dispatches with charges but no expense ref." icon="bag" to={`${BASE}/outward`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader title="Inward by status" />
          <ul className="space-y-2 px-4 py-3">
            {INWARD_STATUSES.map((s) => (
              <li key={s} className="flex items-center justify-between text-[13px]">
                <Link to={`${BASE}/inward?status=${encodeURIComponent(s)}`}>
                  <Badge tone={inwardTone(s)} dot>{s}</Badge>
                </Link>
                <b className="tabular-nums">{inward.filter((r) => r.status === s).length}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Outward by delivery status" />
          <ul className="space-y-2 px-4 py-3">
            {DELIVERY_STATUSES.map((s) => (
              <li key={s} className="flex items-center justify-between text-[13px]">
                <Link to={`${BASE}/outward?status=${encodeURIComponent(s)}`}>
                  <Badge tone={deliveryTone(s)} dot>{s}</Badge>
                </Link>
                <b className="tabular-nums">{outward.filter((r) => r.deliveryStatus === s).length}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Recent movement" />
          {recent.length ? (
            <ul className="space-y-2 px-4 py-3 text-[13px]">
              {recent.map((h, i) => (
                <li key={`${h.ref}-${h.at}-${i}`}>
                  <b className="text-brand-700">{h.ref}</b> · {h.action}
                  {h.to ? <> → {h.to}</> : null}
                  <div className="text-[11px] text-muted">
                    {fmtDt(h.at)} · {h.by}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-[13px] text-muted">No movement yet.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

/** Cheques in custody: the store always holds the built-in sample list (no server source, also in API mode). */
function Cheques() {
  const { cheques } = useDaakState()
  return (
    <div className="space-y-3">
      <Alert tone="warning" title="Sample data — not saved to the server">
        Cheques in custody are a built-in demo list in both modes; the server has no cheque custody register yet.
      </Alert>
      <Card className="flex flex-col overflow-hidden">
        <DataTable
          rows={cheques}
          rowKey={(c: ChequeRecord) => c.chequeId}
          minWidth={960}
          empty={<EmptyState icon="landmark" title="No cheques in custody" />}
          columns={[
            { key: 'chq', header: 'Cheque', cell: (c: ChequeRecord) => (<><div className="font-semibold">{c.chequeId}</div><div className="text-[11px] text-muted">#{c.chequeNumber} · {c.bankName}</div></>) },
            { key: 'party', header: 'Party', cell: (c: ChequeRecord) => (<>{c.partyName}<div className="text-[11px] text-muted">{c.franchiseeId} · {c.atmId}</div></>) },
            { key: 'amt', header: 'Amount', align: 'right', cell: (c: ChequeRecord) => <span className="font-semibold tabular-nums">{rupees(c.amount)}</span> },
            { key: 'rec', header: 'Received in', cell: (c: ChequeRecord) => (<><Link to={`${BASE}/inward`} className="text-brand-700 hover:underline">{c.originatingDakId}</Link><div className="text-[11px] text-muted">{c.courier} · {c.receivedDate}</div></>) },
            { key: 'cust', header: 'Custodian / vault', cell: (c: ChequeRecord) => (<>{c.custodian}<div className="text-[11px] text-muted">{c.vaultLocation}</div></>) },
            { key: 'st', header: 'Status', cell: (c: ChequeRecord) => <Badge tone={c.verificationStatus === 'Discrepancy' ? 'danger' : c.verificationStatus === 'Verified' ? 'success' : 'warning'} dot>{c.verificationStatus}</Badge> },
          ]}
        />
      </Card>
    </div>
  )
}

export default function DaakHub() {
  const { sub } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const u = useOpsUser()
  const load = useDaakLoad()
  const raw = sub ?? params.get('tab') ?? 'dashboard'
  const tab: TabKey = TABS.some((t) => t.value === raw) ? (raw as TabKey) : (ALIAS[raw] ?? 'dashboard')

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Postal & courier"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Postal & courier' }]}
        meta={!canManageDak(u) ? <Badge tone="warning">View only — Postal / Courier Executive or Admin manages records</Badge> : null}
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">Complete digital record of inward and outgoing dak — receipt, custody, storage, dispatch, delivery and courier expense.</p>
      <div className="mb-3">
        <SignedInAs hint="Neha Sharma = Postal / Courier Executive · Meera Iyer = Admin approver" />
      </div>
      {apiEnabled && load.error ? (
        <Alert className="mb-3" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void daakLoader.reload()}>Retry</Button>}>
          Could not load from the server: {load.error}
        </Alert>
      ) : null}
      {apiEnabled && load.loading && !load.error ? (
        <Alert tone="info" className="mb-3">
          Loading from the server…
        </Alert>
      ) : null}
      <Tabs value={tab} onChange={(v: string) => v !== tab && navigate(v === 'dashboard' ? BASE : `${BASE}/${v}`)} tabs={TABS.map((t) => ({ ...t }))} className="mb-3" />
      {tab === 'dashboard' ? <Dashboard /> : null}
      {tab === 'inward' ? <InwardTab /> : null}
      {tab === 'outward' ? <OutwardTab /> : null}
      {tab === 'address-master' ? <AddressTab /> : null}
      {tab === 'expenses' ? <ExpensesTab /> : null}
      {tab === 'cheques' ? <Cheques /> : null}
    </div>
  )
}
