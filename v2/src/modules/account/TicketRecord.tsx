// Ticket record (/user/tickets/:ticketNo), keyed on the URL ticket number. Details, description, attachments,
// the reply thread (support desk: internal notes, hidden from the requester), history, and the actions the server allows
// for this user (`can` on the ticket): desk — change status (with a note) and assign; requester — close, or reopen
// within the window with a reason. Every action waits for the server; success is toasted only when it succeeded.
// Without a backend the current tickets screen is shown (it has no per-ticket page).
import { lazy, Suspense, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { Alert, Badge, Button, Card, CardHeader, DetailList, ErrorState, Field, Loading, Modal, PageHeader, Select, Switch, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { dueIn, fmtDate, fmtDateTime } from '~/lib/dates'
import { AttachmentPicker, downloadAttachment, enc, fileSize, message, PRIORITY_TONE, STATUS_TONE, STATUSES, ToneBadge, useMeta, type Attachment, type Ticket, type TicketStatus, type Uploaded } from './ticketsShared'

const LegacyTickets = lazy(() => import('@/pages/user/SupportTickets'))

export default function TicketRecordPage() {
  if (!apiEnabled)
    return (
      <Suspense fallback={<Loading />}>
        <LegacyTickets />
      </Suspense>
    )
  return <TicketRecord />
}

function TicketRecord() {
  const { ticketNo: raw = '' } = useParams()
  const ticketNo = decodeURIComponent(raw)
  const navigate = useNavigate()
  const toast = useToast()
  const meta = useMeta()
  const rec = useApi(() => get<Ticket>(`/support/tickets/${enc(ticketNo)}`), [ticketNo])
  // only show the record that belongs to the URL (no flash of the previous ticket)
  const t = rec.data && rec.data.ticketNo === ticketNo ? rec.data : null
  const [busy, setBusy] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [internal, setInternal] = useState(false)
  const [files, setFiles] = useState<Uploaded[]>([])
  const [uploading, setUploading] = useState(false)
  const [statusDlg, setStatusDlg] = useState<{ to: TicketStatus; reasonRequired: boolean; title: string } | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)

  if (rec.error && !t)
    return (
      <div>
        <PageHeader title={ticketNo} breadcrumbs={[{ label: 'Support tickets', to: '/user/tickets' }]} />
        <ErrorState title="Ticket not found or could not be loaded" message={rec.error} onRetry={rec.reload} />
        <p className="mt-3 text-center text-body">
          <Link to="/user/tickets" className="text-brand-700 hover:underline">
            Back to tickets
          </Link>
        </p>
      </div>
    )
  if (!t) return <Loading />

  const can = t.can ?? { comment: false, internalNote: false, assign: false, changeStatus: false, close: false, reopen: false }
  const byId = new Map(t.attachments.map((a) => [a.fileId, a]))
  const ticketFiles = t.attachments.filter((a) => !a.commentId)

  /** Run a server action; on success replace the record and toast, otherwise toast the error and reload. */
  const run = async (key: string, call: () => Promise<Ticket>, ok: string) => {
    setBusy(key)
    try {
      const next = await call()
      rec.setData(next)
      toast.success(ok)
      return true
    } catch (x) {
      toast.error('The server rejected the change', message(x))
      rec.reload()
      return false
    } finally {
      setBusy(null)
    }
  }

  const sendReply = async () => {
    const text = reply.trim()
    if (!text) return void toast.error('Write a reply first')
    const done = await run('reply', () => post<Ticket>(`/support/tickets/${enc(t.ticketNo)}/comments`, { text, internal: can.internalNote && internal, attachments: files.map((f) => f.fileId) }), internal ? 'Internal note added' : 'Reply sent')
    if (done) {
      setReply('')
      setFiles([])
      setInternal(false)
    }
  }
  const download = (a: Attachment) => downloadAttachment(t.ticketNo, a).catch((x) => toast.error('Could not download', message(x)))

  const AttachmentList = ({ items }: { items: Attachment[] }) => (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {items.map((a) => (
        <li key={a.fileId}>
          <button type="button" onClick={() => void download(a)} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-label hover:border-brand-300 hover:text-brand-700">
            <Icon name="file" size={13} />
            <span className="max-w-[14rem] truncate">{a.name}</span>
            <span className="text-muted">{fileSize(a.size)}</span>
          </button>
        </li>
      ))}
    </ul>
  )

  const due = !['Resolved', 'Closed'].includes(t.status) ? dueIn(t.dueAt) : null

  return (
    <div>
      <PageHeader
        title={t.ticketNo}
        breadcrumbs={[{ label: 'Help and support', to: '/user/help-support' }, { label: 'Support tickets', to: '/user/tickets' }]}
        meta={
          <span className="flex items-center gap-1.5">
            <ToneBadge map={STATUS_TONE} value={t.status} />
            <ToneBadge map={PRIORITY_TONE} value={t.priority} />
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="arrowLeft" onClick={() => navigate('/user/tickets')}>
              Back
            </Button>
            {can.assign && t.status !== 'Closed' ? (
              <Button variant="secondary" size="sm" icon="userPlus" onClick={() => setAssignOpen(true)} disabled={!!busy}>
                {t.assignedTo ? 'Reassign' : 'Assign'}
              </Button>
            ) : null}
            {can.changeStatus ? (
              <Select
                className="w-44"
                value=""
                aria-label="Change status"
                disabled={!!busy}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                  const to = e.target.value as TicketStatus
                  if (to) setStatusDlg({ to, reasonRequired: false, title: `Set status to ${to}` })
                }}
              >
                <option value="">Change status…</option>
                {STATUSES.filter((s) => s !== t.status).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            ) : null}
            {can.close ? (
              <Button variant="secondary" size="sm" icon="checkCircle" onClick={() => setStatusDlg({ to: 'Closed', reasonRequired: false, title: 'Close this ticket' })} disabled={!!busy}>
                Close ticket
              </Button>
            ) : null}
            {can.reopen && !can.changeStatus ? (
              <Button variant="edit-outline" size="sm" icon="refresh" onClick={() => setStatusDlg({ to: 'Open', reasonRequired: true, title: 'Reopen this ticket' })} disabled={!!busy}>
                Reopen
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted">
        {t.category} · raised by {t.raisedBy.name} on {fmtDateTime(t.createdAt)}
        {t.assignedTo ? ` · assigned to ${t.assignedTo.name}` : ''}
      </p>

      {t.status === 'Waiting on user' && can.close ? (
        <Alert tone="warning" className="mb-4">
          The support desk is waiting for your reply. Answering below moves the ticket back to In Progress.
        </Alert>
      ) : null}
      {(t.status === 'Resolved' || t.status === 'Closed') && !can.changeStatus ? (
        <Alert tone="info" className="mb-4">
          This ticket is {t.status.toLowerCase()}.{' '}
          {can.reopen && t.reopenUntil ? `You can reopen it until ${fmtDate(t.reopenUntil)}.` : t.status === 'Closed' ? 'Raise a new ticket if you still need help.' : ''}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t.subject} icon="ticket" />
            <div className="px-4 pb-4">
              {t.description ? <p className="text-body leading-relaxed whitespace-pre-wrap text-ink-soft">{t.description}</p> : <p className="text-body text-subtle">No description.</p>}
              {ticketFiles.length ? <AttachmentList items={ticketFiles} /> : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Conversation" icon="message" description={t.comments.length ? `${t.comments.length} message(s)` : undefined} />
            <div className="space-y-3 px-4 pb-4">
              {t.comments.length ? (
                t.comments.map((c) => {
                  const atts = c.attachments.map((id) => byId.get(id)).filter((a): a is Attachment => !!a)
                  return (
                    <div key={c.commentId} className={`rounded-lg border px-3 py-2 ${c.internal ? 'border-warning-200 bg-warning-50/60' : c.staff ? 'border-brand-100 bg-brand-50/40' : 'border-line'}`}>
                      <div className="flex flex-wrap items-center gap-1.5 text-label">
                        <span className="font-medium text-ink">{c.authorName}</span>
                        <span className="text-muted">{c.staff ? 'Support desk' : 'Requester'}</span>
                        {c.internal ? <Badge tone="warning">Internal note</Badge> : null}
                        <span className="ml-auto text-muted">{fmtDateTime(c.at)}</span>
                      </div>
                      <p className="mt-1 text-body whitespace-pre-wrap text-ink-soft">{c.text}</p>
                      {atts.length ? <AttachmentList items={atts} /> : null}
                    </div>
                  )
                })
              ) : (
                <p className="text-body text-subtle">No replies yet.</p>
              )}

              {can.comment ? (
                <div className="space-y-2 border-t border-line pt-3">
                  <Textarea rows={3} value={reply} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReply(e.target.value)} maxLength={4000} placeholder={internal ? 'Internal note — only the support desk sees this' : 'Write a reply…'} aria-label="Reply" />
                  <AttachmentPicker value={files} onChange={setFiles} onBusy={setUploading} disabled={busy === 'reply'} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {can.internalNote ? (
                      <span className="flex items-center gap-2 text-label text-ink-soft">
                        <Switch checked={internal} onChange={setInternal} label="Internal note (desk only)" id="t-internal" />
                        Internal note (desk only)
                      </span>
                    ) : (
                      <span />
                    )}
                    <Button size="sm" icon="send" loading={busy === 'reply'} disabled={uploading || !reply.trim()} onClick={() => void sendReply()}>
                      {internal ? 'Add note' : 'Send reply'}
                    </Button>
                  </div>
                </div>
              ) : t.status === 'Closed' ? (
                <p className="border-t border-line pt-3 text-label text-muted">Closed tickets take no replies{can.reopen ? ' — reopen it to continue.' : '.'}</p>
              ) : null}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" icon="info" />
            <DetailList
              items={[
                { label: 'Name', value: t.contactName || t.raisedBy.name },
                { label: 'Employee code', value: t.employeeCode || null },
                { label: 'Raised by', value: `${t.raisedBy.name}${t.raisedBy.role ? ` (${t.raisedBy.role})` : ''}` },
                { label: 'Ticket type', value: t.category },
                { label: 'Priority', value: <ToneBadge map={PRIORITY_TONE} value={t.priority} /> },
                { label: 'Status', value: <ToneBadge map={STATUS_TONE} value={t.status} /> },
                { label: 'Assigned to', value: t.assignedTo?.name ?? null },
                { label: 'Created', value: fmtDateTime(t.createdAt) },
                { label: 'SLA due', value: due ? <span className={t.overdue ? 'font-medium text-danger-700' : ''}>{fmtDateTime(t.dueAt)} ({due.text})</span> : fmtDateTime(t.dueAt) },
                { label: 'First response', value: t.firstResponseAt ? fmtDateTime(t.firstResponseAt) : null },
                { label: 'Resolved', value: t.resolvedAt ? fmtDateTime(t.resolvedAt) : null },
                { label: 'Closing date', value: t.closedAt ? fmtDateTime(t.closedAt) : null },
                t.reopenCount ? { label: 'Reopened', value: `${t.reopenCount} time(s)` } : null,
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="History" icon="history" />
            <ol className="space-y-2 px-4 pb-4">
              {[...t.history].reverse().map((h, i) => (
                <li key={i} className="text-label">
                  <span className="font-medium text-ink">{h.action}</span>
                  {h.from || h.to ? (
                    <span className="text-ink-soft">
                      {' '}
                      {h.from ?? '—'} → {h.to ?? '—'}
                    </span>
                  ) : null}
                  {h.internal ? <Badge tone="warning" className="ml-1">Internal</Badge> : null}
                  <span className="block text-muted">
                    {h.byName} · {fmtDateTime(h.at)}
                  </span>
                  {h.note ? <span className="block text-ink-soft">“{h.note}”</span> : null}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {statusDlg ? (
        <StatusDialog
          title={statusDlg.title}
          to={statusDlg.to}
          from={t.status}
          reasonRequired={statusDlg.reasonRequired}
          busy={busy === 'status'}
          onClose={() => setStatusDlg(null)}
          onConfirm={async (note) => {
            const ok = await run('status', () => post<Ticket>(`/support/tickets/${enc(t.ticketNo)}/status`, { status: statusDlg.to, note: note || undefined }), `Ticket ${statusDlg.to === 'Open' && (t.status === 'Resolved' || t.status === 'Closed') ? 'reopened' : `set to ${statusDlg.to}`}`)
            if (ok) setStatusDlg(null)
          }}
        />
      ) : null}
      {assignOpen ? (
        <AssignDialog
          current={t.assignedTo?.userId ?? ''}
          agents={meta.data?.agents ?? []}
          loading={meta.loading}
          busy={busy === 'assign'}
          onClose={() => setAssignOpen(false)}
          onConfirm={async (userId, note) => {
            const ok = await run('assign', () => post<Ticket>(`/support/tickets/${enc(t.ticketNo)}/assign`, { userId: userId || null, note: note || undefined }), userId ? 'Ticket assigned' : 'Ticket unassigned')
            if (ok) setAssignOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

function StatusDialog({ title, from, to, reasonRequired, busy, onClose, onConfirm }: { title: string; from: TicketStatus; to: TicketStatus; reasonRequired: boolean; busy: boolean; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const confirm = () => {
    if (reasonRequired && note.trim().length < 3) return setErr('Give a reason (at least 3 characters)')
    onConfirm(note.trim())
  }
  return (
    <Modal
      title={title}
      description={`${from} → ${to}. The requester is notified of desk changes.`}
      onClose={onClose}
      dismissible={!busy}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={confirm} loading={busy}>
            Confirm
          </Button>
        </>
      }
    >
      <Field label={reasonRequired ? 'Reason' : 'Note (optional)'} required={reasonRequired} error={err} htmlFor="t-note">
        <Textarea id="t-note" rows={3} value={note} maxLength={1000} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setNote(e.target.value), setErr(''))} invalid={!!err} />
      </Field>
    </Modal>
  )
}

function AssignDialog({ current, agents, loading, busy, onClose, onConfirm }: { current: string; agents: { userId: string; name: string; role?: string }[]; loading: boolean; busy: boolean; onClose: () => void; onConfirm: (userId: string, note: string) => void }) {
  const [userId, setUserId] = useState(current)
  const [note, setNote] = useState('')
  return (
    <Modal
      title="Assign ticket"
      description="Tickets are worked by the support desk (Super Admin, Admin, Sub-Admin). The assignee is notified."
      onClose={onClose}
      dismissible={!busy}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(userId, note.trim())} loading={busy} disabled={userId === current}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Assign to" htmlFor="t-assignee">
          <Select id="t-assignee" value={userId} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setUserId(e.target.value)} disabled={loading}>
            <option value="">Unassigned</option>
            {agents.map((a) => (
              <option key={a.userId} value={a.userId}>
                {a.name}
                {a.role ? ` (${a.role})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note (optional)" htmlFor="t-assign-note">
          <Textarea id="t-assign-note" rows={2} value={note} maxLength={1000} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
