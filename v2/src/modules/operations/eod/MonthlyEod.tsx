// Monthly EOD (CRM) (`/operations/eod/monthly?tab=ffm|sf`) — client 14.12.2026: "two types of monthly EOD – FFM || SF",
// laid out as Sumit's MonthlyEodList: Full Funding (FFM) / Self Funding (SF) toggle, "… Sites EOD Consolidated Report",
// Filter card (Month & Year, Site ID, ATM ID, Franchise Name, State + Search / Add Filter Option / Download / Reset),
// the yellow-header balance table and "Add Monthly EOD Record". A record is the month's balance positions of one
// site (backend `eod/monthly/:site/:month/balances`); each FFM / SF site's month is still matched against its own
// funding model's consolidated cash (CBR / cash loading master) in the row detail (review / correct / verify / approve).
import { useEffect, useMemo, useState } from 'react'
import { apiEnabled } from '@/data/opsApi'
import { useSites, type Site } from '@/data/network'
import { crmEodSites, eodFundingOf, frNameOf, type EodFunding } from '@/data/eodStore'
import type { OpsRights } from '@/pages/operations/eod2/access'
import {
  BALANCE_KEYS, BUSINESS_CLOSE_NOTE, CURRENT_MONTH, acceptDifferenceAsync, hasVariance, monthDates, saveBalancesAsync, saveSiteBalancesAsync, deleteBalancesAsync, approveMonthlyAsync, buildMonthly, correctDayAsync, exportBalancesCsv, loadMonthlyRow, monthLabel, monthlyLoadState, reconcileMonthlyAsync, startReviewAsync, useMonthlyMeta, verifyMonthlyAsync,
  type BalanceKey, type MonthlyBalances, type MonthlyRow, type MonthlyStatus,
} from '@/pages/operations/eod2/monthly'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, Field, Input, Modal, PageHeader, Pagination, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useUrlFilters } from '~/lib/listState'
import { resolveSite } from '~/lib/siteRef'
import { NoAccess, day, inr, onSelect, signedInr } from '../shared'
import { Timeline } from '../kit'
import { AtmSearch } from '../sumitForm'
import { RolesModal, useEodRights } from './common'

const STATUSES: MonthlyStatus[] = ['Month open', 'Matched', 'Mismatch', 'Under Review', 'Corrected', 'Verified', 'Approved']
const tone = (s: string) => (s === 'Mismatch' ? 'danger' : s === 'Under Review' ? 'warning' : s === 'Approved' || s === 'Matched' ? 'success' : s === 'Month open' ? 'neutral' : 'info')
/** Sumit's Month & Year options (newest first); October 2026 is his default. */
const MONTH_OPTIONS = ['2026-11', '2026-10', '2026-09', '2026-08', '2026-07'] as const
const DEFAULT_MONTH = '2026-10'
const PAGE_SIZES = [10, 20, 50, 100] // Sumit's page-size list, 20 by default
const FUNDS: { key: 'ffm' | 'sf'; funding: EodFunding; label: string }[] = [
  { key: 'ffm', funding: 'Full Funding', label: 'Full Funding (FFM)' },
  { key: 'sf', funding: 'Self Funding', label: 'Self Funding (SF)' },
]
const fundLabel = (f: EodFunding) => (f === 'Full Funding' ? 'Full Funding (FFM)' : 'Self Funding (SF)')
const sitesTitle = (f: EodFunding) => (f === 'Full Funding' ? 'Full Funding Sites' : 'Self Funding Sites')
const FILTERS = ['month', 'site', 'atm', 'fr', 'state', 'var', 'min', 'max', 'status', 'show'] as const
type Filters = Record<(typeof FILTERS)[number], string>
const NO_FILTERS: Filters = { month: '', site: '', atm: '', fr: '', state: '', var: '', min: '', max: '', status: '', show: '' }
/** Sumit's yellow table header (#FFFF00 band, dark bold upper-case text). */
const YELLOW = '!border-yellow-400 !bg-yellow-300 !text-center !text-ink !font-bold !whitespace-normal uppercase leading-snug min-w-[8.5rem]'

export default function MonthlyEod() {
  const rights = useEodRights('Monthly EOD')
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const { values, page, update } = useUrlFilters(['tab', 'fund', ...FILTERS, 'open'] as const)
  const [limit, setLimit] = useState(20)
  const [roles, setRoles] = useState(false)
  const [form, setForm] = useState<{ row?: MonthlyRow } | null>(null)
  const [delRow, setDelRow] = useState<MonthlyRow | null>(null)
  // `?tab=ffm|sf` as in Sumit's page (`?fund=sf` from the earlier v2 page still works)
  const funding: EodFunding = (values.tab || values.fund) === 'sf' ? 'Self Funding' : 'Full Funding'
  const month = (MONTH_OPTIONS as readonly string[]).includes(values.month) ? values.month : DEFAULT_MONTH
  const applied: Filters = { ...Object.fromEntries(FILTERS.map((k) => [k, values[k]])), month } as Filters
  const moreActive = [applied.var, applied.min, applied.max, applied.status, applied.show].filter(Boolean).length
  const [moreOpen, setMoreOpen] = useState(moreActive > 0)
  // Sumit applies the filter card on "Search": the inputs are a draft until then (re-synced when the URL changes)
  const appliedKey = JSON.stringify(applied)
  const [draft, setDraft] = useState<Filters>(applied)
  const [seen, setSeen] = useState(appliedKey)
  if (seen !== appliedKey) {
    setSeen(appliedKey)
    setDraft(applied)
  }
  const set = (k: keyof Filters) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))

  const stateBySite = useMemo(() => new Map(sites.map((s) => [s.siteId, s.state ?? ''])), [sites])
  const all = useMemo(() => crmEodSites(sites).map((s) => buildMonthly(s, month, meta)).filter((r): r is MonthlyRow => !!r), [sites, month, meta])
  const inModel = all.filter((r) => r.funding === funding)
  // Sumit's list holds the records entered for the month; "All CRM sites" also shows the sites without one yet
  const base = applied.show === 'all' ? inModel : inModel.filter(hasBalances)
  const stateOf = (r: MonthlyRow) => r.meta.balances?.state?.trim() || stateBySite.get(r.siteId) || ''
  const bal = (r: MonthlyRow) => r.meta.balances?.actualMachine
  const rows = base.filter(
    (r) =>
      (!applied.site || r.siteId === applied.site) &&
      (!applied.atm || r.atmId === applied.atm) &&
      (!applied.fr || r.franchiseName === applied.fr) &&
      (!applied.state || stateOf(r) === applied.state) &&
      (!applied.status || r.status === applied.status) &&
      (!applied.var || hasVariance(r.meta.balances)) &&
      (!applied.min || (bal(r) != null && bal(r)! >= Number(applied.min))) &&
      (!applied.max || (bal(r) != null && bal(r)! <= Number(applied.max))),
  )
  const options = (f: (r: MonthlyRow) => string) => [...new Set(base.map(f).filter(Boolean))].sort()
  const dates = monthDates(month)
  const canEdit = rights.reconcile || rights.verify
  const open = values.open ? all.find((r) => r.id === values.open) : undefined
  if (!rights.view) return <NoAccess what="Monthly EOD" />
  const cnt = (s: MonthlyStatus) => base.filter((r) => r.status === s).length
  const loadState = apiEnabled ? monthlyLoadState(month) : undefined
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const cur = Math.min(page, pages)

  const search = () => update({ ...draft, month: draft.month === DEFAULT_MONTH ? '' : draft.month })
  const reset = () => {
    setDraft({ ...NO_FILTERS, month: DEFAULT_MONTH })
    update({ ...NO_FILTERS })
  }
  const switchTab = (key: 'ffm' | 'sf') => update({ tab: key, fund: '', site: '', atm: '', fr: '', state: '', status: '' })

  const money = (k: BalanceKey) => (r: MonthlyRow) => <span className="whitespace-nowrap tabular-nums">{r.meta.balances?.[k] != null ? inr(r.meta.balances[k]) : '—'}</span>
  const overage = (k: 'openOverage' | 'closeOverage') => (r: MonthlyRow) => {
    const v = r.meta.balances?.[k]
    return <span className={`whitespace-nowrap tabular-nums ${v != null && v > 0 ? 'font-semibold text-success-700' : v != null && v < 0 ? 'font-semibold text-danger-700' : ''}`}>{v != null ? inr(v) : '—'}</span>
  }
  // physical ≠ DMS is a variance (Sumit: amber cell)
  const varCell = (k: 'openPhys' | 'closePhys', dms: 'openDms' | 'closeDms') => (r: MonthlyRow) => {
    const b = r.meta.balances
    const differs = b && b[k] != null && (b[k] ?? 0) !== (b[dms] ?? 0)
    return <span className={`-mx-2 block rounded px-2 py-0.5 text-right whitespace-nowrap tabular-nums ${differs ? 'bg-warning-50 font-semibold text-warning-700' : ''}`}>{b?.[k] != null ? inr(b[k]) : '—'}</span>
  }
  const addButton = (size = 'sm') =>
    canEdit ? (
      <Button size={size} icon="plus" onClick={() => setForm({})}>
        Add Record
      </Button>
    ) : null

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={`${sitesTitle(funding)} EOD Consolidated Report`}
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'Monthly EOD' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>CRM</Badge>
            {cnt('Mismatch') ? <Badge tone="danger">{cnt('Mismatch')} mismatch</Badge> : null}
            {cnt('Approved') ? <Badge tone="success">{cnt('Approved')} approved</Badge> : null}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            <div role="tablist" aria-label="Funding model" className="flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 p-0.5">
              {FUNDS.map((x) => {
                const on = x.funding === funding
                return (
                  <button
                    key={x.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => switchTab(x.key)}
                    className={`h-7 rounded-md px-3 text-[12.5px] font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-brand-500 ${on ? 'bg-brand-500 text-white shadow-sm' : 'text-brand-600 hover:bg-paper'}`}
                  >
                    {x.label}
                  </button>
                )
              })}
            </div>
            {addButton()}
          </>
        }
      />
      {(() => {
        const note = `View consolidated EOD data for ${fundLabel(funding)} sites with date-wise details. ${BUSINESS_CLOSE_NOTE}`
        return (
          <p className="-mt-1 mb-2 shrink-0 truncate text-[12px] text-muted" title={note}>
            {note}
          </p>
        )
      })()}
      {loadState === 'loading' ? <Alert tone="info" className="mb-2 shrink-0">Loading Monthly EOD for {monthLabel(month)}…</Alert> : null}
      {loadState === 'error' ? <Alert tone="error" className="mb-2 shrink-0">Could not load Monthly EOD for {monthLabel(month)}.</Alert> : null}

      <Card className="mb-3 shrink-0">
        <CardHeader icon="filter" title="Filter" description={`Use below filters to search and manage ${fundLabel(funding)} monthly EOD records.`} />
        <div className="flex flex-col gap-3 p-3 lg:flex-row lg:items-end">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            <Field label="Month & Year" required>
              <Select value={draft.month} onChange={set('month')} aria-label="Month & Year">
                {MONTH_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Site ID">
              <Select value={draft.site} onChange={set('site')} aria-label="Site ID">
                <option value="">All Sites</option>
                {options((r) => r.siteId).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="ATM ID">
              <Select value={draft.atm} onChange={set('atm')} aria-label="ATM ID">
                <option value="">All ATM</option>
                {options((r) => r.atmId).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Franchise Name">
              <Select value={draft.fr} onChange={set('fr')} aria-label="Franchise Name">
                <option value="">All Franchise</option>
                {options((r) => r.franchiseName).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="State">
              <Select value={draft.state} onChange={set('state')} aria-label="State">
                <option value="">All States</option>
                {options(stateOf).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button size="sm" icon="search" onClick={search}>
              Search
            </Button>
            <Button size="sm" variant={moreOpen || moreActive ? 'secondary' : 'ghost'} icon="filter" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
              {moreOpen ? 'Hide Extra Filters' : 'Add Filter Option'}
              {moreActive ? ` (${moreActive})` : ''}
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportBalancesCsv(rows, `${funding === 'Full Funding' ? 'ffm' : 'sf'}-eod-consolidated-${month}`, month)}>
                Download
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" icon="refresh" onClick={reset}>
              Reset
            </Button>
          </div>
        </div>
        {moreOpen ? (
          <div className="grid gap-3 border-t border-line bg-sunken/60 p-3 sm:grid-cols-2 xl:grid-cols-5">
            <Field label="Discrepancy / Variance">
              <Select value={draft.var} onChange={set('var')} aria-label="Discrepancy / Variance">
                <option value="">All records</option>
                <option value="1">Show Variance Only</option>
              </Select>
            </Field>
            <Field label="Min Machine Balance (₹)">
              <Input type="number" min={0} placeholder="e.g. 200000" value={draft.min} onChange={set('min')} aria-label="Min Machine Balance (₹)" />
            </Field>
            <Field label="Max Machine Balance (₹)">
              <Input type="number" min={0} placeholder="e.g. 800000" value={draft.max} onChange={set('max')} aria-label="Max Machine Balance (₹)" />
            </Field>
            <Field label="Reconciliation status">
              <Select value={draft.status} onChange={set('status')} aria-label="Reconciliation status">
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Show">
              <Select value={draft.show} onChange={set('show')} aria-label="Show">
                <option value="">Records entered ({inModel.filter(hasBalances).length})</option>
                <option value="all">All {funding === 'Full Funding' ? 'FFM' : 'SF'} CRM sites ({inModel.length})</option>
              </Select>
            </Field>
          </div>
        ) : null}
      </Card>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <CardHeader
          icon="chart"
          title={`${sitesTitle(funding)} EOD Consolidated Report – ${monthLabel(month)}`}
          action={
            <span className="flex items-center gap-3">
              {addButton()}
              <span className="text-[12.5px] whitespace-nowrap text-muted">
                Total Records: <b className="text-ink tabular-nums">{rows.length}</b>
              </span>
              <Select
                className="w-20"
                value={String(limit)}
                onChange={onSelect((v) => {
                  setLimit(Number(v))
                  update({ page: 1 })
                })}
                aria-label="Rows per page"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </span>
          }
        />
        <DataTable
          rows={rows.slice((cur - 1) * limit, cur * limit)}
          rowKey={(r: MonthlyRow) => r.id}
          onRowClick={(r: MonthlyRow) => update({ open: r.id, page: cur })}
          minWidth={2200}
          empty={
            <EmptyState
              icon={Boolean(applied.site || applied.atm || applied.fr || applied.state || moreActive) ? 'search' : 'calendar'}
              title={`No ${funding === 'Full Funding' ? 'FFM' : 'SF'} monthly EOD records for ${monthLabel(month)}`}
              description={inModel.length ? 'Add the month’s balance positions with “Add Record”, or change the filters.' : 'No CRM sites on this funding model.'}
              action={addButton()}
            />
          }
          columns={[
            { key: 'sn', header: 'S.N.', align: 'center', headerClassName: `${YELLOW} !min-w-0`, cell: (r: MonthlyRow) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
            { key: 'atm', header: 'ATM ID', headerClassName: YELLOW, cell: (r: MonthlyRow) => <span className="font-semibold whitespace-nowrap text-brand-500">{r.atmId}</span> },
            { key: 'fr', header: 'FR Name', headerClassName: YELLOW, cell: (r: MonthlyRow) => <span className="block max-w-[12rem] truncate font-medium" title={`${r.franchiseName} · ${r.siteId}`}>{r.franchiseName}</span> },
            { key: 'oDms', header: `Machine Balance as per DMS @11:00 PM (${dates.openingDate})`, align: 'right', headerClassName: YELLOW, cell: money('openDms') },
            { key: 'oPhys', header: `Physical Balance as per FR @11:00 PM (${dates.openingDate})`, align: 'right', headerClassName: YELLOW, cell: varCell('openPhys', 'openDms') },
            { key: 'oOv', header: `Actual Overage as on ${dates.openingDate}`, align: 'right', headerClassName: YELLOW, cell: overage('openOverage') },
            { key: 'hpy', header: `HPY Gen Fund ${dates.monthYear}`, align: 'right', headerClassName: YELLOW, cell: money('hpyFund') },
            { key: 'frl', header: `FR Loading Fund ${dates.monthYear}`, align: 'right', headerClassName: YELLOW, cell: money('frLoading') },
            { key: 'apna', header: `Apna App Dispenser Fund ${dates.monthYear}`, align: 'right', headerClassName: YELLOW, cell: money('apnaDispense') },
            { key: 'am', header: `Actual Machine Balance ${dates.closingDate}`, align: 'right', headerClassName: YELLOW, cell: (r: MonthlyRow) => <b className="text-ink">{money('actualMachine')(r)}</b> },
            { key: 'cDms', header: `Machine Balance as per DMS @11:00 PM (${dates.closingDate})`, align: 'right', headerClassName: YELLOW, cell: money('closeDms') },
            { key: 'cPhys', header: `Physical Balance as per FR @11:00 PM (${dates.closingDate})`, align: 'right', headerClassName: YELLOW, cell: varCell('closePhys', 'closeDms') },
            { key: 'cOv', header: `Actual Overage as on ${dates.closingDate}`, align: 'right', headerClassName: YELLOW, cell: overage('closeOverage') },
            { key: 'st', header: 'Status', headerClassName: YELLOW, cell: (r: MonthlyRow) => <Badge tone={tone(r.status)} dot>{r.status}</Badge> },
            {
              key: 'act',
              header: 'Action',
              align: 'center',
              headerClassName: YELLOW,
              cell: (r: MonthlyRow) => (
                <span className="flex justify-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="ghost" icon="eye" aria-label={`View ${r.atmId}`} title="View" onClick={() => update({ open: r.id, page: cur })} />
                  {canEdit && !r.meta.verifiedBy ? (
                    <Button size="sm" variant="ghost" icon={hasBalances(r) ? 'edit' : 'plus'} aria-label={`${hasBalances(r) ? 'Edit' : 'Add'} ${r.atmId}`} title={hasBalances(r) ? 'Edit Record' : 'Add Record'} onClick={() => setForm({ row: r })} />
                  ) : null}
                  {canEdit && !r.meta.verifiedBy && hasBalances(r) ? <Button size="sm" variant="ghost" icon="trash" aria-label={`Delete ${r.atmId}`} title="Delete Record" onClick={() => setDelRow(r)} /> : null}
                </span>
              ),
            },
          ]}
        />
        {rows.length ? <Pagination page={cur} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} /> : null}
      </Card>
      <RolesModal open={roles} modules={['Monthly EOD']} onClose={() => setRoles(false)} />
      {form ? <RecordModal row={form.row} funding={funding} month={month} onClose={() => setForm(null)} /> : null}
      {delRow ? <DeleteRecordModal row={delRow} onClose={() => setDelRow(null)} /> : null}
      {open ? <MonthlyDetail key={open.id} row={open} rights={rights} onClose={() => update({ open: '', page: cur })} /> : null}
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
    ...row.meta.corrections.map((c) => ({ at: c.at, by: c.by, text: `Corrected ${day(c.date)} ${c.field}: ${inr(c.old)} → ${inr(c.value)} · ${c.reason}` })),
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
          {rights.verify && !row.meta.verifiedBy ? (
            <Button icon="checkCircle" loading={busy === 'verify'} disabled={row.mismatchDays > 0 || row.status === 'Month open'} title={row.mismatchDays > 0 ? 'Resolve the mismatch days first' : undefined} onClick={() => void run('verify', () => verifyMonthlyAsync(row), 'Monthly EOD verified. An approval task was created.')}>
              Verify
            </Button>
          ) : null}
          {rights.approve && row.meta.verifiedBy && !row.meta.approvedBy ? (
            <Button icon="lock" loading={busy === 'approve'} onClick={() => void run('approve', () => approveMonthlyAsync(row), 'Monthly EOD approved')}>
              Approve
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Status', value: <Badge tone={tone(row.status)} dot>{row.status}</Badge> },
              { label: 'Source (auto)', value: row.source },
              { label: 'Source feed', value: row.sourceOrigin },
              { label: 'Mismatch days', value: <b className={row.mismatchDays ? 'text-danger-700' : 'text-success-700'}>{row.mismatchDays}</b> },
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
            description={row.meta.balances?.by ? `Saved by ${row.meta.balances.by}` : 'Opening position, fund movements and closing position for the month'}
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
                const d = monthDates(row.month)
                const b = row.meta.balances!
                return [
                  { label: `Machine Balance as per DMS (${d.openingDate})`, value: inr(b.openDms) },
                  { label: `Physical Balance as per FR (${d.openingDate})`, value: inr(b.openPhys) },
                  { label: `Actual Overage on ${d.openingDate}`, value: inr(b.openOverage) },
                  { label: 'HPY Gen Fund', value: inr(b.hpyFund) },
                  { label: 'FR Loading Fund', value: inr(b.frLoading) },
                  { label: 'Apna App Dispenser Fund', value: inr(b.apnaDispense) },
                  { label: 'Actual Machine Balance', value: inr(b.actualMachine) },
                  { label: 'DMS Balance (Closing)', value: inr(b.closeDms) },
                  { label: 'Physical Balance (Closing)', value: inr(b.closePhys) },
                  { label: 'Actual Overage (Closing)', value: inr(b.closeOverage) },
                  b.state ? { label: 'State', value: b.state } : null,
                ]
              })()}
            />
          ) : (
            <p className="px-4 py-3 text-[13px] text-muted">No balances recorded for this month yet.</p>
          )}
        </Card>
        {row.status === 'Month open' ? <Alert tone="info">{monthLabel(CURRENT_MONTH)} is still running. Verification opens after month end.</Alert> : null}
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={onlyMismatch} onChange={(e) => setOnlyMismatch(e.target.checked)} className="accent-brand-600" /> Show only mismatch / corrected days
        </label>
        <div className="max-h-[360px] overflow-auto rounded-lg border border-line">
          <DataTable
            rows={days}
            rowKey={(d: MonthlyRow['days'][number]) => d.date}
            minWidth={1000}
            empty={<EmptyState icon="checkCircle" title="No mismatch days" description="All days match the source." />}
            columns={[
              { key: 'date', header: 'Date', cell: (d: MonthlyRow['days'][number]) => <span className="whitespace-nowrap">{day(d.date)}</span> },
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
                  <span className="block max-w-[200px] text-[11px] whitespace-normal text-muted">
                    {d.mismatch ? <span className="font-semibold text-danger-700">Mismatch</span> : null}
                    {d.corrected ? <span className="block">Corrected by {d.corrected.by}</span> : null}
                    {d.accepted ? <span className="block text-success-700">Accepted: {d.accepted.reason}</span> : null}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Action',
                cell: (d: MonthlyRow['days'][number]) =>
                  canFix && !row.meta.verifiedBy && (d.mismatch || d.corrected) ? (
                    <span className="flex gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setEdit({ date: d.date, mode: 'correct' })}>
                        Correct
                      </Button>
                      {d.mismatch ? (
                        <Button size="sm" variant="ghost" onClick={() => setEdit({ date: d.date, mode: 'accept' })}>
                          Accept Δ
                        </Button>
                      ) : null}
                    </span>
                  ) : null,
              },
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
                    <Textarea rows={3} value={note} onChange={onSelect(setNote)} placeholder="e.g. Checked CBR consolidated report; franchise to confirm 14-Oct closing" />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" loading={busy === 'review'} onClick={() => void run('review', () => startReviewAsync(row, note), 'Review note added. A resolution task was created.', () => setNote(''))}>
                      Add review note
                    </Button>
                    {apiEnabled && rights.reconcile ? (
                      <Button size="sm" variant="secondary" loading={busy === 'reco'} onClick={() => void run('reco', () => reconcileMonthlyAsync(row, note), 'Reconciliation note saved', () => setNote(''))}>
                        Save as reconciliation (Finance)
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-[13px] text-muted">{row.meta.verifiedBy ? 'Verified months are locked.' : 'View only for your role.'}</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="History" />
            <div className="p-4">
              <Timeline items={log} empty="No reviews or corrections yet." />
            </div>
          </Card>
        </div>
        <p className="text-[11px] text-muted">The source is read-only here; corrections change the Monthly EOD declaration, never the {row.source}.</p>
      </div>
      {edit ? <FixModal key={`${edit.date}-${edit.mode}`} row={row} date={edit.date} mode={edit.mode} onClose={() => setEdit(null)} /> : null}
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
  const [field, setField] = useState<'closing' | 'loaded' | 'dispensed'>(d.eod.closing !== d.source.closing ? 'closing' : d.eod.loaded !== d.source.loaded ? 'loaded' : 'dispensed')
  const [value, setValue] = useState(String(d.source[field]))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e = mode === 'correct' ? await correctDayAsync(row, date, field, Number(value), reason) : await acceptDifferenceAsync(row, date, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(mode === 'correct' ? `Corrected ${day(date)} ${field}` : `Difference on ${day(date)} accepted`)
    onClose()
  }
  return (
    <Modal
      open
      title={mode === 'correct' ? `Correct EOD value · ${day(date)}` : `Accept difference · ${day(date)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Save</Button>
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

const BAL_LABEL: Record<BalanceKey, string> = {
  openDms: 'Machine Balance as per DMS', openPhys: 'Physical Balance as per FR', openOverage: 'Actual Overage', hpyFund: 'HPY Gen Fund', frLoading: 'FR Loading Fund',
  apnaDispense: 'Apna App Dispenser Fund', actualMachine: 'Actual Machine Balance', closeDms: 'DMS Balance (Closing)', closePhys: 'Physical Balance (Closing)', closeOverage: 'Actual Overage (Closing)',
}
const isOverage = (k: BalanceKey) => k === 'openOverage' || k === 'closeOverage'
const formOf = (b?: MonthlyBalances) => Object.fromEntries(BALANCE_KEYS.map((k) => [k, b?.[k] != null ? String(b[k]) : isOverage(k) ? '0' : ''])) as Record<BalanceKey, string>

/**
 * Sumit's "Add / Edit Monthly EOD Record" (client 14.12.2026): Funding Type, Month & Year, ATM ID (auto-fills Site ID,
 * Franchise Name and State from the Site Master), then the opening position, the month's fund movements and the closing
 * position. One record per site and month: adding for an ATM + month that already has one updates it.
 */
function RecordModal({ row, funding: startFunding, month: startMonth, onClose }: { row?: MonthlyRow; funding: EodFunding; month: string; onClose: () => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const editing = !!row
  const crm = useMemo(() => crmEodSites(sites), [sites])
  const [funding, setFunding] = useState<EodFunding>(row?.funding ?? startFunding)
  const [month, setMonth] = useState(row?.month ?? startMonth)
  const [atm, setAtm] = useState(row?.atmId ?? '')
  const [site, setSite] = useState<Site | undefined>(() => (row ? crm.find((s) => s.siteId === row.siteId) : undefined))
  const [f, setF] = useState<Record<BalanceKey, string>>(() => formOf(row?.meta.balances))
  const [state, setState] = useState(() => row?.meta.balances?.state || (row ? (crm.find((s) => s.siteId === row.siteId)?.state ?? '') : ''))
  const [loadedFrom, setLoadedFrom] = useState(row?.id ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const d = monthDates(month)
  // the site's record for the chosen month (API mode: the month's list is fetched on first use)
  const current = row ?? (site ? (buildMonthly(site, month, meta) ?? undefined) : undefined)
  const existing = current && hasBalances(current) ? current : undefined
  const locked = !!current?.meta.verifiedBy
  const monthChoices = (MONTH_OPTIONS as readonly string[]).includes(month) ? MONTH_OPTIONS : [month, ...MONTH_OPTIONS]

  const applySaved = (r: MonthlyRow) => {
    setF(formOf(r.meta.balances))
    if (r.meta.balances?.state) setState(r.meta.balances.state)
    setLoadedFrom(r.id)
  }
  const pick = (s: Site) => {
    setAtm(s.atmId)
    setSite(s)
    setErr('')
    const fu = eodFundingOf(s)
    if (fu) setFunding(fu)
    setState(s.state ?? '')
    setF(formOf())
    setLoadedFrom('')
    const r = buildMonthly(s, month, meta)
    if (r && hasBalances(r)) applySaved(r)
  }
  const typeAtm = (v: string) => {
    const id = v.toUpperCase()
    setAtm(id)
    const exact = crm.find((s) => s.atmId.toUpperCase() === id.trim())
    if (exact) pick(exact)
    else setSite(undefined)
  }
  const num = (k: BalanceKey, label: string, placeholder: string) => (
    <Field label={label}>
      <Input type="number" value={f[k]} placeholder={placeholder} disabled={locked} onChange={onSelect((v) => setF((p) => ({ ...p, [k]: v })))} />
    </Field>
  )
  const save = async () => {
    // Sumit: ATM ID and Franchise Name are mandatory; State is a required field of the form
    if (!atm.trim()) return setErr('Please enter ATM ID')
    if (!editing && !site) {
      const other = resolveSite(atm.trim())
      return setErr(other ? `ATM ${other.atmId} is a ${other.machineType} machine on a ${other.siteType} site. Monthly EOD covers CRM machines on Full Funding (FFM) and Self Funding (SF) sites only.` : `ATM ${atm.trim()} is not in the Site Master`)
    }
    const fr = row?.franchiseName ?? (site ? frNameOf(site.frId) : '')
    if (!fr.trim()) return setErr('Please enter Franchise Name')
    if (!state.trim()) return setErr('Please enter State')
    if (locked) return setErr('Verified months are locked')
    const b: Partial<Record<BalanceKey, number>> & { state?: string } = { state: state.trim() }
    for (const k of BALANCE_KEYS) {
      const v = f[k].trim() === '' ? 0 : Number(f[k])
      if (!Number.isFinite(v)) return setErr(`Enter a valid amount for ${BAL_LABEL[k]}`)
      if (v < 0 && !isOverage(k)) return setErr(`${BAL_LABEL[k]} cannot be negative`)
      b[k] = v
    }
    setBusy(true)
    const e = row ? await saveBalancesAsync(row, b) : await saveSiteBalancesAsync(site!, month, b)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${existing ? 'Updated' : 'Added new'} EOD record for ${atm.trim()}`)
    onClose()
  }
  const head = (t: string) => <p className="text-[12px] font-semibold tracking-wide text-brand-700 uppercase">{t}</p>
  return (
    <Modal
      open
      size="xl"
      title={editing && existing ? 'Edit Monthly EOD Record' : 'Add Monthly EOD Record'}
      description={editing && existing ? `Updating record for ATM ${row!.atmId} · ${d.monthYear}` : `Enter details for ${funding === 'Full Funding' ? 'FFM' : 'SF'} monthly EOD record`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={locked} onClick={() => void save()}>{existing ? 'Update Record' : 'Save Record'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {head('Site & Identity Details')}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Funding Type" required hint={site || row ? 'As per the Site Master' : undefined}>
            <Select
              value={funding}
              disabled={editing}
              onChange={onSelect((v) => {
                const fu = v as EodFunding
                setFunding(fu)
                if (site && eodFundingOf(site) !== fu) {
                  setSite(undefined)
                  setAtm('')
                }
              })}
            >
              {FUNDS.map((x) => (
                <option key={x.key} value={x.funding}>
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
          <AtmSearch sites={crm.filter((s) => eodFundingOf(s) === funding)} value={atm} onChange={typeAtm} onPick={pick} pickedSiteId={site?.siteId ?? row?.siteId} disabled={editing} />
          <Field label="Site ID" required>
            <Input value={site?.siteId ?? row?.siteId ?? ''} placeholder="Auto-filled from ATM ID" readOnly disabled />
          </Field>
          <Field label="Franchise Name (FR Name)" required>
            <Input value={row?.franchiseName ?? (site ? frNameOf(site.frId) : '')} placeholder="Auto-filled from ATM ID" readOnly disabled />
          </Field>
        </div>
        {locked ? <Alert tone="warning">{monthLabel(month)} is verified for this ATM. Verified months are locked.</Alert> : null}
        {!editing && existing && !locked ? (
          <Alert tone="info">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>A record for {existing.atmId} · {monthLabel(month)} already exists. Saving updates it.</span>
              {loadedFrom !== existing.id ? (
                <Button size="sm" variant="secondary" onClick={() => applySaved(existing)}>
                  Load saved values
                </Button>
              ) : null}
            </span>
          </Alert>
        ) : null}
        {head(`Opening Balance Position (${d.openingDate} @ 11:00 PM)`)}
        <div className="grid gap-3 sm:grid-cols-3">
          {num('openDms', 'Machine Balance as per DMS (₹)', 'e.g. 500000')}
          {num('openPhys', 'Physical Balance as per FR (₹)', 'e.g. 500000')}
          {num('openOverage', `Actual Overage on ${d.openingDate} (₹)`, 'e.g. 0')}
        </div>
        {head(`Fund Movements (${d.monthYear})`)}
        <div className="grid gap-3 sm:grid-cols-3">
          {num('hpyFund', 'HPY Gen Fund (₹)', 'e.g. 150000')}
          {num('frLoading', 'FR Loading Fund (₹)', 'e.g. 200000')}
          {num('apnaDispense', 'Apna App Dispenser Fund (₹)', 'e.g. 180000')}
        </div>
        {head(`Closing Balance Position (${d.closingDate} @ 11:00 PM)`)}
        <div className="grid gap-3 sm:grid-cols-4">
          {num('actualMachine', 'Actual Machine Balance (₹)', 'e.g. 480000')}
          {num('closeDms', 'DMS Balance (Closing) (₹)', 'e.g. 480000')}
          {num('closePhys', 'Physical Balance (Closing) (₹)', 'e.g. 480000')}
          {num('closeOverage', 'Actual Overage (Closing) (₹)', 'e.g. 0')}
        </div>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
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
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void del()}>Delete</Button>
        </>
      }
    >
      <p className="text-[13px] text-ink-soft">The balance positions entered for this ATM and month are removed. The daily EOD data and the reconciliation are not touched.</p>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}
