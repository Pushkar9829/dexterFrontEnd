// One report of MIS & Reports (client 23.12.2026): view only, every recorded field of the flow, Analytics + Records. The
// page is given its rows, columns and filters; search, filters, analytics, table and CSV all work on the same rows, so
// they always agree. Nothing here creates, changes or leaves MIS & Reports.
import type { ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { fmtDateTime } from '@/lib/dates'
import { fmtDay, fromRupees, isoDay, todayIso } from '@/lib/format'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import {
  Alert,
  Button,
  Card,
  CRISP_CARD,
  CRISP_SCOPE,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ReportAnalytics, useReportViews, type Fact, type Group } from './ReportAnalytics'

export type MisColumn<T> = {
  header: string
  /** the value as text: shown in the table (unless `cell`) and written to the CSV */
  text: (r: T) => string
  cell?: (r: T) => ReactNode
  align?: 'right'
  /** the column that stays in view while the table scrolls sideways (default: the first ID column) */
  id?: boolean
  /** columns next to each other with the same group share one band above their headers */
  group?: string
  /** long text: cut in the table, full in the tooltip and the CSV */
  wide?: boolean
}
export type MisFilter<T> = {
  key: string
  label: string
  /** the "no filter" choice, e.g. "All types" */
  any: string
  /** the row's value, or values when it has several; the choices are the values the rows hold */
  of: (r: T) => string | string[] | null | undefined
  /** shown next to the search with counts, instead of under Filters */
  bar?: boolean
}
type Load<T> = { data?: T[] | null; error?: string | null; loading: boolean; reload: () => void }

/** Date and time, or empty. */
export const at = (v?: string | null) => (v ? fmtDateTime(v) : '')
export const count = (v?: number | null) => (v ?? 0).toLocaleString('en-IN')
/** Rupees in the table and the CSV; empty when nothing was recorded. */
export const money = (v?: number | null) => (v == null ? '' : fromRupees(v, 'none'))
/** Calendar day, or empty. */
export const onDay = (v?: string | null) => (v ? fmtDay(istDay(v)) : '')
export const joined = (xs?: string[] | null) => (xs ?? []).join(', ')
export const percent = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0)
export const addUp = <T,>(rows: T[], f: (r: T) => number | null | undefined) => rows.reduce((s, r) => s + (f(r) ?? 0), 0)
const asList = (v: string | string[] | null | undefined) => (Array.isArray(v) ? v : [v]).filter((x): x is string => !!x)
/** IST calendar day of a timestamp (a plain date stays itself). */
export const istDay = (v?: string | null) => (!v ? '' : v.length === 10 ? v : isoDay(Date.parse(v)))

export function MisReport<T>({
  title,
  info,
  file,
  noun,
  load,
  columns,
  filters,
  date,
  dateLabel,
  search: searchText,
  searchHint,
  rowKey,
  onOpen,
  canExport,
  view,
  notice,
  facts,
  groups,
  panels,
  sum,
  trend,
}: {
  title: string
  info: string
  /** CSV file name, without the date */
  file: string
  noun: [one: string, many: string]
  load: Load<T>
  columns: MisColumn<T>[]
  filters: MisFilter<T>[]
  /** the date the from / to filter and the trend use, and its name ("Created") */
  date: (r: T) => string | null | undefined
  dateLabel: string
  search: (r: T) => (string | null | undefined)[]
  searchHint: string
  rowKey: (r: T) => string
  onOpen?: (r: T) => void
  canExport: boolean
  /** a data set switch, first in the bar */
  view?: ReactNode
  /** what this person cannot see in the report, when something is held back */
  notice?: string | null
  facts: (rows: T[]) => Fact[]
  /** `pick` names the filter a bar sets */
  groups: (Omit<Group<T>, 'pick'> & { pick?: string })[]
  panels?: (rows: T[]) => ReactNode
  /** the trend adds up this figure (rupees) instead of counting rows, under this name */
  sum?: (r: T) => number | null | undefined
  trend?: string
}) {
  const views = useReportViews()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['q', 'from', 'to', ...filters.map((f) => f.key)])
  const v = values as Record<string, string>
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(v.q ?? '', (q) => update({ q }, { replace: true }))
  const all = load.data ?? []

  const q = (v.q ?? '').trim().toLowerCase()
  const rows = all.filter((r) => {
    const day = v.from || v.to ? istDay(date(r)) : ''
    return (
      filters.every((f) => !v[f.key] || asList(f.of(r)).includes(v[f.key])) &&
      (!v.from || day >= v.from) &&
      (!v.to || (!!day && day <= v.to)) &&
      (!q || searchText(r).some((x) => x?.toLowerCase().includes(q)))
    )
  })
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const here = Math.min(page, pages)

  const inPopup = filters.filter((f) => !f.bar)
  const choices = (f: MisFilter<T>) => {
    const m = new Map<string, number>()
    for (const r of all) for (const x of asList(f.of(r))) m.set(x, (m.get(x) ?? 0) + 1)
    return [...m].sort((a, b) => a[0].localeCompare(b[0]))
  }
  const select = (f: MisFilter<T>) => (
    <Select
      key={f.key}
      className={f.bar ? 'w-48! shrink-0' : undefined}
      value={v[f.key] ?? ''}
      onChange={(e: { target: { value: string } }) => update({ [f.key]: e.target.value })}
      aria-label={f.label}
    >
      <option value="">{f.any}</option>
      {choices(f).map(([x, n]) => (
        <option key={x} value={x}>
          {f.bar ? `${x} (${count(n)})` : x}
        </option>
      ))}
    </Select>
  )
  const exportCsv = () => {
    downloadCsv(
      `${file}-${todayIso()}`,
      columns.map((c) => (c.group ? `${c.group} - ${c.header}` : c.header)),
      rows.map((r) => columns.map((c) => c.text(r))),
    )
    toast.success(`${count(rows.length)} ${rows.length === 1 ? noun[0] : noun[1]} exported`)
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        singleLine
        info={info}
        actions={
          <>
            {views.tabs}
            <Button variant="secondary" size="sm" icon="refresh" onClick={load.reload}>
              Refresh
            </Button>
          </>
        }
      />
      {notice ? (
        <Alert tone="info" className="mb-3 shrink-0">
          {notice}
        </Alert>
      ) : null}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={load.data ? rows.length : null}
          noun={noun}
          view={
            <>
              {view}
              {filters.filter((f) => f.bar).map(select)}
            </>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: searchHint, label: 'Search' }}
        >
          <FiltersButton
            cols={2}
            count={['from', 'to', ...inPopup.map((f) => f.key)].filter((k) => v[k]).length}
            onReset={() => update(Object.fromEntries(['from', 'to', ...inPopup.map((f) => f.key)].map((k) => [k, ''])))}
          >
            {(['from', 'to'] as const).map((k) => (
              <FilterField key={k} label={`${dateLabel} ${k}`}>
                <Input
                  type="date"
                  value={v[k] ?? ''}
                  min={k === 'to' ? v.from || undefined : undefined}
                  max={k === 'from' ? v.to || undefined : undefined}
                  onChange={(e: { target: { value: string } }) => update({ [k]: e.target.value })}
                  aria-label={`${dateLabel} ${k}`}
                />
              </FilterField>
            ))}
            {inPopup.map((f) => (
              <FilterField key={f.key} label={f.label}>
                {select(f)}
              </FilterField>
            ))}
          </FiltersButton>
          {canExport ? (
            <Button className="shrink-0" size="sm" variant="secondary" icon="download" disabled={!rows.length} onClick={exportCsv}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {load.error && !load.data ? (
          <ErrorState message={load.error} onRetry={load.reload} />
        ) : views.analytics ? (
          <ReportAnalytics
            rows={rows}
            noun={noun}
            loading={load.loading}
            date={(r) => istDay(date(r))}
            sum={sum}
            trend={trend}
            facts={facts(rows)}
            groups={groups.map(({ pick, ...g }) => ({ ...g, pick: pick ? (key: string) => views.records({ [pick]: key }) : undefined }))}
          >
            {panels?.(rows)}
          </ReportAnalytics>
        ) : (
          <>
            <DataTable
              loading={load.loading && !load.data}
              rows={rows.slice((here - 1) * limit, here * limit)}
              rowKey={rowKey}
              onRowClick={onOpen}
              numberFrom={(here - 1) * limit}
              minWidth={columns.length * 150}
              empty={<EmptyState icon="list" title={all.length ? `No matching ${noun[1]}` : `No ${noun[1]} yet`} />}
              columns={columns.map((c) => ({
                key: c.header,
                header: c.header,
                align: c.align,
                id: c.id,
                group: c.group,
                cell: c.cell ?? ((r: T) => <Value text={c.text(r)} wide={c.wide} />),
              }))}
            />
            {rows.length ? (
              <Pagination page={here} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </>
        )}
      </Card>
    </div>
  )
}

function Value({ text, wide }: { text: string; wide?: boolean }) {
  if (!text) return <span className="text-subtle">—</span>
  return wide ? (
    <span className="block max-w-[16rem] truncate" title={text}>
      {text}
    </span>
  ) : (
    <span className="whitespace-nowrap tabular-nums">{text}</span>
  )
}

/** The first column of most reports: name over id. */
export const TwoLines = ({ top, sub }: { top: string; sub: string }) => (
  <span className="block max-w-[18rem]">
    <span className="block truncate font-medium text-ink" title={top}>
      {top}
    </span>
    <span className="block truncate text-label text-muted">{sub}</span>
  </span>
)
