import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { useAccess } from '@/lib/access'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  PageHeader,
  Pagination,
  PersonCell,
  Segmented,
  Select,
  Switch,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime, fmtMonth } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { downloadServerCsv, errMsg, inr, me, type InputEv, type SelectEv } from '../lib'
import ExpenseMaster from './ExpenseMaster'
import ExpenseOverview, { monthRange, type Head } from './ExpenseOverview'
import { loadExpenseMaster, useExpenseMaster } from './expenseHeads'
import { SEGMENT_LABEL, SEGMENT_TONE, SEGMENTS, SOURCES, STAGES, claimStatusLabel, type Claim, type Segment } from './expenseTypes'
import { todayIso } from '@/lib/format'
import { ViewOnlyNote } from '@/modules/common/ViewOnlyNote'

// Current HRMS › Expenses as one page with views: overview (KPIs, donut, top heads), claims list (my claims, office /
// field / other, approvals), summary by head (reports & MIS), the expense master and a pointer to the payments register.
// GET /hrms/expenses (approvers see every claim, others their own), stage-wise approve / reject, server CSV export,
// /hrms/expenses/summary. Old ?tab= links (overview, my-claims, office, field, other, approvals, payments, reports, master)
// are mapped once to the matching view and filters.

const FILTERS = [
  'tab',
  'view',
  'status',
  'q',
  'segment',
  'stage',
  'source',
  'month',
  'mine',
  'from',
  'to',
  'department',
  'head',
  'sstatus',
] as const
// Payment of approved claims lives in Finance › HR payments (its own sidebar group); old ?view=payments links open the claims.
type View = 'claims' | 'overview' | 'summary' | 'master'
const VIEWS: View[] = ['claims', 'overview', 'summary', 'master']

/** v1 ?tab= → v2 view / filters (one URL update). */
const TAB_MAP: Record<string, Record<string, string>> = {
  overview: { view: 'overview' },
  'my-claims': { view: '', mine: '1', status: 'all' },
  office: { view: '', mine: '1', segment: 'Office', status: 'all' },
  field: { view: '', mine: '1', segment: 'Field', status: 'all' },
  other: { view: '', mine: '1', segment: 'Other', status: 'all' },
  approvals: { view: '', status: 'Pending', mine: '' },
  payments: { view: '', status: 'Approved' },
  reports: { view: 'summary' },
  master: { view: 'master' },
}

export const isOwnClaim = (c: Pick<Claim, 'claimantUserId' | 'createdBy' | 'empName'>) => {
  const u = me()
  if (!c.claimantUserId && !c.createdBy) return c.empName === u?.name
  return (!!c.claimantUserId && c.claimantUserId === u?.userId) || (!!c.createdBy && c.createdBy === u?.userId)
}

export default function Expenses() {
  const pick = useColumnPick('hr-expenses')
  const nav = useNavigate()
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const canEditHeads = allow('Edit')
  const [addHead, setAddHead] = useState(0)
  const [refresh, setRefresh] = useState(0) // bumped by Refresh on the Overview and Summary tabs
  const approver = allow('Approve')
  // RBAC phase 6: a row's decision runs the claim's current stage of chain hr.expenses.claim (legacy / shadow → approver)
  const { canChain } = useAccess()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const view: View = VIEWS.includes(values.view as View) ? (values.view as View) : 'claims'
  // approvers land on the claims waiting for them; everyone else on their own claims
  const status = values.status || (approver ? 'Pending' : 'all')
  const mine = values.mine === '1'
  const [decide, setDecide] = useState<{ claim: Claim; decision: 'Approved' | 'Rejected' } | null>(null)
  const [exporting, setExporting] = useState(false)

  // v1 links: /hrms/expenses?tab=… → the same place in v2, in one replace update
  useEffect(() => {
    if (!values.tab) return
    update({ tab: '', ...(TAB_MAP[values.tab] ?? {}) }, { replace: true })
  }, [values.tab]) // eslint-disable-line react-hooks/exhaustive-deps

  const query = {
    status: status === 'all' ? undefined : status,
    q: values.q || undefined,
    segment: values.segment || undefined,
    stage: values.stage || undefined,
    source: values.source || undefined,
    month: values.month || undefined,
    mine: mine ? 'true' : undefined,
  }
  const list = useApi(
    () => (view === 'claims' ? get<Page<Claim>>('/hrms/expenses', { ...query, page, limit }) : Promise.resolve(null)),
    [view, JSON.stringify(query), page, limit],
  )
  // count for the "Awaiting approval" tab (same scope as the list: mine or everything the role sees)
  const pendingCount = useApi(
    () =>
      get<Page<Claim>>('/hrms/expenses', { status: 'Pending', mine: mine ? 'true' : undefined, limit: 1 })
        .then((p) => p.total)
        .catch(() => null),
    [mine, list.data],
  )
  const filtered = Boolean(values.q || values.segment || values.stage || values.source || values.month)
  // Clear resets the filters only; view, status tab and "only mine" stay
  const clearAll = () => {
    search.reset()
    update({ q: '', segment: '', stage: '', source: '', month: '' })
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      await downloadServerCsv('/hrms/expenses/export.csv', query, `expense-claims-${todayIso()}`)
    } catch (e) {
      toast.error('Could not export', errMsg(e))
    } finally {
      setExporting(false)
    }
  }
  const submitDecision = async (remark: string) => {
    if (!decide) return
    await post(`/hrms/expenses/${encodeURIComponent(decide.claim.claimNo)}/decision`, {
      decision: decide.decision,
      ...(remark ? { remark } : {}),
    })
    toast.success(
      decide.decision === 'Approved' ? `${decide.claim.claimNo} approved at ${decide.claim.stage}` : `${decide.claim.claimNo} rejected`,
    )
    list.reload()
  }

  // no empty Actions column: shown only when a claim on screen can be decided by this user
  const canDecide = (c: Claim) =>
    c.status === 'Pending' && canChain('hr.expenses.claim', c.stage || ['Senior', 'HR', 'Admin', 'Finance'], approver) && !isOwnClaim(c)
  const anyDecide = (list.data?.items ?? []).some(canDecide)

  return (
    // 19.12.2026 (design system): crisp page; page tabs as chips under the header, list tools inside the card
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Expense claims"
        singleLine
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={() =>
                view === 'claims' ? list.reload() : view === 'master' ? void loadExpenseMaster(true) : setRefresh((n) => n + 1)
              }
            >
              Refresh
            </Button>
            {approver && (view === 'claims' || view === 'overview') ? (
              <label className="flex shrink-0 items-center gap-2 text-body whitespace-nowrap text-ink-soft">
                <Switch checked={mine} onChange={(v: boolean) => update({ mine: v ? '1' : '' })} label="Only my claims" />
                Only mine
              </label>
            ) : null}
            {/* user choice 21.12.2026: New claim and Add head are both blue on the Expense master */}
            {allow('Create') ? (
              <LinkButton to="/hrms/expenses/new" size="sm" icon="plus">
                New claim
              </LinkButton>
            ) : null}
            {view === 'master' && canEditHeads ? (
              <Button size="sm" icon="plus" onClick={() => setAddHead((n) => n + 1)}>
                Add head
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote module="HRMS" />
      <Tabs
        chips
        value={view}
        onChange={(v: string) => update({ view: v === 'claims' ? '' : v })}
        tabs={[
          { value: 'overview', label: 'Overview', icon: 'dashboard' },
          { value: 'claims', label: 'Claims', icon: 'receipt' },
          { value: 'summary', label: 'Summary by head', icon: 'chart' },
          { value: 'master', label: 'Expense master', icon: 'settings' },
        ]}
      />

      {view === 'overview' ? (
        <ExpenseOverview
          refresh={refresh}
          month={values.month}
          mine={mine || !approver}
          onMonth={(month) => update({ month })}
          onOpen={(next) => update(next)}
        />
      ) : view === 'summary' ? (
        <Summary refresh={refresh} values={values} update={update} canExport={allow('Export')} />
      ) : view === 'master' ? (
        <ExpenseMaster addSignal={addHead} />
      ) : (
        <>
          {mine || !approver ? (
            <MyTotals
              month={values.month}
              active={values.segment}
              onPick={(segment) => update({ segment: values.segment === segment ? '' : segment, status: 'all' })}
            />
          ) : null}
          <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
            <ListBar
              count={list.data?.total ?? 0}
              noun={['claim', 'claims']}
              view={
                <Segmented
                  neutral
                  label="Status"
                  value={status}
                  onChange={(v: string) => update({ status: v === (approver ? 'Pending' : 'all') ? '' : v })}
                  options={[
                    { value: 'Pending', label: 'Awaiting approval', count: pendingCount.data ?? undefined },
                    { value: 'Draft', label: 'Drafts' },
                    { value: 'Approved', label: 'Approved' },
                    { value: 'Rejected', label: 'Rejected' },
                    { value: 'all', label: 'All' },
                  ]}
                />
              }
              search={{
                value: search.draft,
                onChange: search.onChange,
                placeholder: 'Search claim, employee or reference',
                label: 'Search claims',
              }}
            >
              <FiltersButton
                count={[values.segment, values.stage, values.source, values.month].filter(Boolean).length}
                onReset={() => update({ segment: '', stage: '', source: '', month: '' })}
              >
                <FilterField label="Type">
                  <Select value={values.segment} onChange={(e: SelectEv) => update({ segment: e.target.value })} aria-label="Claim type">
                    <option value="">Any type</option>
                    {SEGMENTS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Approval stage">
                  <Select value={values.stage} onChange={(e: SelectEv) => update({ stage: e.target.value })} aria-label="Approval stage">
                    <option value="">Any stage</option>
                    {STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s} stage
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Source">
                  <Select value={values.source} onChange={(e: SelectEv) => update({ source: e.target.value })} aria-label="Source">
                    <option value="">Any source</option>
                    {SOURCES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Month">
                  <Input
                    type="month"
                    value={values.month}
                    onChange={(e: InputEv) => update({ month: e.target.value })}
                    aria-label="Month"
                    title="Month"
                  />
                </FilterField>
              </FiltersButton>
              <ColumnsPick pick={pick} />
              {allow('Export') ? (
                <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
                  Export CSV
                </Button>
              ) : null}
            </ListBar>
            {list.error && !list.data ? (
              <ErrorState message={list.error} onRetry={list.reload} />
            ) : (
              <DataTable
                numberFrom={(page - 1) * (list.data?.limit || limit)}
                loading={list.loading}
                rows={list.data?.items ?? []}
                rowKey={(c: Claim) => c.claimNo}
                onRowClick={(c: Claim) => nav(`/hrms/expenses/${encodeURIComponent(c.claimNo)}`)}
                minWidth={1100}
                empty={
                  <EmptyState
                    icon={filtered ? 'search' : 'receipt'}
                    title={filtered ? 'No matching claims' : status === 'Pending' ? 'No claims waiting for approval' : 'No claims here'}
                    description={filtered ? 'Try another search or filter.' : 'Expense claims show up here once they are raised.'}
                    action={
                      filtered ? (
                        <Button variant="secondary" size="sm" onClick={clearAll}>
                          Clear filters
                        </Button>
                      ) : allow('Create') ? (
                        <LinkButton to="/hrms/expenses/new" size="sm" variant="secondary" icon="plus">
                          New claim
                        </LinkButton>
                      ) : null
                    }
                  />
                }
                columns={pickColumns(pick, [
                  {
                    key: 'no',
                    header: 'Claim',
                    cell: (c: Claim) => (
                      <span className="block whitespace-nowrap">
                        <span className="block font-medium text-ink tabular-nums">{c.claimNo}</span>
                        <span className="block text-caption text-muted">
                          {c.source}
                          {c.refId ? ` · ${c.refId}` : ''}
                        </span>
                      </span>
                    ),
                  },
                  {
                    key: 'emp',
                    header: 'Employee',
                    cell: (c: Claim) => <PersonCell name={c.empName} secondary={`${c.empCode} · ${c.department}`} />,
                  },
                  { key: 'type', header: 'Type', cell: (c: Claim) => <Badge tone={SEGMENT_TONE[c.segment]}>{c.segment}</Badge> },
                  {
                    key: 'items',
                    header: 'Items',
                    align: 'right',
                    cell: (c: Claim) => <span className="tabular-nums">{c.items.length}</span>,
                  },
                  {
                    key: 'amt',
                    header: 'Amount',
                    align: 'right',
                    cell: (c: Claim) => <span className="font-medium whitespace-nowrap tabular-nums">{inr(c.amountPaise)}</span>,
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    cell: (c: Claim) => (
                      <span className="whitespace-nowrap">
                        <StatusBadge value={c.status} label={claimStatusLabel(c)} />
                      </span>
                    ),
                  },
                  {
                    key: 'sub',
                    header: 'Submitted Date',
                    cell: (c: Claim) => (
                      <span className="whitespace-nowrap text-muted">{c.submittedAt ? fmtDateTime(c.submittedAt) : '—'}</span>
                    ),
                  },
                  ...(anyDecide
                    ? [
                        {
                          key: 'act',
                          header: 'Actions',
                          ...PIN_ACTIONS,
                          align: 'right',
                          cell: (c: Claim) =>
                            canDecide(c) ? (
                              <span className="flex justify-end gap-1 whitespace-nowrap">
                                <Button
                                  size="sm"
                                  icon="check"
                                  onClick={() => setDecide({ claim: c, decision: 'Approved' })}
                                  variant="success-outline"
                                >
                                  Approve
                                </Button>
                                {allow('Reject') ? (
                                  <Button
                                    size="sm"
                                    icon="x"
                                    onClick={() => setDecide({ claim: c, decision: 'Rejected' })}
                                    variant="danger-outline"
                                  >
                                    Reject
                                  </Button>
                                ) : null}
                              </span>
                            ) : null,
                        },
                      ]
                    : []),
                ])}
              />
            )}
            {list.data && list.data.total > 0 ? (
              <Pagination
                page={page}
                limit={list.data.limit || limit}
                total={list.data.total}
                onPage={(p: number) => update({ page: p })}
                onLimit={setLimit}
              />
            ) : null}
          </Card>
        </>
      )}

      <ClaimDecision decide={decide} onClose={() => setDecide(null)} onConfirm={submitDecision} />
    </div>
  )
}

/** Current "My claims" cards: real totals of the signed-in user's claims per type (summary with mine=true). */
function MyTotals({ month, active, onPick }: { month: string; active: string; onPick: (s: Segment) => void }) {
  const range = monthRange(month)
  const data = useApi(async () => {
    const [sum, ...counts] = await Promise.all([
      get<{ heads: Head[]; totalPaise: number }>('/hrms/expenses/summary', { mine: 'true', ...range }),
      ...SEGMENTS.map((segment) =>
        get<Page<Claim>>('/hrms/expenses', { mine: 'true', segment, month: month || undefined, limit: 1 }).then((p) => p.total),
      ),
    ])
    return { sum, counts }
  }, [month])
  if (data.error) return null
  return (
    <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1.5 text-label">
      <span className="text-muted">My claims{month ? ` · ${fmtMonth(month)}` : ''}</span>
      {SEGMENTS.map((s, i) => {
        const paise = (data.data?.sum.heads ?? []).reduce(
          (a, h) => a + (s === 'Office' ? h.officePaise : s === 'Field' ? h.fieldPaise : h.otherPaise),
          0,
        )
        return (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            aria-pressed={active === s}
            title={active === s ? 'Showing these claims (click to show all)' : 'Show only these claims'}
            className={`flex h-6 items-center gap-1.5 rounded-md border px-2 transition ${active === s ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-line bg-paper text-ink-soft hover:bg-sunken'}`}
          >
            {SEGMENT_LABEL[s]}
            <b className="text-ink tabular-nums">{data.data ? inr(paise) : '…'}</b>
            <span className="text-muted tabular-nums">{data.data ? `· ${data.data.counts[i]}` : ''}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ClaimDecision({
  decide,
  onClose,
  onConfirm,
}: {
  decide: { claim: Claim; decision: 'Approved' | 'Rejected' } | null
  onClose: () => void
  onConfirm: (remark: string) => Promise<void>
}) {
  const c = decide?.claim
  return (
    <ReasonDialog
      open={!!decide}
      title={c ? `${decide!.decision === 'Approved' ? 'Approve' : 'Reject'} ${c.claimNo}` : ''}
      description={
        c
          ? decide!.decision === 'Approved'
            ? `${c.empName} · ${inr(c.amountPaise)}. You sign the ${c.stage} stage; the claim then moves to the next stage (Senior → HR → Admin → Finance).`
            : `${c.empName} · ${inr(c.amountPaise)}. A rejection ends the approval chain; the claimant can edit and resubmit.`
          : undefined
      }
      confirmLabel={decide?.decision === 'Approved' ? 'Approve' : 'Reject'}
      tone={decide?.decision === 'Approved' ? 'success' : 'danger'}
      required={decide?.decision === 'Rejected'}
      onClose={onClose}
      onConfirm={onConfirm}
      label="Remark"
      closeOnSuccess
    />
  )
}

/** Reports & MIS: summary by head. Own filters (dates, employee type, status, department, expense head) — the claims tab's status is not applied here. */
function Summary({
  refresh,
  values,
  update,
  canExport,
}: {
  refresh: number
  values: Record<string, string>
  update: (v: Record<string, string>) => void
  canExport: boolean
}) {
  const toast = useToast()
  const master = useExpenseMaster()
  const q = {
    from: values.from || undefined,
    to: values.to || undefined,
    department: values.department || undefined,
    segment: values.segment || undefined,
    status: values.sstatus || undefined,
  }
  const data = useApi(() => get<{ heads: Head[]; totalPaise: number }>('/hrms/expenses/summary', q), [JSON.stringify(q), refresh])
  // the server groups by head and has no head filter: the head filter picks rows client-side
  const heads = (data.data?.heads ?? []).filter((h) => !values.head || h.head === values.head)
  const headOptions = [...new Set([...(data.data?.heads ?? []).map((h) => h.head), ...master.map((h) => h.name)])].sort()
  const tot = heads.reduce(
    (a, h) => ({
      office: a.office + h.officePaise,
      field: a.field + h.fieldPaise,
      other: a.other + h.otherPaise,
      total: a.total + h.totalPaise,
      claims: a.claims + h.claims,
    }),
    { office: 0, field: 0, other: 0, total: 0, claims: 0 },
  )
  const r = (p: number) => String(Math.round(p) / 100)
  const exportCsv = () => {
    downloadCsv(
      `Expense_Summary_Report_${todayIso()}`,
      ['S.N.', 'Expense head', 'Office (INR)', 'Field staff (INR)', 'Other staff (INR)', 'Total (INR)', 'Claims'],
      [
        ...heads.map((h, i) => [
          String(i + 1),
          h.head,
          r(h.officePaise),
          r(h.fieldPaise),
          r(h.otherPaise),
          r(h.totalPaise),
          String(h.claims),
        ]),
        ['TOTAL', 'Total amount', r(tot.office), r(tot.field), r(tot.other), r(tot.total), String(tot.claims)],
      ],
    )
    toast.success('Expense summary downloaded')
  }
  const rows = heads.length
    ? [
        ...heads,
        { head: 'Total', officePaise: tot.office, fieldPaise: tot.field, otherPaise: tot.other, totalPaise: tot.total, claims: tot.claims },
      ]
    : []
  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
      <ListBar count={heads.length} noun={['expense head', 'expense heads']}>
        <FiltersButton
          count={[values.from || values.to, values.segment, values.head, values.sstatus, values.department].filter(Boolean).length}
          onReset={() => update({ from: '', to: '', department: '', segment: '', head: '', sstatus: '' })}
        >
          <FilterField label="Claims raised">
            <span className="flex items-center gap-1 text-label text-muted">
              <Input
                type="date"
                value={values.from}
                max={values.to || undefined}
                onChange={(e: InputEv) => update({ from: e.target.value })}
                aria-label="From date"
              />
              to
              <Input
                type="date"
                value={values.to}
                min={values.from || undefined}
                onChange={(e: InputEv) => update({ to: e.target.value })}
                aria-label="To date"
              />
            </span>
          </FilterField>
          <FilterField label="Employee type">
            <Select value={values.segment} onChange={(e: SelectEv) => update({ segment: e.target.value })} aria-label="Employee type">
              <option value="">All employee types</option>
              {SEGMENTS.map((s) => (
                <option key={s} value={s}>
                  {SEGMENT_LABEL[s]}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Expense head">
            <Select value={values.head} onChange={(e: SelectEv) => update({ head: e.target.value })} aria-label="Expense head">
              <option value="">All expense heads ({headOptions.length})</option>
              {headOptions.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Claim status">
            <Select value={values.sstatus} onChange={(e: SelectEv) => update({ sstatus: e.target.value })} aria-label="Claim status">
              <option value="">Any claim status</option>
              {['Draft', 'Pending', 'Approved', 'Rejected'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Department">
            <Input
              placeholder="Department"
              value={values.department}
              onChange={(e: InputEv) => update({ department: e.target.value })}
              aria-label="Department"
            />
          </FilterField>
        </FiltersButton>
        {canExport ? (
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!heads.length}>
            Export CSV
          </Button>
        ) : null}
      </ListBar>
      {data.error && !data.data ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : (
        <DataTable
          loading={data.loading}
          rows={rows}
          rowKey={(h: Head) => h.head}
          minWidth={820}
          empty={<EmptyState icon="chart" title="No claims in this period" description="Widen the dates or clear the filters." />}
          columns={[
            {
              key: 'head',
              header: 'Expense head',
              cell: (h: Head) => <span className={h.head === 'Total' ? 'font-semibold text-ink' : 'text-ink'}>{h.head}</span>,
            },
            { key: 'o', header: 'Office', align: 'right', cell: (h: Head) => <span className="tabular-nums">{inr(h.officePaise)}</span> },
            {
              key: 'f',
              header: 'Field staff',
              align: 'right',
              cell: (h: Head) => <span className="tabular-nums">{inr(h.fieldPaise)}</span>,
            },
            {
              key: 'x',
              header: 'Other staff',
              align: 'right',
              cell: (h: Head) => <span className="tabular-nums">{inr(h.otherPaise)}</span>,
            },
            {
              key: 't',
              header: 'Total Amount (₹)',
              align: 'right',
              cell: (h: Head) => <span className="font-medium tabular-nums">{inr(h.totalPaise)}</span>,
            },
            { key: 'c', header: 'Claims', align: 'right', cell: (h: Head) => <span className="tabular-nums">{h.claims}</span> },
          ]}
        />
      )}
    </Card>
  )
}
