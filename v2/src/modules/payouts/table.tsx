// v2 version of the current payout screens' table (`pages/payout/overview/ui.tsx` DataTable): search across every
// column, one select per declared filter (options taken from the rows), Download CSV of the filtered rows (with the
// export audit hook), money totals of the filtered rows, rows per page. Plus the small pieces those screens share.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { apiEnabled, uploadFile } from '@/lib/api'
import { fmtSize, type FileValue } from '@/components/ui/Form'
import { Icon } from '~/ds/icons'
import { cellCsv, cellText, isNumeric, type Cell, type ColKind, type TableData } from '@/pages/payout/overview/compute'
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Pagination, SearchInput, Select } from '~/ds/ui'

type Tone = 'success' | 'danger' | 'warning' | 'info' | 'brand' | 'neutral' | 'violet'

const PILL_TONE: Record<string, Tone> = {
  Profitable: 'success', 'Loss Making': 'danger', 'Break-even': 'warning', Incomplete: 'neutral', 'Reconciliation Pending': 'warning',
  Matched: 'success', 'Variance Found': 'warning', Variance: 'warning', 'Data Pending': 'neutral',
  Paid: 'success', Pending: 'warning', Hold: 'warning', 'On Hold': 'warning', Failed: 'danger', Credited: 'success',
  High: 'danger', Medium: 'warning', Low: 'info', Acknowledged: 'success', Dismissed: 'neutral', Open: 'warning',
  Verified: 'success', Missing: 'danger', 'Not set': 'neutral', 'Pending Finance decision': 'warning',
  Approved: 'success', Active: 'success', Rejected: 'danger', Draft: 'neutral', Inactive: 'neutral', Superseded: 'neutral',
  'Pending Approval': 'warning', Submitted: 'warning', Final: 'success', Ready: 'brand', Released: 'info', Reconciled: 'success',
}
/** Status text as a badge, same colour rules as the current payout screens. */
export function Pill({ s }: { s?: string | null }) {
  if (!s) return <span className="text-subtle">—</span>
  return <Badge tone={PILL_TONE[s] ?? 'neutral'} dot>{s}</Badge>
}

export type XCol<T> = { label: string; value: (r: T) => Cell; kind?: ColKind; cell?: (r: T) => ReactNode; className?: string }
export type XFilter<T> = { label: string; get: (r: T) => string }

export function XTable<T>({
  title,
  description,
  cols,
  rows,
  filters = [],
  fileName,
  onExport,
  pageSize = 10,
  rowKey,
  onRowClick,
  toolbar,
  totals = true,
  empty = 'No records for the selected filters.',
  minWidth = 900,
  className = '',
  fill = false,
}: {
  title?: ReactNode
  description?: ReactNode
  cols: XCol<T>[]
  rows: T[]
  filters?: XFilter<T>[]
  fileName: string
  onExport?: (count: number) => void
  pageSize?: number
  rowKey: (r: T) => string
  onRowClick?: (r: T) => void
  toolbar?: ReactNode
  totals?: boolean
  empty?: string
  minWidth?: number
  className?: string
  /** list screens: the card takes the free height, title + filters on one line, only the rows scroll */
  fill?: boolean
}) {
  const [q, setQ] = useState('')
  const [fv, setFv] = useState<Record<string, string>>({})
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(pageSize)
  const filterOpts = useMemo(() => filters.map((f) => [...new Set(rows.map(f.get).filter(Boolean))].sort()), [filters, rows])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => filters.every((f) => !fv[f.label] || f.get(r) === fv[f.label]) && (!s || cols.some((c) => String(c.value(r)).toLowerCase().includes(s))))
  }, [rows, filters, fv, q, cols])
  const pages = Math.max(1, Math.ceil(shown.length / limit))
  const cur = Math.min(page, pages)
  const slice = shown.slice((cur - 1) * limit, cur * limit)
  const sums = useMemo(() => cols.map((c) => (c.kind === 'money' ? shown.reduce((a, r) => a + Number(c.value(r) || 0), 0) : null)), [cols, shown])
  const download = () => {
    downloadCsv(fileName, cols.map((c) => c.label), shown.map((r) => cols.map((c) => cellCsv(c.value(r), c.kind))))
    onExport?.(shown.length)
  }
  const filtered = Boolean(q.trim() || Object.values(fv).some(Boolean))
  return (
    <Card className={`flex min-w-0 flex-col overflow-hidden ${fill ? 'min-h-60 flex-1' : ''} ${className}`}>
      {title && !fill ? <CardHeader title={title} description={description} /> : null}
      <div className={fill ? 'flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2' : 'flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2'}>
        {title && fill ? (
          <span className="max-w-[22rem] min-w-0 shrink truncate text-body font-semibold text-ink" title={typeof description === 'string' ? description : undefined}>
            {title}
          </span>
        ) : null}
        <SearchInput className={fill ? 'w-52 shrink-0' : 'w-full sm:w-52'} value={q} onChange={(v: string) => { setQ(v); setPage(1) }} placeholder="Search…" aria-label="Search rows" />
        {filters.map((f, i) => (
          <Select key={f.label} className={fill ? 'w-44 shrink-0' : 'w-44'} value={fv[f.label] ?? ''} aria-label={f.label} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => { setFv((x) => ({ ...x, [f.label]: e.target.value })); setPage(1) }}>
            <option value="">{f.label}: all</option>
            {filterOpts[i].map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </Select>
        ))}
        {filtered ? (
          <Button className={fill ? 'shrink-0' : undefined} variant="edit-outline" size="sm" icon="refresh" onClick={() => { setQ(''); setFv({}); setPage(1) }}>Reset</Button>
        ) : null}
        <div className={fill ? 'ml-auto flex shrink-0 items-center gap-2' : 'ml-auto flex flex-wrap items-center gap-2'}>
          {toolbar}
          <Button variant="secondary" size="sm" icon="download" onClick={download} title="Download the filtered rows as CSV">Export CSV</Button>
        </div>
      </div>
      {slice.length ? (
        <div className={fill ? 'scrollbar-thin min-h-0 flex-1 overflow-auto' : 'scrollbar-thin min-h-0 overflow-auto'}>
          <table className="w-full border-separate border-spacing-0 text-left text-body" style={{ minWidth }}>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.label} scope="col" className={`sticky top-0 z-10 border-b border-brand-100 bg-brand-50 px-3 py-2 text-caption font-semibold whitespace-nowrap text-brand-800 ${isNumeric(c.kind) ? 'text-right' : ''}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
              {slice.map((r) => (
                <tr key={rowKey(r)} onClick={onRowClick ? (e) => { if ((e.target as HTMLElement).closest('a, button, input, select')) return; onRowClick(r) } : undefined} className={onRowClick ? 'cursor-pointer hover:bg-brand-50/50' : 'hover:bg-brand-50/30'}>
                  {cols.map((c) => {
                    const v = c.value(r)
                    return (
                      <td key={c.label} className={`px-3 py-2 whitespace-nowrap ${isNumeric(c.kind) ? 'text-right tabular-nums' : ''} ${c.kind === 'money' && Number(v) < 0 ? 'text-danger-700' : ''} ${c.className ?? ''}`}>
                        {c.cell ? c.cell(r) : c.kind === 'status' ? <Pill s={String(v)} /> : cellText(v, c.kind)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            {totals && sums.some((x) => x !== null) ? (
              <tfoot>
                <tr className={fill ? 'sticky bottom-0 bg-sunken font-semibold' : 'bg-sunken font-semibold'}>
                  {cols.map((c, i) => (
                    <td key={c.label} className={`border-t border-line px-3 py-2 whitespace-nowrap ${isNumeric(c.kind) ? 'text-right tabular-nums' : ''}`}>
                      {i === 0 ? 'Total (filtered)' : sums[i] !== null ? cellText(sums[i]!, 'money') : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      ) : (
        <EmptyState icon={filtered ? 'search' : 'inbox'} title={empty} />
      )}
      {shown.length ? <Pagination page={cur} limit={limit} total={shown.length} onPage={setPage} onLimit={(n: number) => { setLimit(n); setPage(1) }} /> : null}
    </Card>
  )
}

/** Generic report / answer payload through XTable (first two status or named columns become filters). */
export function ResultTable({ data, title, fileName, onExport, filterCols = [], fill = false }: { data: TableData; title?: ReactNode; fileName: string; onExport?: (n: number) => void; filterCols?: string[]; fill?: boolean }) {
  type R = { i: number; c: Cell[] }
  const rows = useMemo<R[]>(() => data.rows.map((c, i) => ({ i, c })), [data])
  const cols = useMemo<XCol<R>[]>(() => data.columns.map((col, j) => ({ label: col.label, kind: col.kind, value: (r: R) => r.c[j] })), [data])
  const filters = useMemo<XFilter<R>[]>(() => {
    const idx = data.columns.map((c, j) => ({ c, j })).filter(({ c }) => c.kind === 'status' || filterCols.includes(c.label))
    return idx.slice(0, 2).map(({ c, j }) => ({ label: c.label, get: (r: R) => String(r.c[j]) }))
  }, [data, filterCols])
  return <XTable fill={fill} title={title} cols={cols} rows={rows} filters={filters} fileName={fileName} onExport={onExport} rowKey={(r) => String(r.i)} />
}

/** One-line filter bar (a Card) above a register / report table: no field labels (aria-label / title instead). */
export const BAR = 'flex shrink-0 items-center gap-2 overflow-x-auto px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1'
export function RowSel({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: readonly Opt[]; all: string | null }) {
  return (
    <Select value={value} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)} aria-label={label} title={label}>
      {all !== null ? <option value="">{all}</option> : null}
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value
        return (
          <option key={v} value={v}>
            {typeof o === 'string' ? o : o.label}
          </option>
        )
      })}
    </Select>
  )
}

/** Label / value pairs in two columns (drill-down dialogs). */
export function Kv({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-body sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-line py-1">
          <dt className="text-muted">{k}</dt>
          <dd className="text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

type Opt = string | { value: string; label: string }
/** Labelled select; `all` adds an empty first option (null = none). */
export function FSel({ label, value, onChange, options, all = 'All', className = '', required, error, disabled, hint }: { label: string; value: string; onChange: (v: string) => void; options: readonly Opt[]; all?: string | null; className?: string; required?: boolean; error?: string; disabled?: boolean; hint?: ReactNode }) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      <Select value={value} invalid={Boolean(error)} disabled={disabled} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)} aria-label={label}>
        {all !== null ? <option value="">{all}</option> : null}
        {options.map((o) => {
          const v = typeof o === 'string' ? o : o.value
          return (
            <option key={v} value={v}>
              {typeof o === 'string' ? o : o.label}
            </option>
          )
        })}
      </Select>
    </Field>
  )
}

/** Labelled input. */
export function FIn({ label, value, onChange, placeholder, type = 'text', className = '', required, error, disabled, hint, maxLength, min, max, readOnly }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; className?: string; required?: boolean; error?: string; disabled?: boolean; hint?: ReactNode; maxLength?: number; min?: string; max?: string; readOnly?: boolean }) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      <Input type={type} value={value} placeholder={placeholder} invalid={Boolean(error)} disabled={disabled} readOnly={readOnly} maxLength={maxLength} min={min} max={max} aria-label={label} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} />
    </Field>
  )
}

/**
 * One attached file, same behaviour as the current app's FileDrop: size limit, accepted types, and in API mode the
 * file is uploaded straight away (value.fileId / uploading / error) so the form can send the backend file id.
 */
export function FileField({ label, value, onChange, accept, maxMb = 5, required, error, hint, disabled, purpose, entity, fileRef }: { label: string; value: FileValue; onChange: (f: FileValue) => void; accept?: string; maxMb?: number; required?: boolean; error?: string; hint?: ReactNode; disabled?: boolean; purpose?: string; entity?: string; fileRef?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [tooBig, setTooBig] = useState('')
  const take = (f?: File) => {
    if (!f) return
    if (f.size > maxMb * 1024 * 1024) return setTooBig(`File is larger than ${maxMb} MB.`)
    setTooBig('')
    const base = { name: f.name, size: f.size, file: f }
    if (!apiEnabled) return onChange(base)
    onChange({ ...base, uploading: true })
    uploadFile(f, { purpose, entity, ref: fileRef })
      .then((r) => onChange({ ...base, fileId: r.fileId }))
      .catch((e: unknown) => onChange({ ...base, error: e instanceof Error ? e.message : 'Upload failed' }))
  }
  return (
    <Field label={label} required={required} error={error || tooBig} hint={hint}>
      {value ? (
        <div className="flex items-center gap-3 rounded-lg border border-success-600/20 bg-success-50 px-3 py-2">
          <Icon name="checkCircle" size={16} className="shrink-0 text-success-600" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-body font-medium text-ink">{value.name}</div>
            <div className={`text-caption ${value.error ? 'text-danger-700' : 'text-muted'}`}>{fmtSize(value.size)} · {value.uploading ? 'Uploading…' : value.error ? `Upload failed: ${value.error}` : 'Uploaded'}</div>
          </div>
          {!disabled ? <Button variant="danger-outline" size="icon-sm" icon="x" onClick={() => onChange(null)} aria-label="Remove file" /> : null}
        </div>
      ) : (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          onClick={() => !disabled && ref.current?.click()}
          onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ref.current?.click() } }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); if (!disabled) take(e.dataTransfer.files?.[0]) }}
          className={`flex items-center gap-3 rounded-lg border border-dashed px-3 py-2 text-body ${disabled ? 'cursor-not-allowed border-line bg-sunken opacity-70' : 'cursor-pointer border-line-strong bg-paper hover:border-brand-200 hover:bg-brand-50/50'}`}
        >
          <Icon name="file" size={16} className="shrink-0 text-brand-600" />
          <span className="min-w-0">
            <span className="block font-medium text-ink">Click to upload or drag a file</span>
            <span className="block text-caption text-muted">{accept ? `${accept.replace(/\./g, '').replace(/,/g, ', ').toUpperCase()} · ` : ''}max {maxMb} MB</span>
          </span>
          <input ref={ref} type="file" className="sr-only" accept={accept} disabled={disabled} onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      )}
    </Field>
  )
}

export type GCol<T> = { key: string; header: ReactNode; cell: (r: T) => ReactNode; footer?: ReactNode; right?: boolean; className?: string }
/**
 * Plain table with an optional footer row (totals) and built-in paging, for lists whose filters live outside the
 * table (as the current Business Model screens' DataTable with `showFooter`).
 */
/** `fill`: the card takes the free height and only the rows scroll; the toolbar is one line. */
export function GridTable<T>({ cols, rows, rowKey, onRowClick, footer = false, minWidth = 900, empty = 'No records for the selected filters.', pageSize = 10, toolbar, fill = false }: { cols: GCol<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; footer?: boolean; minWidth?: number; empty?: ReactNode; pageSize?: number; toolbar?: ReactNode; fill?: boolean }) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(pageSize)
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const cur = Math.min(page, pages)
  const slice = rows.slice((cur - 1) * limit, cur * limit)
  const th = 'sticky top-0 z-10 border-b border-brand-100 bg-brand-50 px-3 py-2 text-caption font-semibold whitespace-nowrap text-brand-800'
  return (
    <Card className={fill ? 'flex min-h-60 min-w-0 flex-1 flex-col overflow-hidden' : 'flex min-w-0 flex-col overflow-hidden'}>
      {toolbar ? <div className={fill ? 'flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2' : 'flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2'}>{toolbar}</div> : null}
      {rows.length ? (
        <div className={fill ? 'scrollbar-thin min-h-0 flex-1 overflow-auto' : 'scrollbar-thin min-h-0 overflow-auto'}>
          <table className="w-full border-separate border-spacing-0 text-left text-body" style={{ minWidth }}>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.key} scope="col" className={`${th} ${c.right ? 'text-right' : ''}`}>{c.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="[&>tr>td]:border-b [&>tr>td]:border-line">
              {slice.map((r) => (
                <tr key={rowKey(r)} onClick={onRowClick ? (e) => { if ((e.target as HTMLElement).closest('a, button, input, select')) return; onRowClick(r) } : undefined} className={onRowClick ? 'cursor-pointer hover:bg-brand-50/50' : 'hover:bg-brand-50/30'}>
                  {cols.map((c) => (
                    <td key={c.key} className={`px-3 py-2 align-middle whitespace-nowrap ${c.right ? 'text-right tabular-nums' : ''} ${c.className ?? ''}`}>{c.cell(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer ? (
              <tfoot>
                <tr className={fill ? 'sticky bottom-0 bg-sunken font-semibold' : 'bg-sunken font-semibold'}>
                  {cols.map((c) => (
                    <td key={c.key} className={`px-3 py-2 whitespace-nowrap ${c.right ? 'text-right tabular-nums' : ''}`}>{c.footer ?? ''}</td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      ) : typeof empty === 'string' ? (
        <EmptyState icon="inbox" title={empty} />
      ) : (
        empty
      )}
      {rows.length ? <Pagination page={cur} limit={limit} total={rows.length} onPage={setPage} onLimit={(n: number) => { setLimit(n); setPage(1) }} /> : null}
    </Card>
  )
}
