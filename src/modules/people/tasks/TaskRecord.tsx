import { isReportView } from '@/lib/reportView'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { get, post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { FileDrop } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CRISP_SCOPE,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  PageHeader,
  PIN_ACTIONS,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Icon } from '@/ds/icons'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime, timeAgo } from '@/lib/dates'
import { downloadFileById, errMsg, me, type SelectEv, type TextEv } from '../lib'
import { ReassignDialog } from './TaskList'
import {
  LIFECYCLE,
  PRIORITY_TONE,
  STATUS_LABEL,
  loadPeople,
  slaLine,
  slaTone,
  type Employee,
  type Evidence,
  type Task,
  type TaskDetail,
} from './taskTypes'
import { entityHref, riskBand, riskDrivers, riskOf, riskTone, splitMentions } from './taskExtras'
import LinkedTaskRecord from './LinkedTaskRecord'
import { fmtSize } from '@/lib/format'

// Task record (/communication-hub/team-tasks/my/:taskId): lifecycle actions (assign, start, hold, resume, submit, approve, return,
// close), reassign, evidence upload / verify, comments with @mentions, reminders, dependencies and the audit trail.

type Act = 'assign' | 'start' | 'block' | 'resume' | 'submit' | 'approve' | 'return' | 'close'
const ACT_DONE: Record<Act, string> = {
  assign: 'assigned',
  start: 'is now in progress',
  block: 'put on hold',
  resume: 'resumed',
  submit: 'submitted for approval',
  approve: 'approved',
  return: 'returned for rework',
  close: 'closed',
}
const fmtBytes = fmtSize

/** Work Management tasks are WT-…; any other id (complaint, maintenance or workflow task) opens its own read-only view. */
export default function TaskRecordRoute() {
  const { taskId = '' } = useParams()
  return /^WT-\d+$/i.test(taskId) ? <TaskRecord key={taskId} taskId={taskId} /> : <LinkedTaskRecord key={taskId} taskId={taskId} />
}

const ACCEPT = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg', 'png']
const MAX_MB = 20

function TaskRecord({ taskId }: { taskId: string }) {
  const toast = useToast()
  const allow = useCanIn('Tasks')
  const [params] = useSearchParams()
  const task = useApi(() => get<TaskDetail>(`/tasks/${encodeURIComponent(taskId)}`), [taskId])
  const [busy, setBusy] = useState<Act | null>(null)
  const [noteFor, setNoteFor] = useState<Act | null>(null)
  const [reassign, setReassign] = useState(false)
  const [remind, setRemind] = useState(false)
  const t = task.data

  if (task.error && !t)
    return (
      <div>
        <PageHeader title={taskId} breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]} />
        <Card>
          <ErrorState message={task.error} onRetry={task.reload} />
        </Card>
      </div>
    )
  if (!t) return <Loading />

  const run = async (action: Act, note = '') => {
    setBusy(action)
    try {
      const r = await post<{ unblocked?: string[] }>(`/tasks/${encodeURIComponent(t.taskId)}/${action}`, { note })
      toast.success(
        `${t.taskId} ${ACT_DONE[action]}`,
        r.unblocked?.length ? `${r.unblocked.join(', ')} unblocked automatically.` : undefined,
      )
      task.reload()
    } catch (e) {
      toast.error(`Could not ${action} ${t.taskId}`, errMsg(e))
      throw e
    } finally {
      setBusy(null)
    }
  }

  const u = me()
  const isAssignee = !!u?.employeeId && t.assignee?.employeeId === u.employeeId
  const openBlockers = t.blockers.filter((b) => b.status !== 'Closed')
  const needsApproval = t.kind === 'Ad-hoc' && !!t.approver
  const closeBlock = openBlockers.length
    ? `Blocked by ${openBlockers.map((b) => `${b.taskId} (${b.depLabel ?? b.title})`).join(', ')}`
    : needsApproval && !(t.status === 'Pending Approval' && t.approved)
      ? `Needs ${t.approver!.name}'s approval first`
      : ''
  const edit = allow('Edit')
  const href = entityHref(t.entityId, t.entityLabel)
  const entityText = t.entityLabel
    ? `${t.entityLabel}${t.entityId && t.entityId !== t.entityLabel ? ` (${t.entityId})` : ''}`
    : (t.entityId ?? '')
  const entityNode = entityText ? (
    href ? (
      <Link to={href} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
        {entityText}
        <Icon name="externalLink" size={12} />
      </Link>
    ) : (
      entityText
    )
  ) : null

  const actions =
    t.status === 'Closed' ? null : (
      <>
        {t.status === 'New' && allow('Assign') ? (
          <Button
            size="sm"
            icon="userPlus"
            loading={busy === 'assign'}
            disabled={!!busy || !t.assignee}
            title={t.assignee ? undefined : 'Choose an assignee first (reassign)'}
            onClick={() => run('assign').catch(() => undefined)}
          >
            Confirm assignment
          </Button>
        ) : null}
        {t.status === 'Assigned' && edit ? (
          <Button
            size="sm"
            icon="play"
            loading={busy === 'start'}
            disabled={!!busy || openBlockers.length > 0}
            title={openBlockers.length ? closeBlock : undefined}
            onClick={() => run('start').catch(() => undefined)}
          >
            Start
          </Button>
        ) : null}
        {(t.status === 'Assigned' || t.status === 'In Progress') && edit ? (
          <Button size="sm" variant="secondary" icon="pause" disabled={!!busy} onClick={() => setNoteFor('block')}>
            Put on hold
          </Button>
        ) : null}
        {t.status === 'Waiting/Blocked' && edit ? (
          <Button
            variant="edit-outline"
            size="sm"
            icon="play"
            loading={busy === 'resume'}
            disabled={!!busy || openBlockers.length > 0}
            title={openBlockers.length ? closeBlock : undefined}
            onClick={() => run('resume').catch(() => undefined)}
          >
            Resume work
          </Button>
        ) : null}
        {t.status === 'In Progress' && needsApproval && edit ? (
          <Button
            size="sm"
            icon="send"
            disabled={!!busy || !t.evidence?.length}
            title={t.evidence?.length ? undefined : 'Upload at least one evidence file first'}
            onClick={() => setNoteFor('submit')}
          >
            Submit for approval
          </Button>
        ) : null}
        {/* v1 gate: Tasks › Approve (guardAct on approve / return); the named approver without that right cannot decide */}
        {t.status === 'Pending Approval' && allow('Approve') && !isAssignee ? (
          <>
            <Button size="sm" variant="edit-outline" icon="arrowLeft" disabled={!!busy} onClick={() => setNoteFor('return')}>
              Return for rework
            </Button>
            <Button
              size="sm"
              variant="success-outline"
              icon="shield"
              disabled={!!busy || !!t.approved}
              onClick={() => setNoteFor('approve')}
            >
              {t.approved ? 'Approved' : 'Approve'}
            </Button>
          </>
        ) : null}
        {(t.status === 'In Progress' || t.status === 'Pending Approval') && allow('Close') ? (
          <Button
            size="sm"
            variant={closeBlock ? 'secondary' : 'primary'}
            icon="checkCircle"
            loading={busy === 'close'}
            disabled={!!busy || !!closeBlock}
            title={closeBlock || undefined}
            onClick={() => run('close').catch(() => undefined)}
          >
            Close task
          </Button>
        ) : null}
      </>
    )

  const NOTE: Partial<
    Record<Act, { title: string; label: string; required: boolean; confirm: string; tone: 'primary' | 'danger' | 'success' }>
  > = {
    block: { title: 'Put on hold', label: 'What is it waiting for?', required: true, confirm: 'Put on hold', tone: 'primary' },
    submit: { title: `Submit to ${t.approver?.name ?? 'approver'}`, label: 'Note', required: false, confirm: 'Submit', tone: 'primary' },
    approve: { title: `Approve ${t.taskId}`, label: 'Note', required: false, confirm: 'Approve', tone: 'success' },
    return: { title: `Return ${t.taskId} for rework`, label: 'What needs rework?', required: true, confirm: 'Return', tone: 'danger' },
  }
  const nf = noteFor ? NOTE[noteFor] : undefined

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={t.title}
        breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]}
        meta={
          <>
            <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
            <StatusBadge value={t.status} label={STATUS_LABEL[t.status]} />
          </>
        }
        actions={
          <>
            {allow('Assign') && t.status !== 'Closed' ? (
              <Button variant="edit-outline" size="sm" icon="users" onClick={() => setReassign(true)}>
                Reassign
              </Button>
            ) : null}
            {t.status !== 'Closed' && !isReportView() ? (
              <Button variant="secondary" size="sm" icon="bell" onClick={() => setRemind(true)}>
                Send reminder
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span className="text-body text-muted tabular-nums">{t.taskId}</span>
          {entityNode ? <span className="text-body">{entityNode}</span> : null}
          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Lifecycle">
            {LIFECYCLE.map((s, i) => {
              const at = LIFECYCLE.indexOf(t.status === 'Waiting/Blocked' ? 'In Progress' : t.status)
              const tone =
                i < at || t.status === 'Closed' ? 'success' : i === at ? (t.status === 'Waiting/Blocked' ? 'danger' : 'brand') : 'neutral'
              return (
                <li key={s} className="flex items-center gap-1.5">
                  <Badge tone={tone} dot={i === at}>
                    {i === at && t.status === 'Waiting/Blocked' ? 'Waiting / blocked' : STATUS_LABEL[s]}
                  </Badge>
                  {i < LIFECYCLE.length - 1 ? <span className="text-subtle">›</span> : null}
                </li>
              )
            })}
          </ol>
          <span className="ml-auto flex items-center gap-2">
            <Badge tone={slaTone(t.sla)}>{slaLine(t.sla)}</Badge>
            <span className="text-label text-muted">
              Target {t.tatHours}h · due {fmtDateTime(t.dueAt)}
            </span>
          </span>
        </div>
        <SlaBar t={t} />
        {actions && !isReportView() ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            <span className="text-label font-medium text-muted">Next step</span>
            {actions}
            {closeBlock && (t.status === 'In Progress' || t.status === 'Pending Approval') ? (
              <span className="text-label text-muted">{closeBlock}</span>
            ) : null}
          </div>
        ) : t.status === 'Closed' ? (
          <div className="border-t border-line px-4 py-2.5 text-label text-success-700">
            Closed {t.closedAt ? fmtDateTime(t.closedAt) : ''} · {slaLine(t.sla)}
          </div>
        ) : null}
      </Card>

      <Tabs
        chips
        className="mb-0!"
        param="tab"
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'evidence', label: 'Evidence', count: t.evidence?.length ?? 0 },
          { value: 'comments', label: 'Comments', count: t.comments?.length ?? 0 },
          {
            value: 'dependencies',
            label: 'Dependencies',
            count: t.subtasks.length + t.blockers.length + t.blocks.length + (t.parentId ? 1 : 0),
          },
          { value: 'history', label: 'History' },
        ]}
      />
      {(() => {
        switch (params.get('tab') || 'overview') {
          case 'evidence':
            return <EvidencePanel t={t} canEdit={edit && t.status !== 'Closed'} onChange={task.reload} />
          case 'comments':
            return <CommentsPanel t={t} onChange={task.reload} />
          case 'dependencies':
            return <DependenciesPanel t={t} />
          case 'history':
            return <HistoryPanel t={t} />
          default:
            return (
              <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
                <Card>
                  <CardHeader title="What and why" icon="fileText" />
                  <DetailList
                    items={[
                      { label: 'Description', value: t.description ? <span className="whitespace-pre-wrap">{t.description}</span> : null },
                      { label: 'Expected outcome', value: t.expectedOutcome || null },
                      { label: 'Linked record', value: entityNode },
                      { label: 'Source', value: t.source || null },
                      { label: 'Kind', value: t.kind },
                      { label: 'Department', value: `${t.department} · ${t.region}` },
                      { label: 'Created', value: fmtDateTime(t.createdAt) },
                      ...(isReportView()
                        ? [
                            { label: 'Target', value: `${t.tatHours} hours` },
                            { label: 'Due', value: fmtDateTime(t.dueAt) },
                            { label: 'Closed', value: t.closedAt ? fmtDateTime(t.closedAt) : null },
                            { label: 'Parent task', value: t.parentId },
                            { label: 'Dependency', value: t.depLabel },
                          ]
                        : []),
                    ]}
                  />
                </Card>
                <Card>
                  <CardHeader title="Accountability" icon="users" />
                  <DetailList
                    items={[
                      { label: 'Accountable owner', value: t.owner?.name },
                      { label: 'Assignee', value: t.assignee?.name ?? <Badge tone="warning">Unassigned</Badge> },
                      { label: 'Reviewer', value: t.reviewer?.name },
                      { label: 'Approver', value: t.approver?.name ?? (needsApproval ? null : 'No approval needed') },
                      {
                        label: 'Approved',
                        value: t.status === 'Pending Approval' || t.status === 'Closed' ? (t.approved ? 'Yes' : 'Not yet') : null,
                      },
                    ]}
                  />
                </Card>
                <RiskCard t={t} />
              </div>
            )
        }
      })()}

      <ReassignDialog
        ids={reassign ? [t.taskId] : null}
        onClose={() => setReassign(false)}
        onDone={(_, to) => {
          toast.success(`${t.taskId} reassigned to ${to}`)
          task.reload()
        }}
      />
      <ReasonDialog
        open={!!noteFor && !!nf}
        title={nf?.title ?? ''}
        confirmLabel={nf?.confirm ?? 'Save'}
        tone={nf?.tone}
        label={nf?.label}
        required={nf?.required}
        onClose={() => setNoteFor(null)}
        onConfirm={(note) => run(noteFor!, note)}
        closeOnSuccess
      />
      <ReminderDialog open={remind} t={t} onClose={() => setRemind(false)} onDone={task.reload} />
    </div>
  )
}

function EvidencePanel({ t, canEdit, onChange }: { t: TaskDetail; canEdit: boolean; onChange: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  // Same rules as the current screen: PDF, DOCX, XLSX, JPG or PNG, up to 20 MB each.
  const take = async (picked: File[]) => {
    if (!picked.length || busy) return
    const errs: string[] = []
    const files = picked.filter((f) => {
      const ext = (f.name.split('.').pop() ?? '').toLowerCase()
      if (!ACCEPT.includes(ext)) errs.push(`${f.name}: only PDF, DOCX, XLSX, JPG or PNG files are accepted.`)
      else if (f.size > MAX_MB * 1024 * 1024) errs.push(`${f.name}: larger than ${MAX_MB} MB.`)
      else return true
      return false
    })
    setErrors(errs)
    if (!files.length) return
    setBusy(true)
    try {
      for (const f of files) {
        const up = await uploadFile(f, { purpose: 'task-evidence', entity: 'WorkTask', ref: t.taskId })
        await post(`/tasks/${encodeURIComponent(t.taskId)}/evidence`, { name: f.name, size: f.size, fileId: up.fileId })
      }
      toast.success(`${files.length} file${files.length === 1 ? '' : 's'} added`, 'Awaiting verification by the reviewer.')
      onChange()
    } catch (er) {
      toast.error('Could not add evidence', errMsg(er))
    } finally {
      setBusy(false)
    }
  }
  const verify = async (ev: Evidence) => {
    try {
      await post(`/tasks/${encodeURIComponent(t.taskId)}/evidence/${encodeURIComponent(ev.evId)}/verify`, { verified: !ev.verified })
      toast.success(ev.verified ? `${ev.name} marked unverified` : `${ev.name} verified`)
      onChange()
    } catch (er) {
      toast.error('Verification failed', errMsg(er))
    }
  }
  const open = async (ev: Evidence) => {
    if (!ev.fileId) return toast.info('No file stored for this record')
    try {
      await downloadFileById(ev.fileId, ev.name)
    } catch (er) {
      toast.error('Could not open the file', errMsg(er))
    }
  }
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Evidence" description="Documents, reports and photos. Submitting for approval needs at least one." icon="file" />
      {canEdit ? (
        <div className="px-4 py-3">
          <FileDrop multiple accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png" maxMb={20} busy={busy} onFiles={(list) => void take(list)} />
        </div>
      ) : null}
      {errors.length ? (
        <div className="mx-4 mt-2 grid gap-1">
          {errors.map((er) => (
            <p key={er} className="flex items-center gap-1 text-label text-danger-700">
              <Icon name="alertCircle" size={12} /> {er}
            </p>
          ))}
        </div>
      ) : null}
      <DataTable
        rows={t.evidence ?? []}
        rowKey={(e: Evidence) => e.evId}
        numberFrom={0}
        minWidth={720}
        empty={<EmptyState icon="file" title="No evidence yet" description="Upload the documents or photos that show the work is done." />}
        columns={[
          {
            key: 'name',
            header: 'File',
            cell: (e: Evidence) => (
              <span className="block">
                <span className="block font-medium text-ink">{e.name}</span>
                <span className="block text-caption text-muted">
                  {e.label} · {e.type} · {fmtBytes(e.size)}
                </span>
              </span>
            ),
          },
          {
            key: 'by',
            header: 'Uploaded',
            cell: (e: Evidence) => (
              <span className="text-ink-soft">
                {e.by} · {timeAgo(e.at)}
              </span>
            ),
          },
          {
            key: 'v',
            header: 'Verification',
            cell: (e: Evidence) =>
              e.verified ? (
                <Badge tone="success" dot>
                  Verified{e.verifiedBy ? ` by ${e.verifiedBy}` : ''}
                </Badge>
              ) : (
                <Badge tone="warning" dot>
                  Awaiting check
                </Badge>
              ),
          },
          {
            key: 'act',
            header: 'Actions',
            align: 'right',
            ...PIN_ACTIONS,
            cell: (e: Evidence) => (
              <span className="flex justify-end gap-1">
                {canEdit ? (
                  <Button
                    size="sm"
                    variant={e.verified ? 'edit-outline' : 'success-outline'}
                    icon={e.verified ? 'x' : 'check'}
                    onClick={() => verify(e)}
                  >
                    {e.verified ? 'Unverify' : 'Verify'}
                  </Button>
                ) : null}
                <Button size="sm" variant="secondary" icon="download" onClick={() => open(e)} aria-label={`Download ${e.name}`}>
                  Download
                </Button>
              </span>
            ),
          },
        ]}
      />
    </Card>
  )
}

function CommentsPanel({ t, onChange }: { t: TaskDetail; onChange: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [people, setPeople] = useState<Employee[]>([])
  const [busy, setBusy] = useState(false)
  const [mq, setMq] = useState<string | null>(null)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => void loadPeople().then(setPeople), [])
  const names = [...people.map((p) => p.name), ...(t.comments ?? []).map((c) => c.by)]
  // @mention autocomplete: the word after the last "@" before the cursor (letters and spaces, like the current screen)
  const onType = (v: string, caret: number) => {
    setText(v)
    const m = /@([A-Za-z][A-Za-z ]{0,30})?$/.exec(v.slice(0, caret))
    setMq(m ? (m[1] ?? '').toLowerCase() : null)
    setHi(0)
  }
  const sugg = mq != null ? people.filter((p) => p.name.toLowerCase().includes(mq.trim())).slice(0, 6) : []
  const pick = (name: string) => {
    const el = box.current
    const caret = el?.selectionStart ?? text.length
    const before = text.slice(0, caret).replace(/@([A-Za-z][A-Za-z ]{0,30})?$/, `@${name} `)
    const next = before + text.slice(caret)
    setText(next)
    setMq(null)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(before.length, before.length)
    })
  }
  const send = async () => {
    if (!text.trim()) return
    setBusy(true)
    try {
      await post(`/tasks/${encodeURIComponent(t.taskId)}/comments`, { text: text.trim() })
      setText('')
      toast.success('Comment added')
      onChange()
    } catch (e) {
      toast.error('Comment failed', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader
        title="Comments"
        description={isReportView() ? undefined : 'Type @ and a name, or pick a person to mention; they are notified.'}
        icon="message"
      />
      <ol className="divide-y divide-line">
        {(t.comments ?? []).map((c) => (
          <li key={c.commentId} className="px-4 py-2.5">
            <p className="text-label text-muted">
              <span className="font-medium text-ink">{c.by}</span> · {c.role} · {fmtDateTime(c.at)}
            </p>
            <p className="mt-0.5 text-body whitespace-pre-wrap text-ink">
              {splitMentions(c.text, names).map((part, i) =>
                part.mention ? (
                  <span key={i} className="rounded bg-brand-50 px-1 font-medium text-brand-700">
                    {part.text}
                  </span>
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
            </p>
          </li>
        ))}
        {!t.comments?.length ? <li className="px-4 py-6 text-center text-body text-muted">No comments yet.</li> : null}
      </ol>
      {isReportView() ? null : (
        <div className="grid gap-2 border-t border-line px-4 py-3">
          <div className="relative">
            <Textarea
              ref={box}
              rows={3}
              value={text}
              placeholder="Write an update… type @ to mention someone"
              onChange={(e: TextEv) => onType(e.target.value, e.target.selectionStart ?? e.target.value.length)}
              onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                if (sugg.length) {
                  if (e.key === 'ArrowDown') return (e.preventDefault(), setHi((h) => (h + 1) % sugg.length))
                  if (e.key === 'ArrowUp') return (e.preventDefault(), setHi((h) => (h - 1 + sugg.length) % sugg.length))
                  if (e.key === 'Enter' || e.key === 'Tab') return (e.preventDefault(), pick(sugg[hi]!.name))
                  if (e.key === 'Escape') return setMq(null)
                }
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send()
              }}
              aria-label="Comment"
              aria-autocomplete="list"
            />
            {sugg.length ? (
              <ul
                role="listbox"
                aria-label="People to mention"
                className="absolute bottom-full left-0 z-20 mb-1 w-72 rounded-lg border border-line bg-paper p-1 shadow-md"
              >
                {sugg.map((p, i) => (
                  <li key={p.employeeId}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === hi}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(p.name)}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-body ${i === hi ? 'bg-brand-50 text-brand-800' : 'hover:bg-sunken'}`}
                    >
                      <span className="font-medium">{p.name}</span>
                      <span className="ml-auto truncate text-caption text-muted">{p.designation ?? p.department ?? ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              className="w-56"
              value=""
              onChange={(e: SelectEv) => e.target.value && setText((x) => `${x}${x && !x.endsWith(' ') ? ' ' : ''}@${e.target.value} `)}
              aria-label="Mention a person"
            >
              <option value="">Mention someone…</option>
              {people.map((p) => (
                <option key={p.employeeId} value={p.name}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Button className="ml-auto" size="sm" icon="send" loading={busy} disabled={!text.trim()} onClick={send}>
              Post comment
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function DependenciesPanel({ t }: { t: TaskDetail }) {
  type Row = { taskId: string; title: string; status?: TaskDetail['status']; rel: string }
  const parent = useApi(() => (t.parentId ? get<Task>(`/tasks/${encodeURIComponent(t.parentId)}`) : Promise.resolve(null)), [t.parentId])
  const rows: Row[] = [
    ...(t.parentId
      ? [
          {
            taskId: t.parentId,
            title: parent.data
              ? `${parent.data.title}${parent.data.assignee ? ` · ${parent.data.assignee.name}` : ''}`
              : parent.loading
                ? 'Loading…'
                : 'Parent task (could not load)',
            status: parent.data?.status,
            rel: 'Parent',
          },
        ]
      : []),
    ...t.blockers.map((b) => ({ taskId: b.taskId, title: b.depLabel ?? b.title, status: b.status, rel: 'Blocks this task' })),
    ...t.blocks.map((b) => ({ taskId: b.taskId, title: b.title, status: b.status, rel: 'Waits for this task' })),
    ...t.subtasks.map((s) => ({
      taskId: s.taskId,
      title: `${s.title}${s.assignee ? ` · ${s.assignee.name}` : ''}`,
      status: s.status,
      rel: 'Sub-task',
    })),
  ]
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Dependencies" description="Parent, blockers and connected sub-tasks" icon="layers" />
      <DataTable
        rows={rows}
        rowKey={(r: Row) => `${r.rel}-${r.taskId}`}
        numberFrom={0}
        minWidth={640}
        empty={<EmptyState icon="layers" title="No dependencies" description="This task does not wait on, or block, any other task." />}
        columns={[
          { key: 'rel', header: 'Relation', cell: (r: Row) => <span className="whitespace-nowrap text-muted">{r.rel}</span> },
          {
            key: 'task',
            header: 'Task',
            cell: (r: Row) => (
              <Link to={`/communication-hub/team-tasks/my/${encodeURIComponent(r.taskId)}`} className="block hover:text-brand-700">
                <span className="block font-medium tabular-nums">{r.taskId}</span>
                <span className="block text-label text-ink-soft">{r.title}</span>
              </Link>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            cell: (r: Row) =>
              r.status ? <StatusBadge value={r.status} label={STATUS_LABEL[r.status]} /> : <span className="text-subtle">—</span>,
          },
        ]}
      />
    </Card>
  )
}

function HistoryPanel({ t }: { t: TaskDetail }) {
  const items = [...(t.audit ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return (
    <Card>
      <CardHeader title="Audit trail" description="Every change, newest first (IST)" icon="history" />
      {items.length ? (
        <Timeline className="px-4 py-3" items={items.map((a) => ({ at: a.at, text: a.title, detail: a.detail }))} />
      ) : (
        <EmptyState icon="history" title="No history yet" />
      )}
    </Card>
  )
}

/** Reminder = a comment that @mentions the person, so the backend notifies them and the audit trail records it. */
function ReminderDialog({ open, t, onClose, onDone }: { open: boolean; t: TaskDetail; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const opts = [
    ...(t.status === 'Pending Approval' && t.approver ? [{ name: t.approver.name, role: 'Approver' }] : []),
    ...(t.assignee ? [{ name: t.assignee.name, role: 'Assignee' }] : []),
    ...(t.reviewer ? [{ name: t.reviewer.name, role: 'Reviewer' }] : []),
    ...(t.owner ? [{ name: t.owner.name, role: 'Accountable owner' }] : []),
  ].filter((o, i, all) => o.name !== me()?.name && all.findIndex((x) => x.name === o.name) === i)
  const [to, setTo] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    setTo(opts[0]?.name ?? '')
    setMsg(
      `Reminder: ${t.taskId} ${t.title} (${slaLine(t.sla)}). ${t.status === 'Pending Approval' ? 'Please review and approve.' : 'Please update the task.'}`,
    )
    setError(null)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (!to) return setError('Choose who to remind.')
    setBusy(true)
    try {
      await post(`/tasks/${encodeURIComponent(t.taskId)}/comments`, { text: `@${to} ${msg.trim()}` })
      toast.success(`Reminder sent to ${to}`)
      onClose()
      onDone()
    } catch (e) {
      setError(errMsg(e, 'Reminder not sent'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      size="lg"
      open={open}
      onClose={() => !busy && onClose()}
      title="Send reminder"
      description={`${t.taskId} · ${slaLine(t.sla)}. The reminder is logged on the task; the SLA keeps running.`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="bell" loading={busy} disabled={!opts.length} onClick={send}>
            Send reminder
          </Button>
        </>
      }
    >
      {opts.length ? (
        <div className="grid gap-3">
          <Field label="Recipient" htmlFor="rm-to">
            <Select id="rm-to" value={to} onChange={(e: SelectEv) => setTo(e.target.value)}>
              {opts.map((o) => (
                <option key={o.name} value={o.name}>
                  {o.name} · {o.role}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Message" error={error ?? undefined} htmlFor="rm-msg">
            <Textarea id="rm-msg" rows={3} value={msg} onChange={(e: TextEv) => setMsg(e.target.value)} />
          </Field>
        </div>
      ) : (
        <Alert tone="info">There is nobody else on this task to remind.</Alert>
      )}
    </Modal>
  )
}

/** SLA consumption, as the current screen's banner: share of the target TAT used, with the running-clock note. */
function SlaBar({ t }: { t: TaskDetail }) {
  const s = t.sla
  const pct = Math.round(s.pct * 100)
  const tone = s.closed
    ? s.overdue
      ? 'danger'
      : 'success'
    : s.overdue || s.remainingMin <= 240
      ? 'danger'
      : s.remainingMin <= 720
        ? 'warning'
        : 'brand'
  const bar = { danger: 'bg-danger-600', success: 'bg-success-600', warning: 'bg-warning-600', brand: 'bg-brand-600' }[tone]
  const note = s.closed
    ? 'Task closed. The final SLA is recorded in the history.'
    : t.status === 'Pending Approval'
      ? `Awaiting ${t.approver?.name ?? 'approval'}. The SLA keeps running.`
      : t.status === 'Waiting/Blocked'
        ? 'Waiting on a dependency. The SLA keeps running; it never pauses.'
        : 'The SLA clock runs from creation and never pauses.'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-4 py-2.5">
      <span className="min-w-0 flex-1 text-label text-muted">{note}</span>
      <span className="w-full sm:w-72">
        <span className="flex justify-between text-caption text-ink-soft tabular-nums">
          <span>{pct}% of SLA consumed</span>
          <span>{s.closed ? slaLine(s) : `Due ${fmtDateTime(t.dueAt)}`}</span>
        </span>
        <span
          className="mt-1 block h-1.5 overflow-hidden rounded-full bg-sunken"
          role="progressbar"
          aria-label="SLA consumed"
          aria-valuenow={Math.min(100, pct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      </span>
    </div>
  )
}

/** Breach risk, computed by rule from this task's own SLA, priority and status (no AI model, no stored score). */
function RiskCard({ t }: { t: TaskDetail }) {
  const closed = t.status === 'Closed'
  const r = riskOf(t)
  const tone = closed ? 'success' : riskTone(r)
  const action = closed
    ? ''
    : r >= 70
      ? `Suggested: escalate to ${t.owner?.name ?? 'the accountable owner'}.`
      : r >= 40
        ? 'Suggested: confirm the next step with the reviewer today.'
        : 'No action needed.'
  return (
    <Card>
      <CardHeader title="Risk (rule-based)" description="Chance of breaching the SLA" icon="alertTriangle" />
      <div className="flex items-center gap-4 p-4">
        <span className="text-stat leading-none font-semibold text-ink tabular-nums">{closed ? '—' : r}</span>
        <span className="min-w-0 flex-1">
          <Badge tone={tone}>{closed ? 'Closed' : riskBand(r)}</Badge>
          <span className="mt-1.5 block text-label text-ink-soft">{riskDrivers(t).join(' · ')}.</span>
          {action ? <span className="mt-1 block text-label font-medium text-brand-700">{action}</span> : null}
        </span>
      </div>
      <p className="border-t border-line px-4 py-2 text-caption text-muted">
        Score = 62 × share of SLA used + priority (Critical 18, High 10, Medium 4) + waiting 12 / awaiting approval 8, capped 5–97.
      </p>
    </Card>
  )
}
