// DPDP registers as lists: privacy grievances, data breaches and data-principal rights requests.
// Same store, SLA rules, auto-escalation and API sync (@/data/privacy) as the current screens. The record,
// register and breach workflow pages stay the current ones and open from these rows.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BREACH_SOURCES,
  DEPARTMENTS,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_STATUSES,
  OPEN_STATES,
  RIGHT_TYPES,
  addDays,
  boardDeadline,
  escalateOverdue,
  isOverdue,
  logPrivacy,
  nextId,
  patchItem,
  privacyStore,
  rightsOverdue,
  usePrivacy,
  usePrivacyLoad,
  type Breach,
  type Grievance,
  type RightType,
  type RightsRequest,
  type RightsStatus,
} from '@/data/privacy'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Field, FormGrid, Input, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ClientList, Facts, fmtD, fmtDT, useNow, type Col } from './shared'
import { currentUserName } from '@/lib/auth'

const P = '/governance/privacy'
const CRUMBS = [{ label: 'DPDP compliance', to: P }]
const PRIO_TONE: Record<string, string> = { High: 'danger', Medium: 'warning', Low: 'info' }

function dueText(g: Grievance, now: number) {
  if (g.draft) return 'Draft'
  if (!OPEN_STATES.includes(g.status)) return 'Done'
  const ms = new Date(g.dueAt).getTime() - now
  const d = Math.floor(Math.abs(ms) / 86_400_000)
  const h = Math.floor((Math.abs(ms) % 86_400_000) / 3_600_000)
  return ms < 0 ? `Overdue ${d}d ${h}h` : `${d}d ${h}h left`
}

export function GrievancesPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const p = usePrivacy()
  const load = usePrivacyLoad()
  const now = useNow(60_000)
  useEffect(() => {
    const n = escalateOverdue(now)
    if (n) toast.info(`${n} overdue complaint(s) escalated to the senior authority`)
  }, [now]) // eslint-disable-line react-hooks/exhaustive-deps
  const real = p.grievances.filter((g) => !g.draft)
  const status = (g: Grievance) => (g.draft ? 'Draft' : g.status)
  const columns: Col<Grievance>[] = [
    {
      key: 'id',
      header: 'Complaint',
      cell: (g) => <span className="font-mono text-label font-medium whitespace-nowrap text-ink">{g.id}</span>,
      csv: (g) => g.id,
    },
    {
      key: 'at',
      header: 'Registered',
      cell: (g) => <span className="whitespace-nowrap text-muted">{fmtDT(g.createdAt)}</span>,
      csv: (g) => fmtDT(g.createdAt),
    },
    {
      key: 'who',
      header: 'Complainant',
      cell: (g) => (
        <span className="block">
          <span className="block whitespace-nowrap text-ink">{g.complainant.name}</span>
          <span className="block text-caption text-muted">{g.source}</span>
        </span>
      ),
      csv: (g) => g.complainant.name,
    },
    { key: 'cat', header: 'Category', cell: (g) => <span className="whitespace-nowrap">{g.category || '—'}</span>, csv: (g) => g.category },
    {
      key: 'subj',
      header: 'Subject',
      cell: (g) => (
        <span className="block max-w-[16rem] truncate text-ink-soft" title={g.subject}>
          {g.subject}
        </span>
      ),
      csv: (g) => g.subject,
    },
    { key: 'pri', header: 'Priority', cell: (g) => <Badge tone={PRIO_TONE[g.priority]}>{g.priority}</Badge>, csv: (g) => g.priority },
    {
      key: 'dept',
      header: 'Assigned to',
      cell: (g) => (
        <span
          className="block max-w-[14rem] truncate text-label whitespace-nowrap text-ink-soft"
          title={`${g.department || 'Unassigned'}${g.officer ? ` · ${g.officer}` : ''}`}
        >
          {g.department || 'Unassigned'}
          {g.officer ? ` · ${g.officer}` : ''}
        </span>
      ),
      csv: (g) => `${g.department || 'Unassigned'}${g.officer ? ` · ${g.officer}` : ''}`,
    },
    {
      key: 'st',
      header: 'Status',
      cell: (g) => (
        <span className="flex items-center gap-1 whitespace-nowrap">
          <StatusBadge value={status(g)} />
          {g.escalated ? <Badge tone="danger">Escalated</Badge> : null}
        </span>
      ),
      csv: (g) => status(g),
    },
    {
      key: 'due',
      header: 'Time left',
      cell: (g) => (
        <span className={isOverdue(g, now) ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-muted'}>
          {dueText(g, now)}
        </span>
      ),
      csv: (g) => dueText(g, now),
    },
  ]
  return (
    <ClientList
      title="Privacy grievances"
      breadcrumbs={CRUMBS}
      noun={['complaint', 'complaints']}
      rows={load.loading && !p.grievances.length ? null : p.grievances}
      loading={load.loading}
      error={load.error}
      rowKey={(g) => g.id}
      columns={columns}
      search={(g) => `${g.id} ${g.complainant.name} ${g.subject} ${g.officer}`}
      searchPlaceholder="Complaint ID, complainant or subject"
      tabs={[
        { value: 'pending', label: 'Pending', match: (g) => !g.draft && OPEN_STATES.includes(g.status) },
        { value: 'overdue', label: 'Overdue', match: (g) => isOverdue(g, now) },
        { value: 'done', label: 'Resolved or closed', match: (g) => !g.draft && !OPEN_STATES.includes(g.status) },
        { value: 'drafts', label: 'Drafts', match: (g) => g.draft },
        { value: 'all', label: 'All', match: () => true },
      ]}
      filters={[
        { key: 'st', label: 'Status', options: ['Draft', ...GRIEVANCE_STATUSES], get: (g) => status(g), width: 'w-40' },
        { key: 'cat', label: 'Category', options: [...GRIEVANCE_CATEGORIES], get: (g) => g.category, width: 'w-44' },
        { key: 'pri', label: 'Priority', options: ['High', 'Medium', 'Low'], get: (g) => g.priority, width: 'w-36' },
        { key: 'dept', label: 'Department', options: [...DEPARTMENTS], get: (g) => g.department, width: 'w-44' },
        {
          key: 'esc',
          label: 'Escalation',
          options: ['On time', 'Overdue', 'Escalated'],
          get: (g) => (isOverdue(g, now) ? 'Overdue' : g.escalated ? 'Escalated' : 'On time'),
          width: 'w-36',
        },
      ]}
      dateOf={(g) => g.createdAt}
      exportName="privacy-grievances"
      actions={
        <Button size="sm" icon="plus" onClick={() => navigate(`${P}/grievances/new`)}>
          Register complaint
        </Button>
      }
      banner={
        <Facts
          items={[
            { label: 'Total', value: real.length },
            { label: 'Escalated', value: real.filter((g) => g.escalated).length, tone: 'danger' },
            {
              label: 'Timeline',
              value: `High ${p.settings.grievanceSlaDays.High}d · Medium ${p.settings.grievanceSlaDays.Medium}d · Low ${p.settings.grievanceSlaDays.Low}d`,
            },
            { label: 'Overdue goes to', value: p.settings.escalationAuthority },
          ]}
        />
      }
      onRowClick={(g) => navigate(`${P}/grievances/${g.id}`)}
      emptyTitle="No complaints in this list"
      emptyText="Personal-data complaints registered here or by users in My privacy show up in this list."
      minWidth={1200}
    />
  )
}

const B_TONE: Record<string, string> = { Open: 'danger' }
export function BreachesPage() {
  const navigate = useNavigate()
  const p = usePrivacy()
  const load = usePrivacyLoad()
  const now = useNow(30_000)
  const hours = p.settings.breachDetailedReportHours
  const reportState = (b: Breach) =>
    b.draft ? 'Draft' : b.boardDetailed ? 'Detailed report sent' : boardDeadline(b, hours) < now ? 'Report overdue' : 'Report pending'
  const realB = p.breaches.filter((b) => !b.draft)
  const columns: Col<Breach>[] = [
    {
      key: 'id',
      header: 'Incident',
      cell: (b) => <span className="font-mono text-label font-medium whitespace-nowrap text-ink">{b.id}</span>,
      csv: (b) => b.id,
    },
    {
      key: 'title',
      header: 'Title',
      cell: (b) => (
        <span className="block">
          <span className="block max-w-[18rem] truncate font-medium text-ink" title={b.title}>
            {b.title}
          </span>
          <span className="block text-caption text-muted">{b.source}</span>
        </span>
      ),
      csv: (b) => b.title,
    },
    {
      key: 'det',
      header: 'Detected',
      cell: (b) => <span className="whitespace-nowrap text-muted">{fmtDT(b.detectedAt)}</span>,
      csv: (b) => fmtDT(b.detectedAt),
    },
    {
      key: 'sev',
      header: 'Severity',
      cell: (b) => (
        <Badge tone={b.severity === 'Critical' || b.severity === 'High' ? 'danger' : b.severity === 'Medium' ? 'warning' : 'info'}>
          {b.severity}
        </Badge>
      ),
      csv: (b) => b.severity,
    },
    {
      key: 'types',
      header: 'Affected data',
      cell: (b) => (
        <span className="block max-w-[14rem] truncate text-label text-ink-soft" title={b.dataTypes.join(', ')}>
          {b.dataTypes.join(', ')}
        </span>
      ),
      csv: (b) => b.dataTypes.join(', '),
    },
    {
      key: 'users',
      header: 'Affected users',
      align: 'right',
      cell: (b) => <span className="tabular-nums">{b.affectedUsers.length}</span>,
      csv: (b) => String(b.affectedUsers.length),
    },
    {
      key: 'st',
      header: 'Status',
      cell: (b) => <StatusBadge value={b.draft ? 'Draft' : b.status} map={B_TONE} />,
      csv: (b) => (b.draft ? 'Draft' : b.status),
    },
    {
      key: 'board',
      header: 'Board report',
      cell: (b) => (
        <span
          className={reportState(b) === 'Report overdue' ? 'font-medium whitespace-nowrap text-danger-700' : 'whitespace-nowrap text-muted'}
        >
          {reportState(b)}
        </span>
      ),
      csv: reportState,
    },
  ]
  return (
    <ClientList
      title="Data breaches"
      breadcrumbs={CRUMBS}
      noun={['incident', 'incidents']}
      rows={load.loading && !p.breaches.length ? null : p.breaches}
      loading={load.loading}
      error={load.error}
      rowKey={(b) => b.id}
      columns={columns}
      search={(b) => `${b.id} ${b.title} ${b.dataTypes.join(' ')} ${b.systems}`}
      searchPlaceholder="Incident ID, title or data type"
      tabs={[
        { value: 'open', label: 'Open', match: (b) => !b.draft && b.status !== 'Closed' },
        { value: 'overdue', label: 'Board report overdue', match: (b) => reportState(b) === 'Report overdue' },
        { value: 'closed', label: 'Closed', match: (b) => !b.draft && b.status === 'Closed' },
        { value: 'drafts', label: 'Drafts', match: (b) => b.draft },
        { value: 'all', label: 'All', match: () => true },
      ]}
      filters={[
        { key: 'sev', label: 'Severity', options: ['Critical', 'High', 'Medium', 'Low'], get: (b) => b.severity, width: 'w-36' },
        {
          key: 'st',
          label: 'Status',
          options: ['Draft', 'Open', 'Contained', 'Under Investigation', 'Closed'],
          get: (b) => (b.draft ? 'Draft' : b.status),
          width: 'w-44',
        },
        { key: 'src', label: 'Source', options: [...BREACH_SOURCES], get: (b) => b.source, width: 'w-44' },
        {
          key: 'board',
          label: 'Board report',
          options: ['Report pending', 'Report overdue', 'Detailed report sent', 'Draft'],
          get: reportState,
          width: 'w-44',
        },
      ]}
      dateOf={(b) => b.detectedAt}
      exportName="data-breach-incidents"
      actions={
        <Button size="sm" icon="plus" onClick={() => navigate(`${P}/breaches/new`)}>
          Register incident
        </Button>
      }
      banner={
        <>
          <Facts
            items={[
              { label: 'Open incidents', value: realB.filter((b) => b.status !== 'Closed').length, tone: 'danger' },
              {
                label: 'Critical / High open',
                value: realB.filter((b) => b.status !== 'Closed' && (b.severity === 'Critical' || b.severity === 'High')).length,
                tone: 'danger',
              },
              { label: 'Board report overdue', value: realB.filter((b) => reportState(b) === 'Report overdue').length, tone: 'warning' },
              { label: 'Closed', value: realB.filter((b) => b.status === 'Closed').length, tone: 'success' },
            ]}
          />
          <p
            className="mb-2 truncate rounded-md border border-line bg-warning-50 px-3 py-1.5 text-label text-warning-700"
            title={`DPDP Rules 2025, Rule 7: tell affected people and the Data Protection Board without delay, and send the detailed report to the Board within ${hours} hours of becoming aware (unless the Board allows more time in writing).`}
          >
            <b>Rule 7:</b> tell affected people and the Board without delay; detailed report to the Board within {hours} hours of becoming
            aware.
          </p>
        </>
      }
      onRowClick={(b) => navigate(`${P}/breaches/${b.id}`)}
      emptyTitle="No incidents in this list"
      emptyText="Record every unauthorised access, data theft, leak or accidental disclosure here."
      minWidth={1150}
    />
  )
}

const NEXT: Record<RightsStatus, RightsStatus[]> = {
  Submitted: ['Identity Verification', 'In Progress', 'Rejected'],
  'Identity Verification': ['In Progress', 'Rejected'],
  'In Progress': ['Completed', 'Rejected'],
  Completed: [],
  Rejected: [],
}
export function RightsPage() {
  const p = usePrivacy()
  const load = usePrivacyLoad()
  const now = useNow(60_000)
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useState<RightsRequest | null>(null)
  const columns: Col<RightsRequest>[] = [
    {
      key: 'id',
      header: 'Request',
      cell: (r) => <span className="font-mono text-label font-medium whitespace-nowrap text-ink">{r.id}</span>,
      csv: (r) => r.id,
    },
    {
      key: 'at',
      header: 'Received',
      cell: (r) => <span className="whitespace-nowrap text-muted">{fmtDT(r.createdAt)}</span>,
      csv: (r) => fmtDT(r.createdAt),
    },
    {
      key: 'who',
      header: 'Data principal',
      cell: (r) => (
        <span className="block">
          <span className="block text-ink">{r.principal}</span>
          <span className="block text-caption text-muted">
            {r.principalRef} · {r.source}
          </span>
        </span>
      ),
      csv: (r) => `${r.principal} ${r.principalRef}`,
    },
    { key: 'type', header: 'Right', cell: (r) => <span className="font-medium text-ink">{r.type}</span>, csv: (r) => r.type },
    {
      key: 'det',
      header: 'Details',
      cell: (r) => (
        <span className="block max-w-[18rem] truncate text-ink-soft" title={r.details}>
          {r.details}
        </span>
      ),
      csv: (r) => r.details,
    },
    { key: 'st', header: 'Status', cell: (r) => <StatusBadge value={r.status} />, csv: (r) => r.status },
    {
      key: 'due',
      header: 'Due',
      cell: (r) =>
        NEXT[r.status].length ? (
          <span className={rightsOverdue(r, now) ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-muted'}>
            {fmtD(r.dueAt)}
            {rightsOverdue(r, now) ? ' · overdue' : ''}
          </span>
        ) : (
          <span className="whitespace-nowrap text-muted">Closed {fmtD(r.closedAt)}</span>
        ),
      csv: (r) => (NEXT[r.status].length ? `${fmtD(r.dueAt)}${rightsOverdue(r, now) ? ' (overdue)' : ''}` : `Closed ${fmtD(r.closedAt)}`),
    },
  ]
  return (
    <>
      <ClientList
        title="Rights requests"
        breadcrumbs={CRUMBS}
        noun={['request', 'requests']}
        rows={load.loading && !p.rights.length ? null : p.rights}
        loading={load.loading}
        error={load.error}
        rowKey={(r) => r.id}
        columns={columns}
        search={(r) => `${r.id} ${r.principal} ${r.principalRef} ${r.details}`}
        searchPlaceholder="Request, person or details"
        tabs={[
          { value: 'open', label: 'Open', match: (r) => NEXT[r.status].length > 0 },
          { value: 'overdue', label: 'Overdue', match: (r) => rightsOverdue(r, now) },
          { value: 'closed', label: 'Closed', match: (r) => !NEXT[r.status].length },
          { value: 'all', label: 'All', match: () => true },
        ]}
        filters={[
          { key: 'type', label: 'Right', options: [...RIGHT_TYPES], get: (r) => r.type, width: 'w-44' },
          {
            key: 'st',
            label: 'Status',
            options: ['Submitted', 'Identity Verification', 'In Progress', 'Completed', 'Rejected'],
            get: (r) => r.status,
            width: 'w-44',
          },
          { key: 'src', label: 'Source', options: ['Admin portal', 'Self-service', 'Mobile App'], get: (r) => r.source, width: 'w-40' },
        ]}
        dateOf={(r) => r.createdAt}
        exportName="privacy-rights-requests"
        actions={
          <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
            New request
          </Button>
        }
        banner={
          <Facts
            items={[
              { label: 'Response timeline', value: `${p.settings.rightsSlaDays} days` },
              { label: 'Completed', value: p.rights.filter((r) => r.status === 'Completed').length, tone: 'success' },
            ]}
          />
        }
        onRowClick={setOpen}
        emptyTitle="No requests in this list"
        emptyText="Access, correction, erasure, grievance, consent withdrawal and nomination requests show up here."
        minWidth={1100}
      />
      <NewRightsRequest open={creating} onClose={() => setCreating(false)} />
      <RightsDialog r={open ? (p.rights.find((x) => x.id === open.id) ?? open) : null} onClose={() => setOpen(null)} />
    </>
  )
}

function RightsDialog({ r, onClose }: { r: RightsRequest | null; onClose: () => void }) {
  const toast = useToast()
  const [status, setStatus] = useState<RightsStatus | ''>('')
  const [response, setResponse] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [seen, setSeen] = useState<string | null>(null)
  if ((r?.id ?? null) !== seen) {
    setSeen(r?.id ?? null)
    setStatus('')
    setResponse('')
    setErr({})
  }
  if (!r) return null
  const canUpdate = NEXT[r.status].length > 0
  const submit = () => {
    const e: Record<string, string> = {}
    if (!status) e.status = 'Choose the new status'
    if ((status === 'Completed' || status === 'Rejected') && response.trim().length < 10)
      e.response = 'A response to the person is required (reason or what was done, at least 10 characters)'
    setErr(e)
    if (Object.keys(e).length || !status) return
    const at = new Date().toISOString()
    const by = currentUserName()
    patchItem('rights', r.id, (x) => {
      const y = x as RightsRequest
      return {
        ...y,
        status,
        response: response.trim() || y.response,
        closedAt: status === 'Completed' || status === 'Rejected' ? at : undefined,
        history: [...y.history, { at, actor: by, action: `Status → ${status}`, detail: response.trim() || undefined }],
      }
    })
    logPrivacy(by, `Rights request ${status.toLowerCase()}`, r.id, response.trim() || undefined)
    toast.success(`${r.id} is now ${status.toLowerCase()}`)
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={r.id}
      description={`${r.type} · ${r.principal} · ${r.status}`}
      footer={
        canUpdate ? (
          <>
            <Button variant="danger-outline" icon="x" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={submit}>Update request</Button>
          </>
        ) : (
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <p className="rounded-md bg-sunken px-3 py-2 text-body text-ink">{r.details}</p>
        {r.nominee ? (
          <Alert tone="info">
            Nominee: {r.nominee.name} ({r.nominee.relation}), {r.nominee.contact}
          </Alert>
        ) : null}
        {r.response && !canUpdate ? <Alert tone="success">Response: {r.response}</Alert> : null}
        {canUpdate ? (
          <>
            <Field label="New status" required error={err.status} htmlFor="r-status">
              <Select
                id="r-status"
                invalid={!!err.status}
                value={status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(e.target.value as RightsStatus)}
              >
                <option value="">Choose</option>
                {NEXT[r.status].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field
              label="Response to the person"
              required={status === 'Completed' || status === 'Rejected'}
              error={err.response}
              htmlFor="r-resp"
            >
              <Textarea
                id="r-resp"
                rows={3}
                invalid={!!err.response}
                value={response}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setResponse(e.target.value)}
              />
            </Field>
          </>
        ) : null}
        <div className="scrollbar-thin max-h-40 overflow-y-auto rounded-md border border-line px-3 py-2 text-label">
          {r.history.map((h, i) => (
            <div key={`${h.at}-${i}`} className="py-0.5 text-muted">
              {fmtDT(h.at)} · <span className="text-ink">{h.action}</span> · {h.actor}
              {h.detail ? ` — ${h.detail}` : ''}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

const HELP: Record<RightType, string> = {
  Access: 'A summary of the personal data we process, the processing activities and who it was shared with.',
  Correction: 'Correct, complete or update inaccurate personal data. Say what is wrong and the correct value.',
  Erasure: 'Delete personal data no longer needed, unless the law requires us to keep it.',
  'Grievance redressal': 'A complaint about how personal data is handled.',
  'Withdraw consent': 'Stop processing that relies on consent. Processing done before withdrawal stays lawful.',
  Nominate: 'Name a person who can exercise the rights in case of death or incapacity.',
}

/** Admin-portal request received by email, letter or phone (same record as the current RightsForm). */
function NewRightsRequest({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const blank = { name: '', ref: '', contact: '', type: '' as RightType | '', details: '', nName: '', nRel: '', nContact: '' }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState<Record<string, string>>({})
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setF(blank)
      setErr({})
    }
  }
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }))
  const submit = () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Enter the name'
    if (!f.contact.trim()) e.contact = 'Enter an email or mobile'
    if (!f.type) e.type = 'Choose the right'
    if (f.details.trim().length < 10) e.details = 'Describe the request (at least 10 characters)'
    if (f.type === 'Nominate') {
      if (!f.nName.trim()) e.nName = 'Enter the nominee name'
      if (!f.nRel.trim()) e.nRel = 'Enter the relationship'
      if (!f.nContact.trim()) e.nContact = 'Enter the nominee contact'
    }
    setErr(e)
    if (Object.keys(e).length || !f.type) return
    const s = privacyStore.get()
    const at = new Date().toISOString()
    const by = currentUserName()
    const r: RightsRequest = {
      id: nextId('DSR', s.rights),
      createdAt: at,
      principal: f.name.trim(),
      principalRef: f.ref.trim() || f.contact.trim(),
      contact: f.contact.trim(),
      type: f.type,
      details: f.details.trim(),
      nominee: f.type === 'Nominate' ? { name: f.nName.trim(), relation: f.nRel.trim(), contact: f.nContact.trim() } : undefined,
      status: 'Identity Verification',
      dueAt: addDays(at, s.settings.rightsSlaDays),
      source: 'Admin portal',
      history: [{ at, actor: by, action: 'Submitted', detail: `${f.type} — Admin portal` }],
    }
    privacyStore.set((st) => ({ ...st, rights: [r, ...st.rights] }))
    logPrivacy(by, 'Rights request submitted', r.id, `${r.type} for ${r.principal}`)
    toast.success(`Request ${r.id} recorded`, `Response due within ${s.settings.rightsSlaDays} days.`)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="New rights request"
      description="Record a request received by email, letter or phone. It starts in identity verification."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>Record request</Button>
        </>
      }
    >
      <FormGrid>
        <Field label="Data principal" required error={err.name} className="sm:col-span-2" htmlFor="nr-name">
          <Input id="nr-name" invalid={!!err.name} value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Reference" hint="Account or application ID" htmlFor="nr-ref">
          <Input id="nr-ref" value={f.ref} onChange={set('ref')} />
        </Field>
        <Field label="Email or mobile" required error={err.contact} htmlFor="nr-contact">
          <Input id="nr-contact" invalid={!!err.contact} value={f.contact} onChange={set('contact')} />
        </Field>
        <Field label="Right" required error={err.type} hint={f.type ? HELP[f.type] : undefined} className="sm:col-span-2" htmlFor="nr-type">
          <Select id="nr-type" invalid={!!err.type} value={f.type} onChange={set('type')}>
            <option value="">Choose the right</option>
            {RIGHT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="Request details" required error={err.details} className="sm:col-span-2" htmlFor="nr-details">
          <Textarea id="nr-details" rows={3} invalid={!!err.details} value={f.details} onChange={set('details')} />
        </Field>
        {f.type === 'Nominate' ? (
          <>
            <Field label="Nominee name" required error={err.nName} className="sm:col-span-2" htmlFor="nr-nn">
              <Input id="nr-nn" invalid={!!err.nName} value={f.nName} onChange={set('nName')} />
            </Field>
            <Field label="Relationship" required error={err.nRel} htmlFor="nr-nr">
              <Input id="nr-nr" invalid={!!err.nRel} value={f.nRel} onChange={set('nRel')} />
            </Field>
            <Field label="Nominee email or mobile" required error={err.nContact} htmlFor="nr-nc">
              <Input id="nr-nc" invalid={!!err.nContact} value={f.nContact} onChange={set('nContact')} />
            </Field>
          </>
        ) : null}
      </FormGrid>
    </Modal>
  )
}
