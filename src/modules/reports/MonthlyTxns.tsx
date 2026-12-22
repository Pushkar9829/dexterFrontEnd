// Monthly TXNs history (/reports/monthly-txns and /reports/txn-data-report).
// Current app: pages/reports/MonthlyTxnsReport.tsx (no server source there: browser-generated figures).
// API mode: GET /reports/monthly/txns-daily computes the month from Transaction Data (txn_records, records returned for
// correction left out) joined with the Site Master / installation / franchise; months, filters and "no data" come
// from the server. Without a backend the current screen's generated figures stay, behind the "Sample data" banner.
// Kept: Month & Year (required), Site / ATM / Model / Franchisee filters applied by Search, Reset, rows per page
// (10 / 20 / 50 / 100), two rows per ATM (TXN Count / TXN Amount) across every day of the month, CSV / "Excel"
// download (Reports › Export right, guarded), empty state. Applied filters, page and rows per page live in the URL.
import { useMemo, useRef, useState } from 'react'
import { apiEnabled, get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Field, Loading, PageHeader, Pagination, Select } from '@/ds/ui'
import { fmtDay } from '@/lib/format'
import { useToast } from '@/ds/useToast'
import { DownloadMenu, REPORTS_CRUMB, SampleBanner, monthLabel, onSelect, pickLimit, thisMonth, useAppliedFilters } from './shared'
import { dotDate } from '@/data/cbrSites'

type AtmRecord = { sn: number; atmId: string; model: string; cashLiveDate: string; siteId: string; name: string }

const BASE_RECORDS: AtmRecord[] = [
  { sn: 1, atmId: 'ATM-100234', model: 'Garnet Model', cashLiveDate: '12.04.2025', siteId: 'ST-MH-PUN-00124', name: 'Om Sai Enterprises' },
  {
    sn: 2,
    atmId: 'ATM-100235',
    model: 'Sapphire Model',
    cashLiveDate: '15.06.2025',
    siteId: 'ST-KA-BLR-00125',
    name: 'Balaji Financial Services',
  },
  {
    sn: 3,
    atmId: 'ATM-100236',
    model: 'Diamond Model',
    cashLiveDate: '20.08.2025',
    siteId: 'ST-TN-CHN-00126',
    name: 'Shree Ganesh Associates',
  },
  {
    sn: 4,
    atmId: 'ATM-100237',
    model: 'Platinum Model',
    cashLiveDate: '05.09.2025',
    siteId: 'ST-DL-DEL-00127',
    name: 'Apex Logistics & Fin',
  },
  {
    sn: 5,
    atmId: 'ATM-100238',
    model: 'Garnet Model',
    cashLiveDate: '10.10.2025',
    siteId: 'ST-MH-MUM-00128',
    name: 'Star FinTech Solutions',
  },
  {
    sn: 6,
    atmId: 'ATM-100239',
    model: 'Sapphire Model',
    cashLiveDate: '01.11.2025',
    siteId: 'ST-UP-LKO-00129',
    name: 'Avadh Communication',
  },
  {
    sn: 7,
    atmId: 'ATM-100240',
    model: 'Diamond Model',
    cashLiveDate: '18.11.2025',
    siteId: 'ST-GJ-AHM-00130',
    name: 'Sardar Patel Digital Hub',
  },
  {
    sn: 8,
    atmId: 'ATM-100241',
    model: 'Platinum Model',
    cashLiveDate: '25.12.2025',
    siteId: 'ST-RJ-JAI-00131',
    name: 'Marwar Financial Center',
  },
  { sn: 9, atmId: 'ATM-100242', model: 'Garnet Model', cashLiveDate: '14.01.2026', siteId: 'ST-WB-KOL-00132', name: 'Howrah ATM Services' },
  { sn: 10, atmId: 'ATM-100243', model: 'Sapphire Model', cashLiveDate: '28.02.2026', siteId: 'ST-MP-IND-00133', name: 'Malwa Cash Point' },
]

const MONTH_YEAR_OPTIONS = [
  { label: 'May 2025', month: 4, year: 2025 },
  { label: 'June 2025', month: 5, year: 2025 },
  { label: 'July 2025', month: 6, year: 2025 },
  { label: 'August 2025', month: 7, year: 2025 },
  { label: 'September 2025', month: 8, year: 2025 },
  { label: 'October 2025', month: 9, year: 2025 },
  { label: 'November 2025', month: 10, year: 2025 },
  { label: 'December 2025', month: 11, year: 2025 },
  { label: 'January 2026', month: 0, year: 2026 },
  { label: 'February 2026', month: 1, year: 2026 },
  { label: 'March 2026', month: 2, year: 2026 },
  { label: 'April 2026', month: 3, year: 2026 },
  { label: 'May 2026', month: 4, year: 2026 },
  { label: 'October 2026', month: 9, year: 2026 },
  { label: 'November 2026', month: 10, year: 2026 },
]
const DEFAULT_MONTH = 'May 2025'
const LIMITS = [10, 20, 50, 100]

/** Same deterministic sample figures as the current screen. */
function dailyTxn(atmId: string, day: number, monthIndex: number, year: number) {
  const seed = atmId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) + (year % 100)
  const weekend = (day + monthIndex * 2) % 7 === 0 || (day + monthIndex * 2) % 7 === 6
  const count = 85 + ((seed * 17 + day * 13) % 95) + (weekend ? 35 : 0)
  const avg = 2800 + ((seed * 7 + day * 23) % 800)
  return { count: count.toString(), amount: (count * avg).toLocaleString('en-IN') }
}

const DEFAULTS = { month: DEFAULT_MONTH, site: '', atm: '', model: '', fr: '' }
type Draft = typeof DEFAULTS
const uniq = (key: keyof AtmRecord) => [...new Set(BASE_RECORDS.map((r) => String(r[key])))].sort()
const SITE_OPTIONS = uniq('siteId')
const ATM_OPTIONS = uniq('atmId')
const MODEL_OPTIONS = uniq('model')
const FR_OPTIONS = uniq('name')

export default function MonthlyTxns() {
  return apiEnabled ? <ServerMonthlyTxns /> : <SampleMonthlyTxns />
}

function SampleMonthlyTxns() {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const { values: applied, page, limitRaw, write } = useAppliedFilters(DEFAULTS)
  const limit = pickLimit(limitRaw, LIMITS, 20)
  const [draft, setDraft] = useState<Draft>(applied)
  const monthRef = useRef<HTMLDivElement>(null)
  const set = (k: keyof Draft) => onSelect((v) => setDraft((d) => ({ ...d, [k]: v })))

  const cfg = MONTH_YEAR_OPTIONS.find((m) => m.label === applied.month) ?? MONTH_YEAR_OPTIONS[0]
  const dates = useMemo(() => {
    const days = new Date(cfg.year, cfg.month + 1, 0).getDate()
    const mm = String(cfg.month + 1).padStart(2, '0')
    return Array.from({ length: days }, (_, i) => `${String(i + 1).padStart(2, '0')}.${mm}.${cfg.year}`)
  }, [cfg])

  const filtered = useMemo(
    () =>
      BASE_RECORDS.filter(
        (r) =>
          (!applied.site || r.siteId === applied.site) &&
          (!applied.atm || r.atmId === applied.atm) &&
          (!applied.model || r.model === applied.model) &&
          (!applied.fr || r.name === applied.fr),
      ),
    [applied.site, applied.atm, applied.model, applied.fr],
  )
  const pages = Math.max(1, Math.ceil(filtered.length / limit))
  const current = Math.min(page, pages)
  const start = (current - 1) * limit
  const visible = filtered.slice(start, start + limit)

  const search = () => {
    write({ ...draft })
    toast.info('Filters applied to monthly TXN report')
  }
  const reset = () => {
    setDraft(DEFAULTS)
    write({ ...DEFAULTS })
    toast.info('Filters reset to default')
  }

  const exportCsv = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    if (!filtered.length) {
      toast.info('No records to export')
      return
    }
    const headers = ['S.N.', 'ATM ID', 'Model', 'Cash Live Date', 'Site ID', 'Name', 'Particulars', ...dates]
    const rows: string[][] = []
    filtered.forEach((rec, idx) => {
      const base = [String(idx + 1), rec.atmId, rec.model, rec.cashLiveDate, rec.siteId, rec.name]
      const vals = dates.map((_, d) => dailyTxn(rec.atmId, d + 1, cfg.month, cfg.year))
      rows.push([...base, 'TXN Count', ...vals.map((v) => v.count)])
      rows.push([...base, 'TXN Amount', ...vals.map((v) => v.amount)])
    })
    downloadCsv(`Monthly_TXNs_Report_${cfg.label.replace(/\s+/g, '_')}`, headers, rows)
    toast.success(`Exported Monthly TXN Report (${cfg.label}) to CSV`)
  }

  const th = 'border-r border-b border-brand-100 bg-brand-50 px-3 py-2 text-caption font-semibold whitespace-nowrap text-brand-800'
  const td = 'border-r border-b border-line px-3 py-2 whitespace-nowrap'

  return (
    <div className="pb-6">
      <PageHeader
        title="Monthly TXNs History"
        breadcrumbs={[REPORTS_CRUMB, { label: 'TXN Data Report' }]}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="filter" onClick={() => monthRef.current?.querySelector('select')?.focus()}>
              Add filter option
            </Button>
            {allowRep('Export') ? (
              <DownloadMenu
                items={[
                  { label: 'Export CSV', icon: 'fileText', onClick: exportCsv },
                  { label: 'Export Excel', icon: 'file', onClick: exportCsv },
                ]}
              />
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-body text-muted">View transaction count and amount for each ATM with date-wise details.</p>
      <SampleBanner>
        The ATM list and the daily TXN count / amount are generated in the browser. There is no server source for this report yet; do not
        use these figures.
      </SampleBanner>

      <Card className="mb-3 p-4">
        <p className="mb-3 text-body text-muted">Use these filters to generate the monthly TXN report.</p>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <div ref={monthRef}>
            <Field label="Month & Year" required>
              <Select value={draft.month} onChange={set('month')} aria-label="Month & Year">
                {MONTH_YEAR_OPTIONS.map((o) => (
                  <option key={o.label}>{o.label}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Site ID">
            <Select value={draft.site} onChange={set('site')} aria-label="Site ID">
              <option value="">All Sites</option>
              {SITE_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={set('atm')} aria-label="ATM ID">
              <option value="">All ATM</option>
              {ATM_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Model">
            <Select value={draft.model} onChange={set('model')} aria-label="Model">
              <option value="">All Models</option>
              {MODEL_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Franchisee Name">
            <Select value={draft.fr} onChange={set('fr')} aria-label="Franchisee Name">
              <option value="">All Franchisee</option>
              {FR_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="edit-outline" size="sm" icon="refresh" onClick={reset}>
            Reset
          </Button>
          <Button size="sm" icon="search" onClick={search}>
            Search
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-body font-semibold text-ink">TXN Data Report - {cfg.label}</h2>
          <span className="text-label text-muted">
            Total Records: <b className="text-ink tabular-nums">{filtered.length}</b>
          </span>
        </div>
        {visible.length === 0 ? (
          <EmptyState icon="search" title="No transaction records found matching your filters." />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-label" style={{ minWidth: 900 + dates.length * 85 }}>
              <thead>
                <tr className="text-center">
                  <th className={th}>S.N.</th>
                  <th className={th}>ATM ID</th>
                  <th className={th}>Model</th>
                  <th className={th}>Cash Live Date</th>
                  <th className={th}>Site ID</th>
                  <th className={`${th} text-left`}>Name</th>
                  <th className={`${th} text-left`}>Particulars</th>
                  {dates.map((d) => (
                    <th key={d} className={th}>
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.flatMap((rec, i) => {
                  const vals = dates.map((_, d) => dailyTxn(rec.atmId, d + 1, cfg.month, cfg.year))
                  return [
                    <tr key={rec.atmId} className="hover:bg-brand-50/30">
                      <td rowSpan={2} className={`${td} text-center text-muted tabular-nums`}>
                        {start + i + 1}
                      </td>
                      <td rowSpan={2} className={`${td} text-center font-medium tabular-nums`}>
                        {rec.atmId}
                      </td>
                      <td rowSpan={2} className={`${td} text-center`}>
                        {rec.model}
                      </td>
                      <td rowSpan={2} className={`${td} text-center tabular-nums`}>
                        {fmtDay(rec.cashLiveDate)}
                      </td>
                      <td rowSpan={2} className={`${td} text-center text-brand-700 tabular-nums`}>
                        {rec.siteId}
                      </td>
                      <td rowSpan={2} className={td}>
                        {rec.name}
                      </td>
                      <td className={`${td} bg-sunken font-medium`}>TXN Count</td>
                      {vals.map((v, d) => (
                        <td key={d} className={`${td} text-center tabular-nums`}>
                          {v.count}
                        </td>
                      ))}
                    </tr>,
                    <tr key={`${rec.atmId}-amt`} className="hover:bg-brand-50/30">
                      <td className={`${td} bg-sunken font-medium`}>TXN Amount</td>
                      {vals.map((v, d) => (
                        <td key={d} className={`${td} text-center text-caption text-ink-soft tabular-nums`}>
                          {v.amount}
                        </td>
                      ))}
                    </tr>,
                  ]
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={current}
          limit={limit}
          total={filtered.length}
          limits={LIMITS}
          onPage={(p: number) => write({ page: p })}
          onLimit={(n: number) => write({ limit: n })}
        />
      </Card>
    </div>
  )
}

// ── API mode: computed on the server from Transaction Data ─────────────────────────────────────────
type TxnRow = {
  atmId: string
  siteId: string
  frId: string
  franchiseName: string
  model: string
  cashLiveDate: string
  counts: (number | null)[]
  amountsPaise: (number | null)[]
  totalCount: number
  totalAmountPaise: number
  days: number
  unverifiedDays: number
}
type TxnOut = {
  month: string
  days: string[]
  available: boolean
  months: string[]
  options: { sites: string[]; atms: string[]; models: string[]; franchises: { frId: string; name: string }[] }
  rows: TxnRow[]
  totals: { atms: number; txnCount: number; amountPaise: number; unverifiedDays: number }
}
const rupees = (paise: number | null) => (paise === null ? '' : (paise / 100).toLocaleString('en-IN'))
const SERVER_DEFAULTS = { month: '', site: '', atm: '', model: '', fr: '' }
type ServerDraft = typeof SERVER_DEFAULTS

function ServerMonthlyTxns() {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const { values: applied, page, limitRaw, write } = useAppliedFilters(SERVER_DEFAULTS)
  const limit = pickLimit(limitRaw, LIMITS, 20)
  const month = applied.month || thisMonth()
  const [draft, setDraft] = useState<ServerDraft>({ ...applied, month })
  const monthRef = useRef<HTMLDivElement>(null)
  const set = (k: keyof ServerDraft) => onSelect((v) => setDraft((d) => ({ ...d, [k]: v })))
  const q = useApi(
    () =>
      get<TxnOut>('/reports/monthly/txns-daily', {
        month,
        siteId: applied.site || undefined,
        atmId: applied.atm || undefined,
        model: applied.model || undefined,
        frId: applied.fr || undefined,
      }),
    [month, applied.site, applied.atm, applied.model, applied.fr],
  )
  const out = q.data
  const months = useMemo(() => [...new Set([thisMonth(), month, ...(out?.months ?? [])])].sort().reverse(), [out?.months, month])
  const rows = out?.rows ?? []
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const current = Math.min(page, pages)
  const start = (current - 1) * limit
  const visible = rows.slice(start, start + limit)
  const dates = (out?.days ?? []).map(dotDate)
  const label = monthLabel(month)

  const search = () => write({ ...draft })
  const reset = () => {
    const d = { ...SERVER_DEFAULTS, month: thisMonth() }
    setDraft(d)
    write({ ...SERVER_DEFAULTS })
  }
  const exportCsv = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    if (!rows.length) return toast.info('No records to export')
    const headers = ['S.N.', 'ATM ID', 'Model', 'Cash Live Date', 'Site ID', 'Name', 'Particulars', ...dates]
    const out: string[][] = []
    rows.forEach((r, i) => {
      const base = [String(i + 1), r.atmId, r.model, dotDate(r.cashLiveDate), r.siteId, r.franchiseName]
      out.push([...base, 'TXN Count', ...r.counts.map((c) => (c === null ? '' : String(c)))])
      out.push([...base, 'TXN Amount', ...r.amountsPaise.map(rupees)])
    })
    downloadCsv(`Monthly_TXNs_Report_${label.replace(/\s+/g, '_')}`, headers, out)
    toast.success(`Exported Monthly TXN Report (${label}) to CSV`)
  }
  const th = 'border-r border-b border-brand-100 bg-brand-50 px-3 py-2 text-caption font-semibold whitespace-nowrap text-brand-800'
  const td = 'border-r border-b border-line px-3 py-2 whitespace-nowrap'
  const opt = (xs: string[]) => xs.map((x) => <option key={x}>{x}</option>)

  return (
    <div className="pb-6">
      <PageHeader
        title="Monthly TXNs History"
        breadcrumbs={[REPORTS_CRUMB, { label: 'TXN Data Report' }]}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="filter" onClick={() => monthRef.current?.querySelector('select')?.focus()}>
              Add filter option
            </Button>
            {allowRep('Export') ? (
              <DownloadMenu
                items={[
                  { label: 'Export CSV', icon: 'fileText', onClick: exportCsv },
                  { label: 'Export Excel', icon: 'file', onClick: exportCsv },
                ]}
              />
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-body text-muted">
        Transaction count and amount for each ATM, day by day, from the Transaction Data register.
      </p>
      {out && out.totals.unverifiedDays > 0 ? (
        <Alert tone="info" className="mb-3">
          {out.totals.unverifiedDays} ATM-day{out.totals.unverifiedDays > 1 ? 's are' : ' is'} still pending verification and included
          below. Records returned for correction are left out.
        </Alert>
      ) : null}

      <Card className="mb-3 p-4">
        <p className="mb-3 text-body text-muted">Use these filters to generate the monthly TXN report.</p>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <div ref={monthRef}>
            <Field label="Month & Year" required>
              <Select value={draft.month || month} onChange={set('month')} aria-label="Month & Year">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Site ID">
            <Select value={draft.site} onChange={set('site')} aria-label="Site ID">
              <option value="">All Sites</option>
              {opt(out?.options.sites ?? [])}
            </Select>
          </Field>
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={set('atm')} aria-label="ATM ID">
              <option value="">All ATM</option>
              {opt(out?.options.atms ?? [])}
            </Select>
          </Field>
          <Field label="Model">
            <Select value={draft.model} onChange={set('model')} aria-label="Model">
              <option value="">All Models</option>
              {opt(out?.options.models ?? [])}
            </Select>
          </Field>
          <Field label="Franchisee Name">
            <Select value={draft.fr} onChange={set('fr')} aria-label="Franchisee Name">
              <option value="">All Franchisee</option>
              {(out?.options.franchises ?? []).map((f) => (
                <option key={f.frId} value={f.frId}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="edit-outline" size="sm" icon="refresh" onClick={reset}>
            Reset
          </Button>
          <Button size="sm" icon="search" onClick={search}>
            Search
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-body font-semibold text-ink">TXN Data Report - {label}</h2>
          {out ? (
            <span className="flex flex-wrap items-center gap-3 text-label text-muted">
              <span>
                Total Records: <b className="text-ink tabular-nums">{rows.length}</b>
              </span>
              <span>
                TXNs: <b className="text-ink tabular-nums">{out.totals.txnCount.toLocaleString('en-IN')}</b>
              </span>
              <span>
                Amount: <b className="text-ink tabular-nums">₹{rupees(out.totals.amountPaise)}</b>
              </span>
            </span>
          ) : null}
        </div>
        {q.error ? (
          <ErrorState title="Could not load the monthly TXN report" message={q.error} onRetry={q.reload} />
        ) : !out ? (
          <Loading />
        ) : !out.available ? (
          <EmptyState
            icon="inbox"
            title={`No transaction data for ${label}`}
            description="Nothing has been entered or imported in Transaction Data for this month yet."
          />
        ) : visible.length === 0 ? (
          <EmptyState icon="search" title="No transaction records found matching your filters." />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-label" style={{ minWidth: 900 + dates.length * 85 }}>
              <thead>
                <tr className="text-center">
                  {['S.N.', 'ATM ID', 'Model', 'Cash Live Date', 'Site ID'].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                  <th className={`${th} text-left`}>Name</th>
                  <th className={`${th} text-left`}>Particulars</th>
                  {dates.map((d) => (
                    <th key={d} className={th}>
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.flatMap((r, i) => [
                  <tr key={r.atmId} className="hover:bg-brand-50/30">
                    <td rowSpan={2} className={`${td} text-center text-muted tabular-nums`}>
                      {start + i + 1}
                    </td>
                    <td rowSpan={2} className={`${td} text-center font-medium tabular-nums`}>
                      {r.atmId}
                      {r.unverifiedDays ? (
                        <div className="mt-1">
                          <Badge tone="warning">{r.unverifiedDays} unverified</Badge>
                        </div>
                      ) : null}
                    </td>
                    <td rowSpan={2} className={`${td} text-center`}>
                      {r.model || '-'}
                    </td>
                    <td rowSpan={2} className={`${td} text-center tabular-nums`}>
                      {dotDate(r.cashLiveDate) || '-'}
                    </td>
                    <td rowSpan={2} className={`${td} text-center text-brand-700 tabular-nums`}>
                      {r.siteId}
                    </td>
                    <td rowSpan={2} className={td}>
                      {r.franchiseName}
                    </td>
                    <td className={`${td} bg-sunken font-medium`}>TXN Count</td>
                    {r.counts.map((c, d) => (
                      <td key={d} className={`${td} text-center tabular-nums ${c === null ? 'text-muted' : ''}`}>
                        {c === null ? '-' : c}
                      </td>
                    ))}
                  </tr>,
                  <tr key={`${r.atmId}-amt`} className="hover:bg-brand-50/30">
                    <td className={`${td} bg-sunken font-medium`}>TXN Amount</td>
                    {r.amountsPaise.map((a, d) => (
                      <td key={d} className={`${td} text-center text-caption text-ink-soft tabular-nums`}>
                        {a === null ? '-' : rupees(a)}
                      </td>
                    ))}
                  </tr>,
                ])}
              </tbody>
            </table>
          </div>
        )}
        {out && out.available ? (
          <Pagination
            page={current}
            limit={limit}
            total={rows.length}
            limits={LIMITS}
            onPage={(p: number) => write({ page: p })}
            onLimit={(n: number) => write({ limit: n })}
          />
        ) : null}
      </Card>
    </div>
  )
}
