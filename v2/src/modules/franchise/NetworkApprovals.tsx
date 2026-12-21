import { accessCan } from '@/lib/access'
import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { maskEmail, maskMobile } from '@/lib/mask'
import { fmtSize } from '@/components/ui/Form'
import { TIERS, useFranchises } from '@/data/franchises'
import { useNetwork } from '@/data/network'
import { PARENT_KIND_LABEL, TIER_SHORT, type Decision } from '@/pages/franchise/network/model'
import { Alert, Badge, Button, Card, DataTable, DetailList, EmptyState, Field, Loading, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { fmtDateTime } from '~/lib/dates'
import { useApi } from '~/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { useNetworkData } from './networkData'
import { netreg, type ApiReg, type RegTab } from './networkReg'
import { csvDate, message } from './shared'
import { STAGE_TONE, methodLabel } from './NetworkOnboarding'
import { PendingFranchises, usePendingFranchiseCount } from './PendingFranchises'
import { PendingApplicationsTable, usePendingApplications } from './PendingApplications'

// Admin approvals (/franchise/onboarding/approvals) — §14 Step 4 mandatory gate for new SMF / MF / FR registrations
// plus §25 mapping / entity change requests. Same tabs, filters, columns, CSV, view dialog and decisions as the current
// screen (pages/franchise/network/Approvals.tsx); same role rules (Approve / Return / Reject and entity changes: Admin
// or Super Admin; mapping changes: Super Admin). Registrations are server records: GET /netreg (tab / tier / q, counts,
// paging; PAN / bank account / Aadhaar masked), GET /netreg/export.csv, POST /netreg/:id/approve | return | reject
// (Admin / Super Admin + Franchise › Approve, maker-checker; approving creates the franchise on the server, system
// code assigned by the server). Mapping / entity change requests are
// server records (GET /franchises/change-requests — filters, tabs, counts; approve / reject with a remark, maker-checker;
// the server applies the remap / entity change). No backend: current screen.
const LegacyApprovals = lazy(() => import('@/pages/franchise/network/Approvals'))

const TABS = ['Pending', 'Applications', 'Franchises', 'Approved', 'Rejected', 'Returned', 'Mapping changes', 'Entity changes'] as const
type Tab = (typeof TABS)[number]
const TAB_OF: Partial<Record<Tab, RegTab>> = { Pending: 'pending', Approved: 'approved', Rejected: 'rejected', Returned: 'returned' }
const REQ_TONE: Record<string, string> = { Pending: 'warning', Approved: 'success', Rejected: 'danger' }
const FILTERS = ['tab', 'q', 'tier'] as const
export type Act = { kind: 'reg'; id: string; action: Decision['action'] } | { kind: 'map' | 'ent'; id: string; approve: boolean }

// ── server change requests (mapping / entity / staff-remap) ─────────────
type ReqParent = { kind: 'SMF' | 'MF' | 'Company' | 'Team Leader'; id: string; name?: string }
export type ChangeReq = {
  requestId: string
  type: 'mapping' | 'entity' | 'staff-remap'
  frId: string
  frName?: string
  frCode?: string
  tier?: string
  fromParent?: ReqParent
  toParent?: ReqParent
  fromEntity?: string
  toEntity?: string
  oldDetails?: { companyName: string; pan?: string; gstin?: string; docs: string[] }
  reason: string
  effectiveDate?: string
  status: 'Pending' | 'Approved' | 'Rejected'
  requestedBy: { userId: string; name: string; role: string }
  requestedAt: string
  decidedBy?: { userId: string; name: string; role: string }
  decidedAt?: string
  remark?: string
}
type ReqCounts = Record<string, { Pending: number; Approved: number; Rejected: number; total: number }>
export type ReqPage = { items: ChangeReq[]; total: number; page: number; limit: number; pages: number; counts: ReqCounts }
/** Raise a change request (POST /franchises/:frId/requests); rights per type are checked by the server. */
export const raiseChangeRequest = (frId: string, body: { type: ChangeReq['type']; reason: string; parent?: { kind: ReqParent['kind']; id?: string }; entity?: string; effectiveDate?: string }) =>
  post<ChangeReq>(`/franchises/${encodeURIComponent(frId)}/requests`, body)
/** Approve (remark optional) / reject (remark ≥ 5 characters); the server applies an approved change. */
export const decideChangeRequest = (id: string, approve: boolean, remark: string) =>
  post<ChangeReq>(`/franchises/change-requests/${encodeURIComponent(id)}/${approve ? 'approve' : 'reject'}`, approve ? (remark ? { remark } : {}) : { remark })
export const parentLabel = (p?: ReqParent) => (!p ? '—' : p.kind === 'Company' ? 'Direct Company' : `${PARENT_KIND_LABEL[p.kind]} · ${p.name || p.id}`)

export default function NetworkApprovalsPage() {
  if (!apiEnabled)
    return (
      <Suspense fallback={<Loading />}>
        <LegacyApprovals />
      </Suspense>
    )
  return <NetworkApprovals />
}

function NetworkApprovals() {
  const toast = useToast()
  const load = useNetworkData(false)
  const net = useNetwork()
  const frs = useFranchises()
  const role = useRole()
  const isAdmin = accessCan('franchise.network-registrations', 'Approve', role === 'Admin' || role === 'Super Admin', role)
  const isSuper = accessCan('franchise.transfer-final-approval', 'Approve', role === 'Super Admin', role) // mapping-change final approval
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [view, setView] = useState<string | null>(null)
  const [act, setAct] = useState<Act | null>(null)
  const tab: Tab = (TABS as readonly string[]).includes(values.tab) ? (values.tab as Tab) : 'Pending'
  const frName = (id: string) => frs.find((f) => f.id === id)?.name ?? id
  const q = values.q.trim().toLowerCase()
  const has = (...v: (string | undefined)[]) => !q || v.some((x) => (x ?? '').toLowerCase().includes(q))
  const tierOk = (t?: string) => !values.tier || t === values.tier

  const isReq = tab === 'Mapping changes' || tab === 'Entity changes'
  const isFr = tab === 'Franchises'
  // Submitted franchise applications (Under review / KYC pending) — decided on the application itself.
  const isApp = tab === 'Applications'
  const apps = usePendingApplications()
  const appRows = (apps.data ?? []).filter((a) => has(a.appId, a.applicantName, a.form?.franchiseName, a.form?.siteName, a.form?.existingAtmId, a.city, a.state))
  const frPending = usePendingFranchiseCount()
  const reqType = tab === 'Mapping changes' ? 'mapping' : 'entity'
  // server requests: the open tab's page (search / tier filters) and the pending counts for the tab badges
  const reqList = useApi(() => (isReq ? get<ReqPage>('/franchises/change-requests', { type: reqType, q: values.q.trim(), tier: values.tier, page, limit }) : Promise.resolve(null)), [isReq, reqType, values.q, values.tier, page, limit])
  const reqCounts = useApi(() => get<ReqPage>('/franchises/change-requests', { limit: 1 }), [])
  const reloadReqs = () => {
    reqList.reload()
    reqCounts.reload()
  }
  // registrations: the open tab's server page; on the request tabs only the counts are needed (limit 1)
  const regTab = TAB_OF[tab] ?? 'pending'
  const regList = useApi(() => netreg.list({ tab: regTab, tier: values.tier || undefined, q: values.q.trim() || undefined, page: isReq ? 1 : page, limit: isReq ? 1 : limit }), [regTab, isReq, values.q, values.tier, page, limit])
  const regs = regList.data?.items ?? []
  const reqRows = reqList.data?.items ?? []
  const mapReqs = tab === 'Mapping changes' ? reqRows : []
  const entReqs = tab === 'Entity changes' ? reqRows : []
  const count = isReq ? (reqList.data?.total ?? 0) : (regList.data?.total ?? 0)
  const filteredOn = Boolean(values.q || values.tier)

  const download = async () => {
    const d = csvDate()
    if (isApp) {
      downloadCsv(`pending-applications-${d}`, ['Application', 'Applicant', 'ATM ID', 'Site', 'City', 'State', 'Type', 'Status', 'Submitted'], appRows.map((a) => [a.appId, a.form?.franchiseName || a.applicantName, a.form?.existingAtmId ?? '', a.form?.siteName ?? '', a.city ?? '', a.state ?? '', a.type, a.status, a.submittedAt ?? '']))
      return void toast.success('Download started')
    }
    if (isFr) return void toast.info('Export pending franchises from the Franchises list', 'Filter it by status Pending Approval, then Export CSV.')
    if (tab === 'Mapping changes')
      downloadCsv(`mapping-change-requests-${d}`, ['Request', 'Franchise', 'From', 'To', 'Reason', 'Requested by', 'Requested on', 'Status', 'Decided by', 'Remark'], mapReqs.map((r) => [r.requestId, `${r.frId} ${r.frName ?? frName(r.frId)}`, parentLabel(r.fromParent), parentLabel(r.toParent), r.reason, r.requestedBy.name, r.requestedAt, r.status, r.decidedBy?.name ?? '', r.remark ?? '']))
    else if (tab === 'Entity changes')
      downloadCsv(`entity-change-requests-${d}`, ['Request', 'Franchise', 'From', 'To', 'Reason', 'Requested by', 'Requested on', 'Status', 'Decided by', 'Remark'], entReqs.map((r) => [r.requestId, `${r.frId} ${r.frName ?? frName(r.frId)}`, r.fromEntity ?? '', r.toEntity ?? '', r.reason, r.requestedBy.name, r.requestedAt, r.status, r.decidedBy?.name ?? '', r.remark ?? '']))
    else {
      // server CSV (Franchise › Export) with this tab's filters; PAN / account masked
      try {
        await netreg.exportCsv({ tab: regTab, tier: values.tier || undefined, q: values.q.trim() || undefined }, `onboarding-approvals-${tab.toLowerCase()}-${d}`)
      } catch (e) {
        return void toast.error('Export failed', message(e))
      }
    }
    toast.success('Download started')
  }

  // franchises created from approved / installing applications wait here for the network approval (Franchises tab);
  // "Pending" counts them too so nothing waiting is hidden behind a zero
  const frWaiting = frPending.data?.total ?? 0
  const tabs = TABS.map((t) => ({
    value: t,
    label: t,
    count: t === 'Applications' ? (apps.data?.length ?? 0) : t === 'Franchises' ? (frPending.data?.total ?? 0) : t === 'Mapping changes' ? (reqCounts.data?.counts.mapping?.Pending ?? 0) : t === 'Entity changes' ? (reqCounts.data?.counts.entity?.Pending ?? 0) : t === 'Pending' ? (regList.data?.counts.byTab.pending ?? 0) + frWaiting : regList.data?.counts.byTab[TAB_OF[t] ?? 'pending'],
  }))
  const viewing = view ? regs.find((r) => r.regId === view) : undefined
  const frLink = (frId: string) => (
    <Link to={`/franchise/network/${encodeURIComponent(frId)}`} className="text-brand-700 hover:underline">
      {net.nodes[frId]?.code ?? frId} · {frName(frId)}
    </Link>
  )
  const decided = (r: ChangeReq) => <span className="text-muted">{`${r.decidedBy?.name ?? ''}${r.remark ? ` — ${r.remark}` : ''}` || '—'}</span>

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Admin approvals"
        breadcrumbs={[{ label: 'Master data', to: '/franchise' }, { label: 'Network registrations', to: '/franchise/onboarding' }]}
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Registration, code, name, request…" aria-label="Search approvals" />
            <Button variant="secondary" size="sm" icon="download" onClick={download}>
              Export CSV
            </Button>
            <Link to="/franchise/onboarding" className="inline-flex h-8 items-center rounded-md border border-line bg-white px-3 text-body font-medium text-ink hover:bg-sunken">
              Onboarding list
            </Link>
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted">No SMF / MF / FR becomes active without Admin approval. Rejected or returned applications go back with a reason; every decision is audit-logged.</p>
      {!isReq && regList.error ? (
        <Alert tone="danger" className="mb-3" title="Registrations not loaded">
          {regList.error}{' '}
          <button type="button" className="font-medium underline" onClick={regList.reload}>
            Retry
          </button>
        </Alert>
      ) : null}
      {!isAdmin ? (
        <Alert tone="info" className="mb-3" title="View only">
          You are signed in as {role}. Approve / Reject / Return is limited to Admin and Super Admin; mapping changes need Super Admin. Whoever created or submitted a registration cannot decide it.
        </Alert>
      ) : null}
      {load.error ? <Alert tone="warning" className="mb-3" title="Network not loaded">{load.error}</Alert> : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs inline value={tab} onChange={(v: string) => update({ tab: v === 'Pending' ? '' : v })} tabs={tabs} />
          <Select className="w-36" value={values.tier} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tier: e.target.value })} aria-label="Tier">
            <option value="">All tiers</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          {filteredOn ? (
            <Button variant="ghost" size="sm" icon="x" onClick={() => (search.reset(), clear())}>
              Clear
            </Button>
          ) : null}
          {isFr ? null : <span className="ml-auto text-xs text-muted">{isApp ? appRows.length : count} record(s)</span>}
        </div>

        {tab === 'Pending' && frWaiting > 0 ? (
          <Alert tone="warning" className="m-3" title={`${frWaiting} franchise${frWaiting === 1 ? '' : 's'} waiting for network approval`}>
            Created from approved applications (or at site installation start) with status Pending Approval.{' '}
            <button type="button" className="font-medium underline" onClick={() => update({ tab: 'Franchises' })}>
              Review under Franchises
            </button>
          </Alert>
        ) : null}
        {isApp ? (
          <PendingApplicationsTable rows={appRows} loading={apps.loading && !apps.data} />
        ) : isFr ? (
          <PendingFranchises tier={values.tier} q={values.q} page={page} limit={limit} onPage={(p: number) => update({ page: p })} onLimit={setLimit} canDecide={isAdmin} onChanged={frPending.reload} />
        ) : !isReq ? (
          <DataTable
            rows={regs}
            rowKey={(r: ApiReg) => r.regId}
            onRowClick={(r: ApiReg) => setView(r.regId)}
            loading={regList.loading && !regList.data}
            minWidth={1250}
            empty={<EmptyState icon="checkCircle" title={tab === 'Pending' ? (frWaiting ? 'No registrations waiting' : 'Nothing waiting for approval') : 'No records'} />}
            columns={[
              { key: 'id', header: 'Registration', cell: (r: ApiReg) => <span className="font-medium text-ink tabular-nums">{r.regId}</span> },
              {
                key: 'code',
                header: 'Code',
                cell: (r: ApiReg) =>
                  r.frId ? (
                    <Link to={`/franchise/network/${encodeURIComponent(r.frId)}`} onClick={(e) => e.stopPropagation()} className="font-medium text-brand-700 hover:underline">
                      {r.code}
                    </Link>
                  ) : (
                    '—'
                  ),
              },
              { key: 'tier', header: 'Tier', cell: (r: ApiReg) => TIER_SHORT[r.tier] },
              {
                key: 'co',
                header: 'Company / contact',
                cell: (r: ApiReg) => (
                  <span className="block">
                    <span className="block max-w-[16rem] truncate font-medium">{r.form.companyName}</span>
                    <span className="block text-caption text-muted">{r.form.contactName}</span>
                  </span>
                ),
              },
              { key: 'm', header: 'Method', cell: (r: ApiReg) => <span className="whitespace-nowrap">{r.method === 'A' ? 'A · App + self KYC' : 'B · CRM form'}</span> },
              { key: 'e', header: 'Entity', cell: (r: ApiReg) => r.form.entity || '—' },
              {
                key: 'p',
                header: 'Parent',
                cell: (r: ApiReg) => regParent(r, frName),
              },
              { key: 'docs', header: 'KYC docs', cell: (r: ApiReg) => r.docs.length },
              { key: 'at', header: 'Submitted', cell: (r: ApiReg) => <span className="whitespace-nowrap text-muted">{fmtDateTime(r.submittedAt ?? r.updatedAt)}{r.submittedByName ? ` · ${r.submittedByName}` : ''}</span> },
              { key: 'dec', header: 'Decision', cell: (r: ApiReg) => <span className="block max-w-[14rem] whitespace-normal">{r.decision ? `${r.decision.action} · ${r.decision.by}${r.decision.reason ? ` — ${r.decision.reason}` : ''}` : '—'}</span> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (r: ApiReg) => (
                  <span className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="brand-outline" onClick={() => setView(r.regId)}>
                      View
                    </Button>
                    {r.stage === 'Pending Approval' && isAdmin ? (
                      <>
                        <Button variant="success-outline" size="sm" onClick={() => setAct({ kind: 'reg', id: r.regId, action: 'Approved' })}>
                          Approve
                        </Button>
                        <Button size="sm" variant="edit-outline" onClick={() => setAct({ kind: 'reg', id: r.regId, action: 'Returned' })}>
                          Return
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => setAct({ kind: 'reg', id: r.regId, action: 'Rejected' })}>
                          Reject
                        </Button>
                      </>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        ) : tab === 'Mapping changes' ? (
          <DataTable
            rows={mapReqs}
            rowKey={(r: ChangeReq) => r.requestId}
            loading={reqList.loading && !reqList.data}
            minWidth={1150}
            empty={reqList.error ? <EmptyState icon="alert" title="Requests not loaded" description={reqList.error} /> : <EmptyState icon="layers" title="No mapping change requests" description="Admin requests · Super Admin approves." />}
            columns={[
              { key: 'id', header: 'Request', cell: (r: ChangeReq) => <span className="font-medium tabular-nums">{r.requestId}</span> },
              { key: 'fr', header: 'Franchise', cell: (r: ChangeReq) => frLink(r.frId) },
              { key: 'from', header: 'From', cell: (r: ChangeReq) => parentLabel(r.fromParent) },
              { key: 'to', header: 'To', cell: (r: ChangeReq) => parentLabel(r.toParent) },
              { key: 'r', header: 'Reason', cell: (r: ChangeReq) => <span className="block max-w-[16rem] whitespace-normal">{r.reason}</span> },
              { key: 'by', header: 'Requested by', cell: (r: ChangeReq) => `${r.requestedBy.name} (${r.requestedBy.role})` },
              { key: 'at', header: 'Requested on', cell: (r: ChangeReq) => <span className="whitespace-nowrap text-muted">{fmtDateTime(r.requestedAt)}</span> },
              { key: 's', header: 'Status', cell: (r: ChangeReq) => <Badge tone={REQ_TONE[r.status]} dot>{r.status}</Badge> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (r: ChangeReq) =>
                  r.status === 'Pending' ? (
                    isSuper ? (
                      <span className="flex justify-end gap-1.5">
                        <Button variant="success-outline" size="sm" onClick={() => setAct({ kind: 'map', id: r.requestId, approve: true })}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => setAct({ kind: 'map', id: r.requestId, approve: false })}>Reject</Button>
                      </span>
                    ) : (
                      <span className="text-subtle">Super Admin only</span>
                    )
                  ) : (
                    decided(r)
                  ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={entReqs}
            rowKey={(r: ChangeReq) => r.requestId}
            loading={reqList.loading && !reqList.data}
            minWidth={1150}
            empty={reqList.error ? <EmptyState icon="alert" title="Requests not loaded" description={reqList.error} /> : <EmptyState icon="building" title="No entity change requests" />}
            columns={[
              { key: 'id', header: 'Request', cell: (r: ChangeReq) => <span className="font-medium tabular-nums">{r.requestId}</span> },
              { key: 'fr', header: 'Franchise', cell: (r: ChangeReq) => frLink(r.frId) },
              { key: 'from', header: 'From', cell: (r: ChangeReq) => r.fromEntity ?? '—' },
              { key: 'to', header: 'To', cell: (r: ChangeReq) => r.toEntity ?? '—' },
              { key: 'r', header: 'Reason', cell: (r: ChangeReq) => <span className="block max-w-[16rem] whitespace-normal">{r.reason}</span> },
              { key: 'by', header: 'Requested by', cell: (r: ChangeReq) => r.requestedBy.name },
              { key: 'at', header: 'Requested on', cell: (r: ChangeReq) => <span className="whitespace-nowrap text-muted">{fmtDateTime(r.requestedAt)}</span> },
              { key: 's', header: 'Status', cell: (r: ChangeReq) => <Badge tone={REQ_TONE[r.status]} dot>{r.status}</Badge> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (r: ChangeReq) =>
                  r.status === 'Pending' ? (
                    isAdmin ? (
                      <span className="flex justify-end gap-1.5">
                        <Button variant="success-outline" size="sm" onClick={() => setAct({ kind: 'ent', id: r.requestId, approve: true })}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => setAct({ kind: 'ent', id: r.requestId, approve: false })}>Reject</Button>
                      </span>
                    ) : (
                      <span className="text-subtle">Admin approval</span>
                    )
                  ) : (
                    decided(r)
                  ),
              },
            ]}
          />
        )}
        {!isFr && count ? <Pagination page={page} limit={limit} total={count} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {viewing ? <RegistrationView reg={viewing} parent={regParent(viewing, frName)} onClose={() => setView(null)} /> : null}
      {act ? <DecisionModal key={`${act.kind}-${act.id}`} act={act} onClose={() => (setAct(null), act.kind !== 'reg' ? reloadReqs() : regList.reload())} /> : null}
    </div>
  )
}

/** Approve / reject / return with a remark (approve: optional) or a reason (mandatory, ≥ 5 characters). Waits for the server. */
export function DecisionModal({ act, onClose }: { act: Act; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const approve = act.kind === 'reg' ? act.action === 'Approved' : act.approve
  const title =
    act.kind === 'reg'
      ? act.action === 'Approved'
        ? 'Approve registration'
        : act.action === 'Rejected'
          ? 'Reject registration'
          : 'Return for correction'
      : `${act.approve ? 'Approve' : 'Reject'} ${act.kind === 'map' ? 'mapping change' : 'entity change'}`
  const confirm = act.kind === 'reg' ? (act.action === 'Approved' ? 'Approve' : act.action === 'Rejected' ? 'Reject' : 'Return') : act.approve ? 'Approve' : 'Reject'
  const description =
    act.kind === 'reg' && act.action === 'Approved'
      ? 'The server creates the franchise as Active (system code assigned); mobile app & ERP access unlock and Project Mapping becomes available.'
      : act.kind === 'map' && act.approve
        ? 'The new parent becomes current; the old mapping stays in history.'
        : act.kind === 'ent'
          ? 'Old entity details stay preserved in history.'
          : 'The decision and reason are recorded in the audit trail.'
  const go = async () => {
    if (!approve && reason.trim().length < 5) return setError('Enter a reason (at least 5 characters)')
    setBusy(true)
    try {
      const r = reason.trim()
      if (act.kind === 'reg') {
        const out = await netreg.decide(act.id, act.action, r)
        toast.success(act.action === 'Approved' ? `Approved — franchise ${out.code ?? ''} created; Project Mapping now available` : act.action === 'Rejected' ? 'Registration rejected' : 'Returned to CRM for correction')
      } else if (act.kind === 'map') {
        await decideChangeRequest(act.id, act.approve, r)
        toast.success(act.approve ? 'Mapping change approved — parent updated' : 'Mapping change rejected')
      } else {
        await decideChangeRequest(act.id, act.approve, r)
        toast.success(act.approve ? 'Entity type changed' : 'Entity change rejected')
      }
      onClose()
    } catch (e) {
      toast.error('The server rejected the decision', message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={title}
      description={description}
      onClose={busy ? undefined : onClose}
      size="sm"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={approve ? 'primary' : 'danger'} loading={busy} onClick={go}>
            {confirm}
          </Button>
        </>
      }
    >
      <Field label={approve ? 'Remark' : 'Reason'} required={!approve} error={error}>
        <Textarea rows={3} maxLength={300} value={reason} placeholder={approve ? 'Optional' : 'Mandatory'} invalid={!!error} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setError(''))} />
      </Field>
    </Modal>
  )
}

/** Parent of a registration: the requested parent (the franchise is created only on approval). */
function regParent(r: ApiReg, frName: (id: string) => string) {
  const k = r.form.parentKind
  if (!k) return '—'
  if (k === 'Company') return 'Direct Company'
  return `${PARENT_KIND_LABEL[k]} · ${r.form.parentId ? frName(r.form.parentId) : '—'}`
}

function RegistrationView({ reg, parent, onClose }: { reg: ApiReg; parent: string; onClose: () => void }) {
  const f = reg.form
  const docs = reg.docs
  return (
    <Modal
      title={`${reg.regId} · ${f.companyName}`}
      description={`${reg.stage}${reg.kycFromApp ? ' · KYC received' : ''}${reg.docsVerified ? ' · documents verified by CRM' : ''}`}
      onClose={onClose}
      size="2xl"
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-md border border-line">
          <DetailList
            items={[
              { label: 'Tier', value: reg.tier },
              { label: 'System code', value: reg.code ?? 'Given by the server on approval' },
              { label: 'Franchise ID', value: reg.frId ? <Link className="text-brand-700 hover:underline" to={`/franchise/network/${encodeURIComponent(reg.frId)}`}>{reg.frId}</Link> : '—' },
              { label: 'Partner code', value: f.partnerCode || '—' },
              { label: 'Contact', value: f.contactName },
              { label: 'Mobile', value: maskMobile(f.mobile) },
              { label: 'Email', value: maskEmail(f.email) },
              { label: 'Entity', value: f.entity || '—' },
              { label: 'Company / firm', value: f.companyName },
              { label: 'PAN', value: f.pan || '—' },
              { label: 'GST', value: f.gst || '—' },
              { label: 'Aadhaar (last 4)', value: f.aadhaarLast4 || '—' },
              { label: 'Address', value: [f.address, f.district, f.state, f.pin].filter(Boolean).join(', ') || '—' },
              { label: 'Bank', value: f.bankName ? `${f.bankName} · ${f.accountNo} · ${f.ifsc}` : '—' },
              { label: 'Agreement', value: f.agreementNo ? `${f.agreementNo} · ${f.agreementDate} → ${f.agreementValidTill}` : '—' },
              { label: 'Reporting manager / team', value: [f.reportingManager, f.assignedTeam].filter(Boolean).join(' · ') || '—' },
              { label: 'Parent', value: parent },
              { label: 'Method', value: methodLabel(reg.method) },
              { label: 'Created / submitted', value: `${reg.createdByName}${reg.submittedByName ? ` · submitted by ${reg.submittedByName} ${reg.submittedAt ? fmtDateTime(reg.submittedAt) : ''}` : ''}` },
              { label: 'Stage', value: <Badge tone={STAGE_TONE[reg.stage]} dot>{reg.stage}</Badge> },
            ]}
          />
        </div>
        <div>
          <div className="mb-1.5 text-label font-medium text-ink">KYC documents</div>
          {docs.length === 0 ? (
            <p className="text-label text-muted">No documents attached.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-label text-ink">
              {docs.map((d) => (
                <li key={d.type}>
                  {d.type}: {d.name} ({fmtSize(d.size ?? 0)}) · {d.by}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-label font-medium text-ink">Activity log</div>
          <ul className="max-h-40 overflow-y-auto rounded-md border border-line p-2 text-label text-muted">
            {reg.log.map((l, i) => (
              <li key={`${l.at}-${i}`}>
                {fmtDateTime(l.at)} · {l.by} — {l.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  )
}
