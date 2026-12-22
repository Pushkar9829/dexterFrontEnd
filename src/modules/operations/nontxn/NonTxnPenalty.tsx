// Non-TXN Sites & Penalty (`/operations/non-txn-sites-penalty`, client spec "Final Draft for Web CRM – 14.11.2026"). One Operations tile,
// four tabs (?tab=):
//  · sheet   — Non-TXN Sites Consolidated Sheet: every ATM-day whose submitted Daily TXN count is 0 (added automatically
//              when the TXN data is saved; days without TXN data are not zero days), with consecutive / in-month day counts,
//              the complaint docket open that day (auto-linked from Complaints), reason / remarks and the penalty status.
//  · penalty — Penalty Data Management: one record per ATM per month (days, dockets auto), Penalty Amount + Remarks entered
//              by Operations (pre-filled from the per-day rate), Finance review, Admin approval (maker-checker), history.
//  · final   — Final Penalty Consolidated Report (approved by default; optional docket column).
//  · ai      — AI generated report per month or date: remark consolidated from the dockets and their remarks (rule-based).
// Search / filters / month live in the URL; every tab exports Excel / CSV. Rights: Operations matrix module "Penalty".
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, apiEnabled, get, patch, post, put } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { useAccess } from '@/lib/access'
import { downloadAuthed } from '@/data/docsApi'
import { opsCan, opsMeIntelLoader } from '../intel/opsData'
import { FileDrop } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Spinner,
  StatCard,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { NoAccess, onSelect, todayIso } from '../shared'
import { fromPaise, thisMonth } from '@/lib/format'
import { Table } from '@/ds/Table'

type Docket = {
  docket: string
  complaintId: string
  status: string
  openedOn: string
  closedOn: string
  reason: string
  closure: string
  remarks: string
}
type SheetRow = {
  rowId: string
  sn: number
  date: string
  dateDmy: string
  atmId: string
  siteId: string
  city: string
  franchiseeName: string
  state: string
  txnCount: number
  consecutiveDays: number
  monthDays: number
  docketNos: string
  complaintReason: string
  remarksText: string
  penaltyStatus: string
  source: string
  note?: string
  dockets: Docket[]
}
type PenRow = {
  penaltyId: string
  sn: number
  month: string
  monthLabel: string
  atmId: string
  siteId: string
  city: string
  franchiseeName: string
  days: number
  dates: string[]
  dateRange: string
  docketNos: string
  amountPaise: number | null
  suggestedPaise: number
  remarks: string
  autoRemark: string
  status: 'Pending' | 'Approved' | 'Rejected'
  amountByName?: string
  decidedByName?: string
  decisionNote?: string
  source: string
  reviews: { at: string; byName: string; note: string }[]
}
type PenDetail = PenRow & { history: { at: string; by: string; text: string }[]; rows: SheetRow[] }
type Opts = { months: string[]; ratePaisePerDay: number; definitions: Record<string, string> }

const TABS = [
  { value: 'sheet', label: 'Non-TXN Sheet' },
  { value: 'penalty', label: 'Penalty Management' },
  { value: 'final', label: 'Final Penalty Report' },
  { value: 'ai', label: 'AI Report' },
]
const TH = 'text-center'
const TD = 'text-center'
const rupees = (paise?: number | null) => fromPaise(paise, 'always')
const toPaise = (v: string) => {
  const s = v.replace(/[₹,\s]/g, '')
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null
}
const qsOf = (o: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(o)
      .filter(([, v]) => v !== '' && v !== undefined && v !== null)
      .map(([k, v]) => [k, String(v)]),
  ).toString()

function useList<T>(path: string, query: Record<string, unknown>, enabled: boolean, tick: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const key = JSON.stringify(query)
  useEffect(() => {
    if (!apiEnabled || !enabled) return
    let live = true
    setLoading(true)
    get<T>(path, JSON.parse(key))
      .then((r) => live && (setData(r), setError(null)))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [path, key, enabled, tick])
  return { data, error, loading }
}

export default function NonTxnPenalty() {
  const toast = useToast()
  opsMeIntelLoader.use()
  const canView = opsCan('Penalty', 'View')
  const canProcess = opsCan('Penalty', 'Process')
  const canReview = opsCan('Penalty', 'Review')
  // RBAC phase 6: approve / reject decision = chain ops.penalty.decision · Approve (legacy / shadow → opsCan, unchanged)
  const { canChain } = useAccess()
  const canApprove = canChain('ops.penalty.decision', 'Approve', opsCan('Penalty', 'Approve'))
  const canControl = opsCan('Penalty', 'Control')
  const { values, page, update } = useUrlFilters([
    'tab',
    'month',
    'date',
    'q',
    'status',
    'docket',
    'amount',
    'sort',
    'dockets',
    'by',
  ] as const)
  const [limit, setLimit] = usePageSize(25)
  const tab = values.tab || 'sheet'
  const month = values.month || thisMonth()
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((n) => n + 1), [])
  const [opts, setOpts] = useState<Opts | null>(null)
  const [modal, setModal] = useState<'' | 'rate' | 'rebuild' | 'import'>('')
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  useEffect(() => {
    if (!apiEnabled || !canView) return
    get<Opts>('/non-txn/options')
      .then(setOpts)
      .catch(() => undefined)
  }, [canView, tick])

  if (!canView) return <NoAccess what="Non-TXN Sites & Penalty" />
  const months = [...new Set([thisMonth(), ...(opts?.months ?? []), month])].sort().reverse()
  const exportAs = async (path: string, query: Record<string, unknown>, format: 'csv' | 'xlsx', name: string) => {
    try {
      await downloadAuthed(`${path}?${qsOf({ ...query, format })}`, `${name}.${format}`)
      toast.success(`Exported (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const relink = async () => {
    try {
      const r = await apiCall(() => post<{ atms: number; relinked: number }>('/non-txn/relink', { month }), 'Could not refresh the dockets')
      toast.success(`Complaint dockets refreshed for ${r.atms} ATM(s) (${r.relinked} day(s) changed)`)
      reload()
    } catch {
      /* toast shown */
    }
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info="ATM days with Transaction Count 0 in the Daily TXN data, linked to complaint dockets and consolidated into one penalty per ATM per month. Days without submitted TXN data are not counted."
        title="Non-TXN Sites & Penalty"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Non-TXN Sites & Penalty' }]}
        actions={
          apiEnabled ? (
            <span className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
                Refresh
              </Button>
              {canProcess ? (
                <Button variant="secondary" size="sm" icon="history" onClick={() => void relink()}>
                  Refresh dockets
                </Button>
              ) : null}
              {canControl ? (
                <>
                  <Button variant="secondary" size="sm" icon="settings" onClick={() => setModal('rate')}>
                    Penalty rate
                  </Button>
                  <Button variant="secondary" size="sm" icon="database" onClick={() => setModal('rebuild')}>
                    Rebuild
                  </Button>
                  <Button variant="secondary" size="sm" icon="download" onClick={() => setModal('import')}>
                    Import history
                  </Button>
                </>
              ) : null}
            </span>
          ) : null
        }
      />
      {!apiEnabled ? (
        <Alert tone="info">This module keeps its records on the server. Connect the backend (VITE_API_URL) to use it.</Alert>
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Tabs
              chips
              className="!mb-0"
              value={tab}
              onChange={(v: string) => update({ tab: v === 'sheet' ? '' : v, status: '', amount: '', docket: '', sort: '', date: '' })}
              tabs={TABS}
            />
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Select
                value={month}
                onChange={onSelect((m) => update({ month: m === thisMonth() ? '' : m, date: '' }))}
                aria-label="Month"
                className="w-36"
              >
                {months.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
              <SearchInput
                className="w-60"
                value={search.draft}
                onChange={search.onChange}
                placeholder="Search ATM, site, franchisee, docket, remark"
                aria-label="Search"
              />
            </span>
          </div>
          {tab === 'sheet' ? (
            <SheetTab
              month={month}
              values={values}
              page={page}
              limit={limit}
              setLimit={setLimit}
              update={update}
              tick={tick}
              canProcess={canProcess}
              onExport={(f, q) => void exportAs('/non-txn/export', q, f, `non-txn-sites-${month}`)}
              defs={opts?.definitions}
            />
          ) : tab === 'penalty' ? (
            <PenaltyTab
              month={month}
              values={values}
              page={page}
              limit={limit}
              setLimit={setLimit}
              update={update}
              tick={tick}
              reload={reload}
              rights={{ canProcess, canReview, canApprove, canControl }}
              onExport={(f, q) => void exportAs('/non-txn/penalties/export', q, f, `penalty-data-${month}`)}
            />
          ) : tab === 'final' ? (
            <FinalTab
              month={month}
              values={values}
              update={update}
              tick={tick}
              onExport={(f, q) => void exportAs('/non-txn/final-report/export', q, f, `final-penalty-report-${month}`)}
            />
          ) : (
            <AiTab
              month={month}
              values={values}
              update={update}
              tick={tick}
              onExport={(f, q) => void exportAs('/non-txn/ai-report/export', q, f, `ai-penalty-report-${values.date || month}`)}
            />
          )}
        </>
      )}
      {modal === 'rate' ? <RateModal onClose={() => setModal('')} onSaved={() => (setModal(''), reload())} /> : null}
      {modal === 'rebuild' ? <RebuildModal month={month} onClose={() => setModal('')} onDone={() => (setModal(''), reload())} /> : null}
      {modal === 'import' ? <ImportModal onClose={() => setModal('')} onDone={() => (setModal(''), reload())} /> : null}
    </div>
  )
}

type Values = Record<'tab' | 'month' | 'date' | 'q' | 'status' | 'docket' | 'amount' | 'sort' | 'dockets' | 'by', string>
type Update = (next: Partial<Record<keyof Values | 'page', string | number>>, o?: { replace?: boolean }) => void
type ExportFn = (format: 'csv' | 'xlsx', query: Record<string, unknown>) => void

function ExportButtons({ disabled, onExport }: { disabled: boolean; onExport: (f: 'csv' | 'xlsx') => void }) {
  return (
    <span className="ml-auto flex gap-2">
      <Button variant="secondary" size="sm" icon="download" disabled={disabled} onClick={() => onExport('xlsx')}>
        Export Excel
      </Button>
      <Button variant="secondary" size="sm" icon="download" disabled={disabled} onClick={() => onExport('csv')}>
        Export CSV
      </Button>
    </span>
  )
}
function TableCard({
  title,
  hint,
  loading,
  children,
  footer,
  actions,
}: {
  icon: string
  title: string
  hint?: string
  loading?: boolean
  children: React.ReactNode
  footer?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
      <ListBar
        title={title}
        summary={
          hint ? (
            <span className="text-label" title={hint}>
              {hint}
            </span>
          ) : undefined
        }
        loading={loading}
      >
        {actions}
      </ListBar>
      {children}
      {footer}
    </Card>
  )
}
function SheetTable({ heads, children, minW = 1100 }: { heads: string[]; children: React.ReactNode; minW?: number }) {
  return (
    <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto">
      <Table minWidth={minW}>
        <thead className="sticky top-0 z-10">
          <tr>
            {heads.map((h) => (
              <th key={h} className={h === 'Actions' ? `${TH} sticky ${PIN_ACTIONS.headerClassName}` : TH}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </Table>
    </div>
  )
}
const EmptyRow = ({ span, text, loading }: { span: number; text: string; loading?: boolean }) => (
  <tr>
    <td colSpan={span} className="py-12 text-center text-muted">
      {loading ? <Spinner size={20} /> : text}
    </td>
  </tr>
)

// ── Non-TXN sheet ───────────────────────────────────────────────────────
function SheetTab({
  month,
  values,
  page,
  limit,
  setLimit,
  update,
  tick,
  canProcess,
  onExport,
  defs,
}: {
  month: string
  values: Values
  page: number
  limit: number
  setLimit: (n: number) => void
  update: Update
  tick: number
  canProcess: boolean
  onExport: ExportFn
  defs?: Record<string, string>
}) {
  const toast = useToast()
  const [local, setLocal] = useState(0)
  const query = useMemo(
    () => ({
      month: values.date ? '' : month,
      date: values.date,
      q: values.q,
      docket: values.docket,
      penaltyStatus: values.status,
      sort: values.sort || '-date',
      page,
      limit,
    }),
    [month, values.date, values.q, values.docket, values.status, values.sort, page, limit],
  )
  const { data, error, loading } = useList<{
    items: SheetRow[]
    total: number
    tiles: { days: number; atms: number; withDocket: number; withoutDocket: number }
  }>('/non-txn', query, true, tick + local)
  const t = data?.tiles
  const saveNote = async (r: SheetRow, note: string) => {
    try {
      await apiCall(() => patch(`/non-txn/${encodeURIComponent(r.rowId)}`, { note }), 'Could not save the remark')
      toast.info('Remark saved')
      setLocal((n) => n + 1)
    } catch {
      /* toast shown */
    }
  }
  return (
    <>
      <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Non-TXN days" value={t?.days} icon="ban" tone="warning" loading={!t} hint={values.date || month} />
        <StatCard label="ATMs" value={t?.atms} icon="atm" tone="brand" loading={!t} />
        <StatCard label="With complaint docket" value={t?.withDocket} icon="message" tone="info" loading={!t} />
        <StatCard label="Without docket" value={t?.withoutDocket} icon="alertTriangle" tone="danger" loading={!t} />
        <Card className="flex flex-col justify-between gap-2 p-3.5">
          <span className="text-xs font-medium text-muted">Filters</span>
          <Input
            type="date"
            value={values.date}
            max={todayIso()}
            onChange={onSelect((date) => update({ date }))}
            aria-label="One date"
            title="One date (blank = whole month)"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <Select value={values.docket} onChange={onSelect((docket) => update({ docket }))} aria-label="Docket">
              <option value="">Any docket</option>
              <option value="with">With docket</option>
              <option value="without">Without docket</option>
            </Select>
            <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Penalty status">
              <option value="">Any status</option>
              <option>Pending</option>
              <option>Approved</option>
              <option>Rejected</option>
            </Select>
          </div>
        </Card>
      </div>
      <TableCard
        icon="ban"
        title="Non-TXN Sites Consolidated Sheet"
        hint={values.date ? `Date ${values.date}` : `Month ${month}`}
        loading={loading}
        actions={<ExportButtons disabled={!data?.total} onExport={(f) => onExport(f, { ...query, page: '', limit: '' })} />}
        footer={
          <>
            <p className="mt-2 text-label text-muted">{defs ? `${defs.consecutiveDays} ${defs.monthDays} ${defs.notSubmitted}` : null}</p>
            {(data?.total ?? 0) > limit ? (
              <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </>
        }
      >
        {error && !data ? (
          <ErrorState message={error} />
        ) : (
          <SheetTable
            heads={[
              'S.N.',
              'Date',
              'ATM ID',
              'Site ID',
              'City',
              'Franchisee Name',
              'State',
              'TXN',
              'Consecutive',
              'In month',
              'Complaint Docket No.',
              'Complaint / Closure Reason',
              'Remarks',
              'Penalty Status',
            ]}
            minW={1500}
          >
            {!data?.items.length ? (
              <EmptyRow span={14} loading={!data} text="No zero-transaction days for this selection." />
            ) : (
              data.items.map((r) => (
                <tr key={r.rowId} className={`hover:bg-brand-50/50 ${r.sn % 2 === 0 ? 'bg-canvas' : 'bg-paper'}`}>
                  <td className={`${TD} tabular-nums`}>{r.sn}</td>
                  <td className={`${TD} whitespace-nowrap tabular-nums`}>{r.dateDmy}</td>
                  <td className={`${TD} font-mono font-semibold`}>{r.atmId}</td>
                  <td className={`${TD} font-mono text-label`}>{r.siteId}</td>
                  <td className={TD}>{r.city || '—'}</td>
                  <td className={`${TD} text-left`}>{r.franchiseeName}</td>
                  <td className={TD}>{r.state || '—'}</td>
                  <td className={`${TD} tabular-nums`}>{r.txnCount}</td>
                  <td className={`${TD} font-semibold tabular-nums`}>{r.consecutiveDays}</td>
                  <td className={`${TD} tabular-nums`}>{r.monthDays}</td>
                  <td className={`${TD} font-mono text-label`}>{r.docketNos || <span className="text-subtle">—</span>}</td>
                  <td className={`${TD} max-w-72 text-left text-label`}>{r.complaintReason || '—'}</td>
                  <td className={`${TD} min-w-56 text-left text-label`}>
                    {r.dockets
                      .map((d) => d.remarks)
                      .filter(Boolean)
                      .join(' | ') || null}
                    {canProcess ? (
                      <NoteCell key={`${r.rowId}:${r.note ?? ''}`} value={r.note ?? ''} onSave={(v) => void saveNote(r, v)} />
                    ) : r.note ? (
                      <div>{r.note}</div>
                    ) : null}
                    {r.source === 'Import' ? <Badge tone="neutral">Imported</Badge> : null}
                  </td>
                  <td className={TD}>{r.penaltyStatus ? <StatusBadge value={r.penaltyStatus} /> : '—'}</td>
                </tr>
              ))
            )}
          </SheetTable>
        )}
      </TableCard>
    </>
  )
}
function NoteCell({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  return (
    <Input
      value={v}
      maxLength={1000}
      placeholder="Add remark…"
      className="mt-1 h-8!"
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      aria-label="Remark"
    />
  )
}

// ── Penalty management ──────────────────────────────────────────────────
type Rights = { canProcess: boolean; canReview: boolean; canApprove: boolean; canControl: boolean }
function PenaltyTab({
  month,
  values,
  page,
  limit,
  setLimit,
  update,
  tick,
  reload,
  rights,
  onExport,
}: {
  month: string
  values: Values
  page: number
  limit: number
  setLimit: (n: number) => void
  update: Update
  tick: number
  reload: () => void
  rights: Rights
  onExport: ExportFn
}) {
  const toast = useToast()
  const query = useMemo(
    () => ({ month, q: values.q, status: values.status, amount: values.amount, sort: values.sort, page, limit }),
    [month, values.q, values.status, values.amount, values.sort, page, limit],
  )
  const { data, error, loading } = useList<{
    items: PenRow[]
    total: number
    ratePaisePerDay: number
    tiles: {
      total: number
      days: number
      pending: number
      approved: number
      rejected: number
      amountMissing: number
      approvedPaise: number
    }
  }>('/non-txn/penalties', query, true, tick)
  const [open, setOpen] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => setPicked([]), [query, tick])
  const t = data?.tiles
  const bulkApprove = async () => {
    try {
      const r = await apiCall(
        () =>
          post<{ done: string[]; blocked: { penaltyId: string; reason: string }[] }>('/non-txn/penalties/decision', {
            ids: picked,
            decision: 'Approved',
          }),
        'Approval failed',
      )
      toast.success(`${r.done.length} approved${r.blocked.length ? `, ${r.blocked.length} skipped (${r.blocked[0]!.reason})` : ''}`)
      reload()
    } catch {
      /* toast shown */
    }
  }
  const pendingIds = (data?.items ?? []).filter((p) => p.status === 'Pending' && p.amountPaise != null).map((p) => p.penaltyId)
  return (
    <>
      <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Penalty records"
          value={t?.total}
          icon="listChecks"
          tone="brand"
          loading={!t}
          hint={`${t?.days ?? '—'} Non-TXN day(s)`}
        />
        <StatCard
          label="Pending"
          value={t?.pending}
          icon="clock"
          tone="warning"
          loading={!t}
          hint={t ? `${t.amountMissing} without amount` : undefined}
        />
        <StatCard
          label="Approved"
          value={t?.approved}
          icon="checkCircle"
          tone="success"
          loading={!t}
          hint={t ? rupees(t.approvedPaise) : undefined}
        />
        <StatCard label="Rejected" value={t?.rejected} icon="alertCircle" tone="danger" loading={!t} />
        <Card className="flex flex-col justify-between gap-2 p-3.5">
          <span className="text-xs font-medium text-muted">Rate {data ? `${rupees(data.ratePaisePerDay)} / day` : ''}</span>
          <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Approval status">
            <option value="">All statuses</option>
            <option>Pending</option>
            <option>Approved</option>
            <option>Rejected</option>
          </Select>
          <Select value={values.amount} onChange={onSelect((amount) => update({ amount }))} aria-label="Amount">
            <option value="">Any amount</option>
            <option value="missing">Amount not entered</option>
            <option value="entered">Amount entered</option>
          </Select>
        </Card>
      </div>
      <TableCard
        icon="scale"
        title="Penalty Data Management"
        hint={`One record per ATM per month (${month})`}
        loading={loading}
        actions={
          <>
            {rights.canApprove ? (
              <Button variant="success-outline" size="sm" icon="check" disabled={!picked.length} onClick={() => void bulkApprove()}>
                Approve selected ({picked.length})
              </Button>
            ) : null}
            <ExportButtons disabled={!data?.total} onExport={(f) => onExport(f, { ...query, page: '', limit: '' })} />
          </>
        }
        footer={
          (data?.total ?? 0) > limit ? (
            <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null
        }
      >
        {error && !data ? (
          <ErrorState message={error} />
        ) : (
          <SheetTable
            heads={[
              rights.canApprove ? '✓' : '',
              'S.N.',
              'ATM ID',
              'Site ID',
              'Franchisee Name',
              'No. of Days',
              'Complaint Docket No.',
              'Penalty Amount',
              'Penalty Remarks',
              'Approval Status',
              'Actions',
            ]}
            minW={1300}
          >
            {!data?.items.length ? (
              <EmptyRow span={11} loading={!data} text="No penalty records for this month." />
            ) : (
              data.items.map((p) => (
                <tr key={p.penaltyId} className={`hover:bg-brand-50/50 ${p.sn % 2 === 0 ? 'bg-canvas' : 'bg-paper'}`}>
                  <td className={TD}>
                    {rights.canApprove && pendingIds.includes(p.penaltyId) ? (
                      <input
                        type="checkbox"
                        checked={picked.includes(p.penaltyId)}
                        onChange={(e) => setPicked((x) => (e.target.checked ? [...x, p.penaltyId] : x.filter((i) => i !== p.penaltyId)))}
                        aria-label={`Select ${p.atmId}`}
                      />
                    ) : null}
                  </td>
                  <td className={`${TD} tabular-nums`}>{p.sn}</td>
                  <td className={`${TD} font-mono font-semibold`}>{p.atmId}</td>
                  <td className={`${TD} font-mono text-label`}>{p.siteId}</td>
                  <td className={`${TD} text-left`}>{p.franchiseeName}</td>
                  <td className={`${TD} font-semibold tabular-nums`} title={p.dateRange}>
                    {p.days}
                  </td>
                  <td className={`${TD} font-mono text-label`}>{p.docketNos || '—'}</td>
                  <td className={`${TD} tabular-nums`}>
                    {p.amountPaise != null ? (
                      rupees(p.amountPaise)
                    ) : (
                      <span className="text-subtle">{p.suggestedPaise ? `${rupees(p.suggestedPaise)} (suggested)` : '—'}</span>
                    )}
                  </td>
                  <td className={`${TD} max-w-64 text-left text-label`}>
                    {p.remarks || <span className="text-subtle">{p.autoRemark.slice(0, 120)}</span>}
                  </td>
                  <td className={TD}>
                    <StatusBadge value={p.status} />
                  </td>
                  <td className={`${TD} ${PIN_ACTIONS.className}`}>
                    <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setOpen(p.penaltyId)}>
                      Open
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </SheetTable>
        )}
      </TableCard>
      {open ? <PenaltyModal id={open} rights={rights} onClose={() => setOpen(null)} onChanged={reload} /> : null}
    </>
  )
}

function PenaltyModal({ id, rights, onClose, onChanged }: { id: string; rights: Rights; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [d, setD] = useState<PenDetail | null>(null)
  const [amount, setAmount] = useState('')
  const [remarks, setRemarks] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => {
    get<PenDetail>(`/non-txn/penalties/${encodeURIComponent(id)}`)
      .then((r) => {
        setD(r)
        const pre = r.amountPaise ?? (r.suggestedPaise || null)
        setAmount(pre == null ? '' : (pre / 100).toFixed(2))
        setRemarks(r.remarks)
      })
      .catch((e: Error) => toast.error(e.message))
  }, [id, toast])
  useEffect(load, [load])
  const run = async (fn: () => Promise<unknown>, msg: string, fail: string) => {
    setBusy(true)
    try {
      await apiCall(fn, fail)
      toast.success(msg)
      onChanged()
      load()
    } catch {
      /* toast shown */
    }
    setBusy(false)
  }
  const save = () => {
    const paise = amount.trim() ? toPaise(amount) : null
    if (amount.trim() && paise == null) return toast.error('Enter the amount in rupees (up to 2 decimals)')
    void run(
      () => patch(`/non-txn/penalties/${encodeURIComponent(id)}`, { amountPaise: paise, remarks: remarks.trim() }),
      'Penalty saved',
      'Could not save the penalty',
    )
  }
  const decide = (decision: 'Approved' | 'Rejected') => {
    if (decision === 'Rejected' && note.trim().length < 3) return toast.error('Give the reason for rejecting')
    void run(
      () => post('/non-txn/penalties/decision', { ids: [id], decision, note: note.trim() }),
      `Penalty ${decision.toLowerCase()}`,
      'Decision failed',
    )
  }
  const editable = rights.canProcess && d?.status !== 'Approved'
  return (
    <Modal
      open
      size="lg"
      title={d ? `Penalty ${d.penaltyId} — ${d.atmId} · ${d.monthLabel}` : 'Penalty'}
      description={d ? `${d.franchiseeName} · ${d.siteId} · ${d.city}` : undefined}
      onClose={onClose}
    >
      {!d ? (
        <Spinner size={20} />
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="No. of Days">
              <Input value={String(d.days)} readOnly />
            </Field>
            <Field label="Non-TXN dates">
              <Input value={d.dateRange || '—'} readOnly />
            </Field>
            <Field label="Complaint Docket No.">
              <Input value={d.docketNos || '—'} readOnly />
            </Field>
            <Field label="Approval Status">
              <div className="pt-2">
                <StatusBadge value={d.status} />
              </div>
            </Field>
          </div>
          <Field label="Consolidated remark (automatic)">
            <p className="rounded-lg border border-line bg-sunken/50 p-2.5 text-body text-ink-soft">{d.autoRemark || '—'}</p>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Penalty Amount (₹)"
              hint={
                d.amountPaise == null && d.suggestedPaise
                  ? `Pre-filled: ${d.days} day(s) × rate`
                  : d.amountByName
                    ? `Entered by ${d.amountByName}`
                    : undefined
              }
            >
              <Input value={amount} onChange={onSelect(setAmount)} readOnly={!editable} inputMode="decimal" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Penalty Remarks">
                <Textarea rows={2} value={remarks} onChange={onSelect(setRemarks)} readOnly={!editable} maxLength={1000} />
              </Field>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {editable ? (
              <Button icon="check" loading={busy} onClick={save}>
                Save amount & remarks
              </Button>
            ) : null}
            {(rights.canReview || rights.canApprove) && d.status === 'Pending' ? (
              <Input
                className="min-w-64 flex-1"
                value={note}
                onChange={onSelect(setNote)}
                placeholder="Review / decision note…"
                aria-label="Note"
              />
            ) : null}
            {rights.canReview && d.status === 'Pending' ? (
              <Button
                icon="plus"
                variant="secondary"
                disabled={busy || note.trim().length < 3}
                onClick={() =>
                  void run(
                    () => post(`/non-txn/penalties/${encodeURIComponent(id)}/review`, { note: note.trim() }),
                    'Review noted',
                    'Review failed',
                  )
                }
              >
                Add review
              </Button>
            ) : null}
            {rights.canApprove && d.status === 'Pending' ? (
              <>
                <Button
                  icon="check"
                  variant="success-outline"
                  disabled={busy || d.amountPaise == null}
                  onClick={() => decide('Approved')}
                  title={
                    d.amountPaise == null ? 'Enter and save the amount first' : 'Approver must differ from the user who entered the amount'
                  }
                >
                  Approve
                </Button>
                <Button icon="x" variant="danger-outline" disabled={busy} onClick={() => decide('Rejected')}>
                  Reject
                </Button>
              </>
            ) : null}
            {rights.canControl && d.status !== 'Pending' ? (
              <Button
                icon="refresh"
                variant="edit-outline"
                disabled={busy || note.trim().length < 3}
                onClick={() =>
                  void run(
                    () => post(`/non-txn/penalties/${encodeURIComponent(id)}/reopen`, { reason: note.trim() }),
                    'Penalty re-opened',
                    'Re-open failed',
                  )
                }
              >
                Re-open
              </Button>
            ) : null}
            {rights.canControl && d.status !== 'Pending' ? (
              <Input
                className="min-w-56 flex-1"
                value={note}
                onChange={onSelect(setNote)}
                placeholder="Reason to re-open…"
                aria-label="Reason"
              />
            ) : null}
          </div>
          {d.decisionNote ? (
            <Alert
              tone={d.status === 'Rejected' ? 'error' : 'success'}
            >{`${d.status} by ${d.decidedByName ?? '—'}: ${d.decisionNote}`}</Alert>
          ) : null}
          <div>
            <h3 className="mb-1.5 text-body font-semibold text-ink">Non-TXN days</h3>
            <ul className="grid gap-1 text-body text-ink-soft">
              {d.rows.map((r) => (
                <li key={r.rowId}>
                  <b className="tabular-nums">{r.dateDmy}</b> · run {r.consecutiveDays} · {r.docketNos || 'no docket'}{' '}
                  {r.complaintReason ? `· ${r.complaintReason}` : ''}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-1.5 text-body font-semibold text-ink">Audit history</h3>
            <ul className="grid max-h-48 gap-1 overflow-auto text-label text-muted">
              {[...d.history].reverse().map((h, i) => (
                <li key={i}>
                  <span className="tabular-nums">{new Date(h.at).toLocaleString('en-IN')}</span> · <b className="text-ink-soft">{h.by}</b> ·{' '}
                  {h.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Modal>
  )
}

// ── Final report ────────────────────────────────────────────────────────
type FinalRow = {
  sn: number
  atmId: string
  siteId: string
  city: string
  franchiseeName: string
  days: number
  amount: string
  remark: string
  docketNos: string
  status: string
}
function FinalTab({
  month,
  values,
  update,
  tick,
  onExport,
}: {
  month: string
  values: Values
  update: Update
  tick: number
  onExport: ExportFn
}) {
  const status = values.status || 'Approved'
  const withDockets = values.dockets === '1'
  const query = useMemo(() => ({ month, status, q: values.q, dockets: withDockets ? '1' : '0' }), [month, status, values.q, withDockets])
  const { data, error, loading } = useList<{
    items: FinalRow[]
    total: number
    totals: { atms: number; days: number; amountPaise: number }
  }>('/non-txn/final-report', query, true, tick)
  return (
    <TableCard
      icon="fileText"
      title="Final Penalty Consolidated Report"
      hint={data ? `${data.totals.atms} ATM(s) · ${data.totals.days} day(s) · ${rupees(data.totals.amountPaise)}` : month}
      loading={loading}
      actions={
        <>
          <Select
            value={status}
            onChange={onSelect((s) => update({ status: s === 'Approved' ? '' : s }))}
            aria-label="Status"
            className="w-36! shrink-0"
          >
            <option>Approved</option>
            <option>Pending</option>
            <option>Rejected</option>
            <option value="All">All statuses</option>
          </Select>
          <label className="inline-flex items-center gap-1.5 text-body text-ink-soft">
            <input type="checkbox" checked={withDockets} onChange={(e) => update({ dockets: e.target.checked ? '1' : '' })} /> Complaint
            Docket No. column
          </label>
          <ExportButtons disabled={!data?.total} onExport={(f) => onExport(f, query)} />
        </>
      }
    >
      {error && !data ? (
        <ErrorState message={error} />
      ) : (
        <SheetTable
          heads={[
            'S.N.',
            'ATM ID',
            'Site ID',
            'City',
            'Franchisee Name',
            'No. of Days',
            'Penalty',
            ...(withDockets ? ['Complaint Docket No.'] : []),
            'Remark',
          ]}
          minW={1000}
        >
          {!data?.items.length ? (
            <EmptyRow
              span={withDockets ? 9 : 8}
              loading={!data}
              text={`No ${status === 'All' ? '' : status.toLowerCase() + ' '}penalties for this month.`}
            />
          ) : (
            data.items.map((r) => (
              <tr key={`${r.atmId}-${r.sn}`} className={r.sn % 2 === 0 ? 'bg-canvas' : 'bg-paper'}>
                <td className={`${TD} tabular-nums`}>{r.sn}</td>
                <td className={`${TD} font-mono font-semibold`}>{r.atmId}</td>
                <td className={`${TD} font-mono text-label`}>{r.siteId}</td>
                <td className={TD}>{r.city || '—'}</td>
                <td className={`${TD} text-left`}>{r.franchiseeName}</td>
                <td className={`${TD} tabular-nums`}>{r.days}</td>
                <td className={`${TD} tabular-nums`}>{r.amount ? `₹${r.amount}` : '—'}</td>
                {withDockets ? <td className={`${TD} font-mono text-label`}>{r.docketNos || '—'}</td> : null}
                <td className={`${TD} text-left text-label`}>{r.remark}</td>
              </tr>
            ))
          )}
        </SheetTable>
      )}
    </TableCard>
  )
}

// ── AI report ───────────────────────────────────────────────────────────
type AiRow = {
  sn: number
  atmId: string
  siteId: string
  city: string
  franchiseeName: string
  days: number
  penalty: string
  penaltyEstimated: boolean
  remark: string
}
function AiTab({
  month,
  values,
  update,
  tick,
  onExport,
}: {
  month: string
  values: Values
  update: Update
  tick: number
  onExport: ExportFn
}) {
  const byDate = values.by === 'date'
  const date = values.date || (month === thisMonth() ? todayIso() : `${month}-01`)
  const query = useMemo(() => (byDate ? { date } : { month }), [byDate, date, month])
  const { data, error, loading } = useList<{ items: AiRow[]; total: number; runId: string | null; ruleVersion: string }>(
    '/non-txn/ai-report',
    query,
    true,
    tick,
  )
  const shown = (data?.items ?? []).filter(
    (r) => !values.q || `${r.atmId} ${r.siteId} ${r.franchiseeName} ${r.city} ${r.remark}`.toLowerCase().includes(values.q.toLowerCase()),
  )
  return (
    <TableCard
      icon="sparkles"
      title="AI generated report"
      hint={
        data
          ? `Rule-based consolidation of complaint dockets and remarks (${data.ruleVersion})${data.runId ? ` · run ${data.runId}` : ''}`
          : undefined
      }
      loading={loading}
      actions={
        <>
          <Select
            value={byDate ? 'date' : 'month'}
            onChange={onSelect((v) => update({ by: v === 'date' ? 'date' : '', date: '' }))}
            aria-label="Per"
            className="w-32! shrink-0"
          >
            <option value="month">Per month</option>
            <option value="date">Per date</option>
          </Select>
          {byDate ? (
            <Input
              type="date"
              value={date}
              max={todayIso()}
              onChange={onSelect((d) => update({ date: d }))}
              aria-label="Date"
              className="w-40"
            />
          ) : null}
          <ExportButtons disabled={!data?.total} onExport={(f) => onExport(f, query)} />
        </>
      }
    >
      {error && !data ? (
        <ErrorState message={error} />
      ) : (
        <SheetTable heads={['S.N.', 'ATM ID', 'Site ID', 'City', 'Franchisee Name', 'No of days', 'Penalty', 'Remark']} minW={1000}>
          {!shown.length ? (
            <EmptyRow span={8} loading={!data} text="No Non-TXN sites for this selection." />
          ) : (
            shown.map((r) => (
              <tr key={r.atmId} className={r.sn % 2 === 0 ? 'bg-canvas' : 'bg-paper'}>
                <td className={`${TD} tabular-nums`}>{r.sn}</td>
                <td className={`${TD} font-mono font-semibold`}>{r.atmId}</td>
                <td className={`${TD} font-mono text-label`}>{r.siteId}</td>
                <td className={TD}>{r.city || '—'}</td>
                <td className={`${TD} text-left`}>{r.franchiseeName}</td>
                <td className={`${TD} tabular-nums`}>{r.days}</td>
                <td className={`${TD} tabular-nums ${r.penaltyEstimated ? 'text-subtle' : ''}`}>₹{r.penalty}</td>
                <td className={`${TD} text-left text-label`}>{r.remark}</td>
              </tr>
            ))
          )}
        </SheetTable>
      )}
    </TableCard>
  )
}

// ── Admin modals ────────────────────────────────────────────────────────
function RateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState('')
  const [hist, setHist] = useState<{ at: string; by: string; text: string }[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    get<{ ratePaisePerDay: number; history: { at: string; by: string; text: string }[] }>('/non-txn/settings')
      .then((r) => (setV((r.ratePaisePerDay / 100).toFixed(2)), setHist(r.history)))
      .catch(() => undefined)
  }, [])
  const save = async () => {
    const p = toPaise(v)
    if (p == null) return toast.error('Enter the rate in rupees')
    setBusy(true)
    try {
      await apiCall(() => put('/non-txn/settings', { ratePaisePerDay: p }), 'Could not save the rate')
      toast.success('Per-day penalty rate saved')
      onSaved()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title="Penalty rate (Setup)"
      description="Pre-fills the Penalty Amount as No. of Days × rate. The amount stays editable; approved penalties do not change."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Rate per Non-TXN day (₹)">
        <Input value={v} onChange={onSelect(setV)} inputMode="decimal" />
      </Field>
      {hist.length ? (
        <ul className="mt-3 grid gap-1 text-label text-muted">
          {[...hist].reverse().map((h, i) => (
            <li key={i}>
              {new Date(h.at).toLocaleString('en-IN')} · {h.by} · {h.text}
            </li>
          ))}
        </ul>
      ) : null}
    </Modal>
  )
}
function RebuildModal({ month, onClose, onDone }: { month: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [from, setFrom] = useState(`${month}-01`)
  const [to, setTo] = useState(todayIso() < `${month}-31` ? todayIso() : `${month}-28`)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const r = await apiCall(
        () => post<{ checked: number; added: number; removed: number; relinked: number; total: number }>('/non-txn/rebuild', { from, to }),
        'Rebuild failed',
      )
      toast.success(`Checked ${r.checked} ATM-day(s): ${r.added} added, ${r.removed} removed, ${r.relinked} docket link(s) refreshed`)
      onDone()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title="Rebuild the Non-TXN sheet"
      description="Re-reads the Daily TXN data of the range (safe to run again): zero-count days are added, others removed, complaint dockets and penalties refreshed. Historical imports are kept."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="refresh" loading={busy} onClick={() => void go()}>
            Rebuild
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From">
          <Input type="date" value={from} onChange={onSelect(setFrom)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} max={todayIso()} onChange={onSelect(setTo)} />
        </Field>
      </div>
    </Modal>
  )
}
type ImportRes = {
  summary: { total: number; valid: number; invalid: number }
  rows: { line: number; atmId: string; date: string; month: string; errors: string[] }[]
}
function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [dry, setDry] = useState<ImportRes | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (f: File, dryRun: boolean) => {
    const form = new FormData()
    form.append('file', f)
    return api<ImportRes & { batch?: { accepted: number; days: number } }>('/non-txn/import', {
      method: 'POST',
      form,
      query: dryRun ? { dryRun: 'true' } : undefined,
    })
  }
  const pick = async (f: File) => {
    setFile(f)
    setBusy(true)
    try {
      setDry(await apiCall(() => send(f, true), 'Could not read the file'))
    } catch {
      setDry(null)
    }
    setBusy(false)
  }
  const commit = async () => {
    if (!file) return
    setBusy(true)
    try {
      const r = await apiCall(() => send(file, false), 'Import failed')
      toast.success(`Imported ${r.batch?.accepted ?? 0} row(s) (${r.batch?.days ?? 0} Non-TXN day(s))`)
      onDone()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="xl"
      title="Import historical Non-TXN / penalty data"
      description="CSV / Excel columns: atm_id, date (a Non-TXN day) or month (YYYY-MM), txn_count (0), days, penalty (₹), remarks, docket. Remarks and docket are optional."
      onClose={onClose}
      footer={
        <>
          <Button
            icon="file"
            variant="secondary"
            onClick={() =>
              void downloadAuthed('/non-txn/import/template.csv', 'non-txn-penalty-import-template.csv').catch((e: Error) =>
                toast.error(e.message),
              )
            }
          >
            Template
          </Button>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="file" loading={busy} disabled={!dry?.summary.valid} onClick={() => void commit()}>
            Import {dry ? `${dry.summary.valid} valid row(s)` : ''}
          </Button>
        </>
      }
    >
      <FileDrop
        label={file ? file.name : 'Drop the CSV / XLSX here or click to choose'}
        hint="Checked first (dry run); only valid rows are imported."
        busy={busy}
        onFiles={([f]) => void pick(f)}
      />
      {dry ? (
        <div className="mt-3">
          <p className="text-body text-ink-soft">
            {dry.summary.total} row(s): <b className="text-success-700">{dry.summary.valid} valid</b>,{' '}
            <b className="text-danger-700">{dry.summary.invalid} with errors</b>
          </p>
          <ul className="mt-2 grid max-h-56 gap-1 overflow-auto text-label">
            {dry.rows
              .filter((r) => r.errors.length)
              .slice(0, 100)
              .map((r) => (
                <li key={r.line} className="text-danger-700">
                  Line {r.line} ({r.atmId || '—'} {r.date || r.month}): {r.errors.join('; ')}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
    </Modal>
  )
}
