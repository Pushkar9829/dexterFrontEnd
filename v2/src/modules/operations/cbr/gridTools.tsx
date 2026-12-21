// Shared bits for the CBR report screens (datewise register, daily CBR, EOD summary): column filters and column
// chooser popovers, sortable header, report-mode links and the print rules (the current pages used ExcelGrid's
// toolbar for the same features).
import { useMemo, useState, type ReactNode } from 'react'
import { Button, Input } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { onSelect } from '../shared'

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
          const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'en', { numeric: true })
          return sort.dir === 'asc' ? cmp : -cmp
        })
    }
    return res
  }, [rows, cols, q, filters, sort, search])
  const toggleSort = (k: string) => setSort((s) => (s?.key !== k ? { key: k, dir: 'asc' } : s.dir === 'asc' ? { key: k, dir: 'desc' } : null))
  const toggleHidden = (k: string) =>
    setHidden((h) => {
      const n = new Set(h)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
  const activeFilters = Object.values(filters).filter((v) => v.trim()).length
  return { rows: out, q, setQ, filters, setFilters, hidden, setHidden, toggleHidden, sort, toggleSort, activeFilters, visible: cols.filter((c) => !hidden.has(c.key)) }
}

/** Header label with a sort toggle (asc → desc → off). */
export function SortHead({ label, k, sort, onSort }: { label: string; k: string; sort: Sort; onSort: (k: string) => void }) {
  const s = sort?.key === k ? sort.dir : null
  return (
    <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 ${s ? 'text-brand-700' : ''}`} aria-label={`Sort by ${label}`}>
      {label}
      <Icon name={s === 'asc' ? 'chevronDown' : s === 'desc' ? 'chevronDown' : 'chevronsUpDown'} size={11} className={s === 'asc' ? 'rotate-180' : ''} />
    </button>
  )
}

/** Small popover anchored under a toolbar button. */
export function Popover({ open, onClose, children, footer }: { open: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null
  return (
    <>
      <div className="fixed inset-0 z-20" onClick={onClose} aria-hidden />
      <div className="absolute top-full right-0 z-30 mt-1 max-h-80 w-72 overflow-y-auto rounded-lg border border-line bg-paper p-3 shadow-lg">
        {children}
        <div className="mt-2 flex justify-between">
          {footer}
          <Button icon="check" size="sm" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </>
  )
}

/** "Filters" (per column, contains) and "Columns" (show / hide) buttons. */
export function GridTools<T>({ cols, g }: { cols: Col<T>[]; g: ReturnType<typeof useGrid<T>> }) {
  const [panel, setPanel] = useState<'filters' | 'columns' | null>(null)
  return (
    <div className="relative flex gap-2">
      <Button variant="secondary" size="sm" icon="filter" onClick={() => setPanel(panel === 'filters' ? null : 'filters')}>
        Filters{g.activeFilters ? ` · ${g.activeFilters}` : ''}
      </Button>
      <Button variant="secondary" size="sm" icon="layers" onClick={() => setPanel(panel === 'columns' ? null : 'columns')}>
        Columns{g.hidden.size ? ` · ${g.hidden.size} hidden` : ''}
      </Button>
      <Popover
        open={panel === 'filters'}
        onClose={() => setPanel(null)}
        footer={
          <Button icon="x" size="sm" variant="secondary" onClick={() => g.setFilters({})}>
            Clear all
          </Button>
        }
      >
        <div className="space-y-2">
          {cols
            .filter((c) => c.filterable)
            .map((c) => (
              <label key={c.key} className="block">
                <span className="mb-1 block text-label font-medium text-ink">{c.label}</span>
                <Input value={g.filters[c.key] ?? ''} onChange={onSelect((v) => g.setFilters((f) => ({ ...f, [c.key]: v })))} placeholder="Contains…" />
              </label>
            ))}
        </div>
      </Popover>
      <Popover
        open={panel === 'columns'}
        onClose={() => setPanel(null)}
        footer={
          <Button icon="eye" size="sm" variant="secondary" onClick={() => g.setHidden(new Set())}>
            Show all
          </Button>
        }
      >
        {cols.map((c) => (
          <label key={c.key} className="flex items-center gap-2 rounded px-1.5 py-1 text-body hover:bg-sunken">
            <input type="checkbox" checked={!g.hidden.has(c.key)} onChange={() => g.toggleHidden(c.key)} />
            {c.label}
          </label>
        ))}
      </Popover>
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

/** Adds `source=report` to a link while the page is in report mode (as the current pages do). */
export const reportLink = (to: string, isReport: boolean) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)
