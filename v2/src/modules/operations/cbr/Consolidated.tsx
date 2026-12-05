// Datewise CBR / cash loading (`/cbr/consolidated`): a live, datewise view of the CBR Master (Full Funding,
// `?kind=cbr`, default) or the Cash Loading Master (Self Funding, `?kind=cl`), for all sites or one (`?site=`).
// Same masters and rows as the current page (`@/pages/cbr/cashRows`): search, date range with presets, per-column
// filters, column chooser, sort, CSV export, row click → daily record. Report mode (`?source=report`) is kept on links.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SiteRef } from '~/lib/siteRef'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/hooks/useReportMode'
import { dmy } from '@/data/cbrSites'
import { KIND_META, type CashKind } from '@/data/cbr'
import { apiEnabled } from '@/data/opsApi'
import { formPathOf, isoAddDays, kindParam, masterOf, parseKind, toRow, type CashRow } from '@/pages/cbr/cashRows'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LinkButton, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { StatusPill, day, inr, onSelect } from '../shared'
import { GridTools, Popover, SortHead, reportLink, useGrid, type Col } from './gridTools'
import { useCashExtras } from '../cash/extras'

const amt = (key: 'amount' | 'dailyIndent' | 'cashWithdrawal' | 'openingBalance' | 'balance', label: string, filterable = true): Col<CashRow> => ({
  key,
  label,
  align: 'right',
  filterable,
  sortable: true,
  text: (r) => String(r[key]),
  sortValue: (r) => r[key],
  cell: (r) => <span className={`tabular-nums ${key === 'amount' ? 'font-semibold' : r[key] === 0 ? 'text-muted' : ''}`}>{inr(r[key])}</span>,
})

const PRESETS: [string, number][] = [
  ['Last 7 days', 7],
  ['Last 14 days', 14],
  ['Last 30 days', 30],
]

export const dailyPath = (id: string, isReport: boolean) => reportLink(`/cbr/consolidated/daily/${id}`, isReport)

export default function Consolidated() {
  const { isReport } = useReportMode()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['kind', 'site', 'q', 'from', 'to'] as const)
  const [limit, setLimit] = usePageSize(50)
  const kind: CashKind = parseKind(values.kind || null)
  const master = masterOf(kind)
  const records = master.store.use()
  const load = master.loader.use()
  const m = KIND_META[kind]
  const extras = useCashExtras(kind) // EOD Time (CBR Time / Loading Time) saved with the form
  const [rangeOpen, setRangeOpen] = useState(false)
  const { from, to } = values

  const siteOptions = useMemo(() => {
    const seen = new Map<string, { siteId: string; atmId: string }>()
    records.forEach((r) => {
      if (!seen.has(r.siteId)) seen.set(r.siteId, { siteId: r.siteId, atmId: r.atmId })
    })
    return [...seen.values()].sort((a, b) => a.atmId.localeCompare(b.atmId))
  }, [records])
  const siteSel = siteOptions.find((s) => s.siteId === values.site || s.atmId === values.site)
  const siteRecs = useMemo(() => records.filter((r) => !siteSel || r.siteId === siteSel.siteId), [records, siteSel])
  const snap = siteSel ? siteRecs[0] : undefined
  const all = useMemo(() => siteRecs.map(toRow), [siteRecs])
  const dates = all.map((r) => r.date).sort()
  const minDate = dates[0] ?? ''
  const maxDate = dates[dates.length - 1] ?? ''
  const pending = all.filter((r) => ['Pending Verification', 'Pending Approval', 'Submitted', 'Verified'].includes(r.status)).length
  const approved = all.filter((r) => r.status === 'Approved').length
  const attention = all.filter((r) => ['Returned for Correction', 'Rejected', 'Draft'].includes(r.status)).length

  const cols: Col<CashRow>[] = useMemo(
    () => [
      {
        key: 'date', label: 'Date', sortable: true, text: (r) => dmy(r.date), sortValue: (r) => r.date,
        cell: (r) => (
          <Link to={dailyPath(r.id, isReport)} className="font-medium whitespace-nowrap text-brand-700 hover:underline">
            {day(r.date)}
          </Link>
        ),
      },
      { key: 'atmId', label: 'ATM ID', filterable: true, sortable: true, text: (r) => r.atmId, cell: (r) => <SiteRef id={r.atmId} /> },
      { key: 'id', label: 'Record ID', filterable: true, sortable: true, text: (r) => r.id, cell: (r) => <span className="font-mono text-[12px]">{r.id}</span> },
      { key: 'franchiseName', label: 'Franchise', filterable: true, sortable: true, text: (r) => r.franchiseName },
      { key: 'formName', label: 'Form', filterable: true, sortable: true, text: (r) => r.formName },
      { key: 'eodTime', label: 'EOD Time', align: 'right', filterable: true, sortable: true, text: (r) => extras[r.id]?.eodTime ?? '', cell: (r) => <span className="whitespace-nowrap tabular-nums">{extras[r.id]?.eodTime || <span className="text-muted">—</span>}</span> },
      { key: 'status', label: 'Status', filterable: true, sortable: true, text: (r) => r.status, cell: (r) => <StatusPill status={r.status} locked={r.locked} /> },
      { key: 'channel', label: 'Channel', filterable: true, sortable: true, text: (r) => r.channel },
      { key: 'docs', label: 'Docs', align: 'right', sortable: true, text: (r) => String(r.docs), sortValue: (r) => r.docs },
      amt('amount', 'Injection / loading'),
      amt('dailyIndent', 'Daily indent'),
      amt('cashWithdrawal', 'Cash withdrawal'),
      amt('openingBalance', 'Opening balance', false),
      amt('balance', 'Balance (prov.)', false),
      { key: 'lastDate', label: 'Last date', sortable: true, text: (r) => dmy(r.lastDate), sortValue: (r) => r.lastDate, cell: (r) => <span className="whitespace-nowrap">{day(r.lastDate)}</span> },
      { key: 'approvedBy', label: 'Approved by', filterable: true, sortable: true, text: (r) => r.approvedBy, cell: (r) => r.approvedBy || <span className="text-muted">—</span> },
      { key: 'remarks', label: 'Remarks', sortable: true, text: (r) => r.remarks, cell: (r) => (r.remarks ? <span className="block max-w-72 text-ink-soft">{r.remarks}</span> : <span className="text-muted">—</span>) },
    ],
    [isReport, extras],
  )

  const inRange = useMemo(() => all.filter((r) => (!from || r.date >= from) && (!to || r.date <= to)), [all, from, to])
  const g = useGrid(inRange, cols, {
    initialSort: { key: 'date', dir: 'desc' },
    search: (r) => [dmy(r.date), r.date, r.atmId, r.siteId, r.id, r.franchiseName, r.status],
  })
  // the search box text lives in the URL (?q=)
  const q = values.q
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? g.rows.filter((r) => [dmy(r.date), r.date, r.atmId, r.siteId, r.id, r.franchiseName, r.status].some((v) => v.toLowerCase().includes(s))) : g.rows
  }, [g.rows, q])

  const rangeLabel = from || to ? `${from ? day(from) : '…'} – ${to ? day(to) : '…'}` : 'Not set'
  const hasFilter = Boolean(q || from || to || g.activeFilters)

  const exportCsv = () => {
    downloadCsv(
      `consolidated-${kindParam(kind)}-${siteSel?.siteId ?? 'all-sites'}`,
      ['No', 'Date', 'ATM ID', 'Site ID', 'Record ID', 'Franchise', 'Form', 'EOD Time', 'Status', 'Channel', 'Docs', 'Injection / Loading', 'Daily Indent', 'Cash Withdrawal', 'Opening Balance', 'Balance (prov.)', 'Last Date', 'Approved by', 'Remarks'],
      rows.map((r, i) => [
        String(i + 1), dmy(r.date), r.atmId, r.siteId, r.id, r.franchiseName, r.formName, extras[r.id]?.eodTime ?? '', r.status, r.channel, String(r.docs),
        ...[r.amount, r.dailyIndent, r.cashWithdrawal, r.openingBalance, r.balance].map(String),
        dmy(r.lastDate), r.approvedBy, r.remarks,
      ]),
    )
    toast.success(`Exported ${rows.length} records`)
  }

  const context = snap
    ? [
        { label: 'Site ID / ATM ID', value: <SiteRef id={snap.siteId} /> },
        { label: 'Name of franchisee', value: `${snap.franchiseName} · ${snap.frId}` },
        { label: 'Site location', value: snap.atmLocation },
        { label: 'Bank / WLA account', value: `${snap.bank} · ${snap.wlaAccount}` },
        { label: 'Funding', value: `${snap.fundingModel} (${snap.siteType})` },
      ]
    : [
        { label: 'Master', value: m.master },
        { label: 'Sites with records', value: siteOptions.length },
        { label: 'Records', value: records.length },
        { label: 'Funding', value: `${m.funding} (${m.siteType}) only` },
      ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={`Datewise ${kind === 'CBR' ? 'CBR' : 'cash loading'}`}
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'CBR register', to: reportLink('/operations/cbr', isReport) }]}
        meta={
          <>
            <Badge tone={kind === 'CBR' ? 'violet' : 'warning'}>{m.funding} only</Badge>
            {isReport ? <Badge tone="info">View-only report</Badge> : null}
          </>
        }
        actions={
          <>
            <Tabs
              inline
              value={kindParam(kind)}
              onChange={(v: string) => update({ kind: v === 'cbr' ? '' : v, site: '' })}
              tabs={[
                { value: 'cbr', label: 'CBR · Full Funding' },
                { value: 'cl', label: 'Cash loading · Self Funding' },
              ]}
            />
            <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={exportCsv}>
              Export CSV
            </Button>
            {!isReport ? (
              <LinkButton to={formPathOf(kind)} size="sm" icon="plus">
                New {kind === 'CBR' ? 'CBR' : 'cash loading'}
              </LinkButton>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">Every record submitted, verified and approved in the {m.master}, in one datewise register.</p>

      <Card className="mb-3 shrink-0">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 px-4 py-3">
          {context.map((i) => (
            <div key={i.label} className="min-w-0 sm:min-w-36">
              <div className="text-[11px] text-muted">{i.label}</div>
              <div className="mt-0.5 text-[13px] font-medium break-words text-ink">{i.value}</div>
            </div>
          ))}
          <div className="ml-auto self-center">
            <Select className="w-64!" value={siteSel?.siteId ?? ''} onChange={onSelect((site) => update({ site }))} aria-label="Change site" title="Change site">
              <option value="">All sites · {siteOptions.length}</option>
              {siteOptions.map((s) => (
                <option key={s.siteId} value={s.siteId}>
                  ATM {s.atmId} · {s.siteId}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <Alert tone={attention ? 'warning' : 'info'} className="mb-3 shrink-0">
        {all.length} record(s){minDate ? ` from ${day(minDate)} to ${day(maxDate)}` : ''} · <b>{approved}</b> approved and locked · <b>{pending}</b> awaiting verification / approval
        {attention ? (
          <>
            {' '}
            · <b>{attention} need attention</b> (draft / returned / rejected)
          </>
        ) : null}
        . Click a row to open the record.
      </Alert>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <SearchInput className="w-full sm:w-72" value={q} onChange={(v: string) => update({ q: v }, { replace: true })} placeholder="Search date, ATM / site ID, record, status" aria-label="Search" />
          <div className="relative">
            <Button variant="secondary" size="sm" icon="calendar" onClick={() => setRangeOpen((o) => !o)}>
              Date range · {rangeLabel}
            </Button>
            <Popover
              open={rangeOpen}
              onClose={() => setRangeOpen(false)}
              footer={
                <Button size="sm" variant="ghost" onClick={() => update({ from: '', to: '' })}>
                  Clear
                </Button>
              }
            >
              <div className="grid grid-cols-2 gap-2">
                <Field label="From">
                  <Input type="date" value={from} min={minDate} max={maxDate} onChange={onSelect((v) => update({ from: v }, { replace: true }))} />
                </Field>
                <Field label="To">
                  <Input type="date" value={to} min={minDate} max={maxDate} onChange={onSelect((v) => update({ to: v }, { replace: true }))} />
                </Field>
              </div>
              {from && to && from > to ? <p className="mt-1.5 text-[11px] text-danger-700">From date is after To date.</p> : null}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map(([l, n]) => (
                  <Button key={l} size="sm" variant="secondary" disabled={!maxDate} onClick={() => update({ from: isoAddDays(maxDate, -(n - 1)), to: maxDate })}>
                    {l}
                  </Button>
                ))}
              </div>
            </Popover>
          </div>
          {hasFilter ? (
            <Button
              variant="ghost"
              size="sm"
              icon="x"
              onClick={() => {
                g.setFilters({})
                update({ q: '', from: '', to: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
          <span className="text-[12px] text-muted">{rows.length} rows</span>
          <div className="ml-auto">
            <GridTools cols={cols} g={g} />
          </div>
        </div>
        {apiEnabled && load.error && records.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void master.loader.reload()}>Retry</Button>}>
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !records.length ? (
          <ErrorState message={load.error} onRetry={() => void master.loader.reload()} />
        ) : (
          <DataTable
            loading={apiEnabled && load.loading && !records.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(r: CashRow) => r.id}
            minWidth={1900}
            onRowClick={(r: CashRow) => navigate(dailyPath(r.id, isReport))}
            empty={
              <EmptyState
                icon="search"
                title={records.length ? 'No records in this view' : `No records in the ${m.master} yet`}
                description={records.length ? 'Change the date range, search or column filters.' : `Create one from the ${kind === 'CBR' ? 'CBR' : 'cash loading'} form.`}
              />
            }
            columns={[
              { key: 'no', header: 'No', cell: (r: CashRow) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
              ...g.visible.map((c) => ({
                key: c.key,
                align: c.align,
                header: c.sortable ? <SortHead label={c.label} k={c.key} sort={g.sort} onSort={g.toggleSort} /> : c.label,
                cell: (r: CashRow) => (c.cell ? c.cell(r) : c.text(r) || <span className="text-muted">—</span>),
              })),
            ]}
          />
        )}
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
        <div className="flex shrink-0 flex-wrap justify-between gap-2 border-t border-line px-4 py-2 text-[11px] text-muted">
          <span>
            Live from the {m.master} · {siteSel ? `Site-level report · ${siteSel.siteId}` : 'All sites'}
          </span>
          <span>Amounts in ₹ · {kind === 'Cash Loading' ? 'Balance = Opening + Loading − Withdrawal (provisional)' : `from the ${m.master}`}</span>
        </div>
      </Card>
    </div>
  )
}
