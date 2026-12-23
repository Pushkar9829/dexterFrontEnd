import { isReportView } from '@/lib/reportView'
import { ChargebackMis, FailedTxnMis } from './DisputesMis'
import { inr } from '@/modules/sites/lib'
import { useMemo, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import {
  FTD_STATUSES,
  exportDisputesToCsv,
  ftdLoader,
  useFailedTxnDisputes,
  useFtdLoad,
  type FailedTxnDisputeRecord,
} from '@/data/failedTxnDisputes'
import {
  CB_STAGES,
  cbLoader,
  cbStage,
  cbStatus,
  exportChargeBackCsv,
  isCbOverdue,
  processDueReminders,
  reminderPlan,
  useCbLoad,
  useChargebacks,
  type ChargeBackDisputeRecord,
} from '@/data/chargeBackDisputes'
import { useSchedules } from '@/data/workflow'
import { canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { SiteLink, ftdEmailStatus, useRep, Countdown, useNow } from './shared'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Select,
  Switch,
} from '@/ds/ui'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { Strip, StripItem } from '@/ds/Strip'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { fmtDay } from '@/lib/format'
import { SignedInAs } from '@/modules/common/SignedInAs'

// One list for both dispute kinds (current app: Reconciliation hub of tiles + two separate list pages).
// Records and the raise / import forms are FtdRecord, FtdForm, CbRecord and CbImport.

const FTD_BASE = '/operations/failed-txns-dispute'
const CB_BASE = '/operations/charge-back-dispute'
const FILTERS = ['q', 'status', 'funding', 'via', 'overdue'] as const
const FTD_TONE: Record<string, string> = { Verified: 'info' }
type Change = React.ChangeEvent<HTMLSelectElement>

/** Mock mode only: log charge-back reminders as their slots arrive (v1 useReminderProcessor). The backend runs these jobs in API mode. */
function useMockReminderProcessor(ms = 30_000) {
  useEffect(() => {
    if (apiEnabled) return
    processDueReminders()
    const t = window.setInterval(() => processDueReminders(), ms)
    return () => window.clearInterval(t)
  }, [ms])
}

/** In MIS & Reports each dispute kind opens as a view-only report of all its data (DisputesMis). */
export default function DisputesPage({ kind }: { kind?: 'failed' | 'chargeback' }) {
  if (kind && isReportView()) return kind === 'failed' ? <FailedTxnMis /> : <ChargebackMis />
  return <DisputesDesk kind={kind} />
}

function DisputesDesk({ kind }: { kind?: 'failed' | 'chargeback' }) {
  const navigate = useNavigate()
  const rep = useRep()
  const tab = kind ?? 'overview'
  const u = useOpsUser()
  const canCrm = canCrmAct(u)
  const ftd = useFailedTxnDisputes()
  const cbs = useChargebacks()
  const ftdLoad = useFtdLoad()
  const cbLoad = useCbLoad()
  useMockReminderProcessor()
  const ftdOpen = ftd.filter((r) => !['Closed', 'Rejected', 'Resolved'].includes(r.status))
  const cbOpen = cbs.filter((r) => !r.closure)
  const loads =
    tab === 'failed'
      ? [{ state: ftdLoad, reload: () => ftdLoader.reload() }]
      : tab === 'chargeback'
        ? [{ state: cbLoad, reload: () => cbLoader.reload() }]
        : [
            { state: ftdLoad, reload: () => ftdLoader.reload() },
            { state: cbLoad, reload: () => cbLoader.reload() },
          ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={tab === 'failed' ? 'Failed TXNs Dispute' : tab === 'chargeback' ? 'Charge Back Dispute' : 'Disputes & charge-backs'}
        breadcrumbs={[{ label: 'Operations', to: '/operations' }]}
        meta={<Badge>{ftdLoad.loaded && cbLoad.loaded ? `${ftdOpen.length + cbOpen.length} open` : '…'}</Badge>}
        singleLine
        actions={
          <>
            {
              <span className="flex gap-2">
                <Button variant="secondary" size="sm" icon="refresh" onClick={() => loads.forEach((l) => l.reload())}>
                  Refresh
                </Button>
                {canCrm && tab !== 'overview' ? (
                  tab === 'failed' ? (
                    <Button size="sm" icon="plus" onClick={() => navigate(rep(`${FTD_BASE}/new`))}>
                      Add
                    </Button>
                  ) : (
                    // client 14.12.2026: Add on both dispute pages; the NPCI / bank notice import stays next to it
                    <span className="flex gap-2">
                      <Button size="sm" variant="secondary" icon="download" onClick={() => navigate(rep(`${CB_BASE}/import`))}>
                        Import NPCI / bank notice
                      </Button>
                      <Button size="sm" icon="plus" onClick={() => navigate(rep(`${CB_BASE}/new`))}>
                        Add
                      </Button>
                    </span>
                  )
                ) : null}
              </span>
            }
          </>
        }
      />
      <SignedInAs />
      {loads.map((l, i) =>
        // Lists show their own error state on a first-load failure; this covers the overview and refresh failures over loaded data.
        apiEnabled && l.state.error && (tab === 'overview' || l.state.loaded) ? (
          <Alert
            key={i}
            className="mb-2 shrink-0"
            action={
              <Button variant="secondary" size="sm" icon="refresh" onClick={l.reload}>
                Retry
              </Button>
            }
          >
            Could not load from the server: {l.state.error}
          </Alert>
        ) : null,
      )}
      {tab === 'overview' ? <Overview /> : tab === 'failed' ? <FailedList /> : <ChargebackList />}
    </div>
  )
}

/* ---------------------------------------------------------------------------- shared bits */

/** Clickable horizontal bars (BarList look) for stage counts. */
function StageBars({ items, onPick }: { items: { label: string; value: number }[]; onPick: (label: string) => void }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  if (!items.length) return <p className="text-xs text-muted">Nothing here yet.</p>
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i.label}>
          <button
            type="button"
            className="block w-full rounded-md px-1.5 py-1 text-left hover:bg-sunken"
            onClick={() => onPick(i.label)}
            title={`Open ${i.label.toLowerCase()}`}
          >
            <span className="mb-0.5 flex justify-between gap-3 text-label">
              <span className="truncate text-ink-soft">{i.label}</span>
              <span className="shrink-0 text-ink tabular-nums">{i.value}</span>
            </span>
            <span className="block h-1.5 rounded-full bg-sunken">
              <span className="block h-1.5 rounded-full bg-brand-500" style={{ width: `${(i.value / max) * 100}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------------------- overview */

// v1 ReconciliationHub: stage charts for both queues, the 24 h response clock (top 5) and the overdue count.
function Overview() {
  const navigate = useNavigate()
  const rep = useRep()
  const ftd = useFailedTxnDisputes()
  const cbs = useChargebacks()
  const ftdLoad = useFtdLoad()
  const cbLoad = useCbLoad()
  const now = useNow(1000)
  const ready = !apiEnabled || (ftdLoad.loaded && cbLoad.loaded)
  const ftdCounts = useMemo(
    () => FTD_STATUSES.map((s) => ({ label: s as string, value: ftd.filter((r) => r.status === s).length })).filter((x) => x.value > 0),
    [ftd],
  )
  const cbCounts = useMemo(() => CB_STAGES.map((s) => ({ label: s as string, value: cbs.filter((r) => cbStage(r) === s).length })), [cbs])
  const urgent = useMemo(
    () =>
      cbs
        .filter((r) => !r.report?.submittedAt && !r.closure)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
        .slice(0, 5),
    [cbs],
  )
  const overdue = cbs.filter((r) => isCbOverdue(r, now)).length
  const ftdOpen = ftd.filter((r) => !['Closed', 'Rejected', 'Resolved'].includes(r.status))
  const cbOpen = cbs.filter((r) => !r.closure)
  const dueSoon = cbs.filter(
    (r) => !isCbOverdue(r, now) && !r.report?.submittedAt && !r.closure && new Date(r.dueAt).getTime() - now < 4 * 3600_000,
  ).length

  if (!ready)
    return ftdLoad.error || cbLoad.error ? null : (
      <Card className="p-4">
        <p className="text-body text-muted">Loading from the server…</p>
      </Card>
    )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-4">
      <div className="mb-3">
        <Strip>
          <StripItem
            label="Open failed txn disputes"
            value={ftdOpen.length}
            title={`${inr(ftdOpen.reduce((s, r) => s + r.amount, 0))} under dispute`}
            to={rep(FTD_BASE)}
          />
          <StripItem
            label="Open charge-backs"
            value={cbOpen.length}
            title={`${inr(cbOpen.reduce((s, r) => s + r.disputeAmount, 0))} disputed`}
            to={rep(CB_BASE)}
          />
          <StripItem
            label="Charge-backs overdue"
            value={overdue}
            title="24 h response report not sent"
            danger={overdue > 0}
            to={rep(`${CB_BASE}?overdue=1`)}
          />
          <StripItem label="Due in under 4 h" value={dueSoon} title="Prioritise these" warn={dueSoon > 0} />
        </Strip>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="p-4">
          <p className="mb-2 text-body font-semibold text-ink">Charge-back stages</p>
          <StageBars items={cbCounts} onPick={(s) => navigate(rep(`${CB_BASE}?status=${encodeURIComponent(s)}`))} />
        </Card>
        <Card className="p-4">
          <p className="mb-2 text-body font-semibold text-ink">Failed txn disputes</p>
          <StageBars items={ftdCounts} onPick={(s) => navigate(rep(`${FTD_BASE}?status=${encodeURIComponent(s)}`))} />
        </Card>
        <Card className="p-4 md:col-span-2">
          <div className="mb-2 flex items-center gap-2">
            <p className="text-body font-semibold text-ink">Charge-back response clock</p>
            <button type="button" onClick={() => navigate(rep(`${CB_BASE}?overdue=1`))} title="Show overdue charge-backs">
              <Badge tone={overdue ? 'danger' : 'neutral'} dot>
                {overdue} overdue
              </Badge>
            </button>
          </div>
          {urgent.length ? (
            <ul className="space-y-1.5">
              {urgent.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md border border-line px-3 py-1.5 text-left text-label whitespace-nowrap hover:bg-sunken"
                    onClick={() => navigate(rep(`${CB_BASE}/${encodeURIComponent(r.id)}`))}
                  >
                    <b className="font-medium text-brand-700 tabular-nums">{r.id}</b>
                    <span className="min-w-0 truncate text-muted">
                      {r.atmId} · {r.fundingModel} · {cbStage(r)}
                    </span>
                    <span className="ml-auto">
                      <Countdown dueAt={r.dueAt} now={now} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-label text-muted">No open charge-back awaiting a response report.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------- failed transaction disputes */

function FailedList() {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const list = useFailedTxnDisputes()
  const load = useFtdLoad()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const ready = !apiEnabled || load.loaded

  const rows = useMemo(() => {
    const t = values.q.toLowerCase()
    return list.filter(
      (r) =>
        (!values.status || r.status === values.status) &&
        (!values.funding || r.fundingModel === values.funding) &&
        (!values.via || r.raisedVia === values.via) &&
        (!t ||
          [r.id, r.atmId, r.siteId, r.rrn, r.txnId, r.utr, r.customerName, r.franchiseName, r.bankName]
            .join(' ')
            .toLowerCase()
            .includes(t)),
    )
  }, [list, values.q, values.status, values.funding, values.via])
  const counts = useMemo(() => Object.fromEntries(FTD_STATUSES.map((s) => [s, list.filter((r) => r.status === s).length])), [list])
  const open = list.filter((r) => !['Closed', 'Rejected', 'Resolved'].includes(r.status))
  const selfShare = list.length ? Math.round((list.filter((r) => r.fundingModel === 'Self Funding').length / list.length) * 100) : 0
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.status || values.funding || values.via)
  const clearAll = () => (search.reset(), clear())

  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
      <ListBar
        count={rows.length}
        noun="disputes"
        view={
          <Select
            className="w-48! shrink-0"
            value={values.status}
            onChange={(e: Change) => update({ status: e.target.value })}
            aria-label="Status"
          >
            <option value="">Any status</option>
            {FTD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s} ({counts[s] ?? 0})
              </option>
            ))}
          </Select>
        }
        search={{
          value: search.draft,
          onChange: search.onChange,
          placeholder: 'Search ID, ATM, RRN, txn, customer, franchise',
          label: 'Search disputes',
        }}
      >
        <FiltersButton count={[values.funding, values.via].filter(Boolean).length} onReset={clearAll}>
          <FilterField label="Funding">
            <Select value={values.funding} onChange={(e: Change) => update({ funding: e.target.value })} aria-label="Funding">
              <option value="">Any funding</option>
              <option>Self Funding</option>
              <option>Full Funding</option>
            </Select>
          </FilterField>
          <FilterField label="Raised via">
            <Select value={values.via} onChange={(e: Change) => update({ via: e.target.value })} aria-label="Raised via">
              <option value="">CRM and franchise</option>
              <option value="CRM Web">CRM (web)</option>
              <option value="Franchise Mobile">Franchise (app)</option>
            </Select>
          </FilterField>
        </FiltersButton>
        <span className="flex shrink-0 items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            disabled={!rows.length}
            onClick={() => {
              exportDisputesToCsv(rows)
              toast.success(`Exported ${rows.length} disputes`)
            }}
          >
            Export CSV
          </Button>
        </span>
      </ListBar>
      <>
        {ready ? (
          <div className="flex shrink-0 gap-x-5 overflow-x-auto border-b border-line bg-sunken/50 px-4 py-1.5 text-xs whitespace-nowrap text-muted">
            <span>
              <b className="text-ink tabular-nums">{open.length}</b> open · {inr(open.reduce((s, r) => s + r.amount, 0))} under dispute
            </span>
            <button type="button" className="hover:text-ink hover:underline" onClick={() => update({ status: 'Pending Verification' })}>
              <b className="text-ink tabular-nums">{counts['Pending Verification'] ?? 0}</b> awaiting CRM verification (not by the raiser)
            </button>
            <span>
              <b className="text-ink tabular-nums">
                {(counts['Verified'] ?? 0) + (counts['Processed'] ?? 0) + (counts['Pending Approval'] ?? 0)}
              </b>{' '}
              awaiting processing / Admin approval
            </span>
            <span>
              Self funding <b className="text-ink tabular-nums">{selfShare}%</b>
            </span>
          </div>
        ) : null}

        {load.error && !ready ? (
          <ErrorState message={load.error} onRetry={() => ftdLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={!ready}
            rows={pageRows}
            rowKey={(r: FailedTxnDisputeRecord) => r.id}
            onRowClick={(r: FailedTxnDisputeRecord) => navigate(rep(`${FTD_BASE}/${encodeURIComponent(r.id)}`))}
            minWidth={1200}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'alertTriangle'}
                title={filtered ? 'No matching disputes' : 'No failed transaction disputes'}
                description={
                  filtered ? 'Try another search or filter.' : 'Disputes raised by CRM on the web or by franchises in the app show up here.'
                }
                action={
                  filtered ? (
                    <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            // client 13.12.2026: Sumit's Failed TXNs Dispute columns, same order (frontend-main FailedTxnsDisputeList.tsx)
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                align: 'center',
                cell: (r: FailedTxnDisputeRecord) => (
                  <span className="tabular-nums text-muted">{(page - 1) * limit + pageRows.indexOf(r) + 1}</span>
                ),
              },
              { key: 'atm', header: 'ATM ID', cell: (r: FailedTxnDisputeRecord) => <SiteLink atmId={r.atmId} siteId={r.siteId} /> },
              {
                key: 'id',
                header: 'Ticket Number',
                cell: (r: FailedTxnDisputeRecord) => <span className="font-medium text-ink tabular-nums">{r.id}</span>,
              },
              { key: 'type', header: 'TXN Type', cell: (r: FailedTxnDisputeRecord) => r.txnType || '—' },
              {
                key: 'txnId',
                header: 'TXN ID',
                cell: (r: FailedTxnDisputeRecord) => <span className="tabular-nums">{r.txnId || '—'}</span>,
              },
              { key: 'utr', header: 'UTR', cell: (r: FailedTxnDisputeRecord) => <span className="tabular-nums">{r.utr || '—'}</span> },
              {
                key: 'date',
                header: 'TXN Date',
                cell: (r: FailedTxnDisputeRecord) => <span className="whitespace-nowrap tabular-nums">{fmtDay(r.txnDate)}</span>,
              },
              {
                key: 'time',
                header: 'TXN Time',
                cell: (r: FailedTxnDisputeRecord) => <span className="tabular-nums">{r.txnTime || '—'}</span>,
              },
              { key: 'rrn', header: 'RRN', cell: (r: FailedTxnDisputeRecord) => <span className="tabular-nums">{r.rrn || '—'}</span> },
              {
                key: 'amt',
                header: 'Amount (₹)',
                align: 'right',
                cell: (r: FailedTxnDisputeRecord) => <span className="font-medium tabular-nums">{inr(r.amount)}</span>,
              },
              { key: 'st', header: 'Status', cell: (r: FailedTxnDisputeRecord) => <StatusBadge value={r.status} map={FTD_TONE} /> },
              // client UAT 16.12.2026: Email Status (the bank email is triggered after Admin approval)
              {
                key: 'email',
                header: 'Email Status',
                cell: (r: FailedTxnDisputeRecord) => {
                  const e = ftdEmailStatus(r)
                  return <Badge tone={e.tone}>{e.label}</Badge>
                },
              },
              {
                key: 'slip',
                header: 'TXN Slip',
                cell: (r: FailedTxnDisputeRecord) =>
                  r.txnSlipName ? (
                    <span className="block max-w-[10rem] truncate" title={r.txnSlipName}>
                      {r.txnSlipName}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  ),
              },
              {
                key: 'rem',
                header: 'Remarks',
                cell: (r: FailedTxnDisputeRecord) => (
                  <span className="block max-w-[14rem] truncate" title={r.remarks}>
                    {r.remarks || '—'}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: FailedTxnDisputeRecord) => (
                  <Button
                    size="sm"
                    variant="brand-outline"
                    icon="eye"
                    aria-label={`View ${r.id}`}
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation()
                      navigate(rep(`${FTD_BASE}/${encodeURIComponent(r.id)}`))
                    }}
                  >
                    View
                  </Button>
                ),
              },
            ]}
          />
        )}
        {ready && rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </>
    </Card>
  )
}

/* ------------------------------------------------------------------------------- charge-backs */

function ChargebackList() {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const list = useChargebacks()
  const load = useCbLoad()
  const schedules = useSchedules()
  const now = useNow(30_000)
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const ready = !apiEnabled || load.loaded

  const counts = useMemo(() => Object.fromEntries(CB_STAGES.map((s) => [s, list.filter((r) => cbStage(r) === s).length])), [list])
  const rows = useMemo(() => {
    const t = values.q.toLowerCase()
    return list.filter(
      (r) =>
        (!values.status || cbStage(r) === values.status) &&
        (!values.funding || r.fundingModel === values.funding) &&
        (values.overdue !== '1' || isCbOverdue(r)) &&
        (!t || [r.id, r.caseRef, r.atmId, r.rrn, r.cardNumber, r.franchiseName, r.reason].join(' ').toLowerCase().includes(t)),
    )
  }, [list, values.q, values.status, values.funding, values.overdue])
  const open = list.filter((r) => !r.closure)
  const overdue = list.filter((r) => isCbOverdue(r, now))
  const dueSoon = list.filter(
    (r) => !isCbOverdue(r, now) && !r.report?.submittedAt && !r.closure && new Date(r.dueAt).getTime() - now < 4 * 3600_000,
  )
  const sentToday = list.reduce(
    (s, r) => s + r.reminders.filter((x) => new Date(x.loggedAt).toDateString() === new Date(now).toDateString()).length,
    0,
  )
  const [showReminders, setShowReminders] = useState(false)
  // Next 6 upcoming reminders, as v1 (ChargeBackDisputeList "Next reminders").
  const upcoming = useMemo(
    () =>
      list
        .flatMap((r) =>
          reminderPlan(r, schedules, now)
            .filter((p) => p.state === 'Upcoming')
            .map((p) => ({ ...p, ref: r.id })),
        )
        .sort((a, b) => a.slot.localeCompare(b.slot))
        .slice(0, 6),
    [list, schedules, now],
  )
  const next = upcoming[0]
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.status || values.funding || values.overdue)
  const clearAll = () => (search.reset(), clear())

  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
      <ListBar
        count={rows.length}
        noun="charge-backs"
        view={
          <Select
            className="w-48! shrink-0"
            value={values.status}
            onChange={(e: Change) => update({ status: e.target.value })}
            aria-label="Stage"
          >
            <option value="">Any stage</option>
            {CB_STAGES.map((s) => (
              <option key={s} value={s}>
                {s} ({counts[s] ?? 0})
              </option>
            ))}
          </Select>
        }
        search={{
          value: search.draft,
          onChange: search.onChange,
          placeholder: 'Search ID, case ref, ATM, RRN, card, franchise',
          label: 'Search charge-backs',
        }}
      >
        <FiltersButton count={[values.funding, values.overdue].filter(Boolean).length} onReset={clearAll}>
          <FilterField label="Funding">
            <Select value={values.funding} onChange={(e: Change) => update({ funding: e.target.value })} aria-label="Funding">
              <option value="">Any funding</option>
              <option>Full Funding</option>
              <option>Self Funding</option>
            </Select>
          </FilterField>
          <FilterField label="Overdue">
            <label className="flex items-center gap-2 text-body whitespace-nowrap text-ink-soft">
              <Switch checked={values.overdue === '1'} onChange={(v: boolean) => update({ overdue: v ? '1' : '' })} label="Overdue only" />
              Overdue only
            </label>
          </FilterField>
        </FiltersButton>
        <span className="flex shrink-0 items-center gap-1">
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            disabled={!rows.length}
            onClick={() => {
              exportChargeBackCsv(rows)
              toast.success(`Exported ${rows.length} charge-backs`)
            }}
          >
            Export CSV
          </Button>
        </span>
      </ListBar>
      <>
        {ready ? (
          <div className="flex shrink-0 gap-x-5 overflow-x-auto border-b border-line bg-sunken/50 px-4 py-1.5 text-xs whitespace-nowrap text-muted">
            <span>
              <b className="text-ink tabular-nums">{open.length}</b> open · {inr(open.reduce((s, r) => s + r.disputeAmount, 0))} disputed
            </span>
            <button
              type="button"
              className={overdue.length ? 'text-danger-700 hover:underline' : 'hover:text-brand-700'}
              onClick={() => update({ overdue: '1' })}
            >
              <b className="tabular-nums">{overdue.length}</b> past the 24 h response
            </button>
            <span>
              <b className="text-ink tabular-nums">{dueSoon.length}</b> due in under 4 h
            </span>
            <span>
              <b className="text-ink tabular-nums">{sentToday}</b> reminders sent today
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:text-ink hover:underline"
              onClick={() => setShowReminders((v) => !v)}
              aria-expanded={showReminders}
            >
              {next ? (
                <>
                  Next reminder: {next.audience === 'Franchise' ? 'franchise' : 'CRM'} · {next.ref} · {fmtDateTime(next.slot)}
                </>
              ) : (
                'No upcoming reminders'
              )}
              <span className="font-medium text-ink underline">{showReminders ? 'Hide' : `See next ${upcoming.length || ''}`.trim()}</span>
            </button>
          </div>
        ) : null}
        {ready && showReminders ? (
          <div className="shrink-0 border-b border-line px-4 py-2 text-xs">
            {upcoming.length ? (
              <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
                {upcoming.map((p) => (
                  <li key={`${p.ref}-${p.key}`} className="flex items-center gap-2">
                    <Badge tone={p.audience === 'Franchise' ? 'violet' : 'info'}>{p.audience === 'Franchise' ? 'Franchise' : 'CRM'}</Badge>
                    <button
                      type="button"
                      className="font-medium text-ink tabular-nums hover:text-brand-700"
                      onClick={() => navigate(rep(`${CB_BASE}/${encodeURIComponent(p.ref)}`))}
                    >
                      {p.ref}
                    </button>
                    <span className="ml-auto text-muted tabular-nums">{fmtDateTime(p.slot)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No upcoming reminders.</p>
            )}
            <p className="mt-1.5 text-caption text-subtle">
              Times come from Setup › notification schedule; reminders are logged automatically when due.
            </p>
          </div>
        ) : null}

        {load.error && !ready ? (
          <ErrorState message={load.error} onRetry={() => cbLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={!ready}
            rows={pageRows}
            rowKey={(r: ChargeBackDisputeRecord) => r.id}
            onRowClick={(r: ChargeBackDisputeRecord) => navigate(rep(`${CB_BASE}/${encodeURIComponent(r.id)}`))}
            minWidth={1120}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'arrowLeftRight'}
                title={filtered ? 'No matching charge-backs' : 'No charge-backs'}
                description={filtered ? 'Try another search or filter.' : 'Import an NPCI or bank notice to start one.'}
                action={
                  filtered ? (
                    <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            // client 13.12.2026: Sumit's Charge Back Dispute columns, same order (frontend-main ChargeBackDisputeList.tsx)
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                align: 'center',
                cell: (r: ChargeBackDisputeRecord) => (
                  <span className="tabular-nums text-muted">{(page - 1) * limit + pageRows.indexOf(r) + 1}</span>
                ),
              },
              {
                key: 'fund',
                header: 'Funding Type',
                cell: (r: ChargeBackDisputeRecord) => (
                  <Badge tone={r.fundingModel === 'Self Funding' ? 'violet' : 'brand'}>{r.fundingModel}</Badge>
                ),
              },
              { key: 'atm', header: 'ATM ID', cell: (r: ChargeBackDisputeRecord) => <SiteLink atmId={r.atmId} siteId={r.siteId} /> },
              {
                key: 'id',
                header: 'Ticket Number',
                cell: (r: ChargeBackDisputeRecord) => <span className="font-medium text-ink tabular-nums">{r.id}</span>,
              },
              { key: 'type', header: 'TXN Type', cell: (r: ChargeBackDisputeRecord) => r.txnType || '—' },
              {
                key: 'txnId',
                header: 'TXN ID',
                cell: (r: ChargeBackDisputeRecord) => <span className="tabular-nums">{r.txnId || '—'}</span>,
              },
              { key: 'utr', header: 'UTR', cell: (r: ChargeBackDisputeRecord) => <span className="tabular-nums">{r.utr || '—'}</span> },
              {
                key: 'date',
                header: 'TXN Date',
                cell: (r: ChargeBackDisputeRecord) => <span className="whitespace-nowrap tabular-nums">{fmtDay(r.txnDate)}</span>,
              },
              {
                key: 'time',
                header: 'TXN Time',
                cell: (r: ChargeBackDisputeRecord) => <span className="tabular-nums">{r.txnTime || '—'}</span>,
              },
              { key: 'rrn', header: 'RRN', cell: (r: ChargeBackDisputeRecord) => <span className="tabular-nums">{r.rrn || '—'}</span> },
              {
                key: 'amt',
                header: 'Amount (₹)',
                align: 'right',
                cell: (r: ChargeBackDisputeRecord) => <span className="tabular-nums">{inr(r.txnAmount)}</span>,
              },
              {
                key: 'damt',
                header: 'Dispute Amt (₹)',
                align: 'right',
                cell: (r: ChargeBackDisputeRecord) => <span className="font-medium tabular-nums">{inr(r.disputeAmount)}</span>,
              },
              {
                key: 'st',
                header: 'Status',
                cell: (r: ChargeBackDisputeRecord) => <StatusBadge value={cbStatus(r, now)} map={{ Verified: 'info' }} />,
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: ChargeBackDisputeRecord) => (
                  <Button
                    size="sm"
                    variant="brand-outline"
                    icon="eye"
                    aria-label={`View ${r.id}`}
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation()
                      navigate(rep(`${CB_BASE}/${encodeURIComponent(r.id)}`))
                    }}
                  >
                    View
                  </Button>
                ),
              },
            ]}
          />
        )}
        {ready && rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </>
    </Card>
  )
}
