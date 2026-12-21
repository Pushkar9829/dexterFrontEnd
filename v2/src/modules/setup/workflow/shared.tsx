// Shared bits for the Setup › Workflow engine screens (v2). Data, stores and API calls come from the current app's
// data layer (@/data/workflow), so both apps read and write the same templates, hierarchy, emails and notices.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { EmailLog as Mail } from '@/data/workflow'
import { Badge, Button, Card, CardHeader, DetailList, EmptyState, Modal, Pagination, SearchInput, Select } from '~/ds/ui'
import { cx } from '~/ds/cx'
import { useToast } from '~/ds/useToast'
import { fmtDT } from '@/pages/setup/workflow/helpers'

export { fmtD, fmtDT, empLabel, EMAIL_RE, usePaged } from '@/pages/setup/workflow/helpers'

/** Parent pages for PageHeader (it adds the section first and the page title last by itself). */
export const crumbs = (...extra: { label: string; to: string }[]) => extra

const TONES: Record<string, string> = {
  Active: 'success', Sent: 'success', Completed: 'success', Read: 'success',
  Inactive: 'danger', Failed: 'danger', Exited: 'danger', Cancelled: 'neutral',
  Pending: 'warning', Unread: 'warning', Overdue: 'danger', 'In Progress': 'info',
}
export const toneOf = (s?: string) => (s ? (TONES[s] ?? 'neutral') : 'neutral')
export function StatusBadge({ s }: { s: string }) {
  return <Badge tone={toneOf(s)} dot>{s}</Badge>
}

export const val = (e: { target: { value: string } }) => e.target.value

/** One labelled filter inside the Filters button's panel (value "all" = off). */
export function FilterSelect({ label, value, onChange, options, all = 'All' }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[]; all?: string }) {
  return (
    <FilterField label={label}>
      <Select value={value} onChange={(e: { target: { value: string } }) => onChange(e.target.value)} aria-label={label}>
        <option value="all">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    </FilterField>
  )
}

/**
 * 21.12.2026 (design system 5): the one-line bar at the top of a list card.
 * [N of M nouns] ... [Search] [Filters] [Export CSV] [extra]. Children are the filters (FilterSelect / FilterField).
 */
export function ListToolbar({
  count, total, noun, search, onSearch, placeholder, filterCount, onReset, onExport, extra, children,
}: {
  count: number
  total: number
  /** [singular, plural] */
  noun: [string, string]
  search: string
  onSearch: (v: string) => void
  placeholder: string
  filterCount: number
  onReset: () => void
  onExport: () => void | Promise<void>
  extra?: ReactNode
  children?: ReactNode
}) {
  const n = (v: number) => v.toLocaleString('en-IN')
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const doExport = async () => {
    setExporting(true)
    try {
      await onExport()
    } catch (e) {
      toast.error('The list could not be exported', e instanceof Error ? e.message : undefined)
    } finally {
      setExporting(false)
    }
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#e5e9f0] px-3 py-2.5 sm:flex-nowrap sm:px-4">
      <span className="mr-auto text-body whitespace-nowrap text-muted">
        <b className="font-semibold text-ink tabular-nums">{n(count)}</b>
        {count !== total ? <> of <b className="font-semibold text-ink tabular-nums">{n(total)}</b></> : null} {total === 1 ? noun[0] : noun[1]}
      </span>
      <SearchInput className="w-60 min-w-36 shrink" value={search} onChange={onSearch} placeholder={placeholder} aria-label="Search" />
      {children ? <FiltersButton count={filterCount} onReset={onReset}>{children}</FiltersButton> : null}
      <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={() => void doExport()}>
        Export CSV
      </Button>
      {extra}
    </div>
  )
}

/** Card with a header, a table (DataTable) and pagination with rows per page. */
export function ListCard({
  title, description, total, action, bar, children, pg, className,
}: {
  className?: string
  title?: string
  description?: string
  total: number
  action?: ReactNode
  /** a ListToolbar in place of the title row */
  bar?: ReactNode
  children: ReactNode
  pg?: { page: number; pageSize: number; setPage: (p: number) => void; setPageSize: (n: number) => void }
}) {
  return (
    // Fills the rest of the page (inside a data-fill root): the header stays, only the table rows scroll.
    <Card className={cx('flex min-h-72 flex-1 flex-col overflow-hidden [&_td]:max-w-[22rem] [&_td]:truncate [&_td]:whitespace-nowrap', className)}>
      {bar ?? <CardHeader className="shrink-0" title={title} description={description ?? `${total.toLocaleString('en-IN')} total`} action={action} />}
      {children}
      {pg && total > 0 ? (
        <Pagination
          page={pg.page}
          limit={pg.pageSize}
          total={total}
          onPage={pg.setPage}
          onLimit={(n: number) => {
            pg.setPageSize(n)
            pg.setPage(1)
          }}
        />
      ) : null}
    </Card>
  )
}

/**
 * 18.12.2026 (Address master, design 5): one "Filters" button showing how many filters are on; the filters open in a
 * small panel under it (click outside or Esc closes it). Children are the filter fields (FilterField).
 */
export function FiltersButton({ count, onReset, children }: { count: number; onReset: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <Button
        variant="secondary"
        size="sm"
        icon="filter"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cx(count > 0 && 'border-brand-600 text-brand-700')}
      >
        Filters
        {count > 0 ? <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 text-caption leading-[18px] font-semibold text-white tabular-nums">{count}</span> : null}
      </Button>
      {open ? (
        <div role="dialog" aria-label="Filters" className="absolute top-full right-0 z-40 mt-2 w-80 rounded-xl border border-line bg-paper p-3.5 shadow-pop">
          <div className="mb-3 flex items-center">
            <span className="text-body font-semibold text-ink">Filters</span>
            <Button variant="edit-outline" size="sm" icon="refresh" className="ml-auto" onClick={onReset}>
              Reset
            </Button>
          </div>
          <div className="grid gap-3">{children}</div>
        </div>
      ) : null}
    </div>
  )
}

/**
 * 18.12.2026: which columns a list shows, chosen by the user and remembered in this browser (localStorage, per list).
 * Columns in `fixed` are always shown.
 */
export function useShownColumns(storeKey: string) {
  const key = `cols:${storeKey}`
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const update = (next: string[]) => {
    setHidden(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* private mode: keep for this visit only */
    }
  }
  return { hidden, setHidden: update }
}

/**
 * 19.12.2026 (design system): the Columns button for any list. `const pick = useColumnPick('key')` at the top,
 * `columns={pickColumns(pick, [...])}` on the table and `<ColumnsPick pick={pick} />` in the toolbar.
 * The first column, the Actions column and columns without a text header always stay.
 */
type PickCol = { key: string; header?: unknown }
export type ColumnPick = { hidden: string[]; setHidden: (h: string[]) => void; all: { current: PickCol[] } }
export function useColumnPick(storeKey: string): ColumnPick {
  const s = useShownColumns(storeKey)
  const all = useRef<PickCol[]>([])
  return { hidden: s.hidden, setHidden: s.setHidden, all }
}
const lockedCol = (c: PickCol, i: number) => i === 0 || c.key === 'act' || typeof c.header !== 'string' || !c.header || /^actions?$/i.test(c.header)
export function pickColumns<C extends PickCol>(pick: ColumnPick, columns: C[]): C[] {
  pick.all.current = columns
  return columns.filter((c, i) => lockedCol(c, i) || !pick.hidden.includes(c.key))
}
export function ColumnsPick({ pick }: { pick: ColumnPick }) {
  const list = pick.all.current
  const cols = list.filter((c, i) => i === 0 || !lockedCol(c, i)).map((c) => ({ key: c.key, header: typeof c.header === 'string' && c.header ? c.header : c.key }))
  if (cols.length < 2) return null
  return <ColumnsButton columns={cols} hidden={pick.hidden} onChange={pick.setHidden} fixed={[list[0].key]} />
}

/** "Columns" button: a tick box per column (fixed ones locked on), Show all to reset. */
export function ColumnsButton({ columns, hidden, onChange, fixed = [] }: { columns: { key: string; header: string }[]; hidden: string[]; onChange: (hidden: string[]) => void; fixed?: string[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const shownCount = columns.filter((c) => !hidden.includes(c.key)).length
  return (
    <div ref={ref} className="relative shrink-0">
      <Button variant="secondary" size="sm" icon="listChecks" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cx(hidden.length > 0 && 'border-brand-600 text-brand-700')}>
        Columns
        <span className="ml-0.5 text-caption font-semibold tabular-nums opacity-70">{shownCount}/{columns.length}</span>
      </Button>
      {open ? (
        <div role="dialog" aria-label="Columns" className="absolute top-full right-0 z-40 mt-2 w-64 rounded-xl border border-line bg-paper p-3 shadow-pop">
          <div className="mb-2 flex items-center">
            <span className="text-body font-semibold text-ink">Show columns</span>
            <Button variant="ghost" size="sm" className="ml-auto" disabled={!hidden.length} onClick={() => onChange([])}>
              Show all
            </Button>
          </div>
          <div className="grid max-h-80 gap-0.5 overflow-y-auto">
            {columns.map((c) => {
              const locked = fixed.includes(c.key)
              const on = locked || !hidden.includes(c.key)
              return (
                <label key={c.key} className={cx('flex items-center gap-2 rounded-md px-1.5 py-1.5 text-body', locked ? 'text-muted' : 'cursor-pointer text-ink hover:bg-sunken')}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-brand-600"
                    checked={on}
                    disabled={locked}
                    onChange={(e) => onChange(e.target.checked ? hidden.filter((k) => k !== c.key) : [...hidden, c.key])}
                  />
                  {c.header}
                  {locked ? <span className="ml-auto text-caption">always</span> : null}
                </label>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** A labelled field inside FiltersButton's panel. */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-label font-semibold text-muted">{label}</div>
      {children}
    </div>
  )
}

export function Empty({ text = 'No records match the filters.' }: { text?: string }) {
  return <EmptyState icon="inbox" title={text} />
}

/** Read-only view of one logged email (Email Log, task screens). */
export function MailModal({ mail, onClose }: { mail: Mail; onClose: () => void }) {
  return (
    <Modal open title={mail.subject} description={`${mail.id} · ${fmtDT(mail.at)}`} onClose={onClose} size="xl" footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="-mx-6 -mt-2">
        <DetailList
          items={[
            { label: 'Status', value: <StatusBadge s={mail.status} /> },
            { label: 'Template', value: `${mail.templateCode} · v${mail.templateVersion}` },
            { label: 'Module / event', value: `${mail.module} · ${mail.event}` },
            { label: 'Record', value: `${mail.refId}${mail.taskId ? ` · Task ${mail.taskId}` : ''}` },
            { label: 'To', value: mail.to.join(', ') || '—' },
            { label: 'CC', value: mail.cc.join(', ') || '—' },
          ]}
        />
      </div>
      <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-sunken p-3 font-sans text-label whitespace-pre-wrap text-ink-soft">{mail.body}</pre>
    </Modal>
  )
}
