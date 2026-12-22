// Shared bits for the CBR report screens (datewise register, daily CBR, EOD summary): column filters and column
// chooser popovers, sortable header, report-mode links and the print rules (the current pages used ExcelGrid's
// toolbar for the same features).
import { useMemo, useState, type ReactNode } from 'react'
import { Input } from '@/ds/ui'
import { onSelect } from '../shared'
import { ColumnsButton } from '@/ds/columns'
import { FiltersButton, FilterField } from '@/ds/ListBar'

export { withReport as reportLink } from '@/lib/helpers'

export type Col<T> = {
  key: string
  label: string
  /** text used for search, column filters, sort and the CSV export */
  text: (r: T) => string
  /** numeric sort value (amounts, dates as iso) */
  sortValue?: (r: T) => number | string
  cell?: (r: T) => ReactNode
  align?: 'right'
  filterable?: boolean
  sortable?: boolean
}

export type Sort = { key: string; dir: 'asc' | 'desc' } | null

/** Search + per-column "contains" filters + hidden columns + sort, as in the current grids. */
export function useGrid<T>(rows: T[], cols: Col<T>[], opts: { search?: (r: T) => string[]; initialSort?: Sort } = {}) {
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<Sort>(opts.initialSort ?? null)
  const { search } = opts
  const out = useMemo(() => {
    const s = q.trim().toLowerCase()
    let res = rows.filter((r) => !s || (search ? search(r) : cols.map((c) => c.text(r))).some((v) => v.toLowerCase().includes(s)))
    for (const [k, f] of Object.entries(filters)) {
      const c = cols.find((x) => x.key === k)
      if (c && f.trim()) res = res.filter((r) => c.text(r).toLowerCase().includes(f.trim().toLowerCase()))
    }
    if (sort) {
      const c = cols.find((x) => x.key === sort.key)
      if (c)
        res = [...res].sort((a, b) => {
          const av = c.sortValue ? c.sortValue(a) : c.text(a)
          const bv = c.sortValue ? c.sortValue(b) : c.text(b)
          const cmp =
            typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'en', { numeric: true })
          return sort.dir === 'asc' ? cmp : -cmp
        })
    }
    return res
  }, [rows, cols, q, filters, sort, search])
  const toggleSort = (k: string) =>
    setSort((s) => (s?.key !== k ? { key: k, dir: 'asc' } : s.dir === 'asc' ? { key: k, dir: 'desc' } : null))
  const activeFilters = Object.values(filters).filter((v) => v.trim()).length
  return {
    rows: out,
    q,
    setQ,
    filters,
    setFilters,
    hidden,
    setHidden,
    sort,
    toggleSort,
    activeFilters,
    visible: cols.filter((c) => !hidden.has(c.key)),
  }
}

/** "Filters" (per column, contains) and "Columns" (show / hide) buttons. */
export function GridTools<T>({ cols, g }: { cols: Col<T>[]; g: ReturnType<typeof useGrid<T>> }) {
  return (
    <div className="flex gap-2">
      <FiltersButton count={g.activeFilters} onReset={() => g.setFilters({})}>
        {cols
          .filter((c) => c.filterable)
          .map((c) => (
            <FilterField key={c.key} label={c.label}>
              <Input
                aria-label={c.label}
                value={g.filters[c.key] ?? ''}
                onChange={onSelect((v) => g.setFilters((f) => ({ ...f, [c.key]: v })))}
                placeholder="Contains…"
              />
            </FilterField>
          ))}
      </FiltersButton>
      <ColumnsButton
        columns={cols.map((c) => ({ key: c.key, header: c.label }))}
        hidden={[...g.hidden]}
        onChange={(keys) => g.setHidden(new Set(keys))}
      />
    </div>
  )
}

/** Print: hide the console chrome and anything marked `.no-print`. */
export function PrintStyle({ landscape }: { landscape?: boolean }) {
  return (
    <style>{`@media print {
  aside, nav, body header.sticky, .no-print { display: none !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; }
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; }
}`}</style>
  )
}
