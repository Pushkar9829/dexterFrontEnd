// Building blocks for the Master Data hub pages (v2). Same shapes as the current app's hub kit
// (pages/masterdata/hub/ui.tsx) so each page keeps its toolbars, filters, tables, forms and downloads, drawn with the
// MealJi components. Data, rights and drafts come from the current app's hub store and hooks.
import { Children, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled, uploadFile } from '@/lib/api'
import { useMasterLoad } from '@/data/network'
import { Alert, Button, Card, CardHeader, DataTable as DsTable, EmptyState, ErrorState, Field, Input, Loading, PageHeader, Pagination, SearchInput, Select, StatCard, Textarea } from '~/ds/ui'
import { Tabs as DsTabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'

type Ev = { target: { value: string } }

// ── Page shell: breadcrumb (Master Data) + title + description ─────────────
export function PageShell({ title, sub, actions, children, back = true }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode; back?: boolean }) {
  return (
    <div className="space-y-4 pb-8">
      <div>
        <PageHeader title={title} breadcrumbs={back ? [{ label: 'Master data', to: '/master-data' }, { label: title }] : undefined} actions={actions} />
        {sub ? <p className="-mt-2 max-w-4xl text-[13px] text-muted">{sub}</p> : null}
      </div>
      {children}
    </div>
  )
}

/** Loads the slices a hub page needs (API mode) and shows loading / error states instead of an empty page. */
export function HubLoad({ which, children }: { which: ('sites' | 'categories' | 'network' | 'audit')[]; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  return <HubLoadInner key={attempt} which={which} onRetry={() => setAttempt((n) => n + 1)}>{children}</HubLoadInner>
}
function HubLoadInner({ which, onRetry, children }: { which: ('sites' | 'categories' | 'network' | 'audit')[]; onRetry: () => void; children: ReactNode }) {
  const st = useMasterLoad(which)
  if (apiEnabled && st.loading) return <Loading label="Loading Master Data…" />
  if (apiEnabled && st.error) return <Card><ErrorState message={st.error} onRetry={onRetry} /></Card>
  return <>{children}</>
}

// ── Tabs (state kept by the page) ───────────────────────────────────────────
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return <DsTabs tabs={tabs.map((t) => ({ value: t.key, label: t.label, count: t.count }))} value={value} onChange={(v: string) => onChange(v as T)} />
}

// ── Toolbar: search + filters + download ────────────────────────────────────
export type Opt = string | { value: string; label: string }
export function FilterSelect({ label, value, onChange, options, all = 'All' }: { label: string; value: string; onChange: (v: string) => void; options: Opt[]; all?: string }) {
  return (
    <span className="block w-44 shrink-0" title={label}>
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

export function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[12px] whitespace-nowrap text-muted" title={label}>
      {label}
      <Input type="date" className="w-36!" value={value} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label} />
    </span>
  )
}

/** TableBar with a count: the first child (the status chips) goes before the search, the rest after it. */
const childrenFirst = (c: ReactNode) => Children.toArray(c).slice(0, 1)
const childrenRest = (c: ReactNode) => Children.toArray(c).slice(1)
export function TableBar({ search, onSearch, placeholder = 'Search…', children, onDownload, right, downloadLabel = 'Download', count }: { search: string; onSearch: (v: string) => void; placeholder?: string; children?: ReactNode; onDownload: () => void; right?: ReactNode; downloadLabel?: string; count?: ReactNode }) {
  return (
    <div className={`flex shrink-0 items-center gap-2 border-b border-line px-3 py-2 ${count != null ? 'min-w-0 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar' : 'overflow-x-auto'}`}>
      {/* 19.12.2026: with a count, the standard toolbar (count left, 240px search right) */}
      {count != null ? (
        <>
          <p className="shrink-0 text-[13px] whitespace-nowrap text-muted">{count}</p>
          <span className="min-w-0 flex-1" />
        </>
      ) : null}
      {/* 19.12.2026: standard order — count, status, search, then the rest */}
      {count != null ? childrenFirst(children) : null}
      <SearchInput className={count != null ? 'w-60 min-w-40 shrink' : 'min-w-44 flex-1'} value={search} onChange={onSearch} placeholder={placeholder} aria-label="Search" />
      {count != null ? childrenRest(children) : children}
      <div className="flex shrink-0 items-center gap-2">
        {right}
        <Button variant="secondary" size="sm" icon="download" onClick={onDownload}>
          {downloadLabel}
        </Button>
      </div>
    </div>
  )
}

// ── Table with built-in pagination ──────────────────────────────────────────
export type Col<T> = { key: string; header: string; render: (row: T) => ReactNode; className?: string; headerClassName?: string; align?: 'right' }
export function DataTable<T>({ rows, cols, rowKey, empty = 'No records match the filters.', pageSize: initial = 10, toolbar, onRowClick }: { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; empty?: string; noun?: string; pageSize?: number; toolbar?: ReactNode; onRowClick?: (r: T) => void }) {
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(initial)
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const cur = Math.min(page, pages)
  const visible = useMemo(() => rows.slice((cur - 1) * size, cur * size), [rows, cur, size])
  return (
    <Card className="flex max-h-[calc(100vh-13rem)] min-h-72 flex-col overflow-hidden [&_td]:max-w-[22rem] [&_td]:truncate [&_td]:whitespace-nowrap">
      {toolbar}
      <DsTable
        columns={cols.map((c) => ({ key: c.key, header: c.header, cell: c.render, className: c.className, headerClassName: c.headerClassName, align: c.align }))}
        rows={visible}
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

/** Small plain table for dialogs (no pagination). */
export function MiniTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="max-h-[420px] overflow-auto rounded-lg border border-line">
      <table className="w-full text-left text-[12px]">
        <thead className="sticky top-0 bg-brand-50 text-[11px] font-semibold text-brand-800">
          <tr>
            {headers.map((h) => (
              <th key={h} className="px-3 py-1.5 whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  )
}

// ── Form helpers ────────────────────────────────────────────────────────────
export function FormActions({ onDraft, onSubmit, onBack, submitLabel = 'Submit', disabled }: { onDraft: () => void; onSubmit: () => void; onBack?: () => void; submitLabel?: string; disabled?: boolean }) {
  const navigate = useNavigate()
  return (
    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
      <Button variant="secondary" icon="arrowLeft" onClick={onBack ?? (() => navigate('/master-data'))}>
        Back
      </Button>
      <Button variant="secondary" icon="file" onClick={onDraft} disabled={disabled}>
        Save draft
      </Button>
      <Button icon="send" onClick={onSubmit} disabled={disabled}>
        {submitLabel}
      </Button>
    </div>
  )
}

export function Panel({ title, sub, children, action, className = '' }: { title: string; sub?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title={title} description={sub} action={action} />
      <div className="p-4">{children}</div>
    </Card>
  )
}

const STAT_TONE = { red: 'warning', amber: 'warning', green: 'success', blue: 'info' } as const
/** Row of figures. */
export function StatStrip({ items }: { items: { label: string; value: ReactNode; tone?: 'red' | 'amber' | 'green' | 'blue' }[] }) {
  return (
    <div className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${items.length > 4 ? 'xl:grid-cols-8' : ''}`}>
      {items.map((i) => (
        <StatCard key={i.label} label={i.label} value={i.value} tone={i.tone ? STAT_TONE[i.tone] : undefined} />
      ))}
    </div>
  )
}

export function AiGuardNote() {
  return (
    <Alert tone="warning" title="AI never marks any work Approved or Completed by itself.">
      It only analyses data, identifies pendency and gives suggestions. The final status is updated only by the action and verification of the authorised user of the concerned department (§11.4).
    </Alert>
  )
}

export function ReadOnlyNote({ text }: { text: string }) {
  return <Alert tone="info">{text}</Alert>
}

export function TextField({ label, required, error, hint, className, ...props }: { label: string; required?: boolean; error?: string; hint?: string; className?: string } & Record<string, unknown>) {
  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      <Input invalid={!!error} {...props} />
    </Field>
  )
}

export function TextAreaField({ label, required, error, className, ...props }: { label: string; required?: boolean; error?: string; className?: string } & Record<string, unknown>) {
  return (
    <Field label={label} required={required} error={error} className={className}>
      <Textarea invalid={!!error} {...props} />
    </Field>
  )
}

export function PickField({ label, required, value, onChange, options, error, placeholder = 'Select', disabled, hint }: { label: string; required?: boolean; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; error?: string; placeholder?: string; disabled?: boolean; hint?: string }) {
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
export function SiteFetchBox({ site, frName, extra }: { site?: { siteId: string; atmId: string; projectId: string; frId: string; location: string; state: string }; frName: string; extra?: ReactNode }) {
  if (!site) return null
  return (
    <div className="grid gap-x-6 gap-y-2 rounded-lg border border-success-600/20 bg-success-50/60 px-4 py-3 text-[12px] sm:grid-cols-3">
      <div><span className="text-muted">Site ID</span><div className="font-semibold text-ink">{site.siteId}</div></div>
      <div><span className="text-muted">Project ID</span><div className="font-semibold text-ink">{site.projectId || '—'}</div></div>
      <div><span className="text-muted">Franchise</span><div className="font-semibold text-ink">{frName}</div></div>
      <div className="sm:col-span-2"><span className="text-muted">Location</span><div className="font-semibold text-ink">{site.location}</div></div>
      <div><span className="text-muted">State</span><div className="font-semibold text-ink">{site.state}</div></div>
      {extra}
    </div>
  )
}

/** v1 badge colour words → DS tones. */
const V1_TONE: Record<string, string> = { green: 'success', amber: 'warning', red: 'danger', gray: 'neutral', blue: 'info', purple: 'violet' }
export const dsTone = (t: string) => V1_TONE[t] ?? t

// ── File picker: uploads straight to /files in API mode (same as the current app's FileDrop) ──
export type FileValue = { name: string; size: number; fileId?: string; uploading?: boolean; error?: string } | null
export function FilePick({ value, onChange, accept, maxMb = 5, purpose, entity, fileRef }: { value: FileValue; onChange: (f: FileValue) => void; accept?: string; maxMb?: number; purpose?: string; entity?: string; fileRef?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  // StrictMode mounts twice in dev: set it back to true on every mount, or the upload result is dropped
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const pick = (f?: File) => {
    if (!f) return
    if (f.size > maxMb * 1024 * 1024) return onChange({ name: f.name, size: f.size, error: `The file is larger than ${maxMb} MB.` })
    const base = { name: f.name, size: f.size }
    if (!apiEnabled) return onChange(base)
    onChange({ ...base, uploading: true })
    uploadFile(f, { purpose, entity, ref: fileRef })
      .then((r: unknown) => alive.current && onChange({ ...base, fileId: (r as { fileId?: string; id?: string; _id?: string } | undefined)?.fileId ?? (r as { id?: string } | undefined)?.id ?? (r as { _id?: string } | undefined)?._id }))
      .catch((e: Error) => alive.current && onChange({ ...base, error: e.message || 'Upload failed.' }))
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(e.dataTransfer.files?.[0])
        }}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-3 text-left text-[13px] text-brand-700 hover:border-brand-500"
      >
        <Icon name="file" size={15} />
        {value ? (
          <span className="min-w-0 flex-1 truncate text-ink">
            {value.name} · {Math.max(1, Math.round(value.size / 1024))} KB {value.uploading ? '· uploading…' : value.error ? '' : '· ready'}
          </span>
        ) : (
          <span>Click to upload or drag a file · up to {maxMb} MB</span>
        )}
      </button>
      {value?.error ? <p className="mt-1 text-[11px] text-danger-700">{value.error}</p> : null}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}
