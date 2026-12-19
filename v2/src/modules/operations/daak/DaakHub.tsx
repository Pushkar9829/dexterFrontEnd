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
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, PageHeader } from '~/ds/ui'
import { Strip, StripItem } from '~/modules/finance/strip'
import { Tabs } from '~/ds/kit'
import AddressTab from './AddressTab'
import ExpensesTab from './ExpensesTab'
import InwardTab from './InwardTab'
import OutwardTab from './OutwardTab'
import { BASE, SignedInAs, deliveryTone, fmtDt, inwardTone, rupees } from './ui'
import { chequeLoader } from './sumitFields'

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
      <Strip>
        <StripItem label="Inward dak" value={inward.length} title={`${pendingInward} awaiting assignment / storage`} to={`${BASE}/inward`} />
        <StripItem label="Awaiting assignment / storage" value={pendingInward} warn={pendingInward > 0} to={`${BASE}/inward`} />
        <StripItem label="Outward dak" value={outward.length} title={`${inTransit} dispatched / in transit`} to={`${BASE}/outward`} />
        <StripItem label="In transit" value={inTransit} to={`${BASE}/outward`} />
        <StripItem label="Courier spend" value={rupees(spend)} title={`${expenses.length} linked HRMS expense(s)`} to={`${BASE}/expenses`} />
        <StripItem label="Expense not raised" value={noExpense} title="Dispatches with charges but no expense ref." warn={noExpense > 0} to={`${BASE}/outward`} />
      </Strip>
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

/** Cheques in custody (Sumit's cheque custody register): API mode reads /courier/cheques; mock mode keeps the built-in sample list. Link a cheque from an inward dak record. */
function Cheques() {
  const { cheques } = useDaakState()
  return (
    <div className="space-y-3">
      {apiEnabled ? (
        <p className="truncate text-[12px] text-muted" title="Every cheque record maintains a direct, auditable linkage back to its originating physical Dak consignment. Link a cheque from the inward dak record (Link cheque).">
          Every cheque record maintains a direct, auditable linkage back to its originating physical Dak consignment. Link a cheque from the inward dak record (<b>Link cheque</b>). Total Registered Cheques: <b>{cheques.length}</b>
        </p>
      ) : (
        <p className="truncate rounded-md border border-line bg-warning-50 px-3 py-1 text-[12px] text-warning-700" title="Demo mode: cheques in custody start from a built-in sample list; cheques linked from an inward dak are added to it in this browser.">
          <b>Sample data (demo mode).</b> Cheques in custody start from a built-in sample list; cheques linked from an inward dak (<b>Link cheque</b>) are added here. Total Registered Cheques: <b>{cheques.length}</b>
        </p>
      )}
      <Card className="flex flex-col overflow-hidden">
        <DataTable
          rows={cheques}
          rowKey={(c: ChequeRecord) => c.chequeId}
          minWidth={960}
          empty={<EmptyState icon="landmark" title="No cheques in custody" />}
          columns={[
            { key: 'chq', header: 'Cheque ID', cell: (c: ChequeRecord) => (<><div className="font-semibold">{c.chequeId}</div><div className="text-[11px] text-muted">{c.linkType}</div></>) },
            { key: 'no', header: 'Cheque No. & Date', cell: (c: ChequeRecord) => (<><div className="font-semibold tabular-nums">#{c.chequeNumber}</div><div className="text-[11px] text-muted">{c.chequeDate || '—'}</div></>) },
            { key: 'party', header: 'Party & Franchisee ID', cell: (c: ChequeRecord) => (<>{c.partyName}<div className="text-[11px] text-muted">{[c.franchiseeId, c.atmId].filter(Boolean).join(' · ') || '—'}</div></>) },
            { key: 'bank', header: 'Bank & Branch', cell: (c: ChequeRecord) => (<>{c.bankName}<div className="text-[11px] text-muted">{c.branchName || '—'}</div></>) },
            { key: 'amt', header: 'Amount (₹)', align: 'right', cell: (c: ChequeRecord) => <span className="font-semibold tabular-nums">{rupees(c.amount)}</span> },
            { key: 'st', header: 'Verification & Custodian', cell: (c: ChequeRecord) => (<><Badge tone={c.verificationStatus === 'Discrepancy' ? 'danger' : c.verificationStatus === 'Verified' ? 'success' : 'warning'} dot>{c.verificationStatus}</Badge><div className="mt-0.5 text-[11px] text-muted">{c.custodian}{c.vaultLocation ? ` · ${c.vaultLocation}` : ''}</div>{c.notes ? <div className="max-w-56 truncate text-[11px] text-muted" title={c.notes}>{c.notes}</div> : null}</>) },
            { key: 'rec', header: 'Originating Dak Link', cell: (c: ChequeRecord) => (<><Link to={`${BASE}/inward?open=${encodeURIComponent(c.originatingDakId)}`} className="text-brand-700 hover:underline">Dak: {c.originatingDakId}</Link><div className="text-[11px] text-muted">Docket: {c.originatingDocket || '—'} ({c.courier}) · {c.receivedDate}</div></>) },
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
  chequeLoader.use()
  const raw = sub ?? params.get('tab') ?? 'dashboard'
  const tab: TabKey = TABS.some((t) => t.value === raw) ? (raw as TabKey) : (ALIAS[raw] ?? 'dashboard')

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Postal & courier"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Postal & courier' }]}
        singleLine
        meta={!canManageDak(u) ? <span title="Postal / Courier Executive or Admin manages records"><Badge tone="warning">View only</Badge></span> : null}
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void Promise.all([daakLoader.reload(), chequeLoader.reload()])}>
            Refresh
          </Button>
        }
      />
      <div className="mb-2 flex shrink-0 items-center gap-3 text-[12px] text-muted">
        <span className="min-w-0 flex-1 truncate" title="Complete digital record of inward and outgoing dak — receipt, custody, storage, dispatch, delivery and courier expense.">
          Complete digital record of inward and outgoing dak — receipt, custody, storage, dispatch, delivery and courier expense.
        </span>
        <span className="shrink-0">
          <SignedInAs hint="Neha Sharma = Postal / Courier Executive · Meera Iyer = Admin approver" />
        </span>
      </div>
      {apiEnabled && load.error ? (
        <Alert className="mb-2 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void daakLoader.reload()}>Retry</Button>}>
          Could not load from the server: {load.error}
        </Alert>
      ) : null}
      {apiEnabled && load.loading && !load.error ? <p className="mb-2 shrink-0 text-[12px] text-muted">Loading from the server…</p> : null}
      <Tabs chips value={tab} onChange={(v: string) => v !== tab && navigate(v === 'dashboard' ? BASE : `${BASE}/${v}`)} tabs={TABS.map((t) => ({ ...t }))} className="mb-3 shrink-0" />
      {tab === 'inward' || tab === 'outward' ? (
        <>
          {tab === 'inward' ? <InwardTab /> : null}
          {tab === 'outward' ? <OutwardTab /> : null}
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-4">
          {tab === 'dashboard' ? <Dashboard /> : null}
          {tab === 'address-master' ? <AddressTab /> : null}
          {tab === 'expenses' ? <ExpensesTab /> : null}
          {tab === 'cheques' ? <Cheques /> : null}
        </div>
      )}
    </div>
  )
}
