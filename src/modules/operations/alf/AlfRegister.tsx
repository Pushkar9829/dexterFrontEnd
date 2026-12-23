// ALF register (`/operations/alf`): Additional Loading Fund requests and the outstanding report, linked to the
// Cash Loading Master. Same data (`alfData`), filters, KPIs, exports and record actions as the current page;
// the record opens at the same link (`?record=ID`), the outstanding report at `?view=outstanding`.
import { isReportView } from '@/lib/reportView'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { useAccess } from '@/lib/access'
import { actorName, isOwnRecord, useWorkflow } from '@/data/workflow'
import { canApproveRole, canCreateRole, canVerifyRole } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import {
  ALF_STATUSES,
  addRecovery,
  alfLoader,
  approveDisburseAlf,
  closeAlf,
  mapCashLoading,
  outstandingOf,
  overdueDays,
  recoveredOf,
  rejectAlf,
  submitAlf,
  submitAlfForEmail,
  useAlf,
  verifyAlf,
  type AlfRecord,
  type AlfResult,
} from './alfData'
import AlfMis from './AlfMis'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { MiniTable, day, inr, onSelect, todayIso, when } from '../shared'
import { SeparationModal } from '../cash/CashRegister'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'

const TONE: Record<string, string> = { Verified: 'info' }
const AlfStatus = ({ status }: { status: string }) => <StatusBadge value={status} map={TONE} />
const CRUMBS = [
  { label: 'Operations', to: '/operations' },
  { label: 'ALF Forecast', to: '/operations/alf-forecast' },
]

export default function AlfRegister() {
  const [params] = useSearchParams()
  const recordId = params.get('record')
  if (recordId) return <AlfRecordPage key={recordId} id={recordId} />
  return isReportView() ? <AlfMis /> : <RegisterList />
}

/** Runs a server action; toasts success only when it succeeded. */
function useRun() {
  const toast = useToast()
  return async (p: Promise<AlfResult>, ok: string) => {
    const res = await p
    if (res.ok) toast.success(ok)
    else if (res.pending) {
      // RBAC phase 6: 202 — the sign-off is recorded, the next approver must sign; not a failure
      toast.info(res.error)
      void alfLoader.reload()
    } else toast.error(res.error)
    return res
  }
}

function RegisterList() {
  const list = useAlf()
  const load = alfLoader.use()
  const role = useRole()
  const navigate = useNavigate()
  const { values, page, update, params } = useUrlFilters(['view', 'q', 'fr', 'status'] as const)
  const [, setParams] = useSearchParams()
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [about, setAbout] = useState(false)
  const view = values.view === 'outstanding' ? 'outstanding' : 'register'

  const franchises = useMemo(() => [...new Set(list.map((r) => r.franchiseName))].sort(), [list])
  const rows = useMemo(() => {
    const n = values.q.trim().toLowerCase()
    return list
      .filter((r) => !values.status || r.status === values.status)
      .filter((r) => !values.fr || r.franchiseName === values.fr)
      .filter((r) => !n || [r.id, r.atmId, r.siteId, r.franchiseName].some((v) => v.toLowerCase().includes(n)))
      .sort((a, b) => b.requestDate.localeCompare(a.requestDate))
  }, [list, values.status, values.fr, values.q])
  // as in the current app the outstanding report follows the franchise filter only
  const outstanding = useMemo(
    () => list.filter((r) => r.status === 'Approved' && outstandingOf(r) > 0).filter((r) => !values.fr || r.franchiseName === values.fr),
    [list, values.fr],
  )
  const outstandingAll = list.filter((r) => r.status === 'Approved' && outstandingOf(r) > 0).length
  const kpi = useMemo(() => {
    const disbursed = list.filter((r) => r.approvedAmount != null)
    return {
      requested: list.filter((r) => r.status === 'Submitted' || r.status === 'Verified').length,
      disbursed: disbursed.reduce((s, r) => s + (r.approvedAmount ?? 0), 0),
      recovered: disbursed.reduce((s, r) => s + recoveredOf(r), 0),
      outstanding: list.reduce((s, r) => s + (r.status === 'Approved' ? outstandingOf(r) : 0), 0),
      overdue: list.filter((r) => overdueDays(r) > 0).length,
    }
  }, [list])
  const byFranchise = Object.entries(
    outstanding.reduce<Record<string, { count: number; amount: number; overdue: number }>>((m, r) => {
      const x = m[r.franchiseName] ?? { count: 0, amount: 0, overdue: 0 }
      m[r.franchiseName] = { count: x.count + 1, amount: x.amount + outstandingOf(r), overdue: x.overdue + (overdueDays(r) > 0 ? 1 : 0) }
      return m
    }, {}),
  ).sort((a, b) => b[1].amount - a[1].amount)

  const open = (id: string) => {
    const q = new URLSearchParams(params)
    q.set('record', id)
    setParams(q)
  }
  const filtered = Boolean(values.q || values.fr || values.status)
  const clearAll = () => {
    search.reset()
    update({ q: '', fr: '', status: '' })
  }
  const exportRegister = () =>
    downloadCsv(
      `alf-register-${todayIso()}`,
      [
        'Funding Model',
        'ALF ID',
        'Request Date',
        'Site ID',
        'ATM ID',
        'Franchise ID',
        'Franchise',
        'Requested',
        'Approved',
        'Purpose',
        'Disbursement Date',
        'Expected Recovery',
        'Actual Recovery',
        'Recovered',
        'Outstanding',
        'Cash Loading Refs',
        'Status',
      ],
      rows.map((r) => [
        r.fundingModel,
        r.id,
        r.requestDate,
        r.siteId,
        r.atmId,
        r.frId,
        r.franchiseName,
        String(r.requestedAmount),
        String(r.approvedAmount ?? ''),
        r.purpose,
        r.disbursementDate ?? '',
        r.expectedRecoveryDate ?? '',
        r.actualRecoveryDate ?? '',
        String(recoveredOf(r)),
        String(outstandingOf(r)),
        r.clRefs.join(' '),
        r.status,
      ]),
    )
  const exportOutstanding = () =>
    downloadCsv(
      `alf-outstanding-${todayIso()}`,
      [
        'ALF ID',
        'Franchise',
        'Site ID',
        'ATM ID',
        'Disbursed On',
        'Approved',
        'Recovered',
        'Outstanding',
        'Expected Recovery',
        'Overdue Days',
      ],
      outstanding.map((r) => [
        r.id,
        r.franchiseName,
        r.siteId,
        r.atmId,
        r.disbursementDate ?? '',
        String(r.approvedAmount ?? 0),
        String(recoveredOf(r)),
        String(outstandingOf(r)),
        r.expectedRecoveryDate ?? '',
        String(overdueDays(r)),
      ]),
    )
  const shown = view === 'register' ? rows : outstanding

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info="Request, verification, disbursement, cash loading mapping, recovery / adjustment and outstanding. The ALF master is linked to the cash loading master."
        title="ALF register"
        singleLine
        breadcrumbs={[...CRUMBS, { label: 'ALF register' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge tone="warning">Self Funding only</Badge>
            {kpi.requested ? (
              <span title="Awaiting verification / approval">
                <Badge tone="info">{kpi.requested} awaiting</Badge>
              </span>
            ) : null}
            <span
              title={`Outstanding (approved ALF not yet recovered) · total disbursed ${inr(kpi.disbursed)} · recovered / adjusted ${inr(kpi.recovered)}`}
            >
              <Badge tone={kpi.outstanding ? 'danger' : 'success'}>{inr(kpi.outstanding)} outstanding</Badge>
            </span>
            {kpi.overdue ? <Badge tone="danger">{kpi.overdue} recovery overdue</Badge> : null}
          </span>
        }
        actions={
          <>
            {
              <>
                {isReportView() ? null : (
                  <>
                    <LinkButton to="/operations/alf-forecast" variant="secondary" size="sm" icon="trendingUp">
                      ALF forecast
                    </LinkButton>
                  </>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon="info"
                  title="About this register"
                  aria-label="About this register"
                  onClick={() => setAbout(true)}
                />
                <Button variant="secondary" size="sm" icon="refresh" onClick={() => void alfLoader.reload()}>
                  Refresh
                </Button>
                {canCreateRole(role) ? (
                  <Button size="sm" icon="plus" onClick={() => navigate('/operations/alf-forecast/new')}>
                    New ALF request
                  </Button>
                ) : null}
              </>
            }
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={shown.length}
          noun={['request', 'requests']}
          view={
            <Select
              className="w-48! shrink-0"
              value={view}
              onChange={onSelect((v) => update({ view: v === 'register' ? '' : v }))}
              aria-label="View"
            >
              <option value="register">Register ({list.length})</option>
              <option value="outstanding">Outstanding report ({outstandingAll})</option>
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ALF ID, ATM ID, site ID, franchise',
            label: 'Search ALF requests',
          }}
        >
          <FiltersButton
            count={[values.fr, view === 'register' ? values.status : ''].filter(Boolean).length}
            onReset={() => update({ fr: '', status: '' })}
          >
            <FilterField label="Franchise">
              <Select value={values.fr} onChange={onSelect((fr) => update({ fr }))} aria-label="Franchise">
                <option value="">All franchises</option>
                {franchises.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
            {view === 'register' ? (
              <FilterField label="Status">
                <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
                  <option value="">All statuses ({list.length})</option>
                  {ALF_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s} ({list.filter((r) => r.status === s).length})
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
          </FiltersButton>
          <Button
            className="shrink-0"
            variant="secondary"
            size="sm"
            icon="download"
            disabled={!shown.length}
            onClick={view === 'register' ? exportRegister : exportOutstanding}
          >
            Export CSV
          </Button>
        </ListBar>
        {load.error && list.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void alfLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not refresh the ALF register: {load.error}
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load the ALF register: ${load.error}`} onRetry={() => void alfLoader.reload()} />
        ) : view === 'register' ? (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !list.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(r: AlfRecord) => r.id}
            onRowClick={(r: AlfRecord) => open(r.id)}
            minWidth={1150}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'wallet'}
                title={filtered ? 'No ALF requests match these filters' : 'No ALF requests'}
                action={
                  filtered ? (
                    <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'id',
                header: 'ALF ID',
                cell: (r: AlfRecord) => <span className="font-medium whitespace-nowrap text-brand-700">{r.id}</span>,
              },
              {
                key: 'date',
                header: 'Request date',
                cell: (r: AlfRecord) => <span className="whitespace-nowrap">{day(r.requestDate)}</span>,
              },
              {
                key: 'atm',
                header: 'ATM / site',
                cell: (r: AlfRecord) => (
                  <span className="block whitespace-nowrap">
                    <span className="block font-medium">{r.atmId}</span>
                    <span className="block text-caption text-muted">{r.siteId}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'Franchise',
                cell: (r: AlfRecord) => (
                  <span className="block max-w-[12rem] truncate" title={r.franchiseName}>
                    {r.franchiseName}
                  </span>
                ),
              },
              {
                key: 'req',
                header: 'Requested',
                align: 'right',
                cell: (r: AlfRecord) => <span className="whitespace-nowrap tabular-nums">{inr(r.requestedAmount)}</span>,
              },
              {
                key: 'app',
                header: 'Approved',
                align: 'right',
                cell: (r: AlfRecord) => (
                  <span className="whitespace-nowrap tabular-nums">{r.approvedAmount != null ? inr(r.approvedAmount) : '—'}</span>
                ),
              },
              {
                key: 'purpose',
                header: 'Purpose',
                cell: (r: AlfRecord) => (
                  <span className="block max-w-[14rem] truncate" title={r.purpose}>
                    {r.purpose}
                  </span>
                ),
              },
              {
                key: 'out',
                header: 'Outstanding',
                align: 'right',
                cell: (r: AlfRecord) => (
                  <span className="whitespace-nowrap tabular-nums">{r.approvedAmount != null ? inr(outstandingOf(r)) : '—'}</span>
                ),
              },
              {
                key: 'cl',
                header: 'CL mapping',
                cell: (r: AlfRecord) => (
                  <span className="block max-w-[12rem] truncate text-label" title={r.clRefs.join(', ') || undefined}>
                    {r.clRefs.join(', ') || '—'}
                  </span>
                ),
              },
              { key: 'st', header: 'Status', cell: (r: AlfRecord) => <AlfStatus status={r.status} /> },
            ]}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* outstanding by franchise: one slim strip */}
            <div className="flex shrink-0 items-center gap-x-5 overflow-x-auto border-b border-line bg-sunken px-3 py-1.5 text-label whitespace-nowrap text-muted">
              {byFranchise.map(([name, x]) => (
                <span key={name} title={`${name}: ${x.count} open ALF · ${inr(x.amount)}${x.overdue > 0 ? ` · ${x.overdue} overdue` : ''}`}>
                  <span className="text-ink">{name}</span> {x.count} ·{' '}
                  <span className="font-medium text-danger-700 tabular-nums">{inr(x.amount)}</span>
                  {x.overdue > 0 ? <span className="text-danger-700"> · {x.overdue} overdue</span> : null}
                </span>
              ))}
              {!byFranchise.length ? <span>Nothing outstanding.</span> : null}
            </div>
            <DataTable
              numberFrom={(page - 1) * limit}
              rows={outstanding.slice((page - 1) * limit, page * limit)}
              rowKey={(r: AlfRecord) => r.id}
              onRowClick={(r: AlfRecord) => open(r.id)}
              minWidth={950}
              empty={<EmptyState icon="checkCircle" title="Nothing outstanding" />}
              columns={[
                {
                  key: 'id',
                  header: 'ALF ID',
                  cell: (r: AlfRecord) => <span className="font-medium whitespace-nowrap text-brand-700">{r.id}</span>,
                },
                {
                  key: 'fr',
                  header: 'Franchise',
                  cell: (r: AlfRecord) => (
                    <span className="block max-w-[12rem] truncate" title={r.franchiseName}>
                      {r.franchiseName}
                    </span>
                  ),
                },
                {
                  key: 'site',
                  header: 'Site / ATM',
                  cell: (r: AlfRecord) => <span className="whitespace-nowrap">{`${r.siteId} / ${r.atmId}`}</span>,
                },
                {
                  key: 'dis',
                  header: 'Disbursed',
                  cell: (r: AlfRecord) => <span className="whitespace-nowrap">{r.disbursementDate ? day(r.disbursementDate) : '—'}</span>,
                },
                {
                  key: 'app',
                  header: 'Approved',
                  align: 'right',
                  cell: (r: AlfRecord) => <span className="whitespace-nowrap tabular-nums">{inr(r.approvedAmount ?? 0)}</span>,
                },
                {
                  key: 'rec',
                  header: 'Recovered',
                  align: 'right',
                  cell: (r: AlfRecord) => <span className="whitespace-nowrap tabular-nums">{inr(recoveredOf(r))}</span>,
                },
                {
                  key: 'out',
                  header: 'Outstanding',
                  align: 'right',
                  cell: (r: AlfRecord) => (
                    <span className="font-medium whitespace-nowrap text-danger-700 tabular-nums">{inr(outstandingOf(r))}</span>
                  ),
                },
                {
                  key: 'exp',
                  header: 'Expected recovery',
                  cell: (r: AlfRecord) => (
                    <span className="whitespace-nowrap">{r.expectedRecoveryDate ? day(r.expectedRecoveryDate) : '—'}</span>
                  ),
                },
                {
                  key: 'od',
                  header: 'Overdue',
                  cell: (r: AlfRecord) =>
                    overdueDays(r) > 0 ? <Badge tone="danger">{overdueDays(r)} d</Badge> : <Badge tone="success">On time</Badge>,
                },
              ]}
            />
          </div>
        )}
        {shown.length ? (
          <Pagination page={page} limit={limit} total={shown.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      <SeparationModal open={about} onClose={() => setAbout(false)} />
    </div>
  )
}

function AlfRecordPage({ id }: { id: string }) {
  const list = useAlf()
  const load = alfLoader.use()
  const wf = useWorkflow()
  const role = useRole()
  const navigate = useNavigate()
  const run = useRun()
  const [busy, setBusy] = useState<string | null>(null)
  const [modal, setModal] = useState<'disburse' | 'recovery' | 'map' | 'reject' | null>(null)
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  const rec = list.find((r) => r.id === id)
  // pending multi-sign approval: hide "Approve and record disbursement" for a user who already signed or may not sign next
  const signoff = useChainApproveState('ops.alf.request', rec?.id, 'Approve', `${signKey}-${rec?.status}-${rec?.statusLog.length}`)
  const crumbs = [...CRUMBS, { label: 'ALF register', to: '/operations/alf' }, { label: id }]
  if (!rec && (load.loading || !load.loaded) && !load.error) return <Loading label={`Loading ${id}…`} />
  if (!rec)
    return (
      <>
        <PageHeader title={id} breadcrumbs={crumbs} />
        <Card className="p-6">
          {load.error ? (
            <ErrorState message={load.error} onRetry={() => void alfLoader.reload()} />
          ) : (
            <EmptyState
              icon="search"
              title={`ALF ${id} not found`}
              action={
                <LinkButton icon="arrowLeft" to="/operations/alf" variant="secondary" size="sm">
                  Back to the register
                </LinkButton>
              }
            />
          )}
        </Card>
      </>
    )
  const checker = canVerifyRole(role)
  const approver = canApproveRole(role)
  // RBAC phase 6: chain-aware step buttons (legacy / shadow → today's role rule, unchanged)
  const chainVerify = canChain('ops.alf.request', 'Verify', checker)
  const chainApprove = canChain('ops.alf.request', 'Approve', approver) && !signoff.hide
  const chainReject = canChain('ops.alf.request', ['Verify', 'Approve'], checker || approver)
  const own = isOwnRecord(rec.trail, 'ops.alf.request')
  const tasks = wf.tasks.filter((t) => t.refId === rec.id)
  const emails = wf.emails.filter((e) => e.refId === rec.id)
  const od = overdueDays(rec)
  const act = async (key: string, p: () => Promise<AlfResult>, ok: string) => {
    setBusy(key)
    await run(p(), ok)
    setBusy(null)
  }

  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title={rec.id}
        breadcrumbs={crumbs}
        meta={
          <>
            <AlfStatus status={rec.status} />
            {od > 0 ? <Badge tone="danger">Recovery overdue {od} d</Badge> : null}
            <Badge tone="warning">Self Funding</Badge>
          </>
        }
        actions={
          <>
            {rec.status === 'Draft' && canCreateRole(role) ? (
              <>
                <Button
                  size="sm"
                  variant="edit-outline"
                  icon="edit"
                  onClick={() => navigate(`/operations/alf-forecast/new?edit=${rec.id}`)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  icon="send"
                  loading={busy === 'submit'}
                  onClick={() => void act('submit', () => submitAlf(rec.id), `${rec.id} submitted. A verification task was created.`)}
                >
                  Submit
                </Button>
              </>
            ) : null}
            {rec.status === 'Submitted' && chainVerify ? (
              <Button
                variant="success-outline"
                size="sm"
                icon="shield"
                loading={busy === 'verify'}
                onClick={() => void act('verify', () => verifyAlf(rec.id), `${rec.id} verified. Submit it for email next.`)}
              >
                Verify (CRM / Ops)
              </Button>
            ) : null}
            {rec.status === 'Verified' && !rec.emailSubmittedAt && checker ? (
              <Button
                size="sm"
                icon="mail"
                loading={busy === 'email'}
                onClick={() =>
                  void act('email', () => submitAlfForEmail(rec.id), `${rec.id} submitted for email. An Admin approval task was created.`)
                }
              >
                Submit for email
              </Button>
            ) : null}
            {rec.status === 'Verified' && rec.emailSubmittedAt && chainApprove ? (
              <Button variant="success-outline" size="sm" icon="wallet" onClick={() => setModal('disburse')}>
                Approve and record disbursement
              </Button>
            ) : null}
            {(rec.status === 'Submitted' || rec.status === 'Verified') && chainReject ? (
              <Button icon="x" size="sm" variant="danger-outline" onClick={() => setModal('reject')}>
                Reject
              </Button>
            ) : null}
            {(rec.status === 'Approved' || rec.status === 'Recovered') && checker ? (
              <Button size="sm" variant="secondary" icon="layers" onClick={() => setModal('map')}>
                Map cash loading
              </Button>
            ) : null}
            {rec.status === 'Approved' && checker ? (
              <Button size="sm" icon="banknote" onClick={() => setModal('recovery')}>
                Recovery / adjustment
              </Button>
            ) : null}
            {rec.status === 'Recovered' && approver ? (
              <Button
                size="sm"
                icon="checkCircle"
                loading={busy === 'close'}
                onClick={() => void act('close', () => closeAlf(rec.id), `${rec.id} closed`)}
              >
                Close ALF
              </Button>
            ) : null}
          </>
        }
      />
      {own && ['Submitted', 'Verified', 'Approved'].includes(rec.status) ? (
        <Alert tone="warning" title="Maker-checker">
          You ({actorName()}) raised this request, so verification, approval and recovery entry by you are blocked.
        </Alert>
      ) : null}
      {rec.onBehalfReason ? (
        <Alert tone="info">
          Raised on behalf of the franchise by {rec.onBehalfBy ?? rec.trail.createdBy}: {rec.onBehalfReason}
        </Alert>
      ) : null}
      <ChainSignoffs chain="ops.alf.request" refId={rec.id} data={signoff.signoffs} />
      {rec.status === 'Rejected' ? (
        <Alert tone="error">
          Rejected by {rec.trail.returnedBy}: {rec.rejectReason}
        </Alert>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Request" />
          <DetailList
            items={[
              { label: 'ALF request ID', value: rec.id },
              { label: 'Request date', value: day(rec.requestDate) },
              { label: 'Site ID / ATM ID', value: `${rec.siteId} / ${rec.atmId}` },
              { label: 'Franchise', value: `${rec.franchiseName} · ${rec.frId}` },
              { label: 'Requested amount', value: inr(rec.requestedAmount) },
              { label: 'Purpose / reason', value: rec.purpose },
              { label: 'ATM location', value: rec.atmLocation || '—' },
              { label: 'Remarks', value: rec.remarks || '—' },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Disbursement, recovery and outstanding" />
          <DetailList
            items={[
              { label: 'Approved amount', value: rec.approvedAmount != null ? inr(rec.approvedAmount) : '—' },
              { label: 'Disbursement date', value: rec.disbursementDate ? day(rec.disbursementDate) : '—' },
              { label: 'Disbursement ref', value: rec.disbursementRef || '—' },
              {
                label: 'Email submitted',
                value: rec.emailSubmittedAt ? `${when(rec.emailSubmittedAt)}${rec.emailRef ? ` · ${rec.emailRef}` : ''}` : '—',
              },
              { label: 'Expected recovery date', value: rec.expectedRecoveryDate ? day(rec.expectedRecoveryDate) : '—' },
              { label: 'Actual recovery date', value: rec.actualRecoveryDate ? day(rec.actualRecoveryDate) : '—' },
              { label: 'Recovered / adjusted', value: inr(recoveredOf(rec)) },
              {
                label: 'Outstanding amount',
                value: (
                  <span className={outstandingOf(rec) > 0 ? 'font-medium text-danger-700' : 'font-medium text-success-700'}>
                    {inr(outstandingOf(rec))}
                  </span>
                ),
              },
            ]}
          />
        </Card>
      </div>
      <Card>
        <CardHeader title="Recovery / adjustment entries" />
        <MiniTable
          heads={['Date', 'Type', 'Amount', 'Cash loading ref', 'Remarks', 'By']}
          rows={rec.recoveries.map((x) => [day(x.date), x.mode, inr(x.amount), x.clRef ?? '—', x.remarks || '—', x.by])}
          empty="No recovery recorded."
        />
      </Card>
      <Card>
        <CardHeader title="Linked cash loading records" description="Cash loading master" />
        <div className="flex flex-wrap gap-2 p-4">
          {rec.clRefs.length ? (
            rec.clRefs.map((c) => (
              <Link
                key={c}
                to={`/operations/cash-loading-register?record=${c}`}
                className="rounded-md border border-warning-600/30 bg-warning-50 px-2 py-1 text-label font-medium text-warning-700 hover:underline"
              >
                {c}
              </Link>
            ))
          ) : (
            <p className="text-body text-muted">Not mapped yet.</p>
          )}
        </div>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Approval and audit" />
          <MiniTable
            heads={['Step', 'By', 'When']}
            rows={(
              [
                ['Created', rec.trail.createdBy, rec.trail.createdAt],
                ['Submitted', rec.trail.submittedBy, rec.trail.submittedAt],
                ['Verified (CRM / Ops)', rec.trail.verifiedBy, rec.trail.verifiedAt],
                ['Approved (Admin)', rec.trail.approvedBy, rec.trail.approvedAt],
                ['Closed', rec.closedBy, rec.closedAt],
              ] as [string, string | undefined, string | undefined][]
            ).map(([k, by, at]) => [k, by ?? '—', at ? when(at) : '—'])}
            empty=""
          />
          <p className="border-t border-line px-4 pt-3 text-label font-semibold text-ink">History</p>
          <Timeline
            className="px-4 py-3"
            oldestFirst
            items={rec.statusLog.map((s) => ({ at: s.at, by: s.by, text: <AlfStatus status={s.status} />, detail: s.note }))}
          />
        </Card>
        <Card>
          <CardHeader title="Tasks and emails" />
          <div className="p-4 text-body">
            {!tasks.length && !emails.length ? <p className="text-muted">No workflow events yet.</p> : null}
            <ul className="space-y-1.5">
              {tasks.map((t) => (
                <li key={t.id}>
                  <span className="font-medium">{t.id}</span> · {t.title} · <Badge>{t.status}</Badge>
                </li>
              ))}
              {emails.map((e) => (
                <li key={e.id} className="text-ink-soft">
                  {e.templateCode} → {e.to.join(', ')}: {e.subject}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      {modal === 'disburse' ? (
        <DisburseModal
          rec={rec}
          onClose={() => {
            setModal(null)
            setSignKey((k) => k + 1)
          }}
        />
      ) : null}
      {modal === 'recovery' ? <RecoveryModal rec={rec} onClose={() => setModal(null)} /> : null}
      {modal === 'map' ? <MappingModal rec={rec} onClose={() => setModal(null)} /> : null}
      {modal === 'reject' ? (
        <ReasonDialog
          title={`Reject ${rec.id}`}
          confirmLabel="Reject"
          tone="danger"
          hint="Stored in the audit trail."
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            const res = await run(rejectAlf(rec.id, reason), `${rec.id} rejected`)
            // a 202 "approval recorded, waiting for the next approver" also closes the dialog
            if (res.ok || res.pending) setModal(null)
          }}
        />
      ) : null}
    </div>
  )
}

function ActionModal({
  title,
  description,
  confirm,
  danger,
  disabled,
  onConfirm,
  onClose,
  children,
}: {
  title: string
  description?: string
  confirm: string
  danger?: boolean
  disabled?: boolean
  onConfirm: () => Promise<AlfResult>
  onClose: () => void
  children: React.ReactNode
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      open
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={danger ? 'x' : 'check'}
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={disabled}
            onClick={async () => {
              setBusy(true)
              const res = await onConfirm()
              setBusy(false)
              // a 202 "approval recorded — waiting for the next approver" also closes the modal (useRun showed it)
              if (res.ok || res.pending) onClose()
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}

function DisburseModal({ rec, onClose }: { rec: AlfRecord; onClose: () => void }) {
  const run = useRun()
  const [amount, setAmount] = useState(String(rec.requestedAmount))
  const [date, setDate] = useState(todayIso())
  const [ref, setRef] = useState('')
  const [expected, setExpected] = useState('')
  return (
    <ActionModal
      title={`Approve and record disbursement · ${rec.id}`}
      description={`Requested ${inr(rec.requestedAmount)} · ${rec.purpose}`}
      confirm="Approve and record"
      onClose={onClose}
      onConfirm={() =>
        run(
          approveDisburseAlf(rec.id, {
            approvedAmount: Number(amount) || 0,
            disbursementDate: date,
            disbursementRef: ref.trim(),
            expectedRecoveryDate: expected,
          }),
          `${rec.id} approved. Disbursement recorded and a recovery task created.`,
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Approved amount (₹)" required>
          <Input type="number" min={0} value={amount} onChange={onSelect(setAmount)} />
        </Field>
        <Field label="Disbursement date" required>
          <Input type="date" value={date} onChange={onSelect(setDate)} />
        </Field>
        <Field label="Disbursement ref (UTR)">
          <Input value={ref} onChange={onSelect(setRef)} />
        </Field>
        <Field label="Expected recovery / adjustment date" required>
          <Input type="date" value={expected} onChange={onSelect(setExpected)} />
        </Field>
      </div>
    </ActionModal>
  )
}

function RecoveryModal({ rec, onClose }: { rec: AlfRecord; onClose: () => void }) {
  const run = useRun()
  const [date, setDate] = useState(todayIso())
  const [amount, setAmount] = useState(String(outstandingOf(rec)))
  const [mode, setMode] = useState<'Recovery' | 'Adjustment'>('Recovery')
  const [clRef, setClRef] = useState(rec.clRefs[0] ?? '')
  const [remarks, setRemarks] = useState('')
  return (
    <ActionModal
      title={`Recovery / adjustment · ${rec.id}`}
      description={`Outstanding ${inr(outstandingOf(rec))}`}
      confirm="Save"
      onClose={onClose}
      onConfirm={() =>
        run(
          addRecovery(rec.id, { date, amount: Number(amount) || 0, mode, clRef: clRef || undefined, remarks }),
          `${mode} recorded on ${rec.id}`,
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" required>
          <Select value={mode} onChange={onSelect((v) => setMode(v as 'Recovery' | 'Adjustment'))}>
            <option>Recovery</option>
            <option>Adjustment</option>
          </Select>
        </Field>
        <Field label="Actual date" required>
          <Input type="date" value={date} onChange={onSelect(setDate)} />
        </Field>
        <Field label="Amount (₹)" required>
          <Input type="number" min={0} value={amount} onChange={onSelect(setAmount)} />
        </Field>
        <Field label="Against cash loading record">
          <Select value={clRef} onChange={onSelect(setClRef)}>
            <option value="">None</option>
            {rec.clRefs.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Remarks" className="sm:col-span-2">
          <Textarea rows={2} value={remarks} onChange={onSelect(setRemarks)} />
        </Field>
      </div>
    </ActionModal>
  )
}

function MappingModal({ rec, onClose }: { rec: AlfRecord; onClose: () => void }) {
  const run = useRun()
  const cl = clMaster.store.use()
  const options = cl.filter((c) => c.atmId === rec.atmId && c.status !== 'Rejected')
  const [sel, setSel] = useState<string[]>(rec.clRefs)
  return (
    <ActionModal
      title={`Map cash loading records · ${rec.id}`}
      description={`Cash loading master records of ATM ${rec.atmId} (Self Funding)`}
      confirm="Save mapping"
      onClose={onClose}
      onConfirm={() => run(mapCashLoading(rec.id, sel), `${rec.id} mapped to ${sel.length} cash loading record(s)`)}
    >
      {!options.length ? <p className="text-body text-muted">No cash loading records exist for this ATM yet.</p> : null}
      <ul className="divide-y divide-line text-body">
        {options.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-2 py-2">
              <input
                type="checkbox"
                checked={sel.includes(c.id)}
                onChange={(e) => setSel((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))}
              />
              <span className="font-medium">{c.id}</span>
              <span className="text-muted">
                {day(c.date)} · {inr(c.amount)}
              </span>
              <Badge className="ml-auto">{c.status}</Badge>
            </label>
          </li>
        ))}
      </ul>
    </ActionModal>
  )
}
