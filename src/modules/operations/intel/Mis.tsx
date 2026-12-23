// Operations MIS & reports (`/operations/mis`): three summary charts and the four report categories with their
// detailed reports. Same report definitions (misReports.ts), same sources, same rights ("MIS & Reports › View",
// "Export"; each report needs View on its own module) and the same server CSV export for the audited reports.
// Category, report, filters, page and rows per page live in the URL. API mode: reports the server builds (approved /
// locked data, server pagination, CSV + Excel export) render through ServerMisReport.
import { useMemo, useState } from 'react'
import { NAV, matchLink } from '@/shell/nav'
import { apiEnabled } from '@/lib/api'
import { downloadAuthed } from '@/data/docsApi'
import { downloadCsv } from '@/lib/export'
import { opsCan } from './opsData'
import { CATEGORIES, REPORTS, type Cell as RCell, type ReportDef, type Row } from './misReports'
import { CBR_SITES, EOD_DATES, PENDING_CASH, toIso, uploadKey, useOpsSources, type OpsSources } from './sources'
import { Alert, Button, EmptyState, Input, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton, FilterText } from '@/modules/setup/workflow/shared'
import { onSelect } from '../shared'
import { AccessDenied, IntelFrame, Panel, useOpsRights } from './common'
import { ServerMisReport, serverReportKey } from './ServerMisReport'
import { todayIso, fmtDay } from '@/lib/format'
import { Table } from '@/ds/Table'

/** Reports the backend can export itself (audited, full data set): GET /ops-intel/mis/reports/:key?format=csv. */
const SERVER_CSV = new Set(['txn', 'field-dispute', 'chargeback', 'complaint', 'wla', 'tds', 'postal-in', 'postal-out', 'task'])
/** Reports built on the generated cash loading daily sheet (cashLoadingRegisterStore), which has no server source. */
const SAMPLE_REPORTS = new Set(['cl-register'])

const COLORS = { navy: '#243d8f', amber: '#d97706', teal: '#0f766e', violet: '#7c3aed' }
const fmtCell = (v: RCell, money?: boolean) =>
  typeof v === 'number'
    ? money
      ? `₹${v.toLocaleString('en-IN')}`
      : v.toLocaleString('en-IN')
    : /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? fmtDay(v)
      : v || '—'

// ── Charts (plain SVG / CSS, no chart library) ──
type Series = { key: string; label: string; color: string }
function Legend({ series }: { series: Series[] }) {
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-3 text-caption text-muted">
      {series.map((s) => (
        <span key={s.key} className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  )
}
function Bars({
  data,
  label,
  series,
  stacked,
}: {
  data: Record<string, number | string>[]
  label: string
  series: Series[]
  stacked?: boolean
}) {
  const total = (d: Record<string, number | string>) => series.reduce((a, s) => a + Number(d[s.key] || 0), 0)
  const max = Math.max(1, ...data.map((d) => (stacked ? total(d) : Math.max(...series.map((s) => Number(d[s.key] || 0))))))
  if (!data.length) return <p className="py-16 text-center text-body text-muted">No records yet.</p>
  return (
    <div>
      <div className="flex h-44 items-end gap-1.5 border-b border-line">
        {data.map((d) => (
          <div
            key={String(d[label])}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            title={`${d[label]}: ${series.map((s) => `${s.label} ${d[s.key]}`).join(' · ')}`}
          >
            {stacked ? (
              <div
                className="flex w-full max-w-8 flex-col-reverse overflow-hidden rounded-t"
                style={{ height: `${(total(d) / max) * 100}%` }}
              >
                {series.map((s) => (
                  <div key={s.key} style={{ background: s.color, height: total(d) ? `${(Number(d[s.key] || 0) / total(d)) * 100}%` : 0 }} />
                ))}
              </div>
            ) : (
              <div className="flex h-full w-full items-end justify-center gap-0.5">
                {series.map((s) => (
                  <div
                    key={s.key}
                    className="w-full max-w-4 rounded-t"
                    style={{ background: s.color, height: `${(Number(d[s.key] || 0) / max) * 100}%` }}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {data.map((d) => (
          <span key={String(d[label])} className="min-w-0 flex-1 truncate text-center text-caption text-muted">
            {d[label]}
          </span>
        ))}
      </div>
      <Legend series={series} />
    </div>
  )
}
function Donut({ data }: { data: { name: string; value: number; color: string }[] }) {
  const total = data.reduce((a, d) => a + d.value, 0)
  const r = 60
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 160 160" className="h-40 w-40" role="img" aria-label={data.map((d) => `${d.name} ${d.value}`).join(', ')}>
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--color-sunken, #eef1f6)" strokeWidth="22" />
        {total
          ? data.map((d) => {
              const len = (d.value / total) * c
              const el = (
                <circle
                  key={d.name}
                  cx="80"
                  cy="80"
                  r={r}
                  fill="none"
                  stroke={d.color}
                  strokeWidth="22"
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 80 80)"
                />
              )
              offset += len
              return el
            })
          : null}
        <text x="80" y="86" textAnchor="middle" className="fill-current text-page font-semibold">
          {total}
        </text>
      </svg>
      <div className="mt-2 flex flex-wrap justify-center gap-3 text-caption text-muted">
        {data.map((d) => (
          <span key={d.name} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color }} />
            {d.name} <b className="text-ink">{d.value}</b>
          </span>
        ))}
      </div>
    </div>
  )
}

function SubmissionTrend({ s, kind, onKind }: { s: OpsSources; kind: 'CBR' | 'Cash Loading'; onKind: (k: string) => void }) {
  const data = useMemo(() => {
    const m = new Map<string, { date: string; Submitted: number; Pending: number }>()
    const add = (d: string, ok: boolean) => {
      if (!d) return
      const r = m.get(d) ?? { date: d, Submitted: 0, Pending: 0 }
      if (ok) r.Submitted += 1
      else r.Pending += 1
      m.set(d, r)
    }
    if (kind === 'CBR') {
      EOD_DATES.forEach((d) => CBR_SITES.forEach((site) => add(d, !!s.uploads[uploadKey(site.atmId, d)]?.uploaded)))
      s.cbr.forEach((r) => add(toIso(r.date), !(r.status === 'Draft' || r.status === 'Returned for Correction')))
    } else {
      s.cl.forEach((r) => add(toIso(r.date), !(r.status === 'Draft' || r.status === 'Returned for Correction')))
      s.register.forEach((r) => add(toIso(r.date), true))
    }
    return [...m.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-12)
      .map((r) => ({ ...r, date: r.date.slice(5) }))
  }, [s, kind])
  return (
    <Panel
      kind="live"
      title="Daily submission trend"
      sub={
        kind === 'CBR'
          ? 'CBR master + franchise daily CBR uploads (Full Funding)'
          : 'Cash loading master + daily sheet (Self Funding; the daily sheet is sample data)'
      }
      action={
        <Select className="h-7! w-36!" aria-label="Funding source" value={kind} onChange={onSelect(onKind)}>
          <option value="CBR">CBR</option>
          <option value="Cash Loading">Cash loading</option>
        </Select>
      }
    >
      <Bars
        data={data}
        label="date"
        stacked
        series={[
          { key: 'Submitted', label: 'Submitted', color: COLORS.navy },
          { key: 'Pending', label: 'Pending', color: COLORS.amber },
        ]}
      />
    </Panel>
  )
}

function EodPie({ s }: { s: OpsSources }) {
  return (
    <Panel kind="live" title="EOD: type-wise records" sub="EOD master + monthly EOD reconciliation rows">
      <Donut
        data={[
          { name: 'Routine EOD', value: s.eod.filter((r) => r.type === 'Routine').length, color: COLORS.navy },
          { name: 'Cash audit EOD', value: s.eod.filter((r) => r.type === 'Cash Audit').length, color: COLORS.teal },
          { name: 'Monthly EOD', value: s.monthly.length, color: COLORS.violet },
        ]}
      />
    </Panel>
  )
}

const DISPUTE_STAGES = ['New', 'CRM Review', 'Franchise Response', 'Submitted', 'Closed'] as const
type Stage = (typeof DISPUTE_STAGES)[number]
function DisputeBar({ s }: { s: OpsSources }) {
  const data = useMemo(() => {
    const z = () => Object.fromEntries(DISPUTE_STAGES.map((k) => [k, 0])) as Record<Stage, number>
    const field = z()
    const cb = z()
    // Field disputes: status → common dispute stage; chargebacks carry their own stage.
    const ftd = (st: string): Stage =>
      st === 'Draft'
        ? 'New'
        : st === 'Pending Verification' || st === 'Returned for Correction' || st === 'Pending Approval'
          ? 'CRM Review'
          : st === 'Approved' || st === 'In Progress'
            ? 'Submitted'
            : 'Closed'
    s.disputes.forEach((d) => (field[ftd(d.status)] += 1))
    s.chargebacks.forEach((c) => {
      const k = (DISPUTE_STAGES as readonly string[]).includes(c.stage) ? (c.stage as Stage) : 'New'
      cb[k] += 1
    })
    return DISPUTE_STAGES.map((k) => ({ stage: k, Field: field[k], Chargeback: cb[k] }))
  }, [s.disputes, s.chargebacks])
  return (
    <Panel kind="live" title="Dispute: status monitoring" sub="Dispute master (field + chargeback)">
      <Bars
        data={data}
        label="stage"
        series={[
          { key: 'Field', label: 'Field', color: COLORS.navy },
          { key: 'Chargeback', label: 'Chargeback', color: COLORS.teal },
        ]}
      />
    </Panel>
  )
}

// ── Report view ──
const EXTRA_KEYS = [...new Set(REPORTS.flatMap((r) => (r.extra ?? []).map((x) => `x_${x.key}`)))]
const FILTER_KEYS = ['cat', 'report', 'trend', 'q', 'from', 'to', 'month', 'site', 'fr', 'status', 'funding', 'min', ...EXTRA_KEYS] as const
type Values = Record<string, string>
const RESET: Values = Object.fromEntries(
  ['q', 'from', 'to', 'month', 'site', 'fr', 'status', 'funding', 'min', ...EXTRA_KEYS].map((k) => [k, '']),
)
/** Filters kept in the Filters box (search and the mandatory funding model stay in the bar). */
const BOX_KEYS = Object.keys(RESET).filter((k) => k !== 'q' && k !== 'funding')
const distinct = (rows: Row[], k?: string) => (k ? [...new Set(rows.map((r) => String(r[k] ?? '')).filter(Boolean))].sort() : [])

function ReportView({
  def,
  s,
  now,
  values,
  page,
  update,
}: {
  def: ReportDef
  s: OpsSources
  now: number
  values: Values
  page: number
  update: (next: Values & { page?: number }, o?: { replace?: boolean }) => void
}) {
  const toast = useToast()
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const rows = useMemo(() => def.build(s, now), [def, s, now])
  const canExport = opsCan('MIS & Reports', 'Export')
  const needFunding = !!def.fundingFilter && !values.funding
  const filtered = useMemo(() => {
    if (needFunding) return []
    const q = values.q.trim().toLowerCase()
    return rows.filter((r) => {
      if (q && !Object.values(r).some((v) => String(v).toLowerCase().includes(q))) return false
      if (def.date && values.from && String(r[def.date]) < values.from) return false
      if (def.date && values.to && String(r[def.date]) > values.to) return false
      if (def.month && values.month && r[def.month] !== values.month) return false
      if (def.site && values.site && !String(r[def.site]).toLowerCase().includes(values.site.trim().toLowerCase())) return false
      if (def.franchise && values.fr && r[def.franchise] !== values.fr) return false
      if (def.status && values.status && r[def.status] !== values.status) return false
      if (def.fundingFilter && r[def.fundingFilter] !== values.funding) return false
      if (def.amount && values.min && Number(r[def.amount]) < Number(values.min)) return false
      return (def.extra ?? []).every((x) => !values[`x_${x.key}`] || String(r[x.key]) === values[`x_${x.key}`])
    })
  }, [rows, values, def, needFunding])
  const shown = filtered.slice((page - 1) * limit, page * limit)

  const exportCsv = async () => {
    if (apiEnabled && SERVER_CSV.has(def.key)) {
      const q = new URLSearchParams({
        format: 'csv',
        ...(values.from ? { from: values.from } : {}),
        ...(values.to ? { to: values.to } : {}),
        ...(def.fundingFilter && values.funding ? { funding: values.funding } : {}),
      })
      try {
        await downloadAuthed(`/ops-intel/mis/reports/${def.key}?${q}`, `${def.key}.csv`)
        toast.success('Report exported from the server (date and funding filters applied)')
      } catch {
        /* the data layer already showed the error */
      }
      return
    }
    downloadCsv(
      `${def.key}-${todayIso()}`,
      def.cols.map((c) => c.label),
      filtered.map((r) => def.cols.map((c) => String(r[c.key] ?? ''))),
    )
    toast.success(`${filtered.length} rows exported`)
  }

  if (!opsCan(def.module, 'View'))
    return (
      <AccessDenied
        what={def.name}
        reason={`Your role / user permissions have no “View” access to ${def.module}. Reports read only from modules you are authorised for.`}
      />
    )
  const set = (k: string) => onSelect((v) => update({ [k]: v }))
  return (
    <Panel
      kind="live"
      title={def.name}
      flush
      sub={
        <>
          {def.funding ? `Funding model: ${def.funding} only · ` : def.fundingFilter ? 'Funding model filter is mandatory · ' : ''}
          {rows.length.toLocaleString('en-IN')} records
          {(() => {
            // Source register is named, not linked: it lives in its own sidebar group.
            const home = matchLink(NAV, def.link.split('?')[0])
            return home ? (
              <span className="text-muted">
                {' '}
                · from {home.group.title} › {home.link.label}
              </span>
            ) : null
          })()}
        </>
      }
      action={
        <Button
          size="sm"
          variant="secondary"
          icon="download"
          disabled={!canExport || needFunding || !filtered.length}
          onClick={() => void exportCsv()}
          title={canExport ? 'Export to Excel (CSV)' : 'No export permission'}
        >
          Export
        </Button>
      }
    >
      {SAMPLE_REPORTS.has(def.key) ? (
        <Alert tone="warning" className="m-3 mb-0">
          Sample data, not from the server: this daily sheet is the current app's generated demo register (32 rows). Use the cash loading
          report for real records.
        </Alert>
      ) : null}
      <ListBar
        summary={needFunding ? 'Select a funding model' : undefined}
        count={needFunding ? undefined : filtered.length}
        of={rows.length}
        noun={['row', 'rows']}
        view={
          def.fundingFilter ? (
            <Select
              className="w-44! shrink-0"
              invalid={needFunding}
              aria-label="Funding model (mandatory)"
              value={values.funding}
              onChange={set('funding')}
            >
              <option value="">Funding model *</option>
              <option>Full Funding</option>
              <option>Self Funding</option>
            </Select>
          ) : null
        }
        search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search report', label: 'Search' }}
      >
        {def.site || def.date || def.month || def.franchise || def.status || def.extra?.length || def.amount ? (
          <FiltersButton
            cols={2}
            count={BOX_KEYS.filter((k) => values[k]).length}
            onReset={() => update(Object.fromEntries(BOX_KEYS.map((k) => [k, ''])))}
          >
            {def.date ? (
              <>
                <FilterField label="From date">
                  <Input type="date" value={values.from} max={values.to || undefined} onChange={set('from')} aria-label="From date" />
                </FilterField>
                <FilterField label="To date">
                  <Input type="date" value={values.to} min={values.from || undefined} onChange={set('to')} aria-label="To date" />
                </FilterField>
              </>
            ) : null}
            {def.month ? (
              <FilterField label="Month">
                <Select value={values.month} onChange={set('month')} aria-label="Month">
                  <option value="">All months</option>
                  {distinct(rows, def.month).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            {def.site ? (
              <FilterField label="ATM / site">
                <FilterText
                  value={values.site}
                  onCommit={(site) => update({ site }, { replace: true })}
                  placeholder="ATM / site ID"
                  aria-label="ATM / site"
                />
              </FilterField>
            ) : null}
            {def.franchise ? (
              <FilterField label="Franchise">
                <Select value={values.fr} onChange={set('fr')} aria-label="Franchise">
                  <option value="">All franchises</option>
                  {distinct(rows, def.franchise).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            {def.status ? (
              <FilterField label="Status">
                <Select value={values.status} onChange={set('status')} aria-label="Status">
                  <option value="">All statuses</option>
                  {distinct(rows, def.status).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            {def.extra?.map((x) => (
              <FilterField key={x.key} label={x.label}>
                <Select value={values[`x_${x.key}`] ?? ''} onChange={set(`x_${x.key}`)} aria-label={x.label}>
                  <option value="">All</option>
                  {distinct(rows, x.key).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FilterField>
            ))}
            {def.amount ? (
              <FilterField label="Minimum amount (₹)">
                <FilterText
                  value={values.min}
                  onCommit={(min) => update({ min }, { replace: true })}
                  placeholder="Min amount ₹"
                  aria-label="Minimum amount (₹)"
                  type="number"
                  min={0}
                />
              </FilterField>
            ) : null}
          </FiltersButton>
        ) : null}
      </ListBar>
      {needFunding ? (
        <EmptyState
          icon="filter"
          title="Select a funding model"
          description="Select a funding model to load this report. Full Funding (CBR) and Self Funding (cash loading) figures are never shown together."
        />
      ) : (
        <>
          <div className="scrollbar-thin max-h-[60vh] overflow-auto">
            <Table minWidth={Math.max(760, def.cols.length * 120)} className="pin-id">
              <thead>
                <tr>
                  {def.cols.map((c) => (
                    <th key={c.key} className={`sticky top-0 z-10 ${c.num || c.money ? 'text-right' : ''}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={`${(page - 1) * limit + i}-${String(r[def.cols[0].key])}`} className="hover:bg-brand-50/30">
                    {def.cols.map((c) => (
                      <td
                        key={c.key}
                        className={`whitespace-nowrap ${c.num || c.money ? 'text-right tabular-nums' : ''} ${c.money && typeof r[c.key] === 'number' && Number(r[c.key]) < 0 ? 'text-danger-700' : ''}`}
                      >
                        {fmtCell(r[c.key] ?? '', c.money)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
            {shown.length === 0 ? (
              <EmptyState icon="search" title="No records match the filters" description="Try resetting the filters." />
            ) : null}
          </div>
          {filtered.length ? (
            <Pagination
              page={page}
              limit={limit}
              total={filtered.length}
              onPage={(p: number) => update({ page: p } as Values & { page: number })}
              onLimit={setLimit}
            />
          ) : null}
        </>
      )}
    </Panel>
  )
}

export default function Mis() {
  useOpsRights()
  const s = useOpsSources()
  const { values, page, update } = useUrlFilters(FILTER_KEYS)
  const now = useMemo(() => Date.now(), [])
  const [charts, setCharts] = useState(() => localStorage.getItem('mis:charts') === '1')
  const toggleCharts = () =>
    setCharts((v) => {
      localStorage.setItem('mis:charts', v ? '0' : '1')
      return !v
    })
  const cat = (CATEGORIES.find((c) => String(c.id) === values.cat)?.id ?? 1) as 1 | 2 | 3 | 4
  const list = REPORTS.filter((r) => r.category === cat)
  const def = list.find((r) => r.key === values.report) ?? list[0]
  const pending = s.cbr.filter((r) => PENDING_CASH.has(r.status)).length + s.cl.filter((r) => PENDING_CASH.has(r.status)).length
  const upd = update as unknown as (next: Values & { page?: number }, o?: { replace?: boolean }) => void

  if (!opsCan('MIS & Reports', 'View'))
    return (
      <IntelFrame title="Operations MIS & AI" active="/operations/mis">
        <AccessDenied what="Operations MIS & reports" />
      </IntelFrame>
    )
  return (
    <IntelFrame
      title="Operations MIS & AI"
      active="/operations/mis"
      sub="Consolidated operations reporting: summary charts plus detailed, transaction-level reports from the live masters."
    >
      <div className="flex items-center gap-2">
        <Select
          className="w-80 shrink-0"
          aria-label="Report category"
          value={String(cat)}
          onChange={(e: { target: { value: string } }) => upd({ ...RESET, cat: e.target.value === '1' ? '' : e.target.value, report: '' })}
        >
          {CATEGORIES.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.id}. {c.title} ({REPORTS.filter((r) => r.category === c.id).length})
            </option>
          ))}
        </Select>
        <Select
          className="w-72 shrink-0"
          aria-label="Report"
          value={def.key}
          onChange={(e: { target: { value: string } }) =>
            e.target.value !== def.key && upd({ ...RESET, report: e.target.value === list[0].key ? '' : e.target.value })
          }
        >
          {list.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </Select>
        <span
          className="min-w-0 flex-1 truncate text-label text-muted"
          title={`${CATEGORIES.find((c) => c.id === cat)?.sub ?? ''} · ${pending} CBR / cash loading records are still in the verification workflow. Each module also keeps its own detailed reports. Downloads follow the MIS “Export” permission.`}
        >
          {CATEGORIES.find((c) => c.id === cat)?.sub} · {pending} CBR / cash loading records still in verification
        </span>
        <Button size="sm" variant="secondary" icon="chart" className="shrink-0" aria-pressed={charts} onClick={toggleCharts}>
          {charts ? 'Hide charts' : 'Charts'}
        </Button>
      </div>

      {charts ? (
        <div className="grid gap-3 lg:grid-cols-3">
          <SubmissionTrend
            s={s}
            kind={values.trend === 'cl' ? 'Cash Loading' : 'CBR'}
            onKind={(k) => upd({ trend: k === 'Cash Loading' ? 'cl' : '' }, { replace: true })}
          />
          <EodPie s={s} />
          <DisputeBar s={s} />
        </div>
      ) : null}

      {apiEnabled && serverReportKey(def.key) ? (
        <ServerMisReport key={def.key} def={def} />
      ) : (
        <ReportView key={def.key} def={def} s={s} now={now} values={values} page={page} update={upd} />
      )}
    </IntelFrame>
  )
}
