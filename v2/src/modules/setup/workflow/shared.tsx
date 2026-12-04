// Shared bits for the Setup › Workflow engine screens (v2). Data, stores and API calls come from the current app's
// data layer (@/data/workflow), so both apps read and write the same templates, hierarchy, emails and notices.
import type { ReactNode } from 'react'
import type { EmailLog as Mail } from '@/data/workflow'
import { Badge, Button, Card, CardHeader, DetailList, EmptyState, Modal, Pagination, SearchInput, Select } from '~/ds/ui'
import { fmtDT } from '@/pages/setup/workflow/helpers'

export { fmtD, fmtDT, empLabel, EMAIL_RE, usePaged } from '@/pages/setup/workflow/helpers'

/** Setup › … breadcrumbs for PageHeader (the last crumb is the page title, so only linked crumbs are passed). */
export const crumbs = (...extra: { label: string; to: string }[]) => [{ label: 'Setup', to: '/setup' }, ...extra]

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

/** Labelled select with an "all" option (value "all"), like the current app's filter selects. */
export function FilterSelect({ label, value, onChange, options, all = 'All' }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[]; all?: string }) {
  return (
    <label className="block min-w-40">
      <span className="mb-1 block text-xs font-medium text-ink-soft">{label}</span>
      <Select value={value} onChange={(e: { target: { value: string } }) => onChange(e.target.value)} aria-label={label}>
        <option value="all">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    </label>
  )
}

/** Search + filters + Reset / Download, in one card. */
export function FilterBar({ search, onSearch, placeholder, onReset, onDownload, children }: { search: string; onSearch: (v: string) => void; placeholder: string; onReset: () => void; onDownload: () => void; children?: ReactNode }) {
  return (
    <Card className="shrink-0 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-56 flex-1 sm:max-w-80">
          <span className="mb-1 block text-xs font-medium text-ink-soft">Search</span>
          <SearchInput value={search} onChange={onSearch} placeholder={placeholder} aria-label="Search" />
        </label>
        {children}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon="refresh" onClick={onReset}>
            Reset
          </Button>
          <Button variant="secondary" icon="download" onClick={onDownload}>
            Download
          </Button>
        </div>
      </div>
    </Card>
  )
}

/** Card with a header, a table (DataTable) and pagination with rows per page. */
export function ListCard({
  title, description, total, action, children, pg,
}: {
  title: string
  description?: string
  total: number
  action?: ReactNode
  children: ReactNode
  pg?: { page: number; pageSize: number; setPage: (p: number) => void; setPageSize: (n: number) => void }
}) {
  return (
    // Fills the rest of the page (inside a data-fill root): the header stays, only the table rows scroll.
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <CardHeader className="shrink-0" title={title} description={description ?? `${total.toLocaleString('en-IN')} total`} action={action} />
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

export function Empty({ text = 'No records match the filters.' }: { text?: string }) {
  return <EmptyState icon="inbox" title={text} />
}

/** Read-only view of one logged email (Email Log, task screens). */
export function MailModal({ mail, onClose }: { mail: Mail; onClose: () => void }) {
  return (
    <Modal open title={mail.subject} description={`${mail.id} · ${fmtDT(mail.at)}`} onClose={onClose} size="xl" footer={<Button onClick={onClose}>Close</Button>}>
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
      <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-sunken p-3 font-sans text-[12px] whitespace-pre-wrap text-ink-soft">{mail.body}</pre>
    </Modal>
  )
}
