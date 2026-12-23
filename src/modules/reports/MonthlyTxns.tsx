// Monthly TXNs (/reports/monthly-txns and /reports/txn-data-report). View only: nothing on this page changes data.
// GET /reports/monthly/txns-daily computes the month from Transaction Data (txn_records, records returned for correction
// left out) joined with the Site Master / installation / franchise. Every figure and chart here is worked out from those
// rows, so Analytics and Daily data always agree and both follow the same month, search and filters (kept in the URL).
import { useMemo } from 'react'
import { get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { fmtDay, fromPaise } from '@/lib/format'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { Panel } from '@/ds/Panel'
import { Table } from '@/ds/Table'
import { Tabs } from '@/ds/kit'
import {
  Alert,
  Badge,
  Button,
  CRISP_CARD,
  CRISP_SCOPE,
  Card,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Pagination,
  Segmented,
  Select,
  StatCard,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { dotDate } from '@/data/cbrSites'
import { REPORTS_CRUMB, monthLabel, onSelect, pickLimit, thisMonth, useAppliedFilters } from './shared'
import { ColumnChart, RankBars, shortRupees, type BarPoint, type RankRow } from './charts'

type TxnRow = {
  atmId: string
  siteId: string
  frId: string
  franchiseName: string
  model: string
  cashLiveDate: string
  /** null = nothing entered for that day; 0 = entered with no transactions */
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
}
type Metric = 'count' | 'amount'

const LIMITS = [10, 20, 50, 100]
const DEFAULTS = { month: '', site: '', atm: '', model: '', fr: '', q: '', view: 'analytics', metric: 'count' }
/** after the days: what else the report holds for the ATM (client 23.12.2026: every report shows all its data) */
const AFTER = ['Days Entered', 'Days Not Verified', 'Franchise ID']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const num = (n: number) => Math.round(n).toLocaleString('en-IN')
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0)
const previousMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
const weekdayOf = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7

function searchRows(rows: TxnRow[], q: string) {
  const text = q.trim().toLowerCase()
  return text ? rows.filter((r) => [r.atmId, r.siteId, r.franchiseName].some((v) => v.toLowerCase().includes(text))) : rows
}

/** One line per ATM → one figure per day, null when no ATM has an entry for that day. */
function perDay(rows: TxnRow[], days: string[]) {
  return days.map((date, i) => {
    const entered = rows.filter((r) => r.counts[i] !== null)
    return {
      date,
      atms: entered.length,
      count: entered.length ? sum(entered.map((r) => r.counts[i])) : null,
      amount: entered.length ? sum(entered.map((r) => r.amountsPaise[i])) : null,
    }
  })
}

export default function MonthlyTxns() {
  const toast = useToast()
  const can = useCanIn('Reports')
  const { values: f, page, limitRaw, write } = useAppliedFilters(DEFAULTS)
  const limit = pickLimit(limitRaw, LIMITS, 20)
  const month = f.month || thisMonth()
  const before = previousMonth(month)
  const daily = f.view === 'daily'
  const metric: Metric = f.metric === 'amount' ? 'amount' : 'count'

  const load = (m: string) =>
    get<TxnOut>('/reports/monthly/txns-daily', {
      month: m,
      siteId: f.site || undefined,
      atmId: f.atm || undefined,
      model: f.model || undefined,
      frId: f.fr || undefined,
    })
  const deps = [f.site, f.atm, f.model, f.fr]
  const q = useApi(() => load(month), [month, ...deps])
  const prev = useApi(() => load(before), [before, ...deps])

  const out = q.data
  const allRows = out?.rows
  const rows = useMemo(() => searchRows(allRows ?? [], f.q), [allRows, f.q])
  const prevRows = useMemo(() => searchRows(prev.data?.rows ?? [], f.q), [prev.data, f.q])
  const months = [...new Set([thisMonth(), month, ...(out?.months ?? [])])].sort().reverse()
  const label = monthLabel(month)
  const filterCount = [f.site, f.atm, f.model, f.fr].filter(Boolean).length
  const resetFilters = () => write({ site: '', atm: '', model: '', fr: '' })
  const txns = sum(rows.map((r) => r.totalCount))
  const prevHasTxns = prevRows.some((r) => r.totalCount > 0)

  const exportCsv = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    if (!out || !rows.length) return toast.info('No records to export')
    const headers = [
      'S.N.',
      'ATM ID',
      'Model',
      'Cash Live Date',
      'Site ID',
      'Name',
      'Particulars',
      ...out.days.map(dotDate),
      'Total',
      ...AFTER,
    ]
    const rupees = (paise: number | null) => (paise === null ? '' : (paise / 100).toLocaleString('en-IN'))
    downloadCsv(
      `Monthly_TXNs_Report_${label.replace(/\s+/g, '_')}`,
      headers,
      rows.flatMap((r, i) => {
        const base = [String(i + 1), r.atmId, r.model, dotDate(r.cashLiveDate), r.siteId, r.franchiseName]
        const after = [String(r.days), String(r.unverifiedDays), r.frId]
        return [
          [...base, 'TXN Count', ...r.counts.map((c) => (c === null ? '' : String(c))), String(r.totalCount), ...after],
          [...base, 'TXN Amount', ...r.amountsPaise.map(rupees), rupees(r.totalAmountPaise), ...after],
        ]
      }),
    )
    toast.success(`Exported Monthly TXN Report (${label}) to CSV`)
  }

  const options = (xs: string[] = []) =>
    xs.map((x) => (
      <option key={x} value={x}>
        {x}
      </option>
    ))
  const bar = (
    <ListBar
      count={out ? rows.length : null}
      of={allRows?.length}
      noun={['ATM', 'ATMs']}
      note={out && daily ? `${plural(txns, 'TXN')} · ${fromPaise(sum(rows.map((r) => r.totalAmountPaise)), 'none')}` : undefined}
      loading={q.loading && !!out}
      view={
        <Select className="w-44! shrink-0" value={month} onChange={onSelect((v) => write({ month: v }))} aria-label="Month & Year">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
      }
      search={{ value: f.q, onChange: (v) => write({ q: v }, true), placeholder: 'Search ATM, site, franchisee' }}
    >
      <FiltersButton count={filterCount} onReset={resetFilters}>
        <FilterField label="Site ID">
          <Select value={f.site} onChange={onSelect((v) => write({ site: v }))} aria-label="Site ID">
            <option value="">All sites</option>
            {options(out?.options.sites)}
          </Select>
        </FilterField>
        <FilterField label="ATM ID">
          <Select value={f.atm} onChange={onSelect((v) => write({ atm: v }))} aria-label="ATM ID">
            <option value="">All ATMs</option>
            {options(out?.options.atms)}
          </Select>
        </FilterField>
        <FilterField label="Model">
          <Select value={f.model} onChange={onSelect((v) => write({ model: v }))} aria-label="Model">
            <option value="">All models</option>
            {options(out?.options.models)}
          </Select>
        </FilterField>
        <FilterField label="Franchisee Name">
          <Select value={f.fr} onChange={onSelect((v) => write({ fr: v }))} aria-label="Franchisee Name">
            <option value="">All franchisees</option>
            {(out?.options.franchises ?? []).map((x) => (
              <option key={x.frId} value={x.frId}>
                {x.name}
              </option>
            ))}
          </Select>
        </FilterField>
      </FiltersButton>
      {can('Export') ? (
        <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
          Export CSV
        </Button>
      ) : null}
    </ListBar>
  )

  const showPrevious = prevHasTxns ? (
    <Button variant="brand-outline" size="sm" icon="eye" onClick={() => write({ month: before })}>
      Open {monthLabel(before)}
    </Button>
  ) : null
  const problem = q.error ? (
    <ErrorState title="Could not load the monthly TXN report" message={q.error} onRetry={q.reload} />
  ) : !out ? (
    <Loading />
  ) : !out.available ? (
    <EmptyState
      icon="inbox"
      title={`No transaction data for ${label}`}
      description="Nothing has been entered or imported in Transaction Data for this month yet."
      action={showPrevious}
    />
  ) : !rows.length ? (
    <EmptyState icon="search" title="No ATM matches your search or filters" />
  ) : null

  return (
    <div data-crisp-page data-fill={daily || undefined} className={daily ? 'flex min-h-0 flex-1 flex-col' : `space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Monthly TXNs"
        breadcrumbs={[REPORTS_CRUMB, { label: 'Monthly TXNs' }]}
        info="Transaction count and amount for each ATM, day by day, from the Transaction Data register. View only. A dash means nothing was entered for that day; 0 means the day was entered with no transactions. Days still waiting for verification are included; records returned for correction are left out."
        actions={
          <>
            <Tabs
              chips
              className="!mb-0"
              value={daily ? 'daily' : 'analytics'}
              onChange={(v: string) => write({ view: v })}
              tabs={[
                { value: 'analytics', label: 'Analytics', icon: 'chart' },
                { value: 'daily', label: 'Daily data', icon: 'list' },
              ]}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={() => {
                q.reload()
                prev.reload()
              }}
            >
              Refresh
            </Button>
          </>
        }
      />
      {daily ? (
        <Card className={`flex min-h-0 flex-1 flex-col ${CRISP_CARD}`}>
          {bar}
          {problem ?? (
            <>
              <DailyTable rows={rows.slice((page - 1) * limit, page * limit)} days={out?.days ?? []} from={(page - 1) * limit} />
              <Pagination
                page={page}
                limit={limit}
                total={rows.length}
                limits={LIMITS}
                onPage={(p: number) => write({ page: p })}
                onLimit={(n: number) => write({ limit: n })}
              />
            </>
          )}
        </Card>
      ) : (
        <>
          <Card className="[&>[data-list-bar]]:rounded-[14px]! [&>[data-list-bar]]:border-b-0">{bar}</Card>
          {problem ? (
            <Card>{problem}</Card>
          ) : out ? (
            <>
              {txns === 0 ? (
                <Alert tone="info" title={`No transactions recorded for ${label}`} action={showPrevious}>
                  Every day entered so far has zero transactions.
                </Alert>
              ) : null}
              <Analytics
                rows={rows}
                prevRows={prev.data ? prevRows : null}
                days={out.days}
                month={month}
                before={before}
                metric={metric}
                onMetric={(m) => write({ metric: m })}
                onAtm={(atm) => write({ atm, view: 'daily' })}
                onFranchise={(fr) => write({ fr })}
              />
            </>
          ) : null}
        </>
      )}
    </div>
  )
}

/** Two lines per ATM (count, amount) across every day; the ATM and the line name stay in view while the days scroll. */
function DailyTable({ rows, days, from }: { rows: TxnRow[]; days: string[]; from: number }) {
  const pin = 'sticky z-[5] bg-paper'
  const pinHead = 'sticky! z-20!'
  const [c1, c2, c3] = ['-left-px w-14 min-w-14', 'left-[55px] w-36 min-w-36', 'left-[199px] w-32 min-w-32']
  const edge = 'shadow-[inset_-1px_0_0_#dfe5ee]'
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
      <Table
        dense
        aria-label="Transaction count and amount per ATM and day"
        className="[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10"
      >
        <thead>
          <tr>
            <th className={`${pinHead} ${c1}`}>S.N.</th>
            <th className={`${pinHead} ${c2}`}>ATM ID</th>
            <th>Model</th>
            <th>Cash Live Date</th>
            <th>Site ID</th>
            <th>Name</th>
            <th className={`${pinHead} ${c3} ${edge}`}>Particulars</th>
            {days.map((d) => (
              <th key={d} className="text-right!">
                {dotDate(d)}
              </th>
            ))}
            <th className="text-right!">Total</th>
            {AFTER.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.flatMap((r, i) => [
            <tr key={r.atmId}>
              <td rowSpan={2} className={`${pin} ${c1} text-muted`}>
                {from + i + 1}
              </td>
              <td rowSpan={2} className={`${pin} ${c2} font-medium`}>
                {r.atmId}
                {r.unverifiedDays ? (
                  <div className="mt-0.5">
                    <Badge tone="warning">{r.unverifiedDays} unverified</Badge>
                  </div>
                ) : null}
              </td>
              <td rowSpan={2}>{r.model || '—'}</td>
              <td rowSpan={2} className="whitespace-nowrap">
                {fmtDay(r.cashLiveDate)}
              </td>
              <td rowSpan={2} className="whitespace-nowrap">
                {r.siteId}
              </td>
              <td rowSpan={2} className="min-w-44">
                {r.franchiseName}
              </td>
              <td className={`${pin} ${c3} ${edge} font-medium`}>TXN Count</td>
              {r.counts.map((c, d) => (
                <td key={d} className={`text-right tabular-nums ${c ? '' : 'text-muted'}`}>
                  {c === null ? '—' : num(c)}
                </td>
              ))}
              <td className="text-right font-semibold tabular-nums">{num(r.totalCount)}</td>
              <td rowSpan={2} className="tabular-nums">
                {num(r.days)}
              </td>
              <td rowSpan={2} className="tabular-nums">
                {num(r.unverifiedDays)}
              </td>
              <td rowSpan={2} className="whitespace-nowrap">
                {r.frId}
              </td>
            </tr>,
            <tr key={`${r.atmId}-amt`}>
              <td className={`${pin} ${c3} ${edge} font-medium`}>TXN Amount</td>
              {r.amountsPaise.map((a, d) => (
                <td key={d} className={`text-right whitespace-nowrap tabular-nums ${a ? '' : 'text-muted'}`}>
                  {fromPaise(a)}
                </td>
              ))}
              <td className="text-right font-semibold whitespace-nowrap tabular-nums">{fromPaise(r.totalAmountPaise)}</td>
            </tr>,
          ])}
        </tbody>
      </Table>
    </div>
  )
}

function Analytics({
  rows,
  prevRows,
  days,
  month,
  before,
  metric,
  onMetric,
  onAtm,
  onFranchise,
}: {
  rows: TxnRow[]
  /** null while loading */
  prevRows: TxnRow[] | null
  days: string[]
  month: string
  before: string
  metric: Metric
  onMetric: (m: Metric) => void
  onAtm: (atmId: string) => void
  onFranchise: (frId: string) => void
}) {
  const byCount = metric === 'count'
  const format = byCount ? num : shortRupees
  const what = byCount ? 'transactions' : 'transaction amount'
  const valueOf = (r: TxnRow) => (byCount ? r.totalCount : r.totalAmountPaise)

  const daysData = useMemo(() => perDay(rows, days), [rows, days])
  const txns = sum(rows.map((r) => r.totalCount))
  const amount = sum(rows.map((r) => r.totalAmountPaise))
  const atmDays = sum(daysData.map((d) => d.atms))
  const active = rows.filter((r) => r.totalCount > 0)
  const pending = sum(rows.map((r) => r.unverifiedDays))
  const pendingAtms = rows.filter((r) => r.unverifiedDays > 0).length

  // The running month is compared with the same days of the month before, never with all of it.
  const lastDay = daysData.reduce((last, d, i) => (d.atms ? i + 1 : last), 0)
  const partial = month === thisMonth() && lastDay < days.length
  const versus = (now: number, pick: (r: TxnRow) => (number | null)[]) => {
    if (!prevRows) return 'Comparing…'
    const old = sum(prevRows.map((r) => sum(partial ? pick(r).slice(0, lastDay) : pick(r))))
    const name = partial ? `1 to ${lastDay} ${monthLabel(before)}` : monthLabel(before)
    if (!old) return `No transactions in ${name}`
    const change = Math.round(((now - old) / old) * 100)
    return change === 0 ? `Same as ${name}` : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}% against ${name}`
  }

  const trend: BarPoint[] = daysData.map((d) => ({
    label: String(Number(d.date.slice(8))),
    full: `${WEEKDAYS[weekdayOf(d.date)]}, ${fmtDay(d.date)}`,
    value: byCount ? d.count : d.amount,
    note: d.atms ? `${plural(d.atms, 'ATM')} entered` : undefined,
  }))
  const withData = trend.filter((d) => d.value)
  const best = withData.reduce<BarPoint | null>((a, d) => (!a || (d.value ?? 0) > (a.value ?? 0) ? d : a), null)

  // Average per ATM entered, so a weekday with more ATMs entered does not look busier than it is.
  const weekdays: BarPoint[] = WEEKDAYS.map((label, w) => {
    const same = daysData.filter((d) => weekdayOf(d.date) === w)
    const atms = sum(same.map((d) => d.atms))
    const total = sum(same.map((d) => (byCount ? d.count : d.amount)))
    return { label, full: WEEKDAYS_LONG[w], value: atms ? Math.round(total / atms) : null, note: 'Average per ATM per day' }
  })

  const group = (key: (r: TxnRow) => string, name: (r: TxnRow) => string): RankRow[] => {
    const m = new Map<string, { label: string; value: number; atms: number }>()
    for (const r of rows) {
      const g = m.get(key(r)) ?? { label: name(r), value: 0, atms: 0 }
      m.set(key(r), { ...g, value: g.value + valueOf(r), atms: g.atms + 1 })
    }
    return [...m]
      .map(([k, g]) => ({ key: k, label: g.label, sub: plural(g.atms, 'ATM'), value: g.value }))
      .sort((a, b) => b.value - a.value)
  }
  const models = group(
    (r) => r.model || '-',
    (r) => r.model || 'Model not set',
  )
  const franchises = group(
    (r) => r.frId,
    (r) => r.franchiseName,
  ).filter((r) => r.value > 0)
  const ranked: RankRow[] = active
    .map((r) => ({ key: r.atmId, label: r.atmId, sub: r.franchiseName, value: valueOf(r) }))
    .sort((a, b) => b.value - a.value)
  const idle = rows.length - active.length

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Transactions" value={num(txns)} icon="receipt" hint={versus(txns, (r) => r.counts)} />
        <StatCard label="Transaction amount" value={shortRupees(amount)} icon="banknote" hint={versus(amount, (r) => r.amountsPaise)} />
        <StatCard
          label="ATMs with transactions"
          value={`${num(active.length)} of ${num(rows.length)}`}
          icon="building"
          hint={idle ? `${plural(idle, 'ATM')} entered with none` : 'Every ATM entered had some'}
        />
        <StatCard
          label="Transactions per ATM per day"
          value={atmDays ? (txns / atmDays).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '—'}
          icon="chart"
          hint={`Over ${plural(atmDays, 'ATM day')} entered`}
        />
        <StatCard
          label="Average amount per transaction"
          value={txns ? fromPaise(amount / txns, 'none') : '—'}
          icon="receipt"
          hint="Amount ÷ transactions"
        />
        <StatCard
          label="Waiting for verification"
          value={num(pending)}
          icon="clock"
          tone={pending ? 'warning' : undefined}
          hint={pending ? `ATM days, across ${plural(pendingAtms, 'ATM')}; included here` : 'Every day is verified'}
        />
      </div>

      {txns ? (
        <>
          <Panel
            title={byCount ? 'Transactions per day' : 'Transaction amount per day'}
            icon="chart"
            description={best ? `Busiest: ${best.full}, ${format(best.value ?? 0)}` : undefined}
            action={
              <Segmented
                neutral
                label="Show"
                value={metric}
                onChange={onMetric}
                options={[
                  { value: 'count', label: 'TXN count' },
                  { value: 'amount', label: 'TXN amount' },
                ]}
              />
            }
          >
            <ColumnChart data={trend} format={format} label={`Total ${what} for each day of ${monthLabel(month)}`} />
          </Panel>

          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="By day of the week" icon="calendar" description={`Average ${what} per ATM`}>
              <ColumnChart data={weekdays} format={format} height={200} label={`Average ${what} per ATM for each day of the week`} />
            </Panel>
            <Panel title="By model" icon="layers" description={`Total ${what}`}>
              <RankBars rows={models} format={format} />
            </Panel>
            <Panel title="Top 10 ATMs" icon="trendingUp" description={`Highest ${what}`}>
              <RankBars
                rows={ranked.slice(0, 10)}
                format={format}
                onPick={onAtm}
                pickHint="See its daily data"
                empty="No transactions this month"
              />
            </Panel>
            <Panel title="Lowest 10 ATMs" icon="list" description={idle ? `${plural(idle, 'ATM')} with none not shown` : `Lowest ${what}`}>
              <RankBars
                rows={ranked.slice(-10).reverse()}
                format={format}
                onPick={onAtm}
                pickHint="See its daily data"
                empty="No transactions this month"
              />
            </Panel>
            <Panel title="Top 10 franchisees" icon="users" description={`Highest ${what}`} className="lg:col-span-2">
              <RankBars
                rows={franchises.slice(0, 10)}
                format={format}
                onPick={onFranchise}
                pickHint="Show only this franchisee"
                empty="No transactions this month"
              />
            </Panel>
          </div>
        </>
      ) : null}
    </>
  )
}
