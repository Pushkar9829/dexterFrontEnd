// /finance/payouts/monthly: every payout run (batch) in one list; a row opens the run record.
// Same data and actions as the current "Payout history" (type filter, view, download lines). Creating a run
// (file upload / manual entry / auto reconciliation) opens the current processing screen.
//
// The processing screen answers both /finance/payouts/monthly/new?mode=… and /finance/payouts/monthly?mode=…
// (the current screens link to the latter). Both routes render this same component, so switching the
// processing mode keeps the same mounted processing screen and the "Monthly payout details" already entered,
// as in the current app.
import { lazy, useMemo, useState, type ReactNode } from 'react'
import { Route, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { can, useRole } from '@/lib/rbac'
import { VERTICALS, payoutStore, type PayoutBatch } from '@/data/payout'
import { monthlyLoader } from '@/data/payoutApi'
import { withPayoutData } from './PayoutShell'
import { exportBatch, extStore } from './monthly/lib'
import { toast } from '@/lib/toast'
import { PIN_ACTIONS, CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, LinkButton, PageHeader, Pagination, Select } from '@/ds/ui'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { AreaTabs, LoadNotice, Status, dateOnly, inr, isFirstLoad, monthName, type SelectEvent } from './shared'
import { loadRunLines, useRunHeaders } from './data'

const TYPE_SHORT: Record<PayoutBatch['type'], string> = {
  'File-Based Payout': 'File upload',
  'Manual Payout': 'Manual entry',
  'Auto Reconciliation': 'Auto reconciliation',
}

const GROUPS = {
  all: { label: 'All', has: () => true },
  draft: { label: 'Drafts', has: (s: string) => s === 'Draft' || s === 'Uploaded' || s === 'Validated' },
  pending: { label: 'Waiting for approval', has: (s: string) => s === 'Pending Approval' },
  approved: { label: 'To release', has: (s: string) => s === 'Approved' },
  released: { label: 'Released', has: (s: string) => s === 'Released' },
  completed: { label: 'Completed', has: (s: string) => s === 'Completed' },
  hold: { label: 'On hold', has: (s: string) => s === 'On Hold' },
  rejected: { label: 'Rejected', has: (s: string) => s === 'Rejected' },
} as const
type Group = keyof typeof GROUPS

const FILTERS = ['q', 'status', 'type', 'month', 'vertical'] as const

const RunProcessing = lazy(() => import('./monthly/MonthlyPayout'))
// The current processing workspace, wrapped with the payout data gate exactly as the classic routes are.
const processing: ReactNode = withPayoutData([<Route key="payout-monthly-processing" element={<RunProcessing />} />])[0].props.element

/** Sentence-case label for a vertical ("Franchise Model" → "Franchise model"). */
const verticalLabel = (v: string) => v.charAt(0) + v.slice(1).toLowerCase()

export default function Runs() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  return pathname.endsWith('/new') || params.has('mode') ? <>{processing}</> : <RunList />
}

function RunList() {
  useRole()
  const navigate = useNavigate()
  const { batches, netOf, state } = useRunHeaders()
  const loading = isFirstLoad(state)
  const [preparing, setPreparing] = useState('')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const group = (values.status in GROUPS ? values.status : 'all') as Group
  const canDl = can('Download') || can('Export')

  const months = useMemo(() => [...new Set(batches.map((b) => b.month))].sort().reverse(), [batches])
  const base = useMemo(() => {
    const q = values.q.toLowerCase()
    return batches
      .filter(
        (b) =>
          (!values.type || b.type === values.type) &&
          (!values.month || b.month === values.month) &&
          (!values.vertical || b.vertical === values.vertical),
      )
      .filter((b) => !q || `${b.name} ${b.id} ${b.fileName ?? ''} ${b.maker}`.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [batches, values.q, values.type, values.month, values.vertical])
  const rows = base.filter((b) => GROUPS[group].has(b.status))
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  // Clear resets the filters only; the status tab stays (one URL update, so nothing is lost between two updates).
  const filtered = Boolean(values.q || values.type || values.month || values.vertical)
  const narrowed = filtered || group !== 'all'

  // Lines are not loaded for the list; the first download loads them (once) and then exports.
  const download = async (b: PayoutBatch) => {
    setPreparing(b.id)
    try {
      await loadRunLines()
    } finally {
      setPreparing('')
    }
    // The loader swallows its own failure (it toasts and records the error), so check what actually arrived.
    const failed = Boolean(monthlyLoader.getState().error) || (b.records > 0 && !payoutStore.get().lines.some((l) => l.batchId === b.id))
    if (failed) {
      toast(`Could not download ${b.name}: its lines did not load. Try again.`, 'error')
      return
    }
    exportBatch(b, extStore.get())
    toast(`${b.name} downloaded`)
  }
  const clearAll = () => {
    search.reset()
    update({ q: '', type: '', month: '', vertical: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/monthly" />
      <LoadNotice state={state} />
      <PageHeader
        title="Payout runs"
        meta={
          <span className="flex items-center gap-1.5">
            <Badge>{batches.length} runs</Badge>
            {batches.some((b) => b.status === 'Pending Approval') ? (
              <Badge tone="warning">{batches.filter((b) => b.status === 'Pending Approval').length} waiting for approval</Badge>
            ) : null}
          </span>
        }
        singleLine
        actions={
          <>
            <LinkButton to="/finance/payouts/monthly/new?mode=auto" variant="secondary" size="sm" icon="refresh">
              Auto reconciliation
            </LinkButton>
            <LinkButton to="/finance/payouts/monthly/new?mode=manual" variant="secondary" size="sm" icon="edit">
              Manual entry
            </LinkButton>
            <LinkButton to="/finance/payouts/monthly/new?mode=file" size="sm" icon="plus">
              New run from file
            </LinkButton>
          </>
        }
      />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={rows.length}
          of={batches.length}
          noun={['run', 'runs']}
          view={
            <Select
              value={group}
              onChange={(e: SelectEvent) => update({ status: e.target.value === 'all' ? '' : e.target.value })}
              aria-label="Status"
            >
              {(Object.keys(GROUPS) as Group[]).map((g) => (
                <option key={g} value={g}>
                  {GROUPS[g].label} ({base.filter((b) => GROUPS[g].has(b.status)).length})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search run name, file or maker',
            label: 'Search payout runs',
          }}
        >
          <FiltersButton
            count={[values.type, values.month, values.vertical].filter(Boolean).length}
            onReset={() => update({ type: '', month: '', vertical: '' })}
          >
            <FilterField label="Payout type">
              <Select value={values.type} onChange={(e: SelectEvent) => update({ type: e.target.value })} aria-label="Payout type">
                <option value="">All types</option>
                {(Object.keys(TYPE_SHORT) as PayoutBatch['type'][]).map((t) => (
                  <option key={t} value={t}>
                    {TYPE_SHORT[t]}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Payout month">
              <Select value={values.month} onChange={(e: SelectEvent) => update({ month: e.target.value })} aria-label="Payout month">
                <option value="">All months</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Business vertical">
              <Select
                value={values.vertical}
                onChange={(e: SelectEvent) => update({ vertical: e.target.value })}
                aria-label="Business vertical"
              >
                <option value="">All verticals</option>
                {VERTICALS.map((v) => (
                  <option key={v} value={v}>
                    {verticalLabel(v)}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
        </ListBar>

        <DataTable
          numberFrom={(page - 1) * limit}
          loading={loading && !batches.length}
          rows={pageRows}
          rowKey={(b: PayoutBatch) => b.id}
          onRowClick={(b: PayoutBatch) => navigate(`/finance/payouts/monthly/${b.id}`)}
          minWidth={1080}
          empty={
            <EmptyState
              icon={narrowed ? 'search' : 'banknote'}
              title={narrowed ? 'No payout runs match' : 'No payout runs yet'}
              description={
                narrowed
                  ? 'Try another search, status or month.'
                  : 'Start a run from a payout file, by manual entry or by auto reconciliation.'
              }
              action={
                filtered ? (
                  <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                    Reset filters
                  </Button>
                ) : narrowed ? null : (
                  <LinkButton to="/finance/payouts/monthly/new?mode=file" size="sm" icon="plus">
                    New run from file
                  </LinkButton>
                )
              }
            />
          }
          columns={[
            {
              key: 'sn',
              header: 'S.N.',
              align: 'right',
              cell: (b: PayoutBatch) => <span className="tabular-nums text-muted">{(page - 1) * limit + pageRows.indexOf(b) + 1}</span>,
            },
            {
              key: 'name',
              header: 'Run',
              cell: (b: PayoutBatch) => (
                <span className="block max-w-72">
                  <span className="block truncate font-medium text-ink" title={b.name}>
                    {b.name}
                  </span>
                  <span className="block text-caption whitespace-nowrap text-muted tabular-nums">
                    {b.id} · {verticalLabel(b.vertical)}
                  </span>
                </span>
              ),
            },
            { key: 'month', header: 'Month', cell: (b: PayoutBatch) => <span className="whitespace-nowrap">{monthName(b.month)}</span> },
            {
              key: 'type',
              header: 'Type',
              cell: (b: PayoutBatch) => <span className="whitespace-nowrap text-ink-soft">{TYPE_SHORT[b.type]}</span>,
            },
            {
              key: 'file',
              header: 'File',
              cell: (b: PayoutBatch) => (
                <span className="block max-w-52 truncate text-ink-soft" title={b.fileName}>
                  {b.fileName ?? '—'}
                </span>
              ),
            },
            {
              key: 'rec',
              header: 'Lines',
              align: 'right',
              cell: (b: PayoutBatch) => <span className="tabular-nums">{b.records.toLocaleString('en-IN')}</span>,
            },
            {
              key: 'net',
              header: 'Net payout',
              align: 'right',
              cell: (b: PayoutBatch) => <span className="font-medium whitespace-nowrap tabular-nums">{inr(netOf(b))}</span>,
            },
            {
              key: 'paid',
              header: 'Payment date',
              cell: (b: PayoutBatch) => <span className="whitespace-nowrap text-muted">{dateOnly(b.paymentDate)}</span>,
            },
            { key: 'status', header: 'Status', cell: (b: PayoutBatch) => <Status value={b.status} /> },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (b: PayoutBatch) => (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="download"
                  disabled={!canDl || preparing === b.id}
                  onClick={(e: React.MouseEvent) => {
                    e.stopPropagation()
                    void download(b)
                  }}
                  aria-label={`Download lines of ${b.name}`}
                  title={canDl ? 'Download lines (CSV)' : 'Your role cannot download'}
                >
                  Export CSV
                </Button>
              ),
            },
          ]}
        />
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
