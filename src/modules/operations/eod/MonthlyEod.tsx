// Monthly EOD (CRM) (`/operations/monthly-eod?tab=ffm|sf`) — client 14.12.2026: "two types of monthly EOD – FFM || SF",
// laid out as Sumit's MonthlyEodList: Full Funding (FFM) / Self Funding (SF) toggle, "… Sites EOD Consolidated Report",
// month, search, Filters box (Site ID, ATM ID, Franchise Name, State and the extra filters) and download in one bar,
// the yellow-header balance table and "Add Monthly EOD Record". A record is the month's balance positions of one
// site (backend `eod/monthly/:site/:month/balances`); each FFM / SF site's month is still matched against its own
// funding model's consolidated cash (CBR / cash loading master) in the row detail (review / correct / verify / approve).
import { MonthlyEodMis } from './MonthlyEodMis'
import { isReportView } from '@/lib/reportView'
import { useEffect, useMemo, useState } from 'react'
import { apiEnabled } from '@/data/opsApi'
import { useSites, type Site } from '@/data/network'
import { eodFundingOf, frNameOf, type EodFunding } from '@/data/eodStore'
import { uploadFile } from '@/lib/api'
import { useAccess } from '@/lib/access'
import type { OpsRights } from './access'
import {
  BALANCE_KEYS,
  BUSINESS_CLOSE_NOTE,
  CURRENT_MONTH,
  acceptDifferenceAsync,
  hasVariance,
  monthDates,
  saveBalancesAsync,
  saveSiteBalancesAsync,
  deleteBalancesAsync,
  approveMonthlyAsync,
  buildMonthly,
  correctDayAsync,
  exportBalancesCsv,
  loadMonthlyApi,
  loadMonthlyHistory,
  loadMonthlyRow,
  machineTypeOf,
  monthLabel,
  monthlyLoadState,
  prevMonthOf,
  previousClosing,
  reconcileMonthlyAsync,
  reportColumns,
  startReviewAsync,
  useMonthlyMeta,
  verifyMonthlyAsync,
  withOverages,
  type BalanceInput,
  type MonthlyBalances,
  type MonthlyHistoryItem,
  type MonthlyMachineType,
  type MonthlyRow,
  type MonthlyStatus,
  type ReportColumn,
} from './monthly'
import { FileDrop } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton, FilterText } from '@/modules/setup/workflow/shared'
import { resolveSite } from '@/lib/siteRef'
import { NoAccess, contains, day, fmtSize, inr, onSelect, signedInr, todayIso } from '../shared'
import { AtmSearch, viewPickedFile } from '../sumitForm'
import { useViewFile } from '../viewFile'
import { RolesModal, useEodRights } from './common'

const STATUSES: MonthlyStatus[] = ['Month open', 'Matched', 'Mismatch', 'Under Review', 'Corrected', 'Verified', 'Approved']
/** Sumit's Month & Year options (newest first); October 2026 is his default. */
const MONTH_OPTIONS = ['2026-11', '2026-10', '2026-09', '2026-08', '2026-07'] as const
const DEFAULT_MONTH = '2026-10'
const FUNDS: { key: 'ffm' | 'sf'; funding: EodFunding; label: string }[] = [
  { key: 'ffm', funding: 'Full Funding', label: 'Full Funding (FFM)' },
  { key: 'sf', funding: 'Self Funding', label: 'Self Funding (SF)' },
]
const fundLabel = (f: EodFunding) => (f === 'Full Funding' ? 'Full Funding (FFM)' : 'Self Funding (SF)')
const sitesTitle = (f: EodFunding) => (f === 'Full Funding' ? 'Full Funding Sites' : 'Self Funding Sites')
const FILTERS = ['month', 'site', 'atm', 'fr', 'state', 'var', 'min', 'max', 'status', 'show', 'mt'] as const
type Filters = Record<(typeof FILTERS)[number], string>
const NO_FILTERS: Filters = { month: '', site: '', atm: '', fr: '', state: '', var: '', min: '', max: '', status: '', show: '', mt: '' }
/** Client UAT 16.12.2026: Funding Type = funding (from the site) × machine type (CRM / ATM, stored with the record). */
const FUND_TYPES: { value: string; label: string; funding: EodFunding; machine: MonthlyMachineType }[] = [
  { value: 'FFM-CRM', label: 'FFM - CRM', funding: 'Full Funding', machine: 'CRM' },
  { value: 'FFM-ATM', label: 'FFM - ATM', funding: 'Full Funding', machine: 'ATM' },
  { value: 'SF-CRM', label: 'SF - CRM', funding: 'Self Funding', machine: 'CRM' },
  { value: 'SF-ATM', label: 'SF - ATM', funding: 'Self Funding', machine: 'ATM' },
]
const fundTypeOf = (f: EodFunding, m: MonthlyMachineType) => `${f === 'Full Funding' ? 'FFM' : 'SF'}-${m}`
const fundTypeLabel = (f: EodFunding, m: MonthlyMachineType) => `${f === 'Full Funding' ? 'FFM' : 'SF'} - ${m}`
/** Every machine on a Full / Self Funding site has a Monthly EOD (CRM or ATM). */
const monthlySites = (sites: Site[]) => sites.filter((s) => !!s.atmId && !!eodFundingOf(s))
/** Sumit's yellow table header (#FFFF00 band, dark bold upper-case text). */
const YELLOW =
  '!border-yellow-400 !bg-yellow-300 !text-center !text-ink !font-bold !whitespace-normal uppercase leading-snug min-w-[8.5rem]'

/** In MIS & Reports the page opens as a view-only report of every month and both funding models (MonthlyEodMis). */
export default function MonthlyEod() {
  return isReportView() ? <MonthlyEodReport /> : <MonthlyEodDesk />
}

/** Every month from the first one kept up to the current month, newest first. */
const REPORT_MONTHS = (() => {
  const out: string[] = []
  for (let m = MONTH_OPTIONS[MONTH_OPTIONS.length - 1] as string; m <= todayIso().slice(0, 7);) {
    out.unshift(m)
    const [y, n] = m.split('-').map(Number)
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`
  }
  return out
})()
function MonthlyEodReport() {
  const rights = useEodRights('Monthly EOD')
  return (
    <MonthlyEodMis
      months={REPORT_MONTHS}
      detail={(row, close) => <MonthlyDetail key={row.id} row={row} rights={rights} onClose={close} />}
    />
  )
}

function MonthlyEodDesk() {
  const rights = useEodRights('Monthly EOD')
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const { values, page, update } = useUrlFilters(['tab', 'fund', 'q', ...FILTERS, 'open'] as const)
  const [limit, setLimit] = usePageSize(20)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [roles, setRoles] = useState(false)
  const [form, setForm] = useState<{ row?: MonthlyRow } | null>(null)
  const [delRow, setDelRow] = useState<MonthlyRow | null>(null)
  const [hist, setHist] = useState<MonthlyRow | null>(null)
  // `?tab=ffm|sf` as in Sumit's page (`?fund=sf` from the earlier v2 page still works)
  const funding: EodFunding = (values.tab || values.fund) === 'sf' ? 'Self Funding' : 'Full Funding'
  const month = (MONTH_OPTIONS as readonly string[]).includes(values.month) ? values.month : DEFAULT_MONTH
  const applied: Filters = { ...Object.fromEntries(FILTERS.map((k) => [k, values[k]])), month } as Filters
  const boxCount = FILTERS.filter((k) => k !== 'month' && applied[k]).length
  const put = (k: keyof Filters) => (v: string) => update({ [k]: v })
  const set = (k: keyof Filters) => onSelect(put(k))

  const stateBySite = useMemo(() => new Map(sites.map((s) => [s.siteId, s.state ?? ''])), [sites])
  const all = useMemo(
    () =>
      monthlySites(sites)
        .map((s) => buildMonthly(s, month, meta))
        .filter((r): r is MonthlyRow => !!r),
    [sites, month, meta],
  )
  const inModel = all.filter((r) => r.funding === funding)
  // Sumit's list holds the records entered for the month; "All CRM sites" also shows the sites without one yet
  const base = applied.show === 'all' ? inModel : inModel.filter(hasBalances)
  const stateOf = (r: MonthlyRow) => r.meta.balances?.state?.trim() || stateBySite.get(r.siteId) || ''
  // machine balance as per DMS at month end (section C)
  const bal = (r: MonthlyRow) => r.meta.balances?.closeDms
  const rows = base.filter(
    (r) =>
      contains(values.q, r.atmId, r.siteId, r.franchiseName) &&
      (!applied.site || r.siteId === applied.site) &&
      (!applied.atm || r.atmId === applied.atm) &&
      (!applied.fr || r.franchiseName === applied.fr) &&
      (!applied.state || stateOf(r) === applied.state) &&
      (!applied.status || r.status === applied.status) &&
      (!applied.mt || r.machineType === applied.mt) &&
      (!applied.var || hasVariance(r.meta.balances)) &&
      (!applied.min || (bal(r) != null && bal(r)! >= Number(applied.min))) &&
      (!applied.max || (bal(r) != null && bal(r)! <= Number(applied.max))),
  )
  const options = (f: (r: MonthlyRow) => string) => [...new Set(base.map(f).filter(Boolean))].sort()
  const cols = reportColumns(month)
  const canEdit = rights.reconcile || rights.verify
  const open = values.open ? all.find((r) => r.id === values.open) : undefined
  if (!rights.view) return <NoAccess what="Monthly EOD" />
  const cnt = (s: MonthlyStatus) => base.filter((r) => r.status === s).length
  const loadState = apiEnabled ? monthlyLoadState(month) : undefined
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const cur = Math.min(page, pages)

  const reset = () => update({ ...NO_FILTERS, month: month === DEFAULT_MONTH ? '' : month })
  const switchTab = (key: 'ffm' | 'sf') => update({ tab: key, fund: '', site: '', atm: '', fr: '', state: '', status: '' })

  const addButton = (size = 'sm') =>
    canEdit ? (
      <Button size={size} icon="plus" onClick={() => setForm({})}>
        Add Record
      </Button>
    ) : null

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info={`View consolidated EOD data for ${fundLabel(funding)} sites with date-wise details. ${BUSINESS_CLOSE_NOTE}`}
        title={`${sitesTitle(funding)} EOD Consolidated Report`}
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'Monthly EOD' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>CRM &amp; ATM</Badge>
            {cnt('Mismatch') ? <Badge tone="danger">{cnt('Mismatch')} mismatch</Badge> : null}
            {cnt('Approved') ? <Badge tone="success">{cnt('Approved')} approved</Badge> : null}
          </span>
        }
        actions={
          <>
            {
              <>
                {apiEnabled ? (
                  <Button variant="secondary" size="sm" icon="refresh" onClick={() => void loadMonthlyApi(month, true)}>
                    Refresh
                  </Button>
                ) : null}
                {isReportView() ? null : (
                  <>
                    <Button variant="secondary" size="sm" icon="key" onClick={() => setRoles(true)}>
                      Who can do what
                    </Button>
                  </>
                )}
                <div role="tablist" aria-label="Funding model" className="flex items-center gap-0.5 rounded-[10px] bg-[#e6ebf2] p-0.5">
                  {FUNDS.map((x) => {
                    const on = x.funding === funding
                    return (
                      <button
                        key={x.key}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => switchTab(x.key)}
                        className={`h-7 rounded-md px-3 text-body font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-brand-500 ${on ? 'bg-paper text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}
                      >
                        {x.label}
                      </button>
                    )
                  })}
                </div>
                {addButton()}
              </>
            }
          </>
        }
      />
      {loadState === 'loading' ? (
        <Alert tone="info" className="mb-2 shrink-0">
          Loading Monthly EOD for {monthLabel(month)}…
        </Alert>
      ) : null}
      {loadState === 'error' ? (
        <Alert tone="error" className="mb-2 shrink-0">
          Could not load Monthly EOD for {monthLabel(month)}.
        </Alert>
      ) : null}

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['record', 'records']}
          view={
            <Select
              className="w-40! shrink-0"
              value={month}
              onChange={onSelect((m) => update({ month: m === DEFAULT_MONTH ? '' : m }))}
              aria-label="Month & Year"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM, site, franchise',
            label: 'Search monthly EOD',
          }}
        >
          <FiltersButton cols={3} count={boxCount} onReset={reset}>
            <FilterField label="Site ID">
              <Select value={applied.site} onChange={set('site')} aria-label="Site ID">
                <option value="">All sites</option>
                {options((r) => r.siteId).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="ATM ID">
              <Select value={applied.atm} onChange={set('atm')} aria-label="ATM ID">
                <option value="">All ATMs</option>
                {options((r) => r.atmId).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchise Name">
              <Select value={applied.fr} onChange={set('fr')} aria-label="Franchise Name">
                <option value="">All franchises</option>
                {options((r) => r.franchiseName).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="State">
              <Select value={applied.state} onChange={set('state')} aria-label="State">
                <option value="">All states</option>
                {options(stateOf).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Discrepancy / Variance">
              <Select value={applied.var} onChange={set('var')} aria-label="Discrepancy / Variance">
                <option value="">All records</option>
                <option value="1">Show Variance Only</option>
              </Select>
            </FilterField>
            <FilterField label="Machine Type">
              <Select value={applied.mt} onChange={set('mt')} aria-label="Machine Type">
                <option value="">CRM &amp; ATM</option>
                <option value="CRM">CRM</option>
                <option value="ATM">ATM</option>
              </Select>
            </FilterField>
            <FilterField label="Reconciliation status">
              <Select value={applied.status} onChange={set('status')} aria-label="Reconciliation status">
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Show">
              <Select value={applied.show} onChange={set('show')} aria-label="Show">
                <option value="">Records entered ({inModel.filter(hasBalances).length})</option>
                <option value="all">
                  All {funding === 'Full Funding' ? 'FFM' : 'SF'} sites ({inModel.length})
                </option>
              </Select>
            </FilterField>
            <span className="hidden sm:block" />
            <FilterField label="Min Machine Balance as per DMS (₹)">
              <FilterText
                value={applied.min}
                onCommit={put('min')}
                placeholder="e.g. 200000"
                aria-label="Min Machine Balance as per DMS (₹)"
                type="number"
                min={0}
              />
            </FilterField>
            <FilterField label="Max Machine Balance as per DMS (₹)">
              <FilterText
                value={applied.max}
                onCommit={put('max')}
                placeholder="e.g. 800000"
                aria-label="Max Machine Balance as per DMS (₹)"
                type="number"
                min={0}
              />
            </FilterField>
          </FiltersButton>
          {rights.export ? (
            <Button
              className="shrink-0"
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!rows.length}
              onClick={() => exportBalancesCsv(rows, `${funding === 'Full Funding' ? 'ffm' : 'sf'}-eod-consolidated-${month}`, month)}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <>
          <DataTable
            numberFrom={(cur - 1) * limit}
            rows={rows.slice((cur - 1) * limit, cur * limit)}
            rowKey={(r: MonthlyRow) => r.id}
            onRowClick={(r: MonthlyRow) => update({ open: r.id, page: cur })}
            minWidth={2200}
            empty={
              <EmptyState
                icon={Boolean(values.q || boxCount) ? 'search' : 'calendar'}
                title={`No ${funding === 'Full Funding' ? 'FFM' : 'SF'} monthly EOD records for ${monthLabel(month)}`}
                description={
                  inModel.length
                    ? 'Add the month’s balance positions with “Add Record”, or change the filters.'
                    : 'No sites on this funding model.'
                }
                action={addButton()}
              />
            }
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                align: 'center',
                headerClassName: `${YELLOW} !min-w-0`,
                cell: (r: MonthlyRow) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span>,
              },
              {
                key: 'atm',
                header: 'ATM ID',
                headerClassName: YELLOW,
                cell: (r: MonthlyRow) => (
                  // client UAT 16.12.2026: "click on ATM ID then data history will open"
                  <button
                    type="button"
                    className="font-semibold whitespace-nowrap text-brand-600 underline decoration-dotted underline-offset-2 hover:text-brand-700"
                    title={`${r.atmId} · ${fundTypeLabel(r.funding, r.machineType)} — open the monthly EOD history`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setHist(r)
                    }}
                  >
                    {r.atmId}
                  </button>
                ),
              },
              {
                key: 'fr',
                header: 'FR Name',
                headerClassName: YELLOW,
                cell: (r: MonthlyRow) => (
                  <span className="block max-w-[12rem] truncate font-medium" title={`${r.franchiseName} · ${r.siteId}`}>
                    {r.franchiseName}
                  </span>
                ),
              },
              ...cols.map((c) => ({
                key: c.key,
                group: c.group,
                header: c.header,
                align: 'right',
                headerClassName: YELLOW,
                cell: (r: MonthlyRow) => <ReportCell c={c} b={r.meta.balances} />,
              })),
              { key: 'st', header: 'Status', headerClassName: YELLOW, cell: (r: MonthlyRow) => <StatusBadge value={r.status} /> },
              {
                key: 'act',
                header: 'Actions',
                className: PIN_ACTIONS.className,
                headerClassName: `${YELLOW} ${PIN_ACTIONS.headerClassName}`,
                cell: (r: MonthlyRow) => (
                  <span className="flex gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" icon="eye" title="View" onClick={() => update({ open: r.id, page: cur })} variant="brand-outline">
                      View
                    </Button>
                    {canEdit && !r.meta.verifiedBy ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={hasBalances(r) ? 'edit' : 'plus'}
                        title={hasBalances(r) ? 'Edit Record' : 'Add Record'}
                        onClick={() => setForm({ row: r })}
                      >
                        {hasBalances(r) ? 'Edit' : 'Add'}
                      </Button>
                    ) : null}
                    {canEdit && !r.meta.verifiedBy && hasBalances(r) ? (
                      <Button size="sm" icon="trash" title="Delete Record" onClick={() => setDelRow(r)} variant="danger-outline">
                        Delete
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
          {rows.length ? (
            <Pagination page={cur} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null}
        </>
      </Card>
      <RolesModal open={roles} modules={['Monthly EOD']} onClose={() => setRoles(false)} />
      {form ? <RecordModal row={form.row} funding={funding} month={month} onClose={() => setForm(null)} /> : null}
      {delRow ? <DeleteRecordModal row={delRow} onClose={() => setDelRow(null)} /> : null}
      {open ? <MonthlyDetail key={open.id} row={open} rights={rights} onClose={() => update({ open: '', page: cur })} /> : null}
      {hist ? <HistoryModal row={hist} onClose={() => setHist(null)} /> : null}
    </div>
  )
}

function MonthlyDetail({ row, rights, onClose }: { row: MonthlyRow; rights: OpsRights; onClose: () => void }) {
  const toast = useToast()
  const [onlyMismatch, setOnlyMismatch] = useState(row.mismatchDays > 0)
  const [edit, setEdit] = useState<{ date: string; mode: 'correct' | 'accept' } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [balOpen, setBalOpen] = useState(false)
  const canFix = rights.reconcile || rights.verify || rights.approve
  // RBAC phase 6: chain-aware month verify / approve (legacy / shadow → today's rights, unchanged)
  const { canChain } = useAccess()
  useEffect(() => {
    if (apiEnabled) void loadMonthlyRow(row.siteId, row.month).catch(() => undefined)
  }, [row.siteId, row.month])
  const days = onlyMismatch ? row.days.filter((d) => d.mismatch || d.corrected || d.accepted) : row.days
  // in API mode the data layer already shows the server error, as in the current page
  const run = async (key: string, fn: () => Promise<string | null>, ok: string, after?: () => void) => {
    setBusy(key)
    const e = await fn()
    setBusy(null)
    if (e) {
      if (!apiEnabled) toast.error(e)
      return
    }
    toast.success(ok)
    after?.()
  }
  const log = [
    ...row.meta.reviews,
    ...row.meta.corrections.map((c) => ({
      at: c.at,
      by: c.by,
      text: `Corrected ${day(c.date)} ${c.field}: ${inr(c.old)} → ${inr(c.value)} · ${c.reason}`,
    })),
    ...row.meta.accepted.map((a) => ({ at: a.at, by: a.by, text: `Accepted difference on ${day(a.date)} · ${a.reason}` })),
    ...(row.meta.verifiedAt ? [{ at: row.meta.verifiedAt, by: row.meta.verifiedBy!, text: 'Verified' }] : []),
    ...(row.meta.approvedAt ? [{ at: row.meta.approvedAt, by: row.meta.approvedBy!, text: 'Approved' }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <Modal
      open
      size="2xl"
      title={`Monthly EOD · ${row.atmId} · ${monthLabel(row.month)}`}
      description={`${row.franchiseName} · ${row.funding} → ${row.source}`}
      onClose={onClose}
      footer={
        <>
          {canChain('ops.monthly-eod.month', 'Verify', rights.verify) && !row.meta.verifiedBy ? (
            <Button
              icon="check"
              loading={busy === 'verify'}
              disabled={row.mismatchDays > 0 || row.status === 'Month open'}
              title={row.mismatchDays > 0 ? 'Resolve the mismatch days first' : undefined}
              onClick={() => void run('verify', () => verifyMonthlyAsync(row), 'Monthly EOD verified. An approval task was created.')}
            >
              Verify
            </Button>
          ) : null}
          {canChain('ops.monthly-eod.month', 'Approve', rights.approve) && row.meta.verifiedBy && !row.meta.approvedBy ? (
            <Button
              variant="success-outline"
              icon="check"
              loading={busy === 'approve'}
              onClick={() => void run('approve', () => approveMonthlyAsync(row), 'Monthly EOD approved')}
            >
              Approve
            </Button>
          ) : null}
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Status', value: <StatusBadge value={row.status} /> },
              { label: 'Source (auto)', value: row.source },
              { label: 'Source feed', value: row.sourceOrigin },
              {
                label: 'Mismatch days',
                value: <b className={row.mismatchDays ? 'text-danger-700' : 'text-success-700'}>{row.mismatchDays}</b>,
              },
              { label: 'Source: loaded / dispensed', value: `${inr(row.totals.source.loaded)} / ${inr(row.totals.source.dispensed)}` },
              { label: 'EOD: loaded / dispensed', value: `${inr(row.totals.eod.loaded)} / ${inr(row.totals.eod.dispensed)}` },
              { label: 'Closing: source / EOD', value: `${inr(row.totals.source.closing)} / ${inr(row.totals.eod.closing)}` },
              { label: 'Verified / approved', value: `${row.meta.verifiedBy ?? '—'} / ${row.meta.approvedBy ?? '—'}` },
            ]}
          />
        </div>
        <Card>
          <CardHeader
            title="Monthly balances"
            description={
              row.meta.balances?.by
                ? `Saved by ${row.meta.balances.by}`
                : 'Opening position, fund movements and closing position for the month'
            }
            action={
              (rights.reconcile || rights.verify) && !row.meta.verifiedBy ? (
                <Button size="sm" variant="secondary" icon={row.meta.balances ? 'edit' : 'plus'} onClick={() => setBalOpen(true)}>
                  {row.meta.balances ? 'Edit balances' : 'Add balances'}
                </Button>
              ) : null
            }
          />
          {row.meta.balances ? (
            <DetailList
              items={(() => {
                const b = row.meta.balances!
                return [
                  { label: 'Funding Type', value: fundTypeLabel(row.funding, row.machineType) },
                  ...reportColumns(row.month).map((c) => ({ label: c.header, value: inr(c.value(b)) })),
                  // older records (before client UAT 16.12.2026) may still hold these
                  b.apnaDispense != null ? { label: 'Apna App Dispenser Fund', value: inr(b.apnaDispense) } : null,
                  b.actualMachine != null ? { label: 'Actual Machine Balance', value: inr(b.actualMachine) } : null,
                  b.state ? { label: 'State', value: b.state } : null,
                  b.remarks ? { label: 'Remarks', value: b.remarks } : null,
                  b.attachmentFileName || b.attachmentFileId
                    ? { label: 'Attachment', value: <StoredFileLink fileId={b.attachmentFileId} name={b.attachmentFileName} /> }
                    : null,
                  b.counterFileName || b.counterFileId
                    ? { label: 'Counter', value: <StoredFileLink fileId={b.counterFileId} name={b.counterFileName} /> }
                    : null,
                ]
              })()}
            />
          ) : (
            <p className="px-4 py-3 text-body text-muted">No balances recorded for this month yet.</p>
          )}
        </Card>
        {row.status === 'Month open' ? (
          <Alert tone="info">{monthLabel(CURRENT_MONTH)} is still running. Verification opens after month end.</Alert>
        ) : null}
        <label className="flex items-center gap-2 text-body">
          <input type="checkbox" checked={onlyMismatch} onChange={(e) => setOnlyMismatch(e.target.checked)} className="accent-brand-600" />{' '}
          Show only mismatch / corrected days
        </label>
        <div className="max-h-[360px] overflow-auto rounded-lg border border-line">
          <DataTable
            rows={days}
            rowKey={(d: MonthlyRow['days'][number]) => d.date}
            minWidth={1000}
            empty={<EmptyState icon="checkCircle" title="No mismatch days" description="All days match the source." />}
            columns={[
              {
                key: 'date',
                header: 'Date',
                cell: (d: MonthlyRow['days'][number]) => <span className="whitespace-nowrap">{day(d.date)}</span>,
              },
              { key: 'open', header: 'Opening', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.opening) },
              { key: 'sl', header: 'Src loaded', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.loaded) },
              { key: 'el', header: 'EOD loaded', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="loaded" /> },
              { key: 'sd', header: 'Src dispensed', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.dispensed) },
              { key: 'ed', header: 'EOD dispensed', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="dispensed" /> },
              { key: 'sc', header: 'Src closing', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.closing) },
              { key: 'ec', header: 'EOD closing', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="closing" /> },
              {
                key: 'delta',
                header: 'Δ',
                align: 'right',
                cell: (d: MonthlyRow['days'][number]) => {
                  const delta = d.eod.closing - d.source.closing
                  return <span className={delta !== 0 ? 'text-danger-700' : ''}>{signedInr(delta)}</span>
                },
              },
              {
                key: 'note',
                header: 'Note',
                cell: (d: MonthlyRow['days'][number]) => (
                  <span className="block max-w-[200px] text-caption whitespace-normal text-muted">
                    {d.mismatch ? <span className="font-semibold text-danger-700">Mismatch</span> : null}
                    {d.corrected ? <span className="block">Corrected by {d.corrected.by}</span> : null}
                    {d.accepted ? <span className="block text-success-700">Accepted: {d.accepted.reason}</span> : null}
                  </span>
                ),
              },
              ...(isReportView()
                ? []
                : [
                    {
                      key: 'act',
                      header: 'Actions',
                      ...PIN_ACTIONS,
                      cell: (d: MonthlyRow['days'][number]) =>
                        canFix && !row.meta.verifiedBy && (d.mismatch || d.corrected) ? (
                          <span className="flex gap-1">
                            <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEdit({ date: d.date, mode: 'correct' })}>
                              Correct
                            </Button>
                            {d.mismatch ? (
                              <Button
                                variant="success-outline"
                                size="sm"
                                icon="check"
                                onClick={() => setEdit({ date: d.date, mode: 'accept' })}
                              >
                                Accept Δ
                              </Button>
                            ) : null}
                          </span>
                        ) : null,
                    },
                  ]),
            ]}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader title="Review / correction workflow" />
            <div className="space-y-2 p-4">
              {canFix && !row.meta.verifiedBy ? (
                <>
                  <Field label="Review note">
                    <Textarea
                      rows={3}
                      value={note}
                      onChange={onSelect(setNote)}
                      placeholder="e.g. Checked CBR consolidated report; franchise to confirm 14-Oct closing"
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      icon="plus"
                      size="sm"
                      loading={busy === 'review'}
                      onClick={() =>
                        void run(
                          'review',
                          () => startReviewAsync(row, note),
                          'Review note added. A resolution task was created.',
                          () => setNote(''),
                        )
                      }
                    >
                      Add review note
                    </Button>
                    {apiEnabled && rights.reconcile ? (
                      <Button
                        icon="check"
                        size="sm"
                        variant="secondary"
                        loading={busy === 'reco'}
                        onClick={() =>
                          void run(
                            'reco',
                            () => reconcileMonthlyAsync(row, note),
                            'Reconciliation note saved',
                            () => setNote(''),
                          )
                        }
                      >
                        Save as reconciliation (Finance)
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-body text-muted">{row.meta.verifiedBy ? 'Verified months are locked.' : 'View only for your role.'}</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="History" />
            <div className="p-4">
              <Timeline oldestFirst items={log} empty="No reviews or corrections yet." />
            </div>
          </Card>
        </div>
        <p className="text-caption text-muted">
          The source is read-only here; corrections change the Monthly EOD declaration, never the {row.source}.
        </p>
      </div>
      {edit ? (
        <FixModal key={`${edit.date}-${edit.mode}`} row={row} date={edit.date} mode={edit.mode} onClose={() => setEdit(null)} />
      ) : null}
      {balOpen ? <RecordModal row={row} funding={row.funding} month={row.month} onClose={() => setBalOpen(false)} /> : null}
    </Modal>
  )
}

function Bad({ d, k }: { d: MonthlyRow['days'][number]; k: 'loaded' | 'dispensed' | 'closing' }) {
  const bad = d.eod[k] !== d.source[k] && !d.accepted
  return <span className={bad ? 'font-semibold text-danger-700' : ''}>{inr(d.eod[k])}</span>
}

function FixModal({ row, date, mode, onClose }: { row: MonthlyRow; date: string; mode: 'correct' | 'accept'; onClose: () => void }) {
  const toast = useToast()
  const d = row.days.find((x) => x.date === date)!
  const [field, setField] = useState<'closing' | 'loaded' | 'dispensed'>(
    d.eod.closing !== d.source.closing ? 'closing' : d.eod.loaded !== d.source.loaded ? 'loaded' : 'dispensed',
  )
  const [value, setValue] = useState(String(d.source[field]))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e =
      mode === 'correct' ? await correctDayAsync(row, date, field, Number(value), reason) : await acceptDifferenceAsync(row, date, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(mode === 'correct' ? `Corrected ${day(date)} ${field}` : `Difference on ${day(date)} accepted`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title={mode === 'correct' ? `Correct EOD value · ${day(date)}` : `Accept difference · ${day(date)}`}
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
      <div className="space-y-3">
        {mode === 'correct' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Field">
              <Select
                value={field}
                onChange={onSelect((v) => {
                  const f = v as typeof field
                  setField(f)
                  setValue(String(d.source[f]))
                })}
              >
                <option value="closing">Closing</option>
                <option value="loaded">Loaded</option>
                <option value="dispensed">Dispensed</option>
              </Select>
            </Field>
            <Field label={`EOD ${field} (₹)`} hint={`Now ${inr(d.eod[field])}, source ${inr(d.source[field])}`}>
              <Input type="number" value={value} onChange={onSelect(setValue)} />
            </Field>
          </div>
        ) : null}
        <Field label={mode === 'correct' ? 'Correction reason' : 'Why is the difference accepted?'} required>
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} />
        </Field>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

const hasBalances = (r: MonthlyRow) => BALANCE_KEYS.some((k) => r.meta.balances?.[k] != null)

/** One report cell: amount; overage green / red; physical ≠ DMS amber (variance). */
function ReportCell({ c, b }: { c: ReportColumn; b?: MonthlyBalances }) {
  const v = c.value(b)
  if (c.overage)
    return (
      <span
        className={`whitespace-nowrap tabular-nums ${v != null && v > 0 ? 'font-semibold text-success-700' : v != null && v < 0 ? 'font-semibold text-danger-700' : ''}`}
      >
        {v != null ? inr(v) : '—'}
      </span>
    )
  const differs = c.variance && b && v != null && v !== (b[c.variance] ?? 0)
  return (
    <span
      className={`-mx-2 block rounded px-2 py-0.5 text-right whitespace-nowrap tabular-nums ${differs ? 'bg-warning-50 font-semibold text-warning-700' : ''}`}
    >
      {v != null ? inr(v) : '—'}
    </span>
  )
}

/** A stored file of the record (view only). */
function StoredFileLink({ fileId, name }: { fileId?: string; name?: string }) {
  const view = useViewFile()
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"
      title="View (opens in a new tab)"
      onClick={() => view({ fileId, name: name || 'Document' })}
    >
      {name || 'Document'}
    </button>
  )
}

/**
 * ATM history (client UAT 16.12.2026: "click on ATM ID then data history will open"): every saved month of the site,
 * newest first, with the consolidated report columns and the attachments (view only).
 */
function HistoryModal({ row, onClose }: { row: MonthlyRow; onClose: () => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const site = sites.find((s) => s.siteId === row.siteId)
  const [items, setItems] = useState<MonthlyHistoryItem[] | null>(null)
  useEffect(() => {
    let live = true
    const target = site ?? { siteId: row.siteId, machineType: row.machineType, siteType: row.funding === 'Full Funding' ? 'FFM' : 'SF' }
    loadMonthlyHistory(target)
      .then((x) => live && setItems(x))
      .catch((e: Error) => {
        if (!live) return
        setItems([])
        toast.error('Could not load the history', e.message)
      })
    return () => {
      live = false
    }
    // meta: re-read after a record is saved / deleted
  }, [row.siteId, meta]) // eslint-disable-line react-hooks/exhaustive-deps
  const cols = reportColumns(null)
  type H = MonthlyHistoryItem
  return (
    <Modal
      open
      size="2xl"
      title={`Monthly EOD history · ${row.atmId}`}
      description={`${row.franchiseName} · ${row.siteId} · ${fundTypeLabel(row.funding, row.machineType)} · newest first`}
      onClose={onClose}
      footer={
        <Button icon="x" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="max-h-[65vh] overflow-auto rounded-lg border border-line">
        {items === null ? (
          <p className="px-4 py-6 text-center text-body text-muted">Loading…</p>
        ) : (
          <DataTable
            rows={items}
            rowKey={(h: H) => h.id}
            minWidth={2300}
            empty={
              <EmptyState icon="calendar" title="No monthly EOD records yet" description={`No month has been saved for ${row.atmId}.`} />
            }
            columns={[
              {
                key: 'm',
                header: 'Month',
                headerClassName: `${YELLOW} !min-w-[7rem]`,
                cell: (h: H) => <span className="font-semibold whitespace-nowrap">{monthLabel(h.month)}</span>,
              },
              {
                key: 'ft',
                header: 'Funding Type',
                headerClassName: `${YELLOW} !min-w-[6rem]`,
                cell: (h: H) => <span className="whitespace-nowrap">{fundTypeLabel(h.funding, h.machineType)}</span>,
              },
              ...cols.map((c) => ({
                key: c.key,
                group: c.group,
                header: c.header,
                align: 'right',
                headerClassName: YELLOW,
                cell: (h: H) => <ReportCell c={c} b={h.balances} />,
              })),
              {
                key: 'files',
                header: 'Attachments',
                headerClassName: YELLOW,
                cell: (h: H) => (
                  <span className="flex flex-col gap-0.5 text-label">
                    {h.balances.attachmentFileId || h.balances.attachmentFileName ? (
                      <StoredFileLink fileId={h.balances.attachmentFileId} name={h.balances.attachmentFileName} />
                    ) : null}
                    {h.balances.counterFileId || h.balances.counterFileName ? (
                      <span className="whitespace-nowrap">
                        <span className="text-muted">Counter: </span>
                        <StoredFileLink fileId={h.balances.counterFileId} name={h.balances.counterFileName} />
                      </span>
                    ) : null}
                    {!h.balances.attachmentFileName &&
                    !h.balances.counterFileName &&
                    !h.balances.attachmentFileId &&
                    !h.balances.counterFileId ? (
                      <span className="text-subtle">—</span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'rem',
                header: 'Remarks',
                headerClassName: YELLOW,
                cell: (h: H) => (
                  <span className="block max-w-[14rem] text-label whitespace-normal text-muted">{h.balances.remarks || '—'}</span>
                ),
              },
              {
                key: 'sign',
                header: 'Sign-off',
                headerClassName: YELLOW,
                cell: (h: H) =>
                  h.approvedBy ? (
                    <Badge tone="success">Approved</Badge>
                  ) : h.verifiedBy ? (
                    <Badge tone="info">Verified</Badge>
                  ) : (
                    <span className="text-subtle">—</span>
                  ),
              },
            ]}
          />
        )}
      </div>
    </Modal>
  )
}

/** Form keys of the "Add Monthly EOD Record" sections (client UAT 16.12.2026); overages are computed. */
const FORM_KEYS = [
  'openDms',
  'openPhys',
  'hpyFund',
  'icdDeposit',
  'dmsDispense',
  'reconSwitch',
  'customerDispute',
  'refundAmount',
  'closeDms',
  'closePhys',
  'frLoading',
  'cashInHand',
] as const
type FormKey = (typeof FORM_KEYS)[number]
const BAL_LABEL: Record<FormKey, string> = {
  openDms: 'Machine Balance as per DMS',
  openPhys: 'Physical Balance as per FR EOD',
  hpyFund: 'HPY Given Fund',
  icdDeposit: 'ICD Deposit',
  dmsDispense: 'Dispense Amount (DMS)',
  reconSwitch: 'Recon Switch Issue',
  customerDispute: 'Customer Dispute',
  refundAmount: 'Refund Amount',
  closeDms: 'Machine Balance as per DMS',
  closePhys: 'Physical Balance as FR EOD',
  frLoading: 'FR Loading Amount',
  cashInHand: 'Cash in Hand',
}
const formOf = (b?: MonthlyBalances) =>
  Object.fromEntries(FORM_KEYS.map((k) => [k, b?.[k] != null ? String(b[k]) : ''])) as Record<FormKey, string>
const numOf = (v: string) => (v.trim() === '' ? undefined : Number(v))
type FileSlot = { file?: File | null; fileId?: string; name?: string }
const slotOf = (id?: string, name?: string): FileSlot => (id || name ? { fileId: id, name } : {})

/**
 * "Add / Edit Monthly EOD Record" (client UAT 16.12.2026, annotated on Sumit's form):
 * A Site & Identity (Funding Type FFM / SF × CRM / ATM, Month & Year, State, ATM ID, Franchise Name),
 * B Opening Balance Position (last month end, carried from the previous month's closing record),
 * C Fund Movements as per DMS 11:00 PM (… Machine Balance as per DMS), D Closing Balance Position (FR actual),
 * E Remarks + Attachment + Counter file (view before submit). One record per site and month: saving again updates it.
 */
function RecordModal({
  row,
  funding: startFunding,
  month: startMonth,
  onClose,
}: {
  row?: MonthlyRow
  funding: EodFunding
  month: string
  onClose: () => void
}) {
  const toast = useToast()
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const editing = !!row
  const pool = useMemo(() => monthlySites(sites), [sites])
  const startSite = row ? pool.find((s) => s.siteId === row.siteId) : undefined
  const [funding, setFunding] = useState<EodFunding>(row?.funding ?? startFunding)
  const [machine, setMachine] = useState<MonthlyMachineType>(row?.machineType ?? 'CRM')
  const [month, setMonth] = useState(row?.month ?? startMonth)
  const [atm, setAtm] = useState(row?.atmId ?? '')
  const [site, setSite] = useState<Site | undefined>(startSite)
  const [f, setF] = useState<Record<FormKey, string>>(() => formOf(row?.meta.balances))
  const [state, setState] = useState(() => row?.meta.balances?.state || (startSite?.state ?? ''))
  const [remarks, setRemarks] = useState(row?.meta.balances?.remarks ?? '')
  const [attach, setAttach] = useState<FileSlot>(() => slotOf(row?.meta.balances?.attachmentFileId, row?.meta.balances?.attachmentFileName))
  const [counter, setCounter] = useState<FileSlot>(() => slotOf(row?.meta.balances?.counterFileId, row?.meta.balances?.counterFileName))
  const [loadedFrom, setLoadedFrom] = useState(row?.id ?? '')
  const [carried, setCarried] = useState('')
  const [fromDms, setFromDms] = useState<Partial<Record<FormKey, boolean>>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const d = monthDates(month)
  // the site's record for the chosen month (API mode: the month's list is fetched on first use)
  const current = row ?? (site ? (buildMonthly(site, month, meta) ?? undefined) : undefined)
  const existing = current && hasBalances(current) ? current : undefined
  const locked = !!current?.meta.verifiedBy
  const monthChoices = (MONTH_OPTIONS as readonly string[]).includes(month) ? MONTH_OPTIONS : [month, ...MONTH_OPTIONS]
  const fr = row?.franchiseName ?? (site ? frNameOf(site.frId) : '')

  // B: pre-fill the opening position from the same ATM's previous month closing (new record, empty B fields only)
  const siteKey = site?.siteId ?? ''
  useEffect(() => {
    if (!site || existing) return
    let live = true
    previousClosing(site, month)
      .then((p) => {
        if (!live || !p) return
        setF((x) => ({
          ...x,
          openDms: x.openDms || (p.openDms != null ? String(p.openDms) : ''),
          openPhys: x.openPhys || (p.openPhys != null ? String(p.openPhys) : ''),
        }))
        setCarried(`Pre-filled from the ${monthLabel(prevMonthOf(month))} closing record`)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [siteKey, month, !!existing]) // eslint-disable-line react-hooks/exhaustive-deps

  // client UAT 16.12.2026: Operations › DMS Database totals prefill Dispense Amount (DMS) / ICD Deposit when both the
  // saved record and the form leave them empty (never over a value the user typed or saved)
  const dms = current?.dms
  const dmsKey = `${current?.id ?? ''}:${dms?.dispense ?? ''}:${dms?.icd ?? ''}:${loadedFrom}`
  useEffect(() => {
    if (!dms || locked) return
    const saved = current?.meta.balances
    const fill: Partial<Record<FormKey, string>> = {}
    if (saved?.dmsDispense == null) fill.dmsDispense = String(dms.dispense)
    if (saved?.icdDeposit == null) fill.icdDeposit = String(dms.icd)
    if (!Object.keys(fill).length) return
    setF((x) => {
      const next = { ...x }
      const marked: Partial<Record<FormKey, boolean>> = {}
      for (const [k, v] of Object.entries(fill) as [FormKey, string][])
        if (!x[k].trim()) {
          next[k] = v
          marked[k] = true
        }
      setFromDms(marked)
      return next
    })
  }, [dmsKey, locked]) // eslint-disable-line react-hooks/exhaustive-deps

  const applySaved = (r: MonthlyRow) => {
    const b = r.meta.balances
    setF(formOf(b))
    if (b?.state) setState(b.state)
    setMachine(r.machineType)
    setRemarks(b?.remarks ?? '')
    setAttach(slotOf(b?.attachmentFileId, b?.attachmentFileName))
    setCounter(slotOf(b?.counterFileId, b?.counterFileName))
    setLoadedFrom(r.id)
    setCarried('')
    setFromDms({})
  }
  const pick = (s: Site) => {
    setAtm(s.atmId)
    setSite(s)
    setErr('')
    const fu = eodFundingOf(s)
    if (fu) setFunding(fu)
    setMachine(machineTypeOf(s.machineType)) // preselected from the Site Master machine type
    setState(s.state ?? '')
    setF(formOf())
    setCarried('')
    setLoadedFrom('')
    setFromDms({})
    const r = buildMonthly(s, month, meta)
    if (r && hasBalances(r)) applySaved(r)
  }
  const typeAtm = (v: string) => {
    const id = v.toUpperCase()
    setAtm(id)
    const exact = pool.find((s) => s.atmId.toUpperCase() === id.trim())
    if (exact) pick(exact)
    else setSite(undefined)
  }
  const num = (k: FormKey, label: string, placeholder = 'e.g. 0') => (
    <Field label={`${label} (₹)`} hint={fromDms[k] && dms ? `From DMS database (${dms.days} day${dms.days === 1 ? '' : 's'})` : undefined}>
      <Input
        type="number"
        value={f[k]}
        placeholder={placeholder}
        disabled={locked}
        onChange={onSelect((v) => {
          setF((p) => ({ ...p, [k]: v }))
          if (fromDms[k]) setFromDms((m) => ({ ...m, [k]: false }))
        })}
      />
    </Field>
  )
  const auto = (label: string, phys: FormKey, dms: FormKey) => {
    const p = numOf(f[phys])
    const m = numOf(f[dms])
    const v = p != null && m != null && Number.isFinite(p) && Number.isFinite(m) ? p - m : null
    return (
      <Field label={`${label} (₹)`} hint="Auto: physical − DMS">
        <Input
          value={v == null ? '' : String(v)}
          placeholder="Auto-calculated"
          readOnly
          disabled
          className={v != null && v !== 0 ? (v > 0 ? '!text-success-700 font-semibold' : '!text-danger-700 font-semibold') : ''}
        />
      </Field>
    )
  }
  const save = async () => {
    // Sumit: ATM ID and Franchise Name are mandatory; State is a required field of the form
    if (!atm.trim()) return setErr('Please enter ATM ID')
    if (!editing && !site) {
      const other = resolveSite(atm.trim())
      return setErr(
        other
          ? `ATM ${other.atmId} is on a ${other.siteType} site. Monthly EOD covers Full Funding (FFM) and Self Funding (SF) sites only.`
          : `ATM ${atm.trim()} is not in the Site Master`,
      )
    }
    if (!fr.trim()) return setErr('Please enter Franchise Name')
    if (!state.trim()) return setErr('Please enter State')
    if (locked) return setErr('Verified months are locked')
    const prev = row?.meta.balances ?? existing?.meta.balances
    // values no longer in the form (Apna App dispenser fund, actual machine balance) are kept as saved
    const b: BalanceInput = {
      state: state.trim(),
      machineType: machine,
      remarks: remarks.trim() || undefined,
      apnaDispense: prev?.apnaDispense,
      actualMachine: prev?.actualMachine,
    }
    for (const k of FORM_KEYS) {
      const v = f[k].trim() === '' ? 0 : Number(f[k])
      if (!Number.isFinite(v)) return setErr(`Enter a valid amount for ${BAL_LABEL[k]}`)
      if (v < 0) return setErr(`${BAL_LABEL[k]} cannot be negative`)
      b[k] = v
    }
    setBusy(true)
    try {
      // E: upload the picked files first (API mode); demo mode keeps the file name only
      for (const [slot, key] of [
        [attach, 'attachment'],
        [counter, 'counter'],
      ] as const) {
        if (slot.file && apiEnabled) {
          const up = await uploadFile(slot.file, { entity: 'MonthlyEod', purpose: 'monthly-eod', ref: atm.trim() })
          b[`${key}FileId`] = up.fileId
        } else if (slot.file) b[`${key}FileName`] = slot.file.name
        else if (slot.fileId || slot.name) {
          b[`${key}FileId`] = slot.fileId
          b[`${key}FileName`] = slot.name
        }
      }
    } catch (e) {
      setBusy(false)
      return setErr(`Upload failed: ${(e as Error).message}`)
    }
    const body = withOverages(b)
    const e = row ? await saveBalancesAsync(row, body) : await saveSiteBalancesAsync(site!, month, body)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${existing ? 'Updated' : 'Added new'} EOD record for ${atm.trim()}`)
    onClose()
  }
  const head = (t: string, sub?: string) => (
    <p className="text-label font-semibold tracking-wide text-brand-700 uppercase">
      {t}
      {sub ? <span className="ml-1 font-medium tracking-normal text-muted normal-case">{sub}</span> : null}
    </p>
  )
  const fileBox = (label: string, slot: FileSlot, setSlot: (s: FileSlot) => void) => (
    <Field label={label}>
      {slot.file || slot.fileId || slot.name ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-sunken/40 px-3 py-2.5">
          <span className="min-w-0">
            <span className="block truncate text-body font-medium text-ink" title={slot.file?.name ?? slot.name}>
              {slot.file?.name ?? slot.name ?? 'Document'}
            </span>
            <span className="text-caption text-muted">
              {slot.file ? `${fmtSize(slot.file.size)} · not submitted yet` : 'Saved with the record'}
            </span>
          </span>
          <span className="flex shrink-0 gap-1">
            {slot.file ? (
              <Button
                size="sm"
                variant="secondary"
                icon="eye"
                aria-label={`View ${label}`}
                title="View the chosen file"
                onClick={() => viewPickedFile(slot.file)}
              />
            ) : (
              <StoredViewButton label={label} slot={slot} />
            )}
            {!locked ? (
              <Button
                size="sm"
                variant="danger-outline"
                icon="trash"
                aria-label={`Remove ${label}`}
                title="Remove"
                onClick={() => setSlot({})}
              />
            ) : null}
          </span>
        </div>
      ) : locked ? (
        <p className="text-body text-muted">—</p>
      ) : (
        <FileDrop
          large
          hint="PDF, JPG or PNG"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onFiles={([file]) => setSlot({ file })}
        />
      )}
    </Field>
  )
  return (
    <Modal
      open
      size="lg"
      title={editing && existing ? 'Edit Monthly EOD Record' : 'Add Monthly EOD Record'}
      description={
        editing && existing
          ? `Updating record for ATM ${row!.atmId} · ${d.monthYear}`
          : `Enter details for ${fundTypeLabel(funding, machine)} monthly EOD record`
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} disabled={locked} onClick={() => void save()}>
            {existing ? 'Update Record' : 'Save Record'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {head('A. Site & Identity Details')}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Funding Type"
            required
            hint={site || row ? 'Funding as per the Site Master; machine type pre-selected from it' : undefined}
          >
            <Select
              value={fundTypeOf(funding, machine)}
              disabled={locked}
              onChange={onSelect((v) => {
                const t = FUND_TYPES.find((x) => x.value === v)!
                setMachine(t.machine)
                if (editing) return // the site's funding model is fixed for an existing record
                setFunding(t.funding)
                if (site && eodFundingOf(site) !== t.funding) {
                  setSite(undefined)
                  setAtm('')
                }
              })}
            >
              {FUND_TYPES.filter((x) => !editing || x.funding === funding).map((x) => (
                <option key={x.value} value={x.value}>
                  {x.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Month & Year" required>
            <Select value={month} disabled={editing} onChange={onSelect(setMonth)}>
              {monthChoices.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="State" required>
            <Input value={state} placeholder="e.g. Uttar Pradesh" disabled={locked} onChange={onSelect(setState)} />
          </Field>
          <AtmSearch
            sites={pool.filter((s) => eodFundingOf(s) === funding)}
            value={atm}
            onChange={typeAtm}
            onPick={pick}
            pickedSiteId={site?.siteId ?? row?.siteId}
            disabled={editing}
          />
          <Field
            label="Franchise Name (FR Name)"
            required
            hint={(site?.siteId ?? row?.siteId) ? `Site ID ${site?.siteId ?? row?.siteId}` : undefined}
          >
            <Input value={fr} placeholder="Auto-filled from ATM ID" readOnly disabled />
          </Field>
        </div>
        {locked ? <Alert tone="warning">{monthLabel(month)} is verified for this ATM. Verified months are locked.</Alert> : null}
        {!editing && existing && !locked ? (
          <Alert tone="info">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>
                A record for {existing.atmId} · {monthLabel(month)} already exists. Saving updates it.
              </span>
              {loadedFrom !== existing.id ? (
                <Button icon="refresh" size="sm" variant="secondary" onClick={() => applySaved(existing)}>
                  Load saved values
                </Button>
              ) : null}
            </span>
          </Alert>
        ) : null}
        {head(`B. Opening Balance Position`, `(${d.openingDate} @ 11:00 PM)`)}
        {carried ? <p className="-mt-2 text-label text-muted">{carried}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {num('openDms', 'Machine Balance as per DMS', 'e.g. 500000')}
          {num('openPhys', 'Physical Balance as per FR EOD', 'e.g. 500000')}
          {auto('Actual Overage / Shortage', 'openPhys', 'openDms')}
        </div>
        {head('C. Fund Movements', `(${d.monthYear}) as per DMS 11.00 PM`)}
        <div className="grid gap-3 sm:grid-cols-2">
          {num('hpyFund', 'HPY Given Fund', 'e.g. 150000')}
          {num('icdDeposit', 'ICD Deposit')}
          {num('dmsDispense', 'Dispense Amount (DMS)', 'e.g. 180000')}
          {num('reconSwitch', 'Recon Switch Issue')}
          {num('customerDispute', 'Customer Dispute')}
          {num('refundAmount', 'Refund Amount')}
          {num('closeDms', 'Machine Balance as per DMS', 'e.g. 480000')}
        </div>
        {head('D. Closing Balance Position', `${d.monthYear} (${d.closingDate} @ 11:00 PM)`)}
        <div className="grid gap-3 sm:grid-cols-2">
          {num('closePhys', 'Physical Balance as FR EOD', 'e.g. 480000')}
          {auto('Actual Overage / Shortage', 'closePhys', 'closeDms')}
          {num('frLoading', 'FR Loading Amount', 'e.g. 200000')}
          {num('cashInHand', 'Cash in Hand')}
        </div>
        {head('E. Remarks & Attachments')}
        <Field label="Remarks" hint={`${remarks.length}/1000`}>
          <Textarea
            rows={2}
            maxLength={1000}
            value={remarks}
            disabled={locked}
            onChange={onSelect(setRemarks)}
            placeholder="Enter remarks (optional)..."
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {fileBox('Attachment', attach, setAttach)}
          {fileBox('Counter', counter, setCounter)}
        </div>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

function StoredViewButton({ label, slot }: { label: string; slot: FileSlot }) {
  const view = useViewFile()
  return (
    <Button
      size="sm"
      variant="secondary"
      icon="eye"
      aria-label={`View ${label}`}
      title="View (opens in a new tab)"
      onClick={() => view({ fileId: slot.fileId, name: slot.name ?? label })}
    />
  )
}

/** Sumit's "Delete Record": removes the month's balance positions (the EOD days and reviews stay). */
function DeleteRecordModal({ row, onClose }: { row: MonthlyRow; onClose: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const del = async () => {
    setBusy(true)
    const e = await deleteBalancesAsync(row)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`Deleted EOD record for ${row.atmId}`)
    onClose()
  }
  return (
    <Modal
      open
      size="sm"
      title="Delete Monthly EOD Record?"
      description={`${row.atmId} · ${monthLabel(row.month)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="trash" variant="danger" loading={busy} onClick={() => void del()}>
            Delete
          </Button>
        </>
      }
    >
      <p className="text-body text-ink-soft">
        The balance positions entered for this ATM and month are removed. The daily EOD data and the reconciliation are not touched.
      </p>
      {err ? (
        <Alert tone="error" className="mt-2">
          {err}
        </Alert>
      ) : null}
    </Modal>
  )
}
