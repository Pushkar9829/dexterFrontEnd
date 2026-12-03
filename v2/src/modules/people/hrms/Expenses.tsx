import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { routeBlock, useRole } from '@/lib/rbac'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Input, LinkButton, PageHeader, Pagination, PersonCell, SearchInput, Select, Switch } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDateTime } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { downloadServerCsv, errMsg, inr, me, type InputEv, type SelectEv } from '../lib'
import { DecisionDialog, Toolbar } from '../ui'
import ExpenseMaster from './ExpenseMaster'
import ExpenseOverview, { monthRange, type Head } from './ExpenseOverview'
import { useExpenseMaster } from './expenseHeads'
import { CLAIM_TONE, SEGMENT_LABEL, SEGMENT_TONE, SEGMENTS, SOURCES, STAGES, claimStatusLabel, type Claim, type Segment } from './expenseTypes'
import { ViewOnlyNote } from './ViewOnlyNote'

// Current HRMS › Expenses as one page with views: overview (KPIs, donut, top heads), claims list (my claims, office /
// field / other, approvals), summary by head (reports & MIS), the expense master and a pointer to the payments register.
// GET /hrms/expenses (approvers see every claim, others their own), stage-wise approve / reject, server CSV export,
// /hrms/expenses/summary. Old ?tab= links (overview, my-claims, office, field, other, approvals, payments, reports, master)
// are mapped once to the matching view and filters.

const FILTERS = ['tab', 'view', 'status', 'q', 'segment', 'stage', 'source', 'month', 'mine', 'from', 'to', 'department', 'head', 'sstatus'] as const
type View = 'claims' | 'overview' | 'summary' | 'master' | 'payments'
const VIEWS: View[] = ['claims', 'overview', 'summary', 'master', 'payments']
/** Finance › HR payments › Staff expenses (finance module register) — where claims are paid. */
const PAYMENTS_REGISTER = '/finance/hr-payments/expenses'

/** v1 ?tab= → v2 view / filters (one URL update). */
const TAB_MAP: Record<string, Record<string, string>> = {
  overview: { view: 'overview' },
  'my-claims': { view: '', mine: '1', status: 'all' },
  office: { view: '', mine: '1', segment: 'Office', status: 'all' },
  field: { view: '', mine: '1', segment: 'Field', status: 'all' },
  other: { view: '', mine: '1', segment: 'Other', status: 'all' },
  approvals: { view: '', status: 'Pending', mine: '' },
  payments: { view: 'payments' },
  reports: { view: 'summary' },
  master: { view: 'master' },
}

export const isOwnClaim = (c: Pick<Claim, 'claimantUserId' | 'createdBy' | 'empName'>) => {
  const u = me()
  if (!c.claimantUserId && !c.createdBy) return c.empName === u?.name
  return (!!c.claimantUserId && c.claimantUserId === u?.userId) || (!!c.createdBy && c.createdBy === u?.userId)
}

export default function Expenses() {
  const nav = useNavigate()
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const approver = allow('Approve')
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
  const list = useApi(() => (view === 'claims' ? get<Page<Claim>>('/hrms/expenses', { ...query, page, limit }) : Promise.resolve(null)), [view, JSON.stringify(query), page, limit])
  // count for the "Awaiting approval" tab (same scope as the list: mine or everything the role sees)
  const pendingCount = useApi(() => get<Page<Claim>>('/hrms/expenses', { status: 'Pending', mine: mine ? 'true' : undefined, limit: 1 }).then((p) => p.total).catch(() => null), [mine, list.data])
  const filtered = Boolean(values.q || values.segment || values.stage || values.source || values.month)
  // Clear resets the filters only; view, status tab and "only mine" stay
  const clearAll = () => {
    search.reset()
    update({ q: '', segment: '', stage: '', source: '', month: '' })
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      await downloadServerCsv('/hrms/expenses/export.csv', query, `expense-claims-${new Date().toISOString().slice(0, 10)}`)
    } catch (e) {
      toast.error('Could not export', errMsg(e))
    } finally {
      setExporting(false)
    }
  }
  const submitDecision = async (remark: string) => {
    if (!decide) return
    await post(`/hrms/expenses/${encodeURIComponent(decide.claim.claimNo)}/decision`, { decision: decide.decision, ...(remark ? { remark } : {}) })
    toast.success(decide.decision === 'Approved' ? `${decide.claim.claimNo} approved at ${decide.claim.stage}` : `${decide.claim.claimNo} rejected`)
    list.reload()
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Expense claims"
        meta={view === 'claims' && list.data ? <Badge>{list.data.total} claims</Badge> : null}
        singleLine
        actions={
          <>
            <Tabs
              inline
              value={view}
              onChange={(v: string) => update({ view: v === 'claims' ? '' : v })}
              tabs={[
                { value: 'overview', label: 'Overview', icon: 'dashboard' },
                { value: 'claims', label: 'Claims', icon: 'receipt' },
                { value: 'summary', label: 'Summary by head', icon: 'chart' },
                { value: 'master', label: 'Expense master', icon: 'settings' },
                { value: 'payments', label: 'Payments', icon: 'banknote' },
              ]}
            />
            {approver && (view === 'claims' || view === 'overview') ? (
              <label className="flex shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-ink-soft">
                <Switch checked={mine} onChange={(v: boolean) => update({ mine: v ? '1' : '' })} label="Only my claims" />
                Only mine
              </label>
            ) : null}
            {view === 'claims' && allow('Export') ? (
              <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
                Export CSV
              </Button>
            ) : null}
            {allow('Create') ? (
              <LinkButton to="/hrms/expenses/new" size="sm" icon="plus">
                New claim
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote module="HRMS" />

      {view === 'overview' ? (
        <ExpenseOverview month={values.month} mine={mine || !approver} onMonth={(month) => update({ month })} onOpen={(next) => update(next)} />
      ) : view === 'summary' ? (
        <Summary values={values} update={update} canExport={allow('Export')} />
      ) : view === 'master' ? (
        <ExpenseMaster />
      ) : view === 'payments' ? (
        <Payments />
      ) : (
        <>
          {mine || !approver ? <MyTotals month={values.month} active={values.segment} onPick={(segment) => update({ segment: values.segment === segment ? '' : segment, status: 'all' })} /> : null}
          <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
            <Toolbar>
              <Tabs
                inline
                value={status}
                onChange={(v: string) => update({ status: v === (approver ? 'Pending' : 'all') ? '' : v })}
                tabs={[
                  { value: 'Pending', label: 'Awaiting approval', count: pendingCount.data || undefined },
                  { value: 'Draft', label: 'Drafts' },
                  { value: 'Approved', label: 'Approved' },
                  { value: 'Rejected', label: 'Rejected' },
                  { value: 'all', label: 'All' },
                ]}
              />
              <SearchInput className="w-full sm:w-60" value={search.draft} onChange={search.onChange} placeholder="Claim, employee or reference" aria-label="Search claims" />
              <Select className="w-36" value={values.segment} onChange={(e: SelectEv) => update({ segment: e.target.value })} aria-label="Claim type">
                <option value="">Any type</option>
                {SEGMENTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
              <Select className="w-36" value={values.stage} onChange={(e: SelectEv) => update({ stage: e.target.value })} aria-label="Approval stage">
                <option value="">Any stage</option>
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s} stage
                  </option>
                ))}
              </Select>
              <Select className="w-36" value={values.source} onChange={(e: SelectEv) => update({ source: e.target.value })} aria-label="Source">
                <option value="">Any source</option>
                {SOURCES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
              <Input type="month" className="w-36!" value={values.month} onChange={(e: InputEv) => update({ month: e.target.value })} aria-label="Month" />
              {filtered ? (
                <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
                  Clear
                </Button>
              ) : null}
            </Toolbar>
            {list.error && !list.data ? (
              <ErrorState message={list.error} onRetry={list.reload} />
            ) : (
              <DataTable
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
                columns={[
                  {
                    key: 'no',
                    header: 'Claim',
                    cell: (c: Claim) => (
                      <span className="block whitespace-nowrap">
                        <span className="block font-medium text-ink tabular-nums">{c.claimNo}</span>
                        <span className="block text-[11px] text-muted">
                          {c.source}
                          {c.refId ? ` · ${c.refId}` : ''}
                        </span>
                      </span>
                    ),
                  },
                  { key: 'emp', header: 'Employee', cell: (c: Claim) => <PersonCell name={c.empName} secondary={`${c.empCode} · ${c.department}`} /> },
                  { key: 'type', header: 'Type', cell: (c: Claim) => <Badge tone={SEGMENT_TONE[c.segment]}>{c.segment}</Badge> },
                  { key: 'items', header: 'Items', align: 'right', cell: (c: Claim) => <span className="tabular-nums">{c.items.length}</span> },
                  { key: 'amt', header: 'Amount', align: 'right', cell: (c: Claim) => <span className="font-medium whitespace-nowrap tabular-nums">{inr(c.amountPaise)}</span> },
                  { key: 'status', header: 'Status', cell: (c: Claim) => <Badge tone={CLAIM_TONE[c.status]} dot>{claimStatusLabel(c)}</Badge> },
                  { key: 'sub', header: 'Submitted', cell: (c: Claim) => <span className="whitespace-nowrap text-muted">{c.submittedAt ? fmtDateTime(c.submittedAt) : '—'}</span> },
                  {
                    key: 'act',
                    header: '',
                    align: 'right',
                    cell: (c: Claim) =>
                      c.status === 'Pending' && approver && !isOwnClaim(c) ? (
                        <span className="flex justify-end gap-1">
                          <Button size="sm" variant="success" icon="check" onClick={() => setDecide({ claim: c, decision: 'Approved' })}>
                            Approve
                          </Button>
                          {allow('Reject') ? (
                            <Button size="sm" variant="danger-soft" icon="x" onClick={() => setDecide({ claim: c, decision: 'Rejected' })}>
                              Reject
                            </Button>
                          ) : null}
                        </span>
                      ) : null,
                  },
                ]}
              />
            )}
            {list.data && list.data.total > 0 ? <Pagination page={page} limit={list.data.limit || limit} total={list.data.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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
      ...SEGMENTS.map((segment) => get<Page<Claim>>('/hrms/expenses', { mine: 'true', segment, month: month || undefined, limit: 1 }).then((p) => p.total)),
    ])
    return { sum, counts }
  }, [month])
  if (data.error) return null
  return (
    <div className="mb-3 grid shrink-0 gap-3 sm:grid-cols-3">
      {SEGMENTS.map((s, i) => {
        const paise = (data.data?.sum.heads ?? []).reduce((a, h) => a + (s === 'Office' ? h.officePaise : s === 'Field' ? h.fieldPaise : h.otherPaise), 0)
        return (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            aria-pressed={active === s}
            className={`rounded-lg border bg-paper px-3.5 py-2.5 text-left shadow-card transition hover:border-line-strong ${active === s ? 'border-brand-500 ring-1 ring-brand-100' : 'border-line'}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink">{SEGMENT_LABEL[s]}</span>
              <span className="text-[15px] font-semibold text-ink tabular-nums">{data.data ? inr(paise) : '…'}</span>
            </span>
            <span className="mt-0.5 block text-[12px] text-muted">
              {data.data ? `${data.data.counts[i]} claim${data.data.counts[i] === 1 ? '' : 's'}` : 'Loading'}
              {month ? ` in ${month}` : ''} · {active === s ? 'showing these' : 'show these claims'}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Current "Payments" tab: its rows were sample data. Real disbursements are the Finance › HR payments register. */
function Payments() {
  const role = useRole()
  const blocked = routeBlock(PAYMENTS_REGISTER, role)
  return (
    <Card className="self-start">
      <CardHeader title="Payments" icon="banknote" description="Disbursement of approved claims" />
      <div className="space-y-3 px-4 py-4 text-[13px] text-ink-soft">
        <p>
          Approved claims are paid from Finance. The disbursement register (payment status, UTR, bank, paid date) is <strong className="text-ink">Finance › HR payments › Staff expenses</strong>.
          The sample payment rows of the old tab are not shown here.
        </p>
        {blocked ? (
          <p className="text-muted">Your role cannot open the Finance register ({blocked}). Ask Finance for the payment status of a claim.</p>
        ) : (
          <LinkButton to={PAYMENTS_REGISTER} size="sm" icon="externalLink">
            Open the staff expenses payment register
          </LinkButton>
        )}
      </div>
    </Card>
  )
}

export function ClaimDecision({ decide, onClose, onConfirm }: { decide: { claim: Claim; decision: 'Approved' | 'Rejected' } | null; onClose: () => void; onConfirm: (remark: string) => Promise<void> }) {
  const c = decide?.claim
  return (
    <DecisionDialog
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
      remarkRequired={decide?.decision === 'Rejected'}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  )
}

/** Reports & MIS: summary by head. Own filters (dates, employee type, status, department, expense head) — the claims tab's status is not applied here. */
function Summary({ values, update, canExport }: { values: Record<string, string>; update: (v: Record<string, string>) => void; canExport: boolean }) {
  const toast = useToast()
  const master = useExpenseMaster()
  const q = { from: values.from || undefined, to: values.to || undefined, department: values.department || undefined, segment: values.segment || undefined, status: values.sstatus || undefined }
  const data = useApi(() => get<{ heads: Head[]; totalPaise: number }>('/hrms/expenses/summary', q), [JSON.stringify(q)])
  // the server groups by head and has no head filter: the head filter picks rows client-side
  const heads = (data.data?.heads ?? []).filter((h) => !values.head || h.head === values.head)
  const headOptions = [...new Set([...(data.data?.heads ?? []).map((h) => h.head), ...master.map((h) => h.name)])].sort()
  const tot = heads.reduce((a, h) => ({ office: a.office + h.officePaise, field: a.field + h.fieldPaise, other: a.other + h.otherPaise, total: a.total + h.totalPaise, claims: a.claims + h.claims }), { office: 0, field: 0, other: 0, total: 0, claims: 0 })
  const r = (p: number) => String(Math.round(p) / 100)
  const exportCsv = () => {
    downloadCsv(
      `Expense_Summary_Report_${new Date().toISOString().slice(0, 10)}`,
      ['S.N.', 'Expense head', 'Office (INR)', 'Field staff (INR)', 'Other staff (INR)', 'Total (INR)', 'Claims'],
      [...heads.map((h, i) => [String(i + 1), h.head, r(h.officePaise), r(h.fieldPaise), r(h.otherPaise), r(h.totalPaise), String(h.claims)]), ['TOTAL', 'Total amount', r(tot.office), r(tot.field), r(tot.other), r(tot.total), String(tot.claims)]],
    )
    toast.success('Expense summary downloaded')
  }
  const rows = heads.length ? [...heads, { head: 'Total', officePaise: tot.office, fieldPaise: tot.field, otherPaise: tot.other, totalPaise: tot.total, claims: tot.claims }] : []
  const filtered = Boolean(values.from || values.to || values.department || values.segment || values.head || values.sstatus)
  return (
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <Toolbar>
        <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
          Claims raised
          <Input type="date" className="w-36!" value={values.from} max={values.to || undefined} onChange={(e: InputEv) => update({ from: e.target.value })} aria-label="From date" />
          –
          <Input type="date" className="w-36!" value={values.to} min={values.from || undefined} onChange={(e: InputEv) => update({ to: e.target.value })} aria-label="To date" />
        </span>
        <Select className="w-44" value={values.segment} onChange={(e: SelectEv) => update({ segment: e.target.value })} aria-label="Employee type">
          <option value="">All employee types</option>
          {SEGMENTS.map((s) => (
            <option key={s} value={s}>
              {SEGMENT_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select className="w-52" value={values.head} onChange={(e: SelectEv) => update({ head: e.target.value })} aria-label="Expense head">
          <option value="">All expense heads ({headOptions.length})</option>
          {headOptions.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </Select>
        <Select className="w-40" value={values.sstatus} onChange={(e: SelectEv) => update({ sstatus: e.target.value })} aria-label="Claim status">
          <option value="">Any claim status</option>
          {['Draft', 'Pending', 'Approved', 'Rejected'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Input className="w-44!" placeholder="Department" value={values.department} onChange={(e: InputEv) => update({ department: e.target.value })} aria-label="Department" />
        {filtered ? (
          <Button variant="ghost" size="sm" icon="x" onClick={() => update({ from: '', to: '', department: '', segment: '', head: '', sstatus: '' })}>
            Clear
          </Button>
        ) : null}
        {canExport ? (
          <Button className="ml-auto" variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!heads.length}>
            Export CSV
          </Button>
        ) : null}
      </Toolbar>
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
            { key: 'head', header: 'Expense head', cell: (h: Head) => <span className={h.head === 'Total' ? 'font-semibold text-ink' : 'text-ink'}>{h.head}</span> },
            { key: 'o', header: 'Office', align: 'right', cell: (h: Head) => <span className="tabular-nums">{inr(h.officePaise)}</span> },
            { key: 'f', header: 'Field staff', align: 'right', cell: (h: Head) => <span className="tabular-nums">{inr(h.fieldPaise)}</span> },
            { key: 'x', header: 'Other staff', align: 'right', cell: (h: Head) => <span className="tabular-nums">{inr(h.otherPaise)}</span> },
            { key: 't', header: 'Total', align: 'right', cell: (h: Head) => <span className="font-medium tabular-nums">{inr(h.totalPaise)}</span> },
            { key: 'c', header: 'Claims', align: 'right', cell: (h: Head) => <span className="tabular-nums">{h.claims}</span> },
          ]}
        />
      )}
    </Card>
  )
}
