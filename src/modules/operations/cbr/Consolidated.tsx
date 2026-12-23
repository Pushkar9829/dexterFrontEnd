// Datewise CBR / cash loading (`/operations/cbr-overview`): a live, datewise view of the CBR Master (Full Funding,
// `?kind=cbr`, default) or the Cash Loading Master (Self Funding, `?kind=cl`), for all sites or one (`?site=`).
// Same masters and rows as the current page (`@/pages/cbr/cashRows`): search, date range with presets, per-column
// filters, column chooser, sort, CSV export, row click → daily record. Report mode (`?source=report`) is kept on links.
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SiteRef } from '@/lib/siteRef'
import { useReportMode } from '@/lib/useReportMode'
import { isReportView } from '@/lib/reportView'
import CashMis from '../cash/CashMis'
import { dmy } from '@/data/cbrSites'
import { KIND_META, type CashKind } from '@/data/cbr'
import { apiEnabled } from '@/data/opsApi'
import { isoAddDays, kindParam, masterOf, parseKind, toRow, type CashRow } from './cashRows'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { day, inr, onSelect } from '../shared'
import { GridTools, reportLink, useGrid, type Col } from './gridTools'
import { rowTotalOrNull, useCashExtras } from '../cash/extras'
import { Popover } from '@/ds/Popover'
import { SortHeader } from '@/ds/SortHeader'

const PRESETS: [string, number][] = [
  ['Last 7 days', 7],
  ['Last 14 days', 14],
  ['Last 30 days', 30],
]

export const dailyPath = (id: string, isReport: boolean) => reportLink(`/operations/cbr-overview/daily/${id}`, isReport)

export default function Consolidated() {
  return isReportView() ? <HampMis /> : <ConsolidatedRegister />
}

/** MIS & Reports › CBR HAMP: every entry of the chosen master with all its fields. */
function HampMis() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const kind = parseKind(params.get('kind'))
  return (
    <CashMis
      key={kind}
      kind={kind}
      title="CBR HAMP"
      info="Every datewise cash entry with its cash details, upper box, documents, checks and approval. View only."
      file={kind === 'CBR' ? 'cbr-hamp' : 'cbr-hamp-cash-loading'}
      onOpen={(id) => navigate(dailyPath(id, true))}
      onKind={(k) =>
        setParams({ ...(k === 'CBR' ? {} : { kind: kindParam(k) }), ...(params.get('show') ? { show: params.get('show')! } : {}) })
      }
    />
  )
}

function ConsolidatedRegister() {
  const { isReport } = useReportMode()
  const navigate = useNavigate()
  const { values, page, update } = useUrlFilters(['kind', 'site', 'q', 'from', 'to'] as const)
  const [limit, setLimit] = usePageSize(50)
  const kind: CashKind = parseKind(values.kind || null)
  const master = masterOf(kind)
  const records = master.store.use()
  const load = master.loader.use()
  const m = KIND_META[kind]
  const extras = useCashExtras(kind) // EOD Time (CBR Time / Loading Time) saved with the form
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
  const all = useMemo(() => siteRecs.map(toRow), [siteRecs])
  const dates = all.map((r) => r.date).sort()
  const minDate = dates[0] ?? ''
  const maxDate = dates[dates.length - 1] ?? ''

  const gridOf = (r: CashRow, key: string) => rowTotalOrNull(extras[r.id]?.cashDetails, key)
  const cols: Col<CashRow>[] = useMemo(
    () => [
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        text: (r) => dmy(r.date),
        sortValue: (r) => r.date,
        cell: (r) => (
          <Link to={dailyPath(r.id, isReport)} className="font-medium whitespace-nowrap text-brand-700 hover:underline">
            {day(r.date)}
          </Link>
        ),
      },
      { key: 'atmId', label: 'ATM ID', filterable: true, sortable: true, text: (r) => r.atmId, cell: (r) => <SiteRef id={r.atmId} /> },
      { key: 'franchiseName', label: 'MF Name', filterable: true, sortable: true, text: (r) => r.franchiseName },
      { key: 'indentNo', label: 'Indent No', filterable: true, sortable: true, text: (r) => extras[r.id]?.withdrawalIndent ?? '' },
      {
        key: 'eodTime',
        label: 'EOD Time',
        align: 'right',
        filterable: true,
        sortable: true,
        text: (r) => extras[r.id]?.eodTime ?? '',
        cell: (r) => (
          <span className="whitespace-nowrap tabular-nums">{extras[r.id]?.eodTime || <span className="text-muted">—</span>}</span>
        ),
      },
      // client 14.12.2026: Sumit's datewise CBR columns, the same as the CBR register (values from the cash grid)
      ...(
        [
          ['opening', 'Opening Balance', (r: CashRow) => gridOf(r, 'opening') ?? (r.kind === 'Cash Loading' ? r.openingBalance : null)],
          ['dispense', 'Dispense', (r: CashRow) => gridOf(r, 'dispensed')],
          ['purge', 'Purge Bin', (r: CashRow) => gridOf(r, 'purge')],
          ['overage', 'Overage', (r: CashRow) => gridOf(r, 'overage')],
          ['shortage', 'Shortage', (r: CashRow) => gridOf(r, 'shortage')],
          ['physical', 'Physical Cash', (r: CashRow) => gridOf(r, 'physical')],
          ['loading', 'Loading', (r: CashRow) => gridOf(r, r.kind === 'Cash Loading' ? 'loading' : 'replenishment') ?? r.amount],
          ['closing', 'Closing Balance', (r: CashRow) => gridOf(r, 'closing')],
        ] as [string, string, (r: CashRow) => number | null][]
      ).map(([key, label, f]): Col<CashRow> => ({
        key,
        label,
        align: 'right',
        sortable: true,
        text: (r) => (f(r) == null ? '' : String(f(r))),
        sortValue: (r) => f(r) ?? -1,
        cell: (r) => <span className="whitespace-nowrap tabular-nums">{inr(f(r))}</span>,
      })),
      {
        key: 'remarks',
        label: 'Remarks',
        sortable: true,
        text: (r) => r.remarks,
        cell: (r) =>
          r.remarks ? <span className="block max-w-72 text-ink-soft">{r.remarks}</span> : <span className="text-muted">—</span>,
      },
      {
        key: 'switch',
        label: 'Switch Balance',
        align: 'right',
        sortable: true,
        text: (r) => String(gridOf(r, 'switch') ?? ''),
        sortValue: (r) => gridOf(r, 'switch') ?? -1,
        cell: (r) => <span className="whitespace-nowrap tabular-nums">{inr(gridOf(r, 'switch'))}</span>,
      },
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
    return s
      ? g.rows.filter((r) =>
          [dmy(r.date), r.date, r.atmId, r.siteId, r.id, r.franchiseName, r.status].some((v) => v.toLowerCase().includes(s)),
        )
      : g.rows
  }, [g.rows, q])

  const rangeLabel = from || to ? `${from ? day(from) : '…'} – ${to ? day(to) : '…'}` : 'Not set'
  const hasFilter = Boolean(q || from || to || g.activeFilters)

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={`Datewise ${kind === 'CBR' ? 'CBR' : 'cash loading'}`}
        singleLine
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'CBR register', to: reportLink('/operations/cbr-register', isReport) },
        ]}
        meta={
          <>
            <Badge tone={kind === 'CBR' ? 'violet' : 'warning'}>{m.funding} only</Badge>
            {isReport ? <Badge tone="info">View-only report</Badge> : null}
          </>
        }
        actions={
          <>
            {
              <Button variant="secondary" size="sm" icon="refresh" onClick={() => void master.loader.reload()}>
                Refresh
              </Button>
            }
          </>
        }
      />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['row', 'rows']}
          view={
            <>
              {/* client 13.12.2026: only the site filter is kept from the old summary box */}
              <Select
                className="w-56! shrink-0"
                value={siteSel?.siteId ?? ''}
                onChange={onSelect((site) => update({ site }))}
                aria-label="Change site"
                title="Change site"
              >
                <option value="">All sites · {siteOptions.length}</option>
                {siteOptions.map((s) => (
                  <option key={s.siteId} value={s.siteId}>
                    ATM {s.atmId} · {s.siteId}
                  </option>
                ))}
              </Select>
            </>
          }
          search={{
            value: q,
            onChange: (v: string) => update({ q: v }, { replace: true }),
            placeholder: 'Search date, ATM / site ID, record, status',
            label: 'Search',
          }}
        >
          <Popover label={`Date range · ${rangeLabel}`} icon="calendar" active={Boolean(from || to)} width={320} align="right">
            {(close) => (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="From">
                    <Input
                      type="date"
                      value={from}
                      min={minDate}
                      max={maxDate}
                      onChange={onSelect((v) => update({ from: v }, { replace: true }))}
                    />
                  </Field>
                  <Field label="To">
                    <Input
                      type="date"
                      value={to}
                      min={minDate}
                      max={maxDate}
                      onChange={onSelect((v) => update({ to: v }, { replace: true }))}
                    />
                  </Field>
                </div>
                {from && to && from > to ? <p className="mt-1.5 text-caption text-danger-700">From date is after To date.</p> : null}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PRESETS.map(([l, n]) => (
                    <Button
                      key={l}
                      size="sm"
                      variant="secondary"
                      disabled={!maxDate}
                      onClick={() => update({ from: isoAddDays(maxDate, -(n - 1)), to: maxDate })}
                    >
                      {l}
                    </Button>
                  ))}
                </div>
                <div className="mt-3 flex justify-between">
                  <Button icon="x" size="sm" variant="secondary" disabled={!from && !to} onClick={() => update({ from: '', to: '' })}>
                    Clear
                  </Button>
                  <Button icon="check" size="sm" variant="secondary" onClick={close}>
                    Done
                  </Button>
                </div>
              </>
            )}
          </Popover>
          {hasFilter ? (
            <Button
              variant="secondary"
              size="sm"
              icon="x"
              className="shrink-0"
              onClick={() => {
                g.setFilters({})
                update({ q: '', from: '', to: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
          <div className="shrink-0">
            <GridTools cols={cols} g={g} />
          </div>
        </ListBar>
        {apiEnabled && load.error && records.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void master.loader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !records.length ? (
          <ErrorState message={load.error} onRetry={() => void master.loader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={apiEnabled && load.loading && !records.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(r: CashRow) => r.id}
            minWidth={1900}
            onRowClick={(r: CashRow) => navigate(dailyPath(r.id, isReport))}
            empty={
              <EmptyState
                icon="search"
                title={records.length ? 'No records in this view' : `No records in the ${m.master} yet`}
                description={
                  records.length
                    ? 'Change the date range, search or column filters.'
                    : `Create one from the ${kind === 'CBR' ? 'CBR' : 'cash loading'} form.`
                }
              />
            }
            columns={[
              {
                key: 'no',
                header: 'S.N.',
                cell: (r: CashRow) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span>,
              },
              ...g.visible.map((c) => ({
                key: c.key,
                align: c.align,
                header: c.sortable ? (
                  <SortHeader label={c.label} dir={g.sort?.key === c.key ? g.sort.dir : null} onSort={() => g.toggleSort(c.key)} />
                ) : (
                  c.label
                ),
                cell: (r: CashRow) => (c.cell ? c.cell(r) : c.text(r) || <span className="text-muted">—</span>),
              })),
            ]}
          />
        )}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
        <div className="flex shrink-0 flex-wrap justify-between gap-2 border-t border-line px-4 py-2 text-caption text-muted">
          <span>
            Live from the {m.master} · {siteSel ? `Site-level report · ${siteSel.siteId}` : 'All sites'}
          </span>
          <span>
            Amounts in ₹ · {kind === 'Cash Loading' ? 'Balance = Opening + Loading − Withdrawal (provisional)' : `from the ${m.master}`}
          </span>
        </div>
      </Card>
    </div>
  )
}
