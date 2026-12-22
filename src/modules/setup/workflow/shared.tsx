// Shared bits for the Setup › Workflow engine screens (v2). Data, stores and API calls come from the current app's
// data layer (@/data/workflow), so both apps read and write the same templates, hierarchy, emails and notices.
import { useRef, useState, type ReactNode } from 'react'
import type { EmailLog as Mail } from '@/data/workflow'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button, Card, CardHeader, DetailList, EmptyState, Modal, Pagination, Select } from '@/ds/ui'
import { cx } from '@/ds/cx'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useToast } from '@/ds/useToast'
import { ColumnsButton } from '@/ds/columns'
import { fmtDayTime } from '@/lib/format'

// The filter pieces live with ListBar in the design system; exported here too for the pages that import them from this file.
export { FilterField, FiltersButton, FilterText } from '@/ds/ListBar'
export { empLabel, EMAIL_RE, usePaged } from './helpers'

/** Parent pages for PageHeader (it adds the section first and the page title last by itself). */
export const crumbs = (...extra: { label: string; to: string }[]) => extra

export const val = (e: { target: { value: string } }) => e.target.value

/** One labelled filter inside the Filters button's panel (value "all" = off). */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  all = 'All',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  all?: string
}) {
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
  count,
  total,
  noun,
  search,
  onSearch,
  placeholder,
  filterCount,
  onReset,
  onExport,
  extra,
  children,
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
    <ListBar count={count} of={total} noun={noun} search={{ value: search, onChange: onSearch, placeholder, label: 'Search' }}>
      {children ? (
        <FiltersButton count={filterCount} onReset={onReset}>
          {children}
        </FiltersButton>
      ) : null}
      <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={() => void doExport()}>
        Export CSV
      </Button>
      {extra}
    </ListBar>
  )
}

/** Card with a header, a table (DataTable) and pagination with rows per page. */
export function ListCard({
  title,
  description,
  total,
  action,
  bar,
  children,
  pg,
  className,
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
    <Card
      className={cx(
        'flex min-h-72 flex-1 flex-col overflow-hidden [&_td]:max-w-[22rem] [&_td]:truncate [&_td]:whitespace-nowrap',
        className,
      )}
    >
      {bar ?? (
        <CardHeader
          className="shrink-0"
          title={title}
          description={description ?? `${total.toLocaleString('en-IN')} total`}
          action={action}
        />
      )}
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
const lockedCol = (c: PickCol, i: number) =>
  i === 0 || c.key === 'act' || typeof c.header !== 'string' || !c.header || /^actions?$/i.test(c.header)
export function pickColumns<C extends PickCol>(pick: ColumnPick, columns: C[]): C[] {
  pick.all.current = columns
  return columns.filter((c, i) => lockedCol(c, i) || !pick.hidden.includes(c.key))
}
export function ColumnsPick({ pick }: { pick: ColumnPick }) {
  const list = pick.all.current
  const cols = list
    .filter((c, i) => i === 0 || !lockedCol(c, i))
    .map((c) => ({ key: c.key, header: typeof c.header === 'string' && c.header ? c.header : c.key }))
  if (cols.length < 2) return null
  return <ColumnsButton columns={cols} hidden={pick.hidden} onChange={pick.setHidden} fixed={[list[0].key]} />
}

/** A labelled field inside FiltersButton's panel. */
export function Empty({ text = 'No records match the filters.' }: { text?: string }) {
  return <EmptyState icon="inbox" title={text} />
}

/** Read-only view of one logged email (Email Log, task screens). */
export function MailModal({ mail, onClose }: { mail: Mail; onClose: () => void }) {
  return (
    <Modal
      open
      title={mail.subject}
      description={`${mail.id} · ${fmtDayTime(mail.at)}`}
      onClose={onClose}
      size="xl"
      footer={
        <Button icon="x" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="-mx-6 -mt-2">
        <DetailList
          items={[
            { label: 'Status', value: <StatusBadge value={mail.status} /> },
            { label: 'Template', value: `${mail.templateCode} · v${mail.templateVersion}` },
            { label: 'Module / event', value: `${mail.module} · ${mail.event}` },
            { label: 'Record', value: `${mail.refId}${mail.taskId ? ` · Task ${mail.taskId}` : ''}` },
            { label: 'To', value: mail.to.join(', ') || '—' },
            { label: 'CC', value: mail.cc.join(', ') || '—' },
          ]}
        />
      </div>
      <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-sunken p-3 font-sans text-label whitespace-pre-wrap text-ink-soft">
        {mail.body}
      </pre>
    </Modal>
  )
}
