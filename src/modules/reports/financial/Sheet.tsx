// Wide source sheet split into column bands that share the same rows (current app: pages/reports/financial/ReportSheet.tsx).
// Kept: spreadsheet column letters, band headers ("Source columns A–H"), spanning group row (CLF), lead columns repeated
// per band, toolbar (title, count, search, Filters panel, Columns show / hide, Export with the Reports › Export right),
// per-column sort and "contains" filter, hint strip, empty state, pagination, footer line, the "cards" layout used by
// DLR2 / DLR3 (one card per band, own toolbar when asked), read-only Total= rows and row tints.
// Every Reports & MIS path opens in report mode, so the current grid never reaches its edit mode here: cells are read-only.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { MULTI_SEP, denoTotal, dmy, inr, type Row } from '@/data/reportsFinancial'
import { ListBar } from '@/ds/ListBar'
import { Badge, Button, EmptyState, Input, Pagination } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'

export type ColKind = 'text' | 'money' | 'signed' | 'number' | 'date' | 'time' | 'enum' | 'multi' | 'phone' | 'email' | 'ifsc' | 'deno'

export type SheetCol = {
  key: string
  label: string
  /** Hindi sub-label (bilingual DLR sheets) */
  hi?: string
  /** small group label above the header, or with `groupRow` a spanning group row */
  group?: string
  width?: number
  kind?: ColKind
  options?: string[]
  /** show enum values as status badges */
  badge?: boolean
  /** not a source column (e.g. the Action column): skipped by export, search, sort and filters */
  virtual?: boolean
  value?: (r: Row) => string
  render?: (r: Row) => ReactNode
}

export type SheetBand = {
  title: string
  extra?: string
  pre?: string
  note?: string
  cols: SheetCol[]
  groupRow?: boolean
  toolbarTitle?: string
  footer?: string
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const letter = (i: number) => (i < 26 ? LETTERS[i] : LETTERS[Math.floor(i / 26) - 1] + LETTERS[i % 26])
const rawOf = (c: SheetCol, r: Row) => (c.value ? c.value(r) : (r[c.key] ?? ''))
/** display text used for search + export */
export const textOf = (c: SheetCol, r: Row) => {
  const v = rawOf(c, r)
  if (c.kind === 'date') return dmy(v)
  if (c.kind === 'multi') return v.split(MULTI_SEP).join(' / ')
  return v
}
const isNum = (c: SheetCol) => c.kind === 'money' || c.kind === 'signed' || c.kind === 'number'
const enumTone = (v: string) =>
  /^(uploaded|paid|approved|completed|done)$/i.test(v)
    ? 'success'
    : /pending|partial/i.test(v)
      ? 'warning'
      : /^not |rejected|failed/i.test(v)
        ? 'danger'
        : 'brand'

function cellOf(c: SheetCol, r: Row): ReactNode {
  if (c.render) return c.render(r)
  const v = rawOf(c, r)
  if (v === '') return <span className="text-subtle">—</span>
  switch (c.kind) {
    case 'money':
    case 'signed':
      return <span className={Number(v) < 0 ? 'font-medium text-danger-700' : 'font-medium'}>{inr(v)}</span>
    case 'date':
      return dmy(v)
    case 'multi':
      return (
        <span className="flex flex-col gap-2 py-1">
          {v.split(MULTI_SEP).map((x) => (
            <span key={x}>{x}</span>
          ))}
        </span>
      )
    case 'deno': {
      const t = denoTotal(v)
      return (
        <span className="block whitespace-normal">
          {v}
          {t !== null ? <span className="block text-caption text-muted">= {inr(t)}</span> : null}
        </span>
      )
    }
    case 'enum':
      return c.badge ? <Badge tone={enumTone(v)}>{v}</Badge> : v
    default:
      return v
  }
}

/** Closes when clicking outside the given element. */
function useOutside(open: boolean, close: () => void, ignore?: string) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => {
      if (ignore && (e.target as Element | null)?.closest?.(ignore)) return
      if (!ref.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open, close, ignore])
  return ref
}

type Ctx = {
  cards: boolean
  rowHeight: number
  hidden: Set<string>
  sort: { key: string; dir: 'asc' | 'desc' } | null
  setSort: (s: { key: string; dir: 'asc' | 'desc' } | null) => void
  colFilters: Record<string, string>
  setColFilter: (key: string, value: string) => void
  openFilter: string | null
  setOpenFilter: (key: string | null) => void
  rowClassName?: (r: Row) => string | undefined
}

function ColumnFilter({ c, ctx }: { c: SheetCol; ctx: Ctx }) {
  const ref = useOutside(true, () => ctx.setOpenFilter(null), `[data-colfilter="${c.key}"]`)
  return (
    <div
      ref={ref}
      className="absolute top-full right-0 z-30 mt-1 w-56 rounded-lg border border-line bg-paper p-2.5 text-left font-normal shadow-lg"
    >
      <div className="mb-1.5 text-caption text-muted">Filter · {c.label}</div>
      <Input
        autoFocus
        aria-label={`Filter ${c.label}`}
        value={ctx.colFilters[c.key] ?? ''}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => ctx.setColFilter(c.key, e.target.value)}
        onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && ctx.setOpenFilter(null)}
        placeholder="Contains…"
      />
      <div className="mt-2 flex justify-between">
        <Button variant="ghost" size="sm" onClick={() => ctx.setColFilter(c.key, '')}>
          Clear
        </Button>
        <Button variant="ghost" size="sm" onClick={() => ctx.setOpenFilter(null)}>
          Done
        </Button>
      </div>
    </div>
  )
}

function BandTable({ band, lead, start, rows, ctx }: { band: SheetBand; lead: SheetCol[]; start: number; rows: Row[]; ctx: Ctx }) {
  const cols = [
    ...lead.map((c, i) => ({ c, l: letter(i), lead: true })),
    ...band.cols.map((c, i) => ({ c, l: letter(start + i), lead: false })),
  ].filter((x) => !ctx.hidden.has(x.c.key))
  const groups: { label: string; span: number; first: string; last: string }[] = []
  if (band.groupRow)
    for (const x of cols) {
      const g = x.lead ? '' : (x.c.group ?? '')
      const prev = groups[groups.length - 1]
      if (prev && prev.label === g) {
        prev.span++
        prev.last = x.l
      } else groups.push({ label: g, span: 1, first: x.l, last: x.l })
    }
  const narrow = (c: SheetCol) => c.key === 'sn'
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-label text-ink">
        <thead>
          {groups.length ? (
            <tr className="text-caption">
              {groups.map((g, i) => (
                <th
                  key={i}
                  colSpan={g.span}
                  className={`border-b border-line px-2.5 py-1.5 text-left font-normal ${i % 2 ? 'bg-brand-50 text-brand-700' : 'bg-sunken text-muted'}`}
                >
                  {g.label ? (
                    <span className="flex justify-between gap-2">
                      <span className={i % 2 ? 'font-semibold' : ''}>{i % 2 ? g.label : `${g.label} · ${g.first}–${g.last}`}</span>
                      {i % 2 ? <span className="text-muted">{`${g.first}–${g.last}`}</span> : null}
                    </span>
                  ) : null}
                </th>
              ))}
            </tr>
          ) : null}
          <tr className="bg-sunken text-caption leading-5 text-muted">
            {cols.map((x) => (
              <th key={x.c.key} className="border-r border-b border-line text-center font-normal last:border-r-0">
                {x.l}
              </th>
            ))}
          </tr>
          <tr className={ctx.cards ? 'bg-sunken align-top' : 'bg-brand-50'}>
            {cols.map((x) => {
              const c = x.c
              const s = ctx.sort?.key === c.key ? ctx.sort.dir : null
              const sortable = !ctx.cards && !c.virtual && !narrow(c)
              const filterable = sortable && c.kind !== 'phone'
              return (
                <th
                  key={c.key}
                  className={`relative border-r border-b border-line text-left text-caption font-semibold last:border-r-0 ${ctx.cards ? 'py-2.5' : 'py-2'} ${narrow(c) ? 'px-2' : 'px-2.5'} ${isNum(c) ? 'text-right' : ''}`}
                  style={{ minWidth: narrow(c) ? 48 : (c.width ?? 140) }}
                >
                  <div className="flex items-start gap-1">
                    <div className="min-w-0 leading-snug whitespace-normal">
                      {!band.groupRow && c.group ? <div className="mb-0.5 text-caption font-semibold text-brand-700">{c.group}</div> : null}
                      <div className={ctx.cards ? 'text-ink' : 'text-brand-800'}>{c.label}</div>
                      {c.hi ? (
                        <div lang="hi" className="mt-1 text-caption font-normal text-muted">
                          {c.hi}
                        </div>
                      ) : null}
                    </div>
                    {sortable ? (
                      <span className="ml-auto flex shrink-0 items-center gap-0.5 text-muted">
                        <button
                          type="button"
                          aria-label={`Sort by ${c.label}`}
                          title={s === 'asc' ? 'Sorted A→Z' : s === 'desc' ? 'Sorted Z→A' : 'Sort'}
                          className={`rounded p-0.5 hover:bg-paper ${s ? 'text-brand-700' : ''}`}
                          onClick={() =>
                            ctx.setSort(s === null ? { key: c.key, dir: 'asc' } : s === 'asc' ? { key: c.key, dir: 'desc' } : null)
                          }
                        >
                          <Icon
                            name={s === 'asc' ? 'chevronDown' : s === 'desc' ? 'chevronDown' : 'chevronsUpDown'}
                            size={11}
                            className={s === 'asc' ? 'rotate-180' : ''}
                          />
                        </button>
                        {filterable ? (
                          <button
                            type="button"
                            data-colfilter={c.key}
                            aria-label={`Filter ${c.label}`}
                            aria-expanded={ctx.openFilter === c.key}
                            className={`rounded p-0.5 hover:bg-paper ${ctx.colFilters[c.key] ? 'text-brand-700' : ''}`}
                            onClick={() => ctx.setOpenFilter(ctx.openFilter === c.key ? null : c.key)}
                          >
                            <Icon name="filter" size={11} />
                          </button>
                        ) : null}
                      </span>
                    ) : null}
                  </div>
                  {ctx.openFilter === c.key ? <ColumnFilter c={c} ctx={ctx} /> : null}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={`align-middle hover:bg-brand-50/30 ${ctx.rowClassName?.(r) ?? ''}`}>
              {cols.map((x) => {
                const c = x.c
                const wraps = c.kind === 'multi' || c.kind === 'deno'
                return (
                  <td
                    key={c.key}
                    style={{ height: ctx.rowHeight }}
                    className={`border-r border-b border-line py-1.5 last:border-r-0 ${narrow(c) ? 'px-2' : 'px-2.5'} ${wraps ? 'whitespace-normal' : 'whitespace-nowrap'} ${isNum(c) ? 'text-right tabular-nums' : ''}`}
                  >
                    {cellOf(c, r)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function BandHeader({ band, range, right }: { band: SheetBand; range: string; right?: string }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-brand-50/60 px-3.5 py-2 text-caption">
      <span className="font-semibold text-brand-700">{band.title}</span>
      <span className="text-muted">{[band.pre, `Source columns ${range}`, band.extra].filter(Boolean).join(' · ')}</span>
      {right ? <span className="text-muted sm:ml-auto">{right}</span> : null}
    </div>
  )
}

export function Sheet({
  title,
  countLabel,
  rows,
  lead = [],
  bands,
  searchPlaceholder = 'Search report fields',
  exportName,
  filterPanel,
  filterCount = 0,
  toolbarExtra,
  rowClassName,
  empty,
  noun = 'rows',
  layout = 'single',
  toolbar = 'first',
  repeatLead = true,
  hideBandHeader = false,
  bandRight,
  paginate = true,
  footer,
  strip,
  rowHeight = 36,
}: {
  title: string
  countLabel?: string
  rows: Row[]
  lead?: SheetCol[]
  bands: SheetBand[]
  searchPlaceholder?: string
  exportName: string
  filterPanel?: ReactNode
  filterCount?: number
  toolbarExtra?: ReactNode
  rowClassName?: (r: Row) => string | undefined
  empty?: { title: string; text: string }
  noun?: string
  layout?: 'single' | 'cards'
  toolbar?: 'first' | 'each' | 'none'
  repeatLead?: boolean
  hideBandHeader?: boolean
  bandRight?: (band: SheetBand, i: number) => string | undefined
  paginate?: boolean
  footer?: { left?: ReactNode; right?: ReactNode }
  strip?: { left?: ReactNode; right?: ReactNode }
  rowHeight?: number
}) {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [panel, setPanel] = useState<'filters' | 'columns' | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [colFilters, setColFilters] = useState<Record<string, string>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const panelRef = useOutside(panel !== null, () => setPanel(null))

  const allCols = useMemo(() => [...lead, ...bands.flatMap((b) => b.cols)].filter((c) => !c.virtual), [lead, bands])
  const processed = useMemo(() => {
    const q = query.trim().toLowerCase()
    let out = !q ? rows : rows.filter((r) => allCols.some((c) => textOf(c, r).toLowerCase().includes(q)))
    const active = Object.entries(colFilters).filter(([, v]) => v.trim())
    if (active.length)
      out = out.filter((r) =>
        active.every(([k, v]) => {
          const c = allCols.find((x) => x.key === k)
          return !c || textOf(c, r).toLowerCase().includes(v.trim().toLowerCase())
        }),
      )
    const c = sort ? allCols.find((x) => x.key === sort.key) : undefined
    if (c && sort)
      out = [...out].sort((a, b) => {
        const av = rawOf(c, a)
        const bv = rawOf(c, b)
        const cmp = isNum(c) ? (Number(av) || 0) - (Number(bv) || 0) : av.localeCompare(bv, 'en', { numeric: true })
        return sort.dir === 'asc' ? cmp : -cmp
      })
    return out
  }, [rows, query, allCols, sort, colFilters])

  const pages = Math.max(1, Math.ceil(processed.length / pageSize))
  const current = Math.min(page, pages)
  const visible = paginate && layout === 'single' ? processed.slice((current - 1) * pageSize, current * pageSize) : processed
  const ctx: Ctx = {
    cards: layout === 'cards',
    rowHeight,
    hidden,
    sort,
    setSort,
    colFilters,
    setColFilter: (key, value) => {
      setColFilters((f) => ({ ...f, [key]: value }))
      setPage(1)
    },
    openFilter,
    setOpenFilter,
    rowClassName,
  }

  const onExport = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      exportName,
      allCols.map((c) => c.label),
      processed.map((r) => allCols.map((c) => textOf(c, r))),
    )
    toast.success(`Exported ${processed.length} ${noun}`, 'Recorded in the audit trail')
  }

  const toolbarEl = (label: string) => (
    <div ref={panelRef} className="relative">
      <ListBar
        title={label}
        summary={countLabel}
        search={{
          value: query,
          onChange: (v) => {
            setQuery(v)
            setPage(1)
          },
          placeholder: searchPlaceholder ?? 'Search',
        }}
      >
        {toolbarExtra}
        <Button
          variant="secondary"
          size="sm"
          icon="filter"
          onClick={() => setPanel(panel === 'filters' ? null : 'filters')}
          aria-expanded={panel === 'filters'}
          className={filterCount > 0 ? 'border-brand-600 text-brand-700' : ''}
        >
          Filters
          {filterCount > 0 ? (
            <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 text-caption leading-[18px] font-semibold text-white tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="layers"
          onClick={() => setPanel(panel === 'columns' ? null : 'columns')}
          aria-expanded={panel === 'columns'}
        >
          Columns{hidden.size ? ` (${hidden.size} hidden)` : ''}
        </Button>
        {allowRep('Export') ? (
          <Button variant="secondary" size="sm" icon="download" onClick={onExport}>
            Export CSV
          </Button>
        ) : null}
      </ListBar>
      {panel === 'filters' ? (
        <div className="absolute top-full right-4 z-30 mt-1 w-72 rounded-lg border border-line bg-paper p-3 shadow-lg">
          <div className="mb-2 text-caption font-semibold text-muted">Filters</div>
          {filterPanel ? (
            <div className="flex flex-col gap-2">{filterPanel}</div>
          ) : (
            <p className="text-label text-muted">Use search to filter this report.</p>
          )}
        </div>
      ) : null}
      {panel === 'columns' ? (
        <div className="absolute top-full right-4 z-30 mt-1 max-h-80 w-64 overflow-y-auto rounded-lg border border-line bg-paper p-2 shadow-lg">
          {[...lead, ...bands.flatMap((b) => b.cols)].map((c, i) => (
            <label key={c.key + i} className="flex items-center gap-2 rounded px-2 py-1.5 text-body hover:bg-sunken">
              <input
                type="checkbox"
                checked={!hidden.has(c.key)}
                onChange={() =>
                  setHidden((h) => {
                    const n = new Set(h)
                    if (n.has(c.key)) n.delete(c.key)
                    else n.add(c.key)
                    return n
                  })
                }
              />
              {c.label}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  )

  const starts = bands.map((_, i) => lead.length + bands.slice(0, i).reduce((n, b) => n + b.cols.length, 0))
  const rangeOf = (b: SheetBand, i: number) =>
    `${letter(i === 0 && lead.length ? 0 : starts[i])}–${letter(starts[i] + Math.max(b.cols.length, 1) - 1)}`
  const filtered = Boolean(query || Object.values(colFilters).some(Boolean))
  const emptyBlock =
    processed.length === 0 ? (
      empty && !filtered ? (
        <EmptyState icon="list" title={empty.title} description={empty.text} />
      ) : (
        <EmptyState icon={filtered ? 'search' : 'inbox'} title={filtered ? 'No rows match your search.' : 'No rows yet.'} />
      )
    ) : null
  const showToolbar = (i: number) => toolbar === 'each' || (toolbar === 'first' && i === 0)

  if (layout === 'cards')
    return (
      <div className="space-y-4">
        {bands.map((b, i) => (
          <section key={b.title} className="overflow-hidden rounded-xl border border-line bg-paper">
            <BandHeader band={b} range={rangeOf(b, i)} right={bandRight?.(b, i)} />
            {showToolbar(i) ? toolbarEl(b.toolbarTitle ?? title) : null}
            <div className="flex min-h-8 items-center justify-between gap-2 border-b border-line px-3.5 py-1.5 text-caption text-muted">
              <span className="font-semibold text-ink-soft">
                {processed.length} {noun}
              </span>
              <span>Source values · view only</span>
            </div>
            <BandTable band={b} lead={i === 0 || repeatLead ? lead : []} start={starts[i]} rows={visible} ctx={ctx} />
            {emptyBlock}
            <div className="border-t border-line px-3.5 py-2 text-caption text-muted">
              All {processed.length} {noun} visible · Blank cells preserved
            </div>
            {b.footer ? <div className="border-t border-line bg-sunken/60 px-3.5 py-2 text-caption text-muted">{b.footer}</div> : null}
          </section>
        ))}
      </div>
    )

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-paper">
      {bands.map((b, i) => (
        <div key={b.title}>
          {!hideBandHeader ? <BandHeader band={b} range={rangeOf(b, i)} right={bandRight?.(b, i)} /> : null}
          {showToolbar(i) ? toolbarEl(b.toolbarTitle ?? title) : null}
          {i === 0 && strip ? (
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-b border-line bg-brand-50/60 px-3.5 py-1.5 text-caption">
              <span className="font-semibold text-brand-700">{strip.left}</span>
              <span className="text-muted">{strip.right}</span>
            </div>
          ) : null}
          <BandTable band={b} lead={i === 0 || repeatLead ? lead : []} start={starts[i]} rows={visible} ctx={ctx} />
          {i === 0 && bands.length === 1 ? emptyBlock : null}
        </div>
      ))}
      {bands.length > 1 ? emptyBlock : null}
      {paginate && processed.length ? (
        <Pagination
          page={current}
          limit={pageSize}
          total={processed.length}
          onPage={setPage}
          onLimit={(n: number) => {
            setPageSize(n)
            setPage(1)
          }}
        />
      ) : null}
      {footer ? (
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-t border-line bg-sunken/60 px-3.5 py-1.5 text-caption text-muted">
          <span>{footer.left}</span>
          <span className="text-brand-700">{footer.right}</span>
        </div>
      ) : null}
    </section>
  )
}
