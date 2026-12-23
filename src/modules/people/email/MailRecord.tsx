import { isReportView } from '@/lib/reportView'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { del, get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CRISP_SCOPE,
  DetailList,
  ErrorState,
  Field,
  FormGrid,
  Input,
  LinkButton,
  Loading,
  Modal,
  PageHeader,
  Select,
} from '@/ds/ui'
import { Popover } from '@/ds/Popover'
import { fmtTime, isoDay } from '@/lib/format'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { downloadFileById, errMsg, istToday, type InputEv, type SelectEv } from '../lib'
import { mailLocal, mailLocalMode, useMailLocal } from './mailLocal'
import { FOLDERS, MAIL_PRIORITIES, MAIL_PRIORITY_TONE, MAIL_STATUSES, composeHref, type Mail } from './mailTypes'
import { AssistantPanel, RelatedPanel, printMail, useMailLink } from './ReaderPanels'
import { fmtSize } from '@/lib/format'
import { ViewOnlyNote } from '@/modules/common/ViewOnlyNote'
import { DEPTS } from '@/modules/people/tasks/taskTypes'

// Message record: GET /mail/:id (marks it read) and the thread (GET /mail/threads/:threadId). Opens at /communication-hub/email/m/:id and
// in place on any mailbox URL with ?m=<id>. Reply / reply all / forward open the v2 composer; star, archive, status,
// priority, read / unread, follow-up (own copy), assignee and delete use PATCH / DELETE /mail/:id. "More": follow-up
// flag (in this browser only without a backend), follow-up date (PATCH followUpAt, IST), create a task (POST /tasks)
// and print. Side: handling (status,
// priority, assignee from the staff people picker), related record (link / unlink via PATCH), timeline, assistant.

const fmtBytes = fmtSize
/** The mailbox folder a message sits in. */
const folderOf = (m: Mail) => FOLDERS.find((f) => f.value === (m.archived ? 'archived' : m.folder)) ?? FOLDERS[0]

export default function MailRecord({ mailId: propId }: { mailId?: string }) {
  const params = useParams()
  const mailId = propId ?? params.mailId ?? ''
  // MIS & Reports opens it in its own page, which does not mark it as read
  if (isReportView()) return <Navigate to={`/communication-hub/email/inbox?m=${encodeURIComponent(mailId)}`} replace />
  // keyed on the id: following a thread / timeline link never shows the previous message (or its menus) meanwhile
  return <MailRecordView key={mailId} mailId={mailId} />
}

function MailRecordView({ mailId }: { mailId: string }) {
  const mail = useApi(() => get<Mail>(`/mail/${encodeURIComponent(mailId)}`), [mailId])
  const m = mail.data
  const thread = useApi(
    () =>
      m?.threadId
        ? get<{ items: Mail[] }>(`/mail/threads/${encodeURIComponent(m.threadId)}`).then((r) => r.items)
        : Promise.resolve([] as Mail[]),
    [m?.threadId],
  )

  if (mail.error && !m)
    return (
      <div>
        <PageHeader title="Message" breadcrumbs={[{ label: 'Email', to: '/communication-hub/email/inbox' }]} />
        <Card>
          <ErrorState message={mail.error} onRetry={mail.reload} />
        </Card>
      </div>
    )
  if (!m) return <Loading />
  return <Reader m={m} thread={thread.data ?? []} setMail={(x) => mail.setData(x)} />
}

function Reader({ m, thread, setMail }: { m: Mail; thread: Mail[]; setMail: (m: Mail) => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Email')
  const allowTasks = useCanIn('Tasks')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [followDlg, setFollowDlg] = useState(false)
  useMailLocal()
  const { link } = useMailLink(m)
  const flag = async (
    body: Partial<Pick<Mail, 'read' | 'starred' | 'archived' | 'status' | 'priority' | 'followUp'>> & { assignedTo?: string | null },
    done: string,
    leave = false,
  ) => {
    setBusy(true)
    try {
      const next = await patch<Mail>(`/mail/${encodeURIComponent(m.mailId)}`, body)
      toast.success(done)
      if (leave) navigate(folderOf(m).path)
      else setMail(next)
    } catch (e) {
      toast.error('Could not update the message', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await (m.folder === 'drafts' ? del(`/mail/drafts/${encodeURIComponent(m.mailId)}`) : del(`/mail/${encodeURIComponent(m.mailId)}`))
      toast.success(m.folder === 'drafts' ? 'Draft discarded' : 'Moved to trash')
      navigate(folderOf(m).path)
    } catch (e) {
      toast.error('Could not delete', errMsg(e))
      setBusy(false)
    }
  }
  const attachment = async (a: Mail['attachments'][number]) => {
    if (!a.fileId) return toast.info('This attachment has no stored file')
    try {
      await downloadFileById(a.fileId, a.name)
    } catch (e) {
      toast.error('Could not open the attachment', errMsg(e))
    }
  }
  const createTask = async () => {
    setBusy(true)
    try {
      const t = await post<{ taskId: string }>('/tasks', {
        title: `Follow up: ${(m.subject || 'mail').replace(/^(re|fwd?):\s*/i, '')}`.slice(0, 200),
        description: `Created from the mail “${m.subject || '(no subject)'}” from ${m.fromName} <${m.fromEmail}> on ${fmtDateTime(m.at)} IST.`,
        expectedOutcome: 'Response recorded and the linked record updated',
        priority: m.priority === 'High' ? 'High' : m.priority === 'Low' ? 'Low' : 'Medium',
        department: DEPTS.includes(m.department) ? m.department : 'Support',
        dueAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
        ...(link?.refId ? { entityId: link.refId, entityLabel: `${link.module} ${link.refId}` } : {}),
        source: 'Email',
      })
      toast.success(`Task ${t.taskId} created`, 'Due in 48 hours. Open Team tasks to assign it.')
    } catch (e) {
      toast.error('Task not created', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const others = thread.filter((x) => x.mailId !== m.mailId)
  const edit = allow('Edit')
  const followUp = mailLocalMode ? mailLocal.isFollowUp(m.mailId) : !!m.followUp
  // assignee options: active employees (the server resolves an employee id to its user)
  const people = useApi(
    () =>
      edit && m.folder !== 'drafts' && !mailLocalMode
        ? get<{ items: { employeeId: string; name: string; designation?: string }[] }>('/employees/picker', { limit: 500 }).then(
            (r) => r.items,
          )
        : Promise.resolve([]),
    [edit, m.folder],
  )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={m.subject || '(no subject)'}
        breadcrumbs={[
          { label: 'Email', to: '/communication-hub/email/inbox' },
          { label: folderOf(m).label, to: folderOf(m).path },
        ]}
        meta={
          <>
            {m.folder === 'inbox' ? <StatusBadge value={m.status} /> : null}
            {m.priority !== 'Normal' ? <Badge tone={MAIL_PRIORITY_TONE[m.priority]}>{m.priority}</Badge> : null}
            {m.sendState === 'Scheduled' ? <Badge tone="info">Scheduled {m.scheduledAt ? fmtDateTime(m.scheduledAt) : ''}</Badge> : null}
            {followUp ? <Badge tone="warning">Follow-up{!mailLocalMode && m.followUpAt ? ` · ${fmtDate(m.followUpAt)}` : ''}</Badge> : null}
          </>
        }
        actions={
          <>
            {m.folder === 'drafts' && allow('Create') ? (
              <LinkButton to={composeHref('draft', m.mailId)} size="sm" icon="edit">
                Continue editing
              </LinkButton>
            ) : allow('Create') ? (
              <>
                <LinkButton to={composeHref('reply', m.mailId)} size="sm" icon="send">
                  Reply
                </LinkButton>
                <LinkButton to={composeHref('replyAll', m.mailId)} variant="secondary" size="sm" icon="users">
                  Reply all
                </LinkButton>
                <LinkButton to={composeHref('forward', m.mailId)} variant="secondary" size="sm" icon="arrowRight">
                  Forward
                </LinkButton>
              </>
            ) : null}
            {edit && m.folder !== 'drafts' ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="star"
                  disabled={busy}
                  onClick={() => flag({ starred: !m.starred }, m.starred ? 'Star removed' : 'Starred')}
                >
                  {m.starred ? 'Unstar' : 'Star'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={m.archived ? 'inbox' : 'folder'}
                  disabled={busy}
                  onClick={() => flag({ archived: !m.archived }, m.archived ? 'Moved to inbox' : 'Archived', !m.archived)}
                >
                  {m.archived ? 'Move to inbox' : 'Archive'}
                </Button>
                {m.folder === 'inbox' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="mail"
                    disabled={busy}
                    onClick={() => flag({ read: !m.read }, m.read ? 'Marked unread' : 'Marked read')}
                  >
                    {m.read ? 'Mark unread' : 'Mark read'}
                  </Button>
                ) : null}
              </>
            ) : null}
            {isReportView() ? (
              <Button
                variant="secondary"
                size="sm"
                icon="printer"
                onClick={() => {
                  if (!printMail(m)) toast.error('Allow pop-ups to print this mail')
                }}
              >
                Print
              </Button>
            ) : (
              <Popover label="More" align="right" width={224}>
                {(close) => (
                  <div role="menu" className="-m-2 text-body">
                    {m.folder !== 'drafts' ? (
                      <MenuItem
                        icon="clock"
                        disabled={!mailLocalMode && (!edit || busy)}
                        title={!mailLocalMode && !edit ? 'Your role cannot change follow-ups (needs Email edit)' : undefined}
                        onClick={() => {
                          close()
                          if (!mailLocalMode)
                            return void flag({ followUp: !followUp }, followUp ? 'Removed from follow-ups' : 'Added to follow-ups')
                          const on = mailLocal.toggleFollowUp(m.mailId)
                          toast.success(on ? 'Added to follow-ups' : 'Removed from follow-ups', 'Follow-up flags are kept in this browser.')
                        }}
                      >
                        {followUp ? 'Clear follow-up' : 'Mark for follow-up'}
                      </MenuItem>
                    ) : null}
                    {m.folder !== 'drafts' && !mailLocalMode ? (
                      <MenuItem
                        icon="calendar"
                        disabled={!edit || busy}
                        title={!edit ? 'Your role cannot change follow-ups (needs Email edit)' : undefined}
                        onClick={() => {
                          close()
                          setFollowDlg(true)
                        }}
                      >
                        {m.followUpAt ? 'Change follow-up date' : 'Set follow-up date'}
                      </MenuItem>
                    ) : null}
                    <MenuItem
                      icon="listChecks"
                      disabled={!allowTasks('Create') || busy}
                      title={allowTasks('Create') ? undefined : 'Your role cannot create tasks'}
                      onClick={() => {
                        close()
                        void createTask()
                      }}
                    >
                      Add task
                    </MenuItem>
                    <MenuItem
                      icon="printer"
                      onClick={() => {
                        close()
                        if (!printMail(m)) toast.error('Allow pop-ups to print this mail')
                      }}
                    >
                      Print
                    </MenuItem>
                  </div>
                )}
              </Popover>
            )}
            {allow('Delete') ? (
              <Button variant="danger-outline" size="sm" icon="trash" disabled={busy} onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote module="Email" className="" />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <div className="flex items-start gap-3 border-b border-line px-4 py-3">
              <Avatar name={m.fromName || m.fromEmail} size={32} />
              <div className="min-w-0 flex-1 text-body">
                <p className="text-ink">
                  <span className="font-semibold">{m.fromName}</span> <span className="text-muted">&lt;{m.fromEmail}&gt;</span>
                </p>
                <p className="text-muted">To {m.to.join(', ') || '—'}</p>
                {m.cc?.length ? <p className="text-muted">Cc {m.cc.join(', ')}</p> : null}
                {m.bcc?.length ? <p className="text-muted">Bcc {m.bcc.join(', ')}</p> : null}
              </div>
              <span className="shrink-0 text-label text-muted tabular-nums">{fmtDateTime(m.at)}</span>
            </div>
            <div className="px-4 py-4 text-body leading-6 whitespace-pre-wrap text-ink">
              {/<[a-z][\s\S]*>/i.test(m.body)
                ? m.body
                    .replace(/<br\s*\/?>/gi, '\n')
                    .replace(/<\/p>/gi, '\n\n')
                    .replace(/<[^>]+>/g, '')
                : m.body}
            </div>
            {m.attachments?.length ? (
              <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
                {m.attachments.map((a, i) => (
                  <Button key={`${a.name}-${i}`} size="sm" variant="secondary" icon="file" onClick={() => attachment(a)}>
                    {a.name} · {fmtBytes(a.size)}
                  </Button>
                ))}
              </div>
            ) : null}
          </Card>

          {others.length ? (
            <Card>
              <CardHeader
                title="Conversation"
                description={`${others.length} other message${others.length === 1 ? '' : 's'} in this thread`}
                icon="message"
              />
              <ol className="divide-y divide-line">
                {others.map((x) => (
                  <li key={x.mailId}>
                    <Link
                      to={
                        x.folder === 'drafts'
                          ? composeHref('draft', x.mailId)
                          : `/communication-hub/email/m/${encodeURIComponent(x.mailId)}`
                      }
                      className="grid gap-0.5 px-4 py-2.5 hover:bg-sunken sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:gap-3"
                    >
                      <span className="truncate text-body font-medium text-ink">
                        {x.folder === 'inbox' ? x.fromName : `You → ${x.to.join(', ')}`}
                      </span>
                      <span className="truncate text-body text-ink-soft">{x.body.replace(/<[^>]+>/g, ' ').slice(0, 140)}</span>
                      <span className="text-label text-muted tabular-nums">
                        {x.folder === 'drafts' ? 'Draft · ' : ''}
                        {fmtDateTime(x.at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4 self-start">
          <Card>
            <CardHeader title="Handling" icon="settings" />
            <DetailList
              items={[
                m.folder === 'inbox'
                  ? {
                      label: 'Status',
                      value: edit ? (
                        <Select
                          value={m.status}
                          disabled={busy}
                          onChange={(e: SelectEv) => flag({ status: e.target.value as Mail['status'] }, `Status set to ${e.target.value}`)}
                          aria-label="Status"
                        >
                          {MAIL_STATUSES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </Select>
                      ) : (
                        m.status
                      ),
                    }
                  : null,
                {
                  label: 'Priority',
                  value:
                    edit && m.folder !== 'drafts' ? (
                      <Select
                        value={m.priority}
                        disabled={busy}
                        onChange={(e: SelectEv) =>
                          flag({ priority: e.target.value as Mail['priority'] }, `Priority set to ${e.target.value}`)
                        }
                        aria-label="Priority"
                      >
                        {MAIL_PRIORITIES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </Select>
                    ) : (
                      m.priority
                    ),
                },
                m.folder !== 'drafts' && !mailLocalMode
                  ? {
                      label: 'Assigned to',
                      value: edit ? (
                        <Select
                          value=""
                          disabled={busy || people.loading}
                          onChange={(e: SelectEv) =>
                            e.target.value &&
                            flag(
                              { assignedTo: e.target.value === '-' ? null : e.target.value },
                              e.target.value === '-' ? 'Assignment cleared' : 'Mail assigned',
                            )
                          }
                          aria-label="Assign to"
                        >
                          <option value="">{m.assignedToName ?? 'Unassigned'}</option>
                          {m.assignedTo ? <option value="-">Clear assignment</option> : null}
                          {(people.data ?? []).map((p) => (
                            <option key={p.employeeId} value={p.employeeId}>
                              {p.name}
                              {p.designation ? ` · ${p.designation}` : ''}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        (m.assignedToName ?? 'Unassigned')
                      ),
                    }
                  : null,
                followUp || (m.folder !== 'drafts' && !mailLocalMode && edit)
                  ? {
                      label: 'Follow-up',
                      value: (
                        <span className="inline-flex flex-wrap items-center gap-x-2">
                          <span>
                            {followUp ? (!mailLocalMode && m.followUpAt ? `${fmtDateTime(m.followUpAt)} IST` : 'Flagged') : 'None'}
                          </span>
                          {m.folder !== 'drafts' && !mailLocalMode && edit ? (
                            <button
                              type="button"
                              className="text-caption font-medium text-brand-700 hover:underline disabled:opacity-50"
                              disabled={busy}
                              onClick={() => setFollowDlg(true)}
                            >
                              {m.followUpAt ? 'Change date' : 'Set date'}
                            </button>
                          ) : null}
                        </span>
                      ),
                    }
                  : null,
                { label: 'Department', value: m.department || '—' },
                {
                  label: 'Folder',
                  value: m.archived ? 'Archived' : m.folder === 'inbox' ? 'Inbox' : m.folder === 'sent' ? 'Sent' : 'Drafts',
                },
                m.folder === 'inbox' ? { label: 'Read', value: m.read ? 'Read' : 'Unread' } : null,
              ]}
            />
          </Card>
          <RelatedPanel m={m} thread={thread.length ? thread : [m]} canLink={edit} onChange={setMail} />
          <AssistantPanel m={m} thread={thread} canReply={allow('Create')} />
        </div>
      </div>

      {followDlg ? <FollowUpDialog m={m} onClose={() => setFollowDlg(false)} onSaved={setMail} /> : null}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        title={m.folder === 'drafts' ? 'Discard this draft?' : 'Delete this message?'}
        description={
          m.folder === 'drafts' ? 'A discarded draft cannot be recovered.' : 'The message moves to trash and leaves your mailbox.'
        }
        confirmLabel={m.folder === 'drafts' ? 'Discard' : 'Delete'}
        busy={busy}
      />
    </div>
  )
}

/** IST wall-clock parts (yyyy-mm-dd, hh:mm) of an instant. */
const istParts = (iso: string) => ({ date: isoDay(iso), time: fmtTime(iso) })

/**
 * Follow-up date (own copy): PATCH /mail/:id { followUp: true, followUpAt } with the IST date and time, or
 * { followUpAt: null } to clear the date and keep the flag. Server errors show in a toast.
 */
function FollowUpDialog({ m, onClose, onSaved }: { m: Mail; onClose: () => void; onSaved: (m: Mail) => void }) {
  const toast = useToast()
  const cur = m.followUpAt ? istParts(m.followUpAt) : null
  const [date, setDate] = useState(cur?.date ?? istToday())
  const [time, setTime] = useState(cur?.time ?? '10:00')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'clear'>('')
  const send = async (body: { followUp?: boolean; followUpAt: string | null }, done: string, kind: 'save' | 'clear') => {
    setBusy(kind)
    try {
      const next = await patch<Mail>(`/mail/${encodeURIComponent(m.mailId)}`, body)
      toast.success(done)
      onSaved(next)
      onClose()
    } catch (e) {
      toast.error('Could not update the follow-up', errMsg(e))
      setBusy('')
    }
  }
  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Pick a date')
    if (!/^\d{2}:\d{2}$/.test(time)) return setError('Pick a time')
    setError('')
    const at = `${date}T${time}:00+05:30`
    void send({ followUp: true, followUpAt: at }, `Follow-up set for ${fmtDateTime(at)} IST`, 'save')
  }
  return (
    <Modal
      size="lg"
      open
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      title={m.followUpAt ? 'Change follow-up date' : 'Set follow-up date'}
      description="Only your copy of this message. Times are India Standard Time (IST)."
      footer={
        <>
          {m.followUpAt ? (
            <Button
              variant="secondary"
              className="mr-auto"
              loading={busy === 'clear'}
              disabled={!!busy}
              onClick={() => void send({ followUpAt: null }, 'Follow-up date cleared', 'clear')}
            >
              Clear date
            </Button>
          ) : null}
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={!!busy}>
            Cancel
          </Button>
          <Button loading={busy === 'save'} disabled={!!busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <FormGrid>
        <Field label="Date (IST)" required error={error || undefined} htmlFor="fu-date">
          <Input id="fu-date" type="date" value={date} invalid={!!error} onChange={(e: InputEv) => setDate(e.target.value)} />
        </Field>
        <Field label="Time (IST)" required htmlFor="fu-time">
          <Input id="fu-time" type="time" value={time} onChange={(e: InputEv) => setTime(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  )
}

function MenuItem({
  icon,
  children,
  onClick,
  disabled,
  title,
}: {
  icon: string
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-ink hover:bg-sunken disabled:opacity-50"
    >
      <Icon name={icon} size={14} className="text-muted" />
      {children}
    </button>
  )
}
