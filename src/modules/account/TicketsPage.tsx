// User › Help and support › Tickets (/user/tickets). Replaces the current screen's hard-coded tickets with the /support
// API: status tabs with counts (the v1 status cards), priority / category / assignee filters, created-date range,
// search, paging and sort, all in the URL. Raise a ticket in a dialog (v1 fields: contact name, employee code, ticket
// type, priority with SLA, subject, description; plus attachments). Rows open /user/tickets/:ticketNo.
// Everyone sees their own tickets; the support desk (Super Admin / Admin / Sub-Admin) sees all and exports CSV on the
// server. Without a backend the current screen is shown unchanged.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { getSession } from '@/lib/auth'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { dueIn, fmtDate } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import {
  AttachmentPicker,
  CATEGORIES,
  enc,
  exportTickets,
  message,
  PRIORITIES,
  PRIORITY_TONE,
  SLA_LABEL,
  STATUSES,
  useMeta,
  type Ticket,
  type TicketPage,
  type TicketPriority,
  type Uploaded,
} from './ticketsShared'
import { useMasterOptions } from '@/lib/masters'
import { todayIso } from '@/lib/format'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

const FILTERS = ['status', 'q', 'priority', 'category', 'assigned', 'mine', 'from', 'to', 'sort', 'new'] as const
const SORTS: { value: string; label: string }[] = [
  { value: '', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: '-lastActivityAt', label: 'Recently active' },
  { value: 'dueAt', label: 'SLA due soonest' },
  { value: 'priorityRank', label: 'Priority (high first)' },
]

export default function TicketsPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <Tickets />
}

function Tickets() {
  // Masters: ticket types are the admin-editable 'ticketCategories' list (CATEGORIES = fallback)
  const categories = useMasterOptions('ticketCategories', { fallback: CATEGORIES }).options
  const navigate = useNavigate()
  const toast = useToast()
  const meta = useMeta()
  const desk = !!meta.data?.isDesk
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [exporting, setExporting] = useState(false)

  const status = (STATUSES as readonly string[]).includes(values.status) ? values.status : ''
  const query: Record<string, string> = {
    status,
    q: values.q,
    priority: (PRIORITIES as readonly string[]).includes(values.priority) ? values.priority : '',
    category: values.category && categories.some((c) => c.value === values.category) ? values.category : '',
    assigned: desk ? values.assigned : '',
    mine: values.mine === '1' ? 'true' : '',
    from: values.from,
    to: values.to,
    sort: SORTS.some((s) => s.value === values.sort) ? values.sort : '',
  }
  const key = JSON.stringify(query)
  const list = useApi(() => get<TicketPage>('/support/tickets', { ...query, page, limit }), [key, page, limit])
  const data = list.data
  const counts = data?.counts
  const filteredOn = Boolean(values.q || query.priority || query.category || query.assigned || query.mine || values.from || values.to)
  const clearAll = () => {
    search.reset()
    clear()
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      if (desk) {
        const { status: s, q, priority, category, assigned, mine, from, to, sort } = query
        await exportTickets(
          Object.fromEntries(Object.entries({ status: s, q, priority, category, assigned, mine, from, to, sort }).filter(([, v]) => v)),
        )
        toast.success('Tickets exported')
      } else {
        // own tickets: built in the browser from the same filtered list (the server export is desk-only)
        const rows = await fetchAll<Ticket>('/support/tickets', query)
        if (!rows.length) return void toast.info('No tickets to export')
        downloadCsv(
          `support-tickets-${todayIso()}`,
          ['Ticket No', 'Name', 'Employee Code', 'Ticket Type', 'Priority', 'Created Date', 'Closing Date', 'Subject', 'Status'],
          rows.map((t) => [
            t.ticketNo,
            t.contactName,
            t.employeeCode,
            t.category,
            t.priority,
            t.createdAt.slice(0, 10),
            (t.closedAt ?? '').slice(0, 10),
            t.subject,
            t.status,
          ]),
        )
        toast.success(`${rows.length} ticket(s) exported`)
      }
    } catch (x) {
      toast.error('Could not export', message(x))
    } finally {
      setExporting(false)
    }
  }

  const tabs = [
    { value: '', label: 'All', count: counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined },
    ...STATUSES.map((s) => ({ value: s, label: s, count: counts?.[s] })),
  ]
  const open = (t: Ticket) => navigate(`/user/tickets/${enc(t.ticketNo)}`)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Support tickets"
        breadcrumbs={[
          { label: 'User', to: '/user' },
          { label: 'Help and support', to: '/user/help-support' },
        ]}
        singleLine
        actions={
          <>
            <Button size="sm" icon="plus" onClick={() => update({ new: '1' })}>
              New ticket
            </Button>
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted">
        {desk
          ? 'Support desk view: every ticket. Replies and status changes notify the requester.'
          : 'Your tickets. The support desk replies here and you are notified of every update.'}
      </p>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={data?.total ?? null}
          noun={['ticket', 'tickets']}
          view={
            <Select
              className="w-52! shrink-0"
              value={status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
              aria-label="Status"
            >
              {tabs.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                  {t.count != null ? ` (${t.count.toLocaleString('en-IN')})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ticket no, subject, name',
            label: 'Search tickets',
          }}
        >
          <FiltersButton
            count={[query.priority, query.category, query.assigned, query.mine, values.from || values.to].filter(Boolean).length}
            onReset={() => update({ priority: '', category: '', assigned: '', mine: '', from: '', to: '' })}
          >
            <FilterField label="Priority">
              <Select
                value={query.priority}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ priority: e.target.value })}
                aria-label="Priority"
              >
                <option value="">All priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Ticket type">
              <Select
                value={query.category}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ category: e.target.value })}
                aria-label="Ticket type"
              >
                <option value="">All ticket types</option>
                {categories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            {desk ? (
              <>
                <FilterField label="Assigned to">
                  <Select
                    value={values.assigned}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ assigned: e.target.value })}
                    aria-label="Assigned to"
                  >
                    <option value="">Anyone assigned</option>
                    <option value="me">Assigned to me</option>
                    <option value="none">Unassigned</option>
                    {(meta.data?.agents ?? []).map((a) => (
                      <option key={a.userId} value={a.userId}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Raised by">
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    <input type="checkbox" checked={values.mine === '1'} onChange={(e) => update({ mine: e.target.checked ? '1' : '' })} />
                    Raised by me
                  </label>
                </FilterField>
              </>
            ) : null}
            <FilterField label="Created">
              <span className="flex items-center gap-1 text-label text-muted">
                <Input
                  type="date"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
                  aria-label="Created from"
                />
                –
                <Input
                  type="date"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
                  aria-label="Created to"
                />
              </span>
            </FilterField>
            <FilterField label="Sort by">
              <Select
                value={query.sort}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ sort: e.target.value })}
                aria-label="Sort"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>

        {list.error && !data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !data}
            rows={data?.items ?? []}
            rowKey={(t: Ticket) => t.ticketNo}
            onRowClick={open}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filteredOn || status ? 'search' : 'ticket'}
                title={filteredOn || status ? 'No tickets match the filters' : 'No tickets yet'}
                description={
                  filteredOn || status ? 'Try another search, status or filter.' : 'Raise a ticket and the support desk will reply here.'
                }
                action={
                  filteredOn || status ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : (
                    <Button size="sm" icon="plus" onClick={() => update({ new: '1' })}>
                      New ticket
                    </Button>
                  )
                }
              />
            }
            columns={[
              {
                key: 'no',
                header: 'Ticket',
                cell: (t: Ticket) => (
                  <span className="block">
                    <Link
                      to={`/user/tickets/${enc(t.ticketNo)}`}
                      className="font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {t.ticketNo}
                    </Link>
                    <span className="block text-caption text-muted">{fmtDate(t.createdAt)}</span>
                  </span>
                ),
              },
              {
                key: 'who',
                header: 'Name',
                cell: (t: Ticket) => (
                  <span className="block">
                    <span className="block max-w-[12rem] truncate font-medium">{t.contactName || t.raisedBy.name}</span>
                    <span className="block text-caption text-muted tabular-nums">{t.employeeCode || t.raisedBy.role}</span>
                  </span>
                ),
              },
              { key: 'cat', header: 'Ticket type', cell: (t: Ticket) => <span className="whitespace-nowrap">{t.category}</span> },
              {
                key: 'subject',
                header: 'Subject',
                cell: (t: Ticket) => (
                  <span className="block max-w-[18rem] truncate" title={t.subject}>
                    {t.subject}
                    {t.replyCount ? (
                      <span className="ml-1.5 text-caption text-muted">
                        · {t.replyCount} repl{t.replyCount === 1 ? 'y' : 'ies'}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              { key: 'prio', header: 'Priority', cell: (t: Ticket) => <StatusBadge map={PRIORITY_TONE} value={t.priority} /> },
              ...(desk
                ? [
                    {
                      key: 'asg',
                      header: 'Assigned to',
                      cell: (t: Ticket) => (
                        <span className="whitespace-nowrap">{t.assignedTo?.name ?? <span className="text-subtle">Unassigned</span>}</span>
                      ),
                    },
                  ]
                : []),
              {
                key: 'sla',
                header: 'SLA / closed',
                cell: (t: Ticket) =>
                  t.closedAt ? (
                    <span className="whitespace-nowrap text-muted">Closed {fmtDate(t.closedAt)}</span>
                  ) : t.status === 'Resolved' ? (
                    <span className="whitespace-nowrap text-muted">Resolved {t.resolvedAt ? fmtDate(t.resolvedAt) : ''}</span>
                  ) : (
                    <span className={`whitespace-nowrap ${t.overdue ? 'font-medium text-danger-700' : 'text-muted'}`}>
                      {dueIn(t.dueAt).text}
                    </span>
                  ),
              },
              { key: 'status', header: 'Status', cell: (t: Ticket) => <StatusBadge value={t.status} /> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (t: Ticket) => (
                  <Button size="sm" variant="brand-outline" iconRight="arrowRight" onClick={() => open(t)}>
                    Open
                  </Button>
                ),
              },
            ]}
          />
        )}
        {data?.total ? (
          <Pagination page={page} limit={limit} total={data.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {values.new === '1' ? (
        <NewTicketDialog
          onClose={() => update({ new: '' }, { replace: true })}
          onCreated={(t) => navigate(`/user/tickets/${enc(t.ticketNo)}`)}
        />
      ) : null}
    </div>
  )
}

function NewTicketDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (t: Ticket) => void }) {
  const categories = useMasterOptions('ticketCategories', { fallback: CATEGORIES }).options
  const toast = useToast()
  const me = getSession()
  const [form, setForm] = useState({
    contactName: me?.name ?? '',
    employeeCode: me?.employeeId ?? me?.franchiseId ?? '',
    category: 'Operations & CBR',
    priority: 'Medium' as TicketPriority,
    subject: '',
    description: '',
  })
  const [files, setFiles] = useState<Uploaded[]>([])
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  useEffect(() => setErr(''), [form])

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const next: Record<string, string> = {}
    if (!form.contactName.trim()) next.contactName = 'Enter the contact name'
    if (form.subject.trim().length < 3) next.subject = 'Enter the subject (at least 3 characters)'
    setErrors(next)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const t = await post<Ticket>('/support/tickets', {
        subject: form.subject.trim(),
        category: form.category,
        priority: form.priority,
        description: form.description.trim(),
        contactName: form.contactName.trim(),
        employeeCode: form.employeeCode.trim() || undefined,
        attachments: files.map((f) => f.fileId),
      })
      toast.success(`Ticket ${t.ticketNo} raised`)
      onCreated(t)
    } catch (x) {
      setErr(message(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Raise a new ticket"
      description="Submit a support ticket for IT, operations or account verification."
      onClose={onClose}
      dismissible={!busy}
      size="xl"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={uploading}>
            Submit ticket
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {err ? <p className="rounded-md bg-danger-50 px-3 py-2 text-body text-danger-700">{err}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Employee / contact name" required error={errors.contactName} htmlFor="t-name">
            <Input id="t-name" value={form.contactName} onChange={set('contactName')} maxLength={80} invalid={!!errors.contactName} />
          </Field>
          <Field label="Employee code" htmlFor="t-code">
            <Input id="t-code" value={form.employeeCode} onChange={set('employeeCode')} maxLength={40} placeholder="e.g. EMP-010" />
          </Field>
          <Field label="Ticket type" htmlFor="t-type">
            <Select id="t-type" value={form.category} onChange={set('category')}>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="t-prio">
            <Select id="t-prio" value={form.priority} onChange={set('priority')}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {SLA_LABEL[p]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Subject" required error={errors.subject} htmlFor="t-subject">
          <Input
            id="t-subject"
            value={form.subject}
            onChange={set('subject')}
            maxLength={160}
            placeholder="Brief summary of the issue or help needed"
            invalid={!!errors.subject}
          />
        </Field>
        <Field label="Detailed description" htmlFor="t-desc" hint="Error codes, site ID or ATM references help the desk.">
          <Textarea id="t-desc" rows={4} value={form.description} onChange={set('description')} maxLength={4000} />
        </Field>
        <Field label="Attachments">
          <AttachmentPicker value={files} onChange={setFiles} onBusy={setUploading} disabled={busy} />
        </Field>
      </form>
    </Modal>
  )
}
