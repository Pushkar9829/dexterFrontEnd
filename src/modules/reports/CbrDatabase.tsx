import { CRISP_CARD, CRISP_SCOPE } from '@/ds/ui'
// MIS & Reports › CBR database (/reports/cbr-database), client UAT 15.12.2026: the stored CBR entries as a view-only
// database in the client's Excel format. One row per ATM per CBR entry per denomination (2000, 500, 200, 100), then
// a TOTAL row per entry. Counts are note counts; Amount = count × denomination; TOTAL sums counts and amounts. The
// entry-level fields (Remark, Issued Indent, Withdrawal Indent, Loaded Amount, Cash in Hand) sit on the TOTAL row.
// Source: the CBR master (GET /cbr/records) and the per-denomination "Cash & Transaction Details" grid stored on the
// same records (cash/extras.ts). Deposit is not captured by the CBR form, so it stays blank. No add / edit / delete:
// View opens the record read-only (report mode); the table downloads as CSV (opens in Excel).

import { Panel } from '@/ds/Panel'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { RankBars } from './charts'
import { ReportAnalytics, distinct, rupees, totalOf, useReportViews } from './ReportAnalytics'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { cbrMaster, type CashRecord } from '@/data/cbr'
import { Alert, Button, Card, EmptyState, ErrorState, Input, Loading, PageHeader, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { CASH_TYPES, rowTotal, useCashExtrasState, type CashDetails, type CashExtras } from '@/modules/operations/cash/extras'
import { statusLabel } from '@/modules/operations/shared'
import { REPORTS_CRUMB, onSelect } from './shared'
import { fmtSheetDay } from '@/lib/format'
import { at } from './MisReport'

/** Client's denomination order. */
const DENOS = [2000, 500, 200, 100] as const
/** [grid row key, count header, amount header] in the client's column order (null key = not captured). */
const QTY: [string | null, string, string][] = [
  ['opening', 'Opening', 'OpeningAmount'],
  ['dispensed', 'Dispense', 'DispenseAmount'],
  ['purge', 'Cash in Purge Bin', 'Cash in Purge Bin Amount'],
  ['cassettes', 'Cash in Cassettes', 'Cash in Cassettes Amount'],
  ['overage', 'Overage', 'OverageAmount'],
  ['shortage', 'Shortage', 'ShortageAmount'],
  ['physical', 'Physical Cash Before Replenishment', 'Physical Cash Before Replenishment Amount'],
  [null, 'Deposit', 'DepositAmount'],
  ['replenishment', 'Loading', 'LoadingAmount'],
  ['closing', 'ClosingBalance', 'ClosingBalanceAmount'],
  ['switch', 'Switch Counter', 'Switch Counter Amount'],
]
const TAIL = ['Remark', 'Issued Indent', 'Withdrawal Indent', 'Loaded Amount (₹)', 'Cash in Hand (₹)'] as const
/** Client 23.12.2026: the report shows everything recorded, so the entry's own details follow the Excel columns on every row. */
const ENTRY: [string, (r: CashRecord) => string][] = [
  ['Site ID', (r) => r.siteId],
  ['Franchise', (r) => r.franchiseName],
  ['Franchise ID', (r) => r.frId],
  ['Site Type', (r) => r.siteType],
  ['Bank', (r) => r.bank],
  ['Record ID', (r) => r.id],
  ['Status', (r) => (r.locked ? 'Approved and locked' : statusLabel(r.status))],
  ['Channel', (r) => r.channel],
  ['Submitted By', (r) => r.trail.submittedBy ?? ''],
  ['Submitted On', (r) => at(r.trail.submittedAt)],
  ['Verified By', (r) => r.trail.verifiedBy ?? ''],
  ['Approved By', (r) => r.trail.approvedBy ?? ''],
  ['Approved On', (r) => at(r.trail.approvedAt)],
]
const HEADERS = [
  'S.N.',
  'ATMId',
  'CBR / EOD Date Time',
  'Demonination',
  ...QTY.flatMap(([, c, a]) => [c, a]),
  ...TAIL,
  ...ENTRY.map(([h]) => h),
]
/** Money figures of Analytics leave out drafts and rejected entries: no cash was loaded for those. */
const real = (r: CashRecord) => r.status !== 'Draft' && r.status !== 'Rejected'

type Num = number | null
type Row = { sn: number; rec: CashRecord; isTotal: boolean; deno: number | null; qty: [Num, Num][]; tail: string[] }

const STATUS_OPTS: [string, string, (r: CashRecord) => boolean][] = [
  ['', 'All entries', () => true],
  ['submitted', 'Submitted entries (no drafts / rejected)', real],
  ['locked', 'Approved and locked', (r) => r.locked],
  ['pending', 'Pending verification / approval', (r) => r.status === 'Pending Verification' || r.status === 'Pending Approval'],
  ['returned', 'Returned for correction', (r) => r.status === 'Returned for Correction'],
]
const FILTERS = ['from', 'to', 'atm', 'fr', 'st'] as const
const EMPTY: Record<(typeof FILTERS)[number], string> = { from: '', to: '', atm: '', fr: '', st: '' }

const dmy = (iso: string) => fmtSheetDay(iso, '')
const fmt = (n: Num) => (n == null ? '-' : n.toLocaleString('en-IN'))
const csv = (n: Num) => (n == null ? '' : String(n))
const colOf = (deno: number) => CASH_TYPES.findIndex((t) => t.value === deno)

/** Denomination rows + TOTAL row of one CBR entry. */
function entryRows(rec: CashRecord, x: CashExtras | undefined, start: number): Row[] {
  const d: CashDetails | undefined = x?.cashDetails
  const count = (key: string | null, deno: number): Num => {
    if (!key) return null
    const v = d?.[key]?.[colOf(deno)]
    return v == null ? null : v
  }
  const out: Row[] = DENOS.map((deno, i) => ({
    sn: start + i,
    rec,
    isTotal: false,
    deno,
    qty: QTY.map(([key]) => {
      const c = count(key, deno)
      return [c, c == null ? null : c * deno] as [Num, Num]
    }),
    tail: ['', '', '', '', ''],
  }))
  const sum = (j: 0 | 1, q: number) => {
    const xs = out.map((r) => r.qty[q][j]).filter((v): v is number => v != null)
    return xs.length ? xs.reduce((s, v) => s + v, 0) : null
  }
  const cashInHand = d?.physical?.some((n) => n != null) ? rowTotal(d, 'physical') : null
  out.push({
    sn: start + DENOS.length,
    rec,
    isTotal: true,
    deno: null,
    qty: QTY.map((_, q) => [sum(0, q), sum(1, q)] as [Num, Num]),
    tail: [
      rec.remarks ?? '',
      rec.dailyIndent ? String(rec.dailyIndent) : '',
      x?.withdrawalIndent ?? '',
      rec.amount ? String(rec.amount) : '',
      cashInHand == null ? '' : String(cashInHand),
    ],
  })
  return out
}

export default function CbrDatabase() {
  const allowRep = useCanIn('Reports')
  const navigate = useNavigate()
  const toast = useToast()
  const list = cbrMaster.store.use()
  const load = cbrMaster.loader.use()
  const xs = useCashExtrasState('CBR')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(50)
  const views = useReportViews()
  const set = (k: (typeof FILTERS)[number]) => onSelect((v) => update({ [k]: v }))

  const opts = useMemo(
    () => ({
      atms: [...new Set(list.map((r) => r.atmId).filter(Boolean))].sort(),
      firms: [...new Map(list.map((r) => [r.frId, r.franchiseName])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    }),
    [list],
  )
  const status = STATUS_OPTS.find(([v]) => v === values.st) ?? STATUS_OPTS[0]
  const entries = useMemo(
    () =>
      list
        .filter(status[2])
        .filter((r) => (!values.from || r.date >= values.from) && (!values.to || r.date <= values.to))
        .filter((r) => !values.atm || r.atmId === values.atm)
        .filter((r) => !values.fr || r.frId === values.fr)
        .sort(
          (a, b) =>
            a.atmId.localeCompare(b.atmId) ||
            a.date.localeCompare(b.date) ||
            (xs.extras[a.id]?.eodTime ?? '').localeCompare(xs.extras[b.id]?.eodTime ?? '') ||
            a.id.localeCompare(b.id),
        ),
    [list, status, values.from, values.to, values.atm, values.fr, xs.extras],
  )
  const rows = useMemo(() => {
    const out: Row[] = []
    for (const rec of entries) out.push(...entryRows(rec, xs.extras[rec.id], out.length + 1))
    return out
  }, [entries, xs.extras])
  const visible = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => values[k])

  const reset = () => update({ ...EMPTY })
  const gridTotal = (r: CashRecord, key: string) => {
    const d = real(r) ? xs.extras[r.id]?.cashDetails : undefined
    return d?.[key]?.some((n) => n != null) ? rowTotal(d, key) : 0
  }
  const loaded = (r: CashRecord) => gridTotal(r, 'replenishment') || (real(r) ? r.amount : 0)
  const notes = (key: string, deno: number) =>
    entries.filter(real).reduce((s, r) => s + (xs.extras[r.id]?.cashDetails?.[key]?.[colOf(deno)] ?? 0) * deno, 0)
  const dateTime = (r: Row) => `${dmy(r.rec.date)}${xs.extras[r.rec.id]?.eodTime ? ` ${xs.extras[r.rec.id]?.eodTime}` : ''}`
  const exportFile = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      `cbr-database-${values.from || 'all'}-${values.to || 'all'}`,
      HEADERS,
      rows.map((r) => [
        String(r.sn),
        r.rec.atmId,
        r.isTotal ? 'TOTAL' : dateTime(r),
        r.isTotal ? '' : String(r.deno),
        ...r.qty.flatMap(([c, a]) => [csv(c), csv(a)]),
        ...r.tail,
        ...ENTRY.map(([, f]) => f(r.rec)),
      ]),
    )
    toast.success(`CBR database downloaded (${entries.length} entries, ${rows.length} rows)`)
  }

  const th =
    'sticky top-0 z-10 border-r border-b border-line bg-brand-50 px-3 py-2 text-center text-caption font-semibold whitespace-nowrap text-brand-700'
  const td = 'border-r border-b border-line px-3 py-1.5 whitespace-nowrap tabular-nums'
  const busy = (load.loading && !list.length) || (!xs.loaded && !xs.error)

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="CBR database"
        singleLine
        info="Every CBR entry per ATM and denomination: four note rows and a TOTAL row per entry. View only: entries are made and approved in Operations."
        breadcrumbs={[REPORTS_CRUMB, { label: 'CBR database' }]}
        actions={
          <>
            {views.tabs}
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void cbrMaster.loader.reload()}>
              Refresh
            </Button>
          </>
        }
      />

      {xs.error ? (
        <Alert tone="warning" className="mb-3 shrink-0">
          Could not load the denomination details of the CBR entries ({xs.error}). Counts show as “-”.
        </Alert>
      ) : null}

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={entries.length}
          noun={['entry', 'entries']}
          note={views.analytics ? undefined : `${rows.length.toLocaleString('en-IN')} rows`}
          view={
            <Select className="w-72! shrink-0" value={values.st} onChange={set('st')} aria-label="Entries">
              {STATUS_OPTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          }
        >
          <FiltersButton
            cols={2}
            count={[values.from, values.to, values.atm, values.fr].filter(Boolean).length}
            onReset={() => update({ from: '', to: '', atm: '', fr: '' })}
          >
            <FilterField label="From date">
              <Input type="date" value={values.from} max={values.to || undefined} onChange={set('from')} aria-label="From date" />
            </FilterField>
            <FilterField label="To date">
              <Input type="date" value={values.to} min={values.from || undefined} onChange={set('to')} aria-label="To date" />
            </FilterField>
            <FilterField label="ATM ID">
              <Select value={values.atm} onChange={set('atm')} aria-label="ATM ID">
                <option value="">All ATMs</option>
                {opts.atms.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchise">
              <Select value={values.fr} onChange={set('fr')} aria-label="Franchise">
                <option value="">All franchises</option>
                {opts.firms.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name === id ? id : `${name} (${id})`}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {allowRep('Export') && rows.length ? (
            <Button className="shrink-0" variant="secondary" size="sm" icon="download" onClick={exportFile}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {views.analytics && !load.error ? (
          <ReportAnalytics
            rows={entries}
            noun={['entry', 'entries']}
            loading={busy}
            date={(r) => r.date}
            sum={loaded}
            trend="Cash loaded"
            facts={[
              { label: 'CBR entries', value: entries.length.toLocaleString('en-IN'), icon: 'database' },
              { label: 'Cash loaded', value: totalOf(entries, loaded), icon: 'banknote' },
              { label: 'Dispensed', value: totalOf(entries, (r) => gridTotal(r, 'dispensed')), icon: 'wallet' },
              { label: 'Shortage', value: totalOf(entries, (r) => gridTotal(r, 'shortage')), icon: 'alertTriangle', tone: 'warning' },
              { label: 'Overage', value: totalOf(entries, (r) => gridTotal(r, 'overage')), icon: 'trendingUp' },
              { label: 'ATMs', value: distinct(entries, (r) => r.atmId), icon: 'atm' },
            ]}
            groups={[
              { title: 'Cash loaded by ATM', icon: 'atm', by: (r) => r.atmId, sum: loaded, pick: (atm) => views.records({ atm }) },
              { title: 'Cash loaded by franchise', icon: 'users', by: (r) => r.franchiseName, sum: loaded },
              {
                title: 'Shortage by ATM',
                icon: 'alertTriangle',
                by: (r) => r.atmId,
                sum: (r) => gridTotal(r, 'shortage'),
                pick: (atm) => views.records({ atm }),
              },
              { title: 'Entries by status', icon: 'listChecks', by: (r) => statusLabel(r.status) },
            ]}
          >
            {(['replenishment', 'dispensed'] as const).map((key) => (
              <Panel key={key} title={key === 'dispensed' ? 'Dispensed by note' : 'Loaded by note'} icon="banknote">
                <RankBars rows={DENOS.map((d) => ({ key: String(d), label: `₹${d}`, value: notes(key, d) }))} format={rupees} />
              </Panel>
            ))}
          </ReportAnalytics>
        ) : (
          <>
            {load.error && !list.length ? (
              <ErrorState message={`Could not load the CBR master: ${load.error}`} onRetry={() => void cbrMaster.loader.reload()} />
            ) : busy ? (
              <Loading label="Loading CBR entries…" />
            ) : visible.length === 0 ? (
              <EmptyState
                icon={filtered ? 'search' : 'database'}
                title={filtered ? 'No CBR entries match your filters.' : 'No CBR entries yet'}
                action={
                  filtered ? (
                    <Button variant="edit-outline" size="sm" onClick={reset}>
                      Reset filters
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
                <table className="pin-sn-id w-full border-separate border-spacing-0 text-label" style={{ minWidth: 5400 }}>
                  <thead>
                    <tr>
                      {HEADERS.map((h) => (
                        <th key={h} className={th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr
                        key={`${r.rec.id}-${r.deno ?? 'total'}`}
                        className={r.isTotal ? 'bg-warning-50 font-semibold text-ink' : 'hover:bg-brand-50/30'}
                      >
                        <td className={`${td} text-center`}>{r.sn}</td>
                        <td className={`${td} text-center`}>
                          <button
                            type="button"
                            className="font-medium text-brand-700 hover:underline"
                            title={`View ${r.rec.id} (${r.rec.locked ? 'approved and locked' : statusLabel(r.rec.status)})`}
                            onClick={() => navigate(`/operations/cbr-register?record=${encodeURIComponent(r.rec.id)}&source=report`)}
                          >
                            {r.rec.atmId}
                          </button>
                        </td>
                        <td className={`${td} text-center`}>{r.isTotal ? 'TOTAL' : dateTime(r)}</td>
                        <td className={`${td} text-center`}>{r.isTotal ? '-' : r.deno}</td>
                        {r.qty.flatMap(([c, a], q) => [
                          <td key={`c${q}`} className={`${td} text-right`}>
                            {fmt(c)}
                          </td>,
                          <td key={`a${q}`} className={`${td} text-right`}>
                            {fmt(a)}
                          </td>,
                        ])}
                        <td className={`${td} max-w-[14rem] truncate text-left`} title={r.tail[0]}>
                          {r.tail[0] || '-'}
                        </td>
                        {r.tail.slice(1).map((v, i) => (
                          <td key={i} className={`${td} ${i === 1 ? 'text-center' : 'text-right'}`}>
                            {v === '' ? '-' : i === 1 ? v : Number(v).toLocaleString('en-IN')}
                          </td>
                        ))}
                        {ENTRY.map(([h, f]) => (
                          <td key={h} className={`${td} max-w-[16rem] truncate text-left font-normal`} title={f(r.rec)}>
                            {f(r.rec) || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rows.length > 0 ? (
              <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </>
        )}
      </Card>
    </div>
  )
}
