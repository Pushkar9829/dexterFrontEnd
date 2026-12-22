// Building blocks for the Master Data hub pages (v2). Same shapes as the current app's hub kit
// (pages/masterdata/hub/ui.tsx) so each page keeps its toolbars, filters, tables, forms and downloads, drawn with the
// MealJi components. Data, rights and drafts come from the current app's hub store and hooks.
import { Children, cloneElement, isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled, uploadFile } from '@/lib/api'
import { loadCategories, loadMasterAudit, loadNetwork, loadSites, useMasterLoad } from '@/data/network'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Button,
  Card,
  DataTable as DsTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Pagination,
  Segmented,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs as DsTabs } from '@/ds/kit'
import { ListBar } from '@/ds/ListBar'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { Table } from '@/ds/Table'
import { downloadCsv } from '@/lib/export'

type Ev = { target: { value: string } }

// ── Page shell: breadcrumb (Master Data) + title + description ─────────────
type Slice = 'sites' | 'categories' | 'network' | 'audit'
/** Re-reads the given master-data slices from the server (API mode). */
export const refreshSlices = (which: Slice[]) =>
  Promise.all(
    which.map((w) =>
      w === 'sites' ? loadSites(true) : w === 'categories' ? loadCategories() : w === 'network' ? loadNetwork(true) : loadMasterAudit(),
    ),
  ).catch(() => undefined)
// info: page text shown in the (i) button next to the breadcrumbs instead of a line under the header (20.12.2026)
export function PageShell({
  title,
  sub,
  info,
  actions,
  children,
  back = true,
  fill = false,
  refresh,
}: {
  title: string
  sub?: ReactNode
  info?: ReactNode
  actions?: ReactNode
  children: ReactNode
  back?: boolean
  fill?: boolean
  refresh?: Slice[]
}) {
  const head = refresh ? (
    <>
      <Button variant="secondary" size="sm" icon="refresh" onClick={() => void refreshSlices(refresh)}>
        Refresh
      </Button>
      {actions}
    </>
  ) : (
    actions
  )
  return (
    // fill: the page takes the screen height and only the table rows scroll (21.12.2026)
    <div
      data-crisp-page
      data-fill={fill || undefined}
      className={`${fill ? 'flex min-h-0 flex-1 flex-col gap-3 [&>*]:shrink-0' : 'space-y-4 pb-8'} ${CRISP_SCOPE}`}
    >
      <div>
        <PageHeader
          title={title}
          breadcrumbs={back ? [{ label: 'Master data', to: '/master-data' }, { label: title }] : undefined}
          actions={head}
          info={info ?? sub}
        />
      </div>
      {children}
    </div>
  )
}

/** Loads the slices a hub page needs (API mode) and shows loading / error states instead of an empty page. */
export function HubLoad({ which, children }: { which: ('sites' | 'categories' | 'network' | 'audit')[]; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  return (
    <HubLoadInner key={attempt} which={which} onRetry={() => setAttempt((n) => n + 1)}>
      {children}
    </HubLoadInner>
  )
}
function HubLoadInner({
  which,
  onRetry,
  children,
}: {
  which: ('sites' | 'categories' | 'network' | 'audit')[]
  onRetry: () => void
  children: ReactNode
}) {
  const st = useMasterLoad(which)
  if (apiEnabled && st.loading) return <Loading label="Loading Master Data…" />
  if (apiEnabled && st.error)
    return (
      <Card>
        <ErrorState message={st.error} onRetry={onRetry} />
      </Card>
    )
  return <>{children}</>
}

// ── Tabs (state kept by the page) ───────────────────────────────────────────
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: T; label: string; count?: number }[]
  value: T
  onChange: (k: T) => void
}) {
  return (
    <DsTabs
      chips
      className="!mb-3 in-data-fill:!mb-0"
      tabs={tabs.map((t) => ({ value: t.key, label: t.label, count: t.count }))}
      value={value}
      onChange={(v: string) => onChange(v as T)}
    />
  )
}

// ── Toolbar: search + filters + download ────────────────────────────────────
export type Opt = string | { value: string; label: string }
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  all = 'All',
  inPanel = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: Opt[]
  all?: string
  inPanel?: boolean
}) {
  return (
    <span className={inPanel ? 'block w-full' : 'block w-44 shrink-0'} title={label}>
      <Select value={value} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label}>
        <option value="all">{all === 'All' ? `${label}: all` : all}</option>
        {options.map((o) => {
          const v = typeof o === 'string' ? o : o.value
          const l = typeof o === 'string' ? o : o.label
          return (
            <option key={v} value={v}>
              {l}
            </option>
          )
        })}
      </Select>
    </span>
  )
}

export function DateFilter({
  label,
  value,
  onChange,
  inPanel = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  inPanel?: boolean
}) {
  if (inPanel) return <Input type="date" value={value} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label} />
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-label whitespace-nowrap text-muted" title={label}>
      {label}
      <Input type="date" className="w-36!" value={value} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label} />
    </span>
  )
}

/**
 * 19.12.2026 (design system): the standard list toolbar — count · status · search · Filters · rest · Export CSV.
 * A status FilterSelect (or status chips given first) stays on the bar; every other FilterSelect / DateFilter
 * moves into the Filters panel (with a count and Reset). The DataTable fills in the count.
 */
type FilterProps = { label: string; value: string; onChange: (v: string) => void }
const isFilter = (k: unknown): k is React.ReactElement<FilterProps> =>
  isValidElement(k) && (k.type === FilterSelect || k.type === DateFilter)
const isSet = (k: React.ReactElement<FilterProps>) =>
  k.type === FilterSelect ? !!k.props.value && k.props.value !== 'all' : !!k.props.value
export function TableBar({
  search,
  onSearch,
  placeholder = 'Search…',
  children,
  onDownload,
  right,
  downloadLabel = 'Export CSV',
  count,
  of,
  noun,
}: {
  search: string
  onSearch: (v: string) => void
  placeholder?: string
  children?: ReactNode
  onDownload: () => void
  right?: ReactNode
  downloadLabel?: string
  count?: number
  of?: number
  noun?: string | [string, string]
}) {
  const kids = Children.toArray(children)
  const lead =
    kids.find((k) => isFilter(k) && k.type === FilterSelect && /status/i.test(k.props.label)) ??
    (isValidElement(kids[0]) && kids[0].type === Segmented ? kids[0] : undefined)
  const filters = kids.filter((k): k is React.ReactElement<FilterProps> => isFilter(k) && k !== lead)
  const rest = kids.filter((k) => k !== lead && !isFilter(k))
  const label = downloadLabel === 'Download' ? 'Export CSV' : downloadLabel
  const ph = /^search/i.test(placeholder) ? placeholder : `Search ${placeholder.charAt(0).toLowerCase()}${placeholder.slice(1)}`
  return (
    <ListBar
      count={count}
      of={of}
      noun={noun ?? ['record', 'records']}
      view={lead}
      search={{
        value: search,
        onChange: onSearch,
        placeholder: ph === 'Search …' || ph === 'Search search…' ? 'Search…' : ph,
        label: 'Search',
      }}
    >
      {filters.length ? (
        <FiltersButton
          count={filters.filter(isSet).length}
          onReset={() => filters.forEach((f) => f.props.onChange(f.type === FilterSelect ? 'all' : ''))}
        >
          {filters.map((f, n) => (
            <FilterField key={n} label={f.props.label}>
              {cloneElement(f, { inPanel: true } as Partial<FilterProps>)}
            </FilterField>
          ))}
        </FiltersButton>
      ) : null}
      {rest}
      {right}
      <Button variant="secondary" size="sm" icon="download" onClick={onDownload}>
        {label}
      </Button>
    </ListBar>
  )
}

// ── Table with built-in pagination ──────────────────────────────────────────
export type Col<T> = {
  key: string
  header: string
  render: (row: T) => ReactNode
  className?: string
  headerClassName?: string
  align?: 'right'
}
export function DataTable<T>({
  rows,
  cols,
  rowKey,
  empty = 'No records match the filters.',
  noun,
  pageSize: initial = 10,
  toolbar,
  onRowClick,
}: {
  rows: T[]
  cols: Col<T>[]
  rowKey: (r: T) => string
  empty?: string
  noun?: string
  pageSize?: number
  toolbar?: ReactNode
  onRowClick?: (r: T) => void
}) {
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(initial)
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const cur = Math.min(page, pages)
  const visible = useMemo(() => rows.slice((cur - 1) * size, cur * size), [rows, cur, size])
  return (
    <Card
      className={`flex max-h-[calc(100vh-13rem)] min-h-72 flex-col in-data-fill:max-h-none in-data-fill:!shrink in-data-fill:flex-1 overflow-hidden [&_td]:max-w-[22rem] [&_td]:truncate [&_td]:whitespace-nowrap [&_.scrollbar-thin]:no-hscrollbar ${CRISP_CARD}`}
    >
      {isValidElement(toolbar) && toolbar.type === TableBar && (toolbar.props as { count?: number }).count == null
        ? cloneElement(toolbar as React.ReactElement<{ count?: number; noun?: string | [string, string] }>, { count: rows.length, noun })
        : toolbar}
      <DsTable
        columns={cols.map((c) => {
          // the actions column: headed "Actions" and pinned at the right edge
          const act = /^actions?$/i.test(c.header)
          return {
            key: c.key,
            header: act ? 'Actions' : c.header,
            cell: c.render,
            className: act ? `${c.className ?? ''} ${PIN_ACTIONS.className} [&]:!overflow-visible` : c.className,
            headerClassName: act ? `${c.headerClassName ?? ''} ${PIN_ACTIONS.headerClassName}` : c.headerClassName,
            align: act ? undefined : c.align,
          }
        })}
        rows={visible}
        numberFrom={(cur - 1) * size}
        rowKey={rowKey}
        onRowClick={onRowClick}
        minWidth={760}
        empty={<EmptyState icon="inbox" title={empty} />}
      />
      {rows.length ? (
        <Pagination
          page={cur}
          limit={size}
          total={rows.length}
          onPage={setPage}
          onLimit={(n: number) => {
            setSize(n)
            setPage(1)
          }}
        />
      ) : null}
    </Card>
  )
}

/** The history tab of a mapping page: newest first, with search, Filters and Export CSV over the rows shown. */
export function HistoryTab<T>({
  rows: all,
  date,
  text,
  filters,
  search,
  file,
  csv,
  ...table
}: {
  rows: T[]
  cols: Col<T>[]
  rowKey: (r: T) => string
  empty?: string
  /** When the change happened (ISO) */
  date: (r: T) => string
  /** What the search box looks in */
  text: (r: T) => string
  filters: { label: string; options: Opt[]; match: (r: T, value: string) => boolean; all?: string; start?: string }[]
  search: string
  file: string
  csv: [heading: string, value: (r: T) => string][]
}) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(() => filters.map((f) => f.start ?? 'all'))
  const s = q.trim().toLowerCase()
  const rows = all
    .filter((r) => filters.every((f, i) => picked[i] === 'all' || f.match(r, picked[i])) && (!s || text(r).toLowerCase().includes(s)))
    .sort((a, b) => date(b).localeCompare(date(a)))
  return (
    <DataTable
      {...table}
      rows={rows}
      noun="changes"
      pageSize={25}
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder={search}
          onDownload={() =>
            downloadCsv(
              file,
              csv.map(([h]) => h),
              rows.map((r) => csv.map(([, value]) => value(r))),
            )
          }
        >
          {filters.map((f, i) => (
            <FilterSelect
              key={f.label}
              label={f.label}
              value={picked[i]}
              onChange={(v) => setPicked((p) => p.map((x, n) => (n === i ? v : x)))}
              options={f.options}
              all={f.all}
            />
          ))}
        </TableBar>
      }
    />
  )
}

/** Small plain table for dialogs (no pagination). */
export function MiniTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="max-h-[420px] overflow-auto rounded-lg border border-line">
      <Table dense>
        <thead className="sticky top-0">
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </Table>
    </div>
  )
}

// ── Form helpers ────────────────────────────────────────────────────────────
// 20.12.2026 (UI): Cancel (red outline) instead of Back; Save draft brand outline; Submit filled
export function FormActions({
  onDraft,
  onSubmit,
  onBack,
  submitLabel = 'Submit',
  disabled,
}: {
  onDraft: () => void
  onSubmit: () => void
  onBack?: () => void
  submitLabel?: string
  disabled?: boolean
}) {
  const navigate = useNavigate()
  return (
    // 20.12.2026 (UI): the standard form bar: Cancel on the left, Save draft + Submit on the right, pinned to the bottom of the form card
    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 rounded-b-[14px] border-t border-line bg-paper px-4 py-3 [&>*:first-child]:mr-auto">
      <Button variant="danger-outline" icon="x" onClick={onBack ?? (() => navigate('/master-data'))}>
        Cancel
      </Button>
      <Button variant="brand-outline" icon="file" onClick={onDraft} disabled={disabled}>
        Save draft
      </Button>
      <Button icon="send" onClick={onSubmit} disabled={disabled}>
        {submitLabel}
      </Button>
    </div>
  )
}

const STAT_DOT = { red: 'bg-danger-600', amber: 'bg-warning-600', green: 'bg-success-600', blue: 'bg-info-600' } as const
/** Row of figures. */
export function StatStrip({ items }: { items: { label: string; value: ReactNode; tone?: 'red' | 'amber' | 'green' | 'blue' }[] }) {
  // 20.12.2026 (client): compact figure tiles — fixed width, one short row each, instead of full-width cards
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((i) => (
        <div
          key={i.label}
          className="flex w-48 min-w-0 items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 py-2 shadow-card"
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-muted">
            {i.tone ? <span className={`h-2 w-2 shrink-0 rounded-full ${STAT_DOT[i.tone]}`} /> : null}
            {i.label}
          </span>
          <span className="text-page leading-6 font-semibold text-ink tabular-nums">{i.value ?? '—'}</span>
        </div>
      ))}
    </div>
  )
}

export function ReadOnlyNote({ text }: { text: string }) {
  return <Alert tone="info">{text}</Alert>
}

export function TextField({
  label,
  required,
  error,
  hint,
  className,
  ...props
}: { label: string; required?: boolean; error?: string; hint?: string; className?: string } & Record<string, unknown>) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      {/* 20.12.2026 (UI): auto-filled fields read as read-only (grey), not as inputs to type in */}
      <Input invalid={!!error} {...props} className={props.readOnly ? 'cursor-default bg-sunken text-ink-soft focus:ring-0' : undefined} />
    </Field>
  )
}

export function TextAreaField({
  label,
  required,
  error,
  className,
  ...props
}: { label: string; required?: boolean; error?: string; className?: string } & Record<string, unknown>) {
  return (
    <Field label={label} required={required} error={error} className={className}>
      <Textarea invalid={!!error} {...props} />
    </Field>
  )
}

export function PickField({
  label,
  required,
  value,
  onChange,
  options,
  error,
  placeholder = 'Select',
  disabled,
  hint,
}: {
  label: string
  required?: boolean
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  error?: string
  placeholder?: string
  disabled?: boolean
  hint?: string
}) {
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <Select value={value} disabled={disabled} invalid={!!error} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  )
}

/** Auto-fetched site details for an ATM ID (§9.3 / §22). */
export function SiteFetchBox({
  site,
  frName,
  extra,
}: {
  site?: { siteId: string; atmId: string; projectId: string; frId: string; location: string; state: string }
  frName: string
  extra?: ReactNode
}) {
  if (!site) return null
  return (
    <div className="grid gap-x-6 gap-y-2 rounded-lg border border-success-600/20 bg-success-50/60 px-4 py-3 text-label sm:grid-cols-3">
      <div>
        <span className="text-muted">Site ID</span>
        <div className="font-semibold text-ink">{site.siteId}</div>
      </div>
      <div>
        <span className="text-muted">Project ID</span>
        <div className="font-semibold text-ink">{site.projectId || '—'}</div>
      </div>
      <div>
        <span className="text-muted">Franchise</span>
        <div className="font-semibold text-ink">{frName}</div>
      </div>
      <div className="sm:col-span-2">
        <span className="text-muted">Location</span>
        <div className="font-semibold text-ink">{site.location}</div>
      </div>
      <div>
        <span className="text-muted">State</span>
        <div className="font-semibold text-ink">{site.state}</div>
      </div>
      {extra}
    </div>
  )
}

// ── File picker: uploads straight to /files in API mode (same as the current app's FileDrop) ──
export type FileValue = { name: string; size: number; fileId?: string; uploading?: boolean; error?: string } | null
export function FilePick({
  value,
  onChange,
  accept,
  maxMb = 5,
  purpose,
  entity,
  fileRef,
}: {
  value: FileValue
  onChange: (f: FileValue) => void
  accept?: string
  maxMb?: number
  purpose?: string
  entity?: string
  fileRef?: string
}) {
  const alive = useRef(true)
  // StrictMode mounts twice in dev: set it back to true on every mount, or the upload result is dropped
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const pick = (f?: File) => {
    if (!f) return
    const base = { name: f.name, size: f.size }
    if (!apiEnabled) return onChange(base)
    onChange({ ...base, uploading: true })
    uploadFile(f, { purpose, entity, ref: fileRef })
      .then(
        (r: unknown) =>
          alive.current &&
          onChange({
            ...base,
            fileId:
              (r as { fileId?: string; id?: string; _id?: string } | undefined)?.fileId ??
              (r as { id?: string } | undefined)?.id ??
              (r as { _id?: string } | undefined)?._id,
          }),
      )
      .catch((e: Error) => alive.current && onChange({ ...base, error: e.message || 'Upload failed.' }))
  }
  if (value && !value.error)
    return <FileRow name={value.name} size={value.size} state={value.uploading ? 'busy' : 'ready'} onRemove={() => onChange(null)} />
  return (
    <>
      <FileDrop accept={accept} maxMb={maxMb} onFiles={([f]) => pick(f)} />
      {value?.error ? <p className="mt-1 text-caption text-danger-700">{value.error}</p> : null}
    </>
  )
}
