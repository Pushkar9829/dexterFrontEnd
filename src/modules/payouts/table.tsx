// v2 version of the current payout screens' table (`pages/payout/overview/ui.tsx` DataTable): search across every
// column, one select per declared filter (options taken from the rows), Download CSV of the filtered rows (with the
// export audit hook), money totals of the filtered rows, rows per page. Plus the small pieces those screens share.
import { useMemo, useState, type ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { apiEnabled, uploadFile } from '@/lib/api'
import { type FileValue } from '@/components/ui/Form'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import { cellCsv, cellText, isNumeric, type Cell, type ColKind, type TableData } from './overview/compute'
import { Button, Card, CardHeader, EmptyState, Field, Input, PIN_ACTIONS, Pagination, Select } from '@/ds/ui'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { Table } from '@/ds/Table'

const PILL_TONE: Record<string, string> = { High: 'danger', Medium: 'warning', Low: 'info' }
/** Status text as a badge, same colour rules as the current payout screens. */
export function Pill({ s }: { s?: string | null }) {
  if (!s) return <span className="text-subtle">—</span>
  return <StatusBadge value={s} map={PILL_TONE} />
}

export type XCol<T> = {
  label: string
  value: (r: T) => Cell
  kind?: ColKind
  cell?: (r: T) => ReactNode
  className?: string
  /** row buttons: keep this (last) column in view at the right edge */ pin?: boolean
}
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
    return rows.filter(
      (r) =>
        filters.every((f) => !fv[f.label] || f.get(r) === fv[f.label]) &&
        (!s || cols.some((c) => String(c.value(r)).toLowerCase().includes(s))),
    )
  }, [rows, filters, fv, q, cols])
  const pages = Math.max(1, Math.ceil(shown.length / limit))
  const cur = Math.min(page, pages)
  const slice = shown.slice((cur - 1) * limit, cur * limit)
  const sums = useMemo(
    () => cols.map((c) => (c.kind === 'money' ? shown.reduce((a, r) => a + Number(c.value(r) || 0), 0) : null)),
    [cols, shown],
  )
  const download = () => {
    downloadCsv(
      fileName,
      cols.map((c) => c.label),
      shown.map((r) => cols.map((c) => cellCsv(c.value(r), c.kind))),
    )
    onExport?.(shown.length)
  }
  const filtered = Boolean(q.trim() || Object.values(fv).some(Boolean))
  return (
    <Card className={`flex min-w-0 flex-col overflow-hidden ${fill ? 'min-h-60 flex-1' : ''} ${className}`}>
      {title && !fill ? <CardHeader title={title} description={description} /> : null}
      <ListBar
        title={title && fill ? <span title={typeof description === 'string' ? description : undefined}>{title}</span> : undefined}
        count={shown.length}
        of={rows.length}
        noun={['record', 'records']}
        search={{
          value: q,
          onChange: (v: string) => {
            setQ(v)
            setPage(1)
          },
          placeholder: 'Search',
          label: 'Search rows',
        }}
      >
        {filters.length ? (
          <FiltersButton
            count={Object.values(fv).filter(Boolean).length}
            onReset={() => {
              setFv({})
              setPage(1)
            }}
          >
            {filters.map((f, i) => (
              <FilterField key={f.label} label={f.label}>
                <Select
                  value={fv[f.label] ?? ''}
                  aria-label={f.label}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    setFv((x) => ({ ...x, [f.label]: e.target.value }))
                    setPage(1)
                  }}
                >
                  <option value="">All</option>
                  {filterOpts[i].map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ))}
          </FiltersButton>
        ) : null}
        {toolbar}
        <Button variant="secondary" size="sm" icon="download" onClick={download} title="Download the filtered rows as CSV">
          Export CSV
        </Button>
      </ListBar>
      {slice.length ? (
        <div className={fill ? 'scrollbar-thin min-h-0 flex-1 overflow-auto' : 'scrollbar-thin min-h-0 overflow-auto'}>
          <Table minWidth={minWidth}>
            <thead>
              <tr>
                <th scope="col" className="sticky top-0 z-10 w-14">
                  S.N.
                </th>
                {cols.map((c) => (
                  <th
                    key={c.label}
                    scope="col"
                    className={`sticky top-0 ${c.pin ? PIN_ACTIONS.headerClassName : 'z-10'} ${isNumeric(c.kind) ? 'text-right' : ''}`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((r, i) => (
                <tr
                  key={rowKey(r)}
                  onClick={
                    onRowClick
                      ? (e) => {
                          if ((e.target as HTMLElement).closest('a, button, input, select')) return
                          onRowClick(r)
                        }
                      : undefined
                  }
                  className={onRowClick ? 'group/row cursor-pointer hover:bg-brand-50/50' : 'group/row hover:bg-brand-50/30'}
                >
                  <td className="text-muted tabular-nums">{(cur - 1) * limit + i + 1}</td>
                  {cols.map((c) => {
                    const v = c.value(r)
                    return (
                      <td
                        key={c.label}
                        className={`whitespace-nowrap ${isNumeric(c.kind) ? 'text-right tabular-nums' : ''} ${c.kind === 'money' && Number(v) < 0 ? 'text-danger-700' : ''} ${c.pin ? PIN_ACTIONS.className : ''} ${c.className ?? ''}`}
                      >
                        {c.cell ? c.cell(r) : c.kind === 'status' ? <Pill s={String(v)} /> : cellText(v, c.kind)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            {totals && sums.some((x) => x !== null) ? (
              <tfoot>
                <tr className={fill ? 'sticky bottom-0 z-[6] bg-sunken font-semibold' : 'bg-sunken font-semibold'}>
                  <td />
                  {cols.map((c, i) => (
                    <td
                      key={c.label}
                      className={`whitespace-nowrap ${isNumeric(c.kind) ? 'text-right tabular-nums' : ''} ${c.pin ? 'sticky right-0 bg-sunken shadow-[inset_1px_0_0_#dfe5ee]' : ''}`}
                    >
                      {i === 0 ? 'Total (filtered)' : sums[i] !== null ? cellText(sums[i]!, 'money') : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </Table>
        </div>
      ) : (
        <EmptyState icon={filtered ? 'search' : 'inbox'} title={empty} />
      )}
      {shown.length ? (
        <Pagination
          page={cur}
          limit={limit}
          total={shown.length}
          onPage={setPage}
          onLimit={(n: number) => {
            setLimit(n)
            setPage(1)
          }}
        />
      ) : null}
    </Card>
  )
}

/** Generic report / answer payload through XTable (first two status or named columns become filters). */
export function ResultTable({
  data,
  title,
  fileName,
  onExport,
  filterCols = [],
  fill = false,
}: {
  data: TableData
  title?: ReactNode
  fileName: string
  onExport?: (n: number) => void
  filterCols?: string[]
  fill?: boolean
}) {
  type R = { i: number; c: Cell[] }
  const rows = useMemo<R[]>(() => data.rows.map((c, i) => ({ i, c })), [data])
  const cols = useMemo<XCol<R>[]>(
    () => data.columns.map((col, j) => ({ label: col.label, kind: col.kind, value: (r: R) => r.c[j] })),
    [data],
  )
  const filters = useMemo<XFilter<R>[]>(() => {
    const idx = data.columns.map((c, j) => ({ c, j })).filter(({ c }) => c.kind === 'status' || filterCols.includes(c.label))
    return idx.slice(0, 2).map(({ c, j }) => ({ label: c.label, get: (r: R) => String(r.c[j]) }))
  }, [data, filterCols])
  return (
    <XTable
      fill={fill}
      title={title}
      cols={cols}
      rows={rows}
      filters={filters}
      fileName={fileName}
      onExport={onExport}
      rowKey={(r) => String(r.i)}
    />
  )
}

/** One-line filter bar (a Card) above a register / report table: no field labels (aria-label / title instead). */
export const BAR = 'flex shrink-0 items-center gap-2 overflow-x-auto px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1'
export function RowSel({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly Opt[]
  all: string | null
}) {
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
export function FSel({
  label,
  value,
  onChange,
  options,
  all = 'All',
  className = '',
  required,
  error,
  disabled,
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly Opt[]
  all?: string | null
  className?: string
  required?: boolean
  error?: string
  disabled?: boolean
  hint?: ReactNode
}) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      <Select
        value={value}
        invalid={Boolean(error)}
        disabled={disabled}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
        aria-label={label}
      >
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
export function FIn({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  className = '',
  required,
  error,
  disabled,
  hint,
  maxLength,
  min,
  max,
  readOnly,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  className?: string
  required?: boolean
  error?: string
  disabled?: boolean
  hint?: ReactNode
  maxLength?: number
  min?: string
  max?: string
  readOnly?: boolean
}) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        invalid={Boolean(error)}
        disabled={disabled}
        readOnly={readOnly}
        maxLength={maxLength}
        min={min}
        max={max}
        aria-label={label}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      />
    </Field>
  )
}

/**
 * One attached file, same behaviour as the current app's FileDrop: size limit, accepted types, and in API mode the
 * file is uploaded straight away (value.fileId / uploading / error) so the form can send the backend file id.
 */
export function FileField({
  label,
  value,
  onChange,
  accept,
  maxMb = 5,
  required,
  error,
  hint,
  disabled,
  purpose,
  entity,
  fileRef,
}: {
  label: string
  value: FileValue
  onChange: (f: FileValue) => void
  accept?: string
  maxMb?: number
  required?: boolean
  error?: string
  hint?: ReactNode
  disabled?: boolean
  purpose?: string
  entity?: string
  fileRef?: string
}) {
  const take = (f: File) => {
    const base = { name: f.name, size: f.size, file: f }
    if (!apiEnabled) return onChange(base)
    onChange({ ...base, uploading: true })
    uploadFile(f, { purpose, entity, ref: fileRef })
      .then((r) => onChange({ ...base, fileId: r.fileId }))
      .catch((e: unknown) => onChange({ ...base, error: e instanceof Error ? e.message : 'Upload failed' }))
  }
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      {value ? (
        <FileRow
          name={value.name}
          size={value.size}
          state={value.uploading ? 'busy' : value.error ? 'error' : 'ready'}
          note={value.error ? `Upload failed: ${value.error}` : null}
          onRemove={disabled ? undefined : () => onChange(null)}
        />
      ) : (
        <FileDrop accept={accept} maxMb={maxMb} disabled={disabled} invalid={!!error} aria-label={label} onFiles={([f]) => take(f)} />
      )}
    </Field>
  )
}

export type GCol<T> = {
  key: string
  header: ReactNode
  cell: (r: T) => ReactNode
  footer?: ReactNode
  right?: boolean
  className?: string
  /** as XCol.pin */ pin?: boolean
}
/**
 * Plain table with an optional footer row (totals) and built-in paging, for lists whose filters live outside the
 * table (as the current Business Model screens' DataTable with `showFooter`).
 */
/** `fill`: the card takes the free height and only the rows scroll; the toolbar is one line. */
export function GridTable<T>({
  cols,
  rows,
  rowKey,
  onRowClick,
  footer = false,
  minWidth = 900,
  empty = 'No records for the selected filters.',
  pageSize = 10,
  toolbar,
  fill = false,
}: {
  cols: GCol<T>[]
  rows: T[]
  rowKey: (r: T) => string
  onRowClick?: (r: T) => void
  footer?: boolean
  minWidth?: number
  empty?: ReactNode
  pageSize?: number
  toolbar?: ReactNode
  fill?: boolean
}) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(pageSize)
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const cur = Math.min(page, pages)
  const slice = rows.slice((cur - 1) * limit, cur * limit)
  const th = 'sticky top-0'
  return (
    <Card className={fill ? 'flex min-h-60 min-w-0 flex-1 flex-col overflow-hidden' : 'flex min-w-0 flex-col overflow-hidden'}>
      {toolbar}
      {rows.length ? (
        <div className={fill ? 'scrollbar-thin min-h-0 flex-1 overflow-auto' : 'scrollbar-thin min-h-0 overflow-auto'}>
          <Table minWidth={minWidth}>
            <thead>
              <tr>
                <th scope="col" className="sticky top-0 z-10 w-14">
                  S.N.
                </th>
                {cols.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={`${th} ${c.pin ? PIN_ACTIONS.headerClassName : 'z-10'} ${c.right ? 'text-right' : ''}`}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((r, i) => (
                <tr
                  key={rowKey(r)}
                  onClick={
                    onRowClick
                      ? (e) => {
                          if ((e.target as HTMLElement).closest('a, button, input, select')) return
                          onRowClick(r)
                        }
                      : undefined
                  }
                  className={onRowClick ? 'group/row cursor-pointer hover:bg-brand-50/50' : 'group/row hover:bg-brand-50/30'}
                >
                  <td className="text-muted tabular-nums">{(cur - 1) * limit + i + 1}</td>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap ${c.right ? 'text-right tabular-nums' : ''} ${c.pin ? PIN_ACTIONS.className : ''} ${c.className ?? ''}`}
                    >
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer ? (
              <tfoot>
                <tr className={fill ? 'sticky bottom-0 z-[6] bg-sunken font-semibold' : 'bg-sunken font-semibold'}>
                  <td />
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap ${c.right ? 'text-right tabular-nums' : ''} ${c.pin ? 'sticky right-0 bg-sunken shadow-[inset_1px_0_0_#dfe5ee]' : ''}`}
                    >
                      {c.footer ?? ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </Table>
        </div>
      ) : typeof empty === 'string' ? (
        <EmptyState icon="inbox" title={empty} />
      ) : (
        empty
      )}
      {rows.length ? (
        <Pagination
          page={cur}
          limit={limit}
          total={rows.length}
          onPage={setPage}
          onLimit={(n: number) => {
            setLimit(n)
            setPage(1)
          }}
        />
      ) : null}
    </Card>
  )
}
