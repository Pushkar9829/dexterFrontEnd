// Shared pieces for the Access control, privacy, settings and reports screens (module key `admin`).
// Lists here are filtered in the browser, the same as the current screens (they load the latest 200 rows),
// but the filters, tab, page and rows-per-page live in the URL like every v2 list.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { Badge, Button, CRISP_CARD, Card, PIN_ACTIONS, DataTable, Segmented, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { cx } from '~/ds/cx'
import { PageTrailContext } from '~/ds/pageTrail'
import { ColumnsButton, FilterField, FiltersButton, useShownColumns } from '../setup/workflow/shared'
import { useToast } from '~/ds/useToast'
import type { ServerList } from './securityLists'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'

/** IST date + 24-hour time, with the year ("05 Nov 2026, 14:20"). */
export const fmtDT = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
export const fmtD = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '—')
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)

/** Ticking clock for countdowns / overdue checks. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** 18.12.2026: the actions column ('act') is pinned at the right edge and headed "Actions", on every list. */
function pinAct<T>(c: Col<T>) {
  const act = c.key === 'act'
  return {
    key: c.key,
    header: act && c.header === '' ? 'Actions' : c.header,
    cell: c.cell,
    align: c.align,
    className: act ? `${c.className ?? ''} ${PIN_ACTIONS.className}` : c.className,
    headerClassName: act ? `${c.headerClassName ?? ''} ${PIN_ACTIONS.headerClassName}` : c.headerClassName,
  }
}
export type Col<T> = { key: string; header: ReactNode; cell: (r: T) => ReactNode; csv?: (r: T) => string; align?: 'right'; className?: string; headerClassName?: string }
export type ListFilter<T> = { key: string; label: string; options: string[]; get: (r: T) => string; width?: string }
export type ListTab<T> = { value: string; label: string; match: (r: T) => boolean }

type ListProps<T> = {
  title: string
  noun: [string, string]
  rows: T[] | null
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  rowKey: (r: T) => string
  columns: Col<T>[]
  search: (r: T) => string
  searchPlaceholder: string
  filters?: ListFilter<T>[]
  tabs?: ListTab<T>[]
  dateOf?: (r: T) => string | undefined
  exportName?: string
  actions?: ReactNode
  breadcrumbs?: { label: string; to?: string }[]
  banner?: ReactNode
  /** More text for the (i) next to the page name (design system: no description lines under the header). */
  info?: ReactNode
  onRowClick?: (r: T) => void
  emptyTitle: string
  emptyText: string
  minWidth?: number
  /** Render inside another page (no PageHeader, no data-fill root). */
  embedded?: boolean
  /** One filter line: tabs become a dropdown (with counts), search moves into the row, everything shrinks to fit. */
  oneLine?: boolean
  /** 18.12.2026 crisp list (as Address master): view chips, search, Filters, Columns and Export inside the card; set a key to remember hidden columns. */
  crisp?: { columnsKey: string; fixed?: string[] }
  /** The server applied the view, filters, search and paging: `rows` is one page and these are the totals. */
  server?: ServerList<T>
}

/** MealJi list page: header with count + search + actions, one card with tabs and filters, sticky table, pagination. */
export function ClientList<T>(p: ListProps<T>) {
  const toast = useToast()
  const filterKeys = (p.filters ?? []).map((f) => f.key)
  const keys = useMemo(() => ['q', 'tab', 'from', 'to', ...filterKeys], [filterKeys.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const { values, page, update } = useUrlFilters(keys)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const all = p.rows ?? []
    const shown = useShownColumns(p.crisp?.columnsKey ?? '')
  const crispFixed = p.crisp?.fixed ?? [p.columns[0]?.key ?? '']
  const visibleColumns = p.crisp ? p.columns.filter((c) => crispFixed.includes(c.key) || !shown.hidden.includes(c.key)) : p.columns
  const tab = p.tabs?.find((t) => t.value === values.tab) ?? p.tabs?.[0]

  const rows = useMemo(() => {
    if (p.server) return all
    const q = values.q.toLowerCase()
    return all.filter((r) => {
      if (tab && !tab.match(r)) return false
      for (const f of p.filters ?? []) if (values[f.key] && f.get(r) !== values[f.key]) return false
      if (p.dateOf && (values.from || values.to)) {
        const at = p.dateOf(r)
        if (!at) return false
        const d = istDay(at)
        if (values.from && d < values.from) return false
        if (values.to && d > values.to) return false
      }
      if (q && !p.search(r).toLowerCase().includes(q)) return false
      return true
    })
  }, [all, tab, values, p]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = Boolean(values.q || values.from || values.to || filterKeys.some((k) => values[k]))
  const pageRows = p.server ? rows : rows.slice((page - 1) * limit, page * limit)
  const total = p.server ? p.server.total : rows.length
  const allTotal = p.server ? (p.server.counts?.all ?? total) : all.length
  const tabCount = (t: ListTab<T>) => (p.server ? p.server.counts?.[t.value] : all.filter(t.match).length)
  const [exporting, setExporting] = useState(false)
  // Clears search, dates and dropdowns only; the tab stays. One URL update (two would lose the first).
  const clearAll = () => {
    search.reset()
    update({ q: '', from: '', to: '', ...Object.fromEntries(filterKeys.map((k) => [k, ''])) })
  }
  const exportCsv = async () => {
    const cols = p.columns.filter((c) => c.csv)
    let list = rows
    if (p.server) {
      setExporting(true)
      try {
        list = await p.server.fetchAll()
      } catch (e) {
        return toast.error('Could not export', (e as Error)?.message)
      } finally {
        setExporting(false)
      }
    }
    downloadCsv(`${p.exportName}-${new Date().toISOString().slice(0, 10)}`, cols.map((c) => (typeof c.header === 'string' ? c.header : c.key)), list.map((r) => cols.map((c) => c.csv!(r))))
    if (list.length < total) toast.info(`Exported the first ${list.length.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} ${p.noun[1]}`, 'Use the dates or filters to export the rest.')
    else toast.success(`Exported ${list.length} ${list.length === 1 ? p.noun[0] : p.noun[1]}`)
  }

  const header = (
    <PageHeader
      title={p.title}
      breadcrumbs={p.breadcrumbs}
      info={p.info}
      meta={p.rows && !p.crisp ? <Badge>{rows.length === all.length ? all.length : `${rows.length} of ${all.length}`} {all.length === 1 ? p.noun[0] : p.noun[1]}</Badge> : null}
      singleLine
      actions={
        <>
          {p.oneLine || p.crisp ? null : <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder={p.searchPlaceholder} aria-label={p.searchPlaceholder} />}
          {p.onRetry ? (
            <Button variant={p.crisp ? 'secondary' : 'ghost'} size="sm" icon="refresh" onClick={p.onRetry}>
              Refresh
            </Button>
          ) : null}
          {p.exportName && !p.crisp ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
          {p.actions}
        </>
      }
    />
  )

  const card = (
    <Card className={cx(p.embedded ? 'flex min-h-72 flex-col overflow-hidden' : 'flex min-h-72 flex-1 flex-col overflow-hidden', p.crisp && `${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar [&_thead_th]:bg-[#f4f6fa]`)}>
      {p.crisp ? (
        // 21.12.2026: on narrower screens the view chips take their own row, so none is cut off
        <div className={cx('flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar', p.tabs && 'max-[1400px]:flex-wrap max-[1400px]:[&>[role=group]]:order-last max-[1400px]:[&>[role=group]]:max-w-full')}>
          {/* 19.12.2026 (design system): the count leads the toolbar, as on every other list */}
          {p.rows ? (
            <p className="shrink-0 text-body whitespace-nowrap text-muted">
              <span className="font-semibold text-ink tabular-nums">{total === allTotal ? total.toLocaleString('en-IN') : `${total.toLocaleString('en-IN')} of ${allTotal.toLocaleString('en-IN')}`}</span> {allTotal === 1 ? p.noun[0] : p.noun[1]}
            </p>
          ) : null}
          <span className="flex-1" />
          {p.tabs ? <span aria-hidden className="order-last hidden h-0 basis-full max-[1400px]:block" /> : null}
          {p.tabs ? (
            // View chips keep the neutral look (white selected chip on grey); no section context = no module tint.
            <PageTrailContext.Provider value={null}>
              <Segmented
                label="View"
                value={tab?.value}
                onChange={(v: string) => update({ tab: v === p.tabs![0].value ? '' : v })}
                options={p.tabs.map((t) => ({ value: t.value, label: t.label, count: tabCount(t) }))}
              />
            </PageTrailContext.Provider>
          ) : null}
          <SearchInput className="w-60 min-w-40 shrink" value={search.draft} onChange={search.onChange} placeholder={p.searchPlaceholder} aria-label={p.searchPlaceholder} />
          {p.filters?.length || p.dateOf ? (
            <FiltersButton count={filterKeys.filter((k) => values[k]).length + (values.from || values.to ? 1 : 0)} onReset={clearAll}>
              {(p.filters ?? []).map((f) => (
                <FilterField key={f.key} label={f.label}>
                  <Select value={values[f.key]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ [f.key]: e.target.value })} aria-label={f.label}>
                    <option value="">Any {f.label.toLowerCase()}</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              ))}
              {p.dateOf ? (
                <FilterField label="Date">
                  <span className="flex items-center gap-1 text-label text-muted">
                    <Input type="date" value={values.from} max={values.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })} aria-label="From date" />
                    to
                    <Input type="date" value={values.to} min={values.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })} aria-label="To date" />
                  </span>
                </FilterField>
              ) : null}
            </FiltersButton>
          ) : null}
          <ColumnsButton columns={p.columns.filter((c) => c.key !== 'act').map((c) => ({ key: c.key, header: typeof c.header === 'string' ? c.header : c.key }))} hidden={shown.hidden} onChange={shown.setHidden} fixed={crispFixed} />
          {p.exportName ? (
            <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </div>
      ) : p.oneLine ? (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          {p.tabs ? (
            <Select className="!min-w-40" value={tab?.value} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tab: e.target.value === p.tabs![0].value ? '' : e.target.value })} aria-label="View">
              {p.tabs.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} ({all.filter(t.match).length})
                </option>
              ))}
            </Select>
          ) : null}
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder={p.searchPlaceholder} aria-label={p.searchPlaceholder} />
          {(p.filters ?? []).map((f) => (
            <Select key={f.key} value={values[f.key]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ [f.key]: e.target.value })} aria-label={f.label}>
              <option value="">Any {f.label.toLowerCase()}</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
          ))}
          {p.dateOf ? (
            <span className="!min-w-0 !flex-none flex items-center gap-1 text-label text-muted">
              <Input type="date" className="w-[8.5rem]!" value={values.from} max={values.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })} aria-label="From date" title="From date" />
              –
              <Input type="date" className="w-[8.5rem]!" value={values.to} min={values.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })} aria-label="To date" title="To date" />
            </span>
          ) : null}
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
      ) : (
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        {p.tabs ? (
          <Tabs
            inline
            value={tab?.value}
            onChange={(v: string) => update({ tab: v === p.tabs![0].value ? '' : v })}
            tabs={p.tabs.map((t) => ({ value: t.value, label: t.label, count: all.filter(t.match).length }))}
          />
        ) : null}
        {p.embedded ? <SearchInput className="w-full sm:w-56" value={search.draft} onChange={search.onChange} placeholder={p.searchPlaceholder} aria-label={p.searchPlaceholder} /> : null}
        {(p.filters ?? []).map((f) => (
          <Select key={f.key} className={f.width ?? 'w-40'} value={values[f.key]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ [f.key]: e.target.value })} aria-label={f.label}>
            <option value="">Any {f.label.toLowerCase()}</option>
            {f.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        ))}
        {p.dateOf ? (
          <span className="flex flex-wrap items-center gap-1 text-label text-muted">
            <Input type="date" className="w-36!" value={values.from} max={values.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })} aria-label="From date" />
            to
            <Input type="date" className="w-36!" value={values.to} min={values.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })} aria-label="To date" />
          </span>
        ) : null}
        {filtered ? (
          <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
            Clear
          </Button>
        ) : null}
        {p.embedded && p.exportName ? (
          <Button className="ml-auto" variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        ) : null}
      </div>
      )}
      {p.error && !p.rows?.length ? (
        <ErrorState message={p.error} onRetry={p.onRetry} />
      ) : (
        <DataTable
          loading={!!p.loading && !all.length}
          rows={pageRows}
          rowKey={p.rowKey}
          onRowClick={p.onRowClick}
          minWidth={p.minWidth ?? 980}
          empty={
            <EmptyState
              icon={filtered ? 'search' : 'inbox'}
              title={filtered ? `No matching ${p.noun[1]}` : p.emptyTitle}
              description={filtered ? 'Try another search, filter or date.' : p.emptyText}
              action={
                filtered ? (
                  <Button variant="secondary" size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          }
          columns={visibleColumns.map((c) => (pinAct(c)))}
        />
      )}
      {rows.length > 0 ? <Pagination page={page} limit={limit} total={total} onPage={(n: number) => update({ page: n })} onLimit={setLimit} /> : null}
    </Card>
  )

  if (p.embedded) return card
  return (
    <div data-fill data-crisp-page={p.crisp ? '' : undefined} className="flex min-h-0 flex-1 flex-col">
      {header}
      {p.error && p.rows?.length ? <p className="mb-2 text-label text-danger-700">Some data could not be loaded: {p.error}</p> : null}
      {p.banner}
      {card}
    </div>
  )
}

/**
 * Small in-card list (search, select filters, CSV, paging) whose state is local, for tables nested in a
 * record page whose URL already carries `tab` (so it cannot use the URL-backed ClientList keys).
 */
export function LocalList<T>(p: {
  rows: T[]
  rowKey: (r: T) => string
  columns: Col<T>[]
  search: (r: T) => string
  searchPlaceholder: string
  filters?: ListFilter<T>[]
  exportName: string
  noun: [string, string]
  pageSize?: number
  minWidth?: number
  emptyIcon?: string
  emptyTitle: string
  emptyText: string
  /** 18.12.2026: same table format as Users & access / Address master — count on the left; search, Filters,
      Columns and Export CSV on the right. Set a key to remember hidden columns. */
  crisp?: { columnsKey: string; fixed?: string[] }
}) {
  const toast = useToast()
  const shown = useShownColumns(p.crisp?.columnsKey ?? '')
  const crispFixed = p.crisp?.fixed ?? [p.columns[0]?.key ?? '', 'act']
  const visibleColumns = p.crisp ? p.columns.filter((c) => crispFixed.includes(c.key) || !shown.hidden.includes(c.key)) : p.columns
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Record<string, string>>({})
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(p.pageSize ?? 10)
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return p.rows.filter((r) => {
      for (const f of p.filters ?? []) if (sel[f.key] && f.get(r) !== sel[f.key]) return false
      if (needle && !p.search(r).toLowerCase().includes(needle)) return false
      return true
    })
  }, [p.rows, p.filters, p.search, q, sel]) // eslint-disable-line react-hooks/exhaustive-deps
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const cur = Math.min(page, pages)
  const pageRows = rows.slice((cur - 1) * limit, cur * limit)
  const filtered = Boolean(q.trim() || Object.values(sel).some(Boolean))
  const clearAll = () => {
    setQ('')
    setSel({})
    setPage(1)
  }
  const exportCsv = () => {
    const cols = p.columns.filter((c) => c.csv)
    downloadCsv(`${p.exportName}-${new Date().toISOString().slice(0, 10)}`, cols.map((c) => (typeof c.header === 'string' ? c.header : c.key)), rows.map((r) => cols.map((c) => c.csv!(r))))
    toast.success(`Exported ${rows.length} ${rows.length === 1 ? p.noun[0] : p.noun[1]}`)
  }
  return (
    <Card className="overflow-hidden">
      {p.crisp ? (
        <div className="flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar">
          <p className="text-body text-muted">
            <span className="font-semibold text-ink tabular-nums">{filtered ? `${rows.length} of ${p.rows.length}` : p.rows.length}</span> {p.rows.length === 1 ? p.noun[0] : p.noun[1]}
          </p>
          <span className="flex-1" />
          <SearchInput
            className="w-full sm:w-60"
            value={q}
            onChange={(v: string) => {
              setQ(v)
              setPage(1)
            }}
            placeholder={p.searchPlaceholder}
            aria-label={p.searchPlaceholder}
          />
          {p.filters?.length ? (
            <FiltersButton count={Object.values(sel).filter(Boolean).length} onReset={clearAll}>
              {p.filters.map((f) => (
                <FilterField key={f.key} label={f.label}>
                  <Select
                    value={sel[f.key] ?? ''}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                      setSel({ ...sel, [f.key]: e.target.value })
                      setPage(1)
                    }}
                    aria-label={f.label}
                  >
                    <option value="">Any {f.label.toLowerCase()}</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              ))}
            </FiltersButton>
          ) : null}
          <ColumnsButton columns={p.columns.filter((c) => c.key !== 'act').map((c) => ({ key: c.key, header: typeof c.header === 'string' ? c.header : c.key }))} hidden={shown.hidden} onChange={shown.setHidden} fixed={crispFixed} />
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        </div>
      ) : (
      /* one filter line (clean pattern): search grows, selects keep their width, scrolls sideways on narrow screens */
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2">
        <SearchInput
          className="min-w-44 flex-1"
          value={q}
          onChange={(v: string) => {
            setQ(v)
            setPage(1)
          }}
          placeholder={p.searchPlaceholder}
          aria-label={p.searchPlaceholder}
        />
        {(p.filters ?? []).map((f) => (
          <Select
            key={f.key}
            className={`${f.width ?? 'w-40'} shrink-0`}
            value={sel[f.key] ?? ''}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              setSel({ ...sel, [f.key]: e.target.value })
              setPage(1)
            }}
            aria-label={f.label}
          >
            <option value="">Any {f.label.toLowerCase()}</option>
            {f.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        ))}
        {filtered ? (
          <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
            Clear
          </Button>
        ) : null}
        <Button className="ml-auto shrink-0" variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
          Export CSV
        </Button>
      </div>
      )}
      <DataTable
        rows={pageRows}
        rowKey={p.rowKey}
        minWidth={p.minWidth ?? 860}
        empty={
          <EmptyState
            icon={filtered ? 'search' : (p.emptyIcon ?? 'inbox')}
            title={filtered ? `No matching ${p.noun[1]}` : p.emptyTitle}
            description={filtered ? 'Try another search or filter.' : p.emptyText}
            action={
              filtered ? (
                <Button variant="secondary" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
        columns={visibleColumns.map((c) => (pinAct(c)))}
      />
      {rows.length > 0 ? (
        <Pagination
          page={cur}
          limit={limit}
          total={rows.length}
          onPage={(n: number) => setPage(n)}
          onLimit={(n: number) => {
            setLimit(n)
            setPage(1)
          }}
        />
      ) : null}
    </Card>
  )
}

/** Confirm step with an optional mandatory reason and an optional typed word (e.g. RESTORE). */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  danger,
  reasonLabel,
  minReason = 1,
  requireText,
  busy,
  children,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  danger?: boolean
  reasonLabel?: string
  minReason?: number
  requireText?: string
  busy?: boolean
  children?: ReactNode
  onConfirm: (reason: string) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState<{ reason?: string; typed?: string }>({})
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setReason('')
      setTyped('')
      setErr({})
    }
  }
  const submit = () => {
    const e: typeof err = {}
    if (reasonLabel && reason.trim().length < minReason) e.reason = minReason > 1 ? `Give a reason of at least ${minReason} characters` : `Enter the ${reasonLabel.toLowerCase()}`
    if (requireText && typed.trim() !== requireText) e.typed = `Type ${requireText} exactly to continue`
    setErr(e)
    if (Object.keys(e).length) return
    onConfirm(reason.trim())
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy} data-autofocus={danger ? true : undefined}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {children}
        {reasonLabel ? (
          <Field label={reasonLabel} required error={err.reason} htmlFor="reason-text">
            <Textarea id="reason-text" rows={2} value={reason} invalid={!!err.reason} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setErr((x) => ({ ...x, reason: undefined })))} />
          </Field>
        ) : null}
        {requireText ? (
          <Field label={`Type ${requireText} to confirm`} required error={err.typed} htmlFor="reason-typed">
            <Input id="reason-typed" value={typed} invalid={!!err.typed} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setTyped(e.target.value), setErr((x) => ({ ...x, typed: undefined })))} />
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}

/** Small "label: value" stat chips shown under a page header instead of big stat cards. */
export function Facts({ items }: { items: { label: string; value: ReactNode; tone?: string }[] }) {
  return (
    <div className="mb-3 flex shrink-0 flex-wrap gap-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-paper px-2.5 py-1 text-label text-muted">
          {i.label}
          <Badge tone={i.tone ?? 'neutral'}>{i.value}</Badge>
        </span>
      ))}
    </div>
  )
}
