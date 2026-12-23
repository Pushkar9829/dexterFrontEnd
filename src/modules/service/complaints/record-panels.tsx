import { isReportView } from '@/lib/reportView'
// Extra sections of the complaint record: not-found finder, complainant, Operations workflow, field visits,
// follow-up tasks and logged emails (shared store), and the AI review / accept controls.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { useReportMode } from '@/lib/useReportMode'
import { downloadCsv } from '@/lib/export'
import {
  atmById,
  CURRENT_USER,
  complaintStore,
  inr,
  nextTaskId,
  taskStatus,
  updateComplaint,
  type Complaint,
  type CSpare,
  type CTask,
  type CVendor,
} from '@/data/complaints'
import { recStore } from '@/data/complaintsAi'
import { getFranchise } from '@/data/franchises'
import { siteByAtm, useSites } from '@/data/network'
import {
  actorName,
  chainFor,
  fundingOf,
  loadHierarchy,
  loadTasksFor,
  logAudit,
  nowIso,
  runEscalations,
  useHierarchy,
  useWorkflow,
  wfStore,
  wid,
  type HierarchyLevel,
} from '@/data/workflow'
import {
  categoryFor,
  complaintLinkStore,
  opsCan,
  saveLink,
  slaHoursFor,
  useComplaintLinks,
  usePermState,
} from '@/modules/operations/intel/opsData'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Button, Card, CardHeader, DataTable, DetailList, ErrorState, Field, Input, Modal, PageHeader, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { BASE, errMsg, type ApiComplaint } from '../lib'
import { useRecordOps, type OpsItemPatch } from './dash-data'
import { aiResult, useRecordStateCtx } from './record-state'
import { AddDependencyDialog } from './record-dialogs'
import { enc } from './record-local'

const H = 3_600_000
type Rights = { edit: boolean; assign: boolean; close: boolean }

/* -------------------------------------------------------------------------------- not found */

export function NotFound({ complaintId, error, onRetry }: { complaintId: string; error: string; onRetry: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const { isReport } = useReportMode()
  const rep = (to: string) => (isReport ? `${to}?source=report` : to)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const recent = useApi(
    () => get<{ items: ApiComplaint[] }>('/complaints', { status: 'Open', limit: 8, sort: '-receivedAt' }).then((r) => r.items),
    [],
  )
  const go = async () => {
    const s = q.trim().toUpperCase()
    if (!s) return
    setBusy(true)
    try {
      const r = await get<{ items: ApiComplaint[] }>('/complaints', { q: q.trim(), limit: 20 })
      const hit = r.items.find(
        (c) => c.complaintId === s || c.complaintId === `CMP-${s}` || (c.docket ?? '').toUpperCase() === s || c.atmId.toUpperCase() === s,
      )
      if (hit) {
        nav(rep(`${BASE}/${enc(hit.complaintId)}`))
        setQ('')
      } else toast.info(`No complaint matches "${q.trim()}"`)
    } catch (e) {
      toast.error('Could not search complaints', e instanceof Error ? e.message : undefined)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <PageHeader title={complaintId} breadcrumbs={[{ label: 'Complaints', to: rep(BASE) }]} />
      <Card>
        <CardHeader
          title={`Complaint ${complaintId} could not be opened`}
          icon="alertCircle"
          description={error}
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          }
        />
        <div className="grid gap-3 px-4 py-3">
          <p className="text-body text-muted">Search by complaint ID, docket number or ATM ID, or open a recent complaint.</p>
          <form
            className="flex max-w-md gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void go()
            }}
          >
            <Input
              aria-label="Open complaint"
              placeholder="Complaint ID, docket or ATM ID"
              value={q}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
            />
            <Button variant="brand-outline" type="submit" icon="search" loading={busy}>
              Open
            </Button>
          </form>
        </div>
        <div className="border-t border-line">
          <p className="px-4 pt-3 text-xs font-medium text-muted">Recent open complaints</p>
          {recent.error ? (
            <ErrorState message={recent.error} onRetry={recent.reload} />
          ) : (
            <ul className="grid gap-1 px-4 py-2">
              {(recent.data ?? []).map((x) => (
                <li key={x.complaintId}>
                  <Link to={rep(`${BASE}/${enc(x.complaintId)}`)} className="text-body text-brand-700 hover:underline">
                    {x.complaintId} · {x.title}
                  </Link>
                </li>
              ))}
              {recent.data && !recent.data.length ? <li className="text-body text-muted">No open complaints.</li> : null}
            </ul>
          )}
        </div>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------------------ complainant */

export function ComplainantCard({ c }: { c: ApiComplaint }) {
  const atm = atmById(c.atmId)
  const frId = atm?.franchiseId ?? c.frId
  return (
    <Card>
      <CardHeader
        title="Customer and complainant"
        icon="user"
        action={
          frId && !isReportView() ? (
            <Link className="text-xs font-medium text-brand-700 hover:underline" to={`/franchise/master-data/${enc(frId)}`}>
              Open franchise dossier
            </Link>
          ) : null
        }
      />
      <DetailList
        items={[
          {
            label: 'Franchise',
            value: frId ? (
              <Link to={`/franchise/master-data/${enc(frId)}`} className="text-brand-700 hover:underline">
                {c.franchiseName || atm?.franchise || frId}
              </Link>
            ) : (
              c.franchiseName || undefined
            ),
          },
          { label: 'Complainant', value: atm?.complainant },
          { label: 'Reporting authority', value: c.reportingAuthority },
          { label: 'Mobile number', value: atm?.mobile ? <span className="tabular-nums">{atm.mobile}</span> : undefined },
          { label: 'FR email', value: atm?.email },
          { label: 'Receiving channel', value: c.channel },
          { label: 'State / zone', value: atm ? `${atm.state} · ${atm.zone}` : c.state },
          { label: 'SSM / RM', value: atm ? `${atm.ssm} / ${atm.rm}` : undefined },
        ]}
      />
    </Card>
  )
}

/* ----------------------------------------------------------------------- operations workflow */

const OPEN_TASK = new Set(['Pending', 'In Progress', 'Overdue'])

export function WorkflowCard({ c, rights }: { c: ApiComplaint; rights: Rights }) {
  const toast = useToast()
  const links = useComplaintLinks()
  const wf = useWorkflow()
  const h = useHierarchy()
  const perms = usePermState()
  const { sites } = useSites()
  useEffect(() => {
    loadHierarchy().catch(() => undefined)
  }, [])
  useEffect(() => {
    loadTasksFor(c.complaintId).catch(() => undefined)
  }, [c.complaintId, c.status, c.owner])
  const link = links[c.complaintId]
  const tasks = wf.tasks.filter((t) => t.refId === c.complaintId)
  const openTask = tasks.find((t) => OPEN_TASK.has(t.status))
  const audit = wf.audit.filter((a) => a.ref === c.complaintId)
  const assignee = h.employees.find((e) => e.id === (link?.assigneeId ?? c.owner))
  const site = link?.siteId ? sites.find((s) => s.siteId === link.siteId) : undefined
  const cat = categoryFor(c.category, c.subcategory)
  const chain = chainFor(openTask?.assignedTo ?? link?.assigneeId ?? c.owner)
  const open = c.status === 'Open'
  const canAssign = opsCan('Complaint', 'Assign', perms)
  const actor = actorName()

  // API mode: POST /workflow/tasks/:taskId/escalate (reason mandatory; one level up the escalation matrix, history,
  // audit and email to the next level on the server). Without the API: the current app's local workflow-store escalation.
  const [esc, setEsc] = useState<{ reason: string; busy: boolean; error: string | null } | null>(null)
  const escalateApi = async () => {
    if (!openTask || !esc) return
    if (esc.reason.trim().length < 3) return setEsc({ ...esc, error: 'Give a reason (at least 3 characters)' })
    setEsc({ ...esc, busy: true, error: null })
    try {
      const r = await post<{ level: number; notified: string[] }>(`/workflow/tasks/${enc(openTask.id)}/escalate`, {
        reason: esc.reason.trim(),
      })
      setEsc(null)
      toast.success(
        `Escalated to L${r.level}`,
        r.notified.length ? `Notified ${r.notified.join(', ')}` : 'No recipient found at that level',
      )
      loadTasksFor(c.complaintId).catch(() => undefined)
    } catch (e) {
      setEsc({ ...esc, busy: false, error: errMsg(e, 'Could not escalate the task') })
    }
  }
  const escalate = () => {
    if (!openTask) return
    if (apiEnabled) return setEsc({ reason: '', busy: false, error: null })
    const level = Math.min(5, openTask.escalationLevel + 1) as HierarchyLevel
    const rcpt = chain[Math.min(level - 1, chain.length - 1)]
    const s = wfStore.get()
    const mailId = wid('EML')
    wfStore.set({
      ...s,
      tasks: s.tasks.map((t) =>
        t.id === openTask.id
          ? {
              ...t,
              escalationLevel: level,
              history: [...t.history, { at: nowIso(), by: actor, text: `Manually escalated to L${level}${rcpt ? ` (${rcpt.name})` : ''}` }],
              emailRefs: [...t.emailRefs, mailId],
            }
          : t,
      ),
      emails: [
        {
          id: mailId,
          at: nowIso(),
          templateCode: 'TASK_OVERDUE',
          templateVersion: 1,
          module: 'Complaint',
          refId: c.complaintId,
          event: 'Overdue',
          to: rcpt ? [rcpt.email] : [],
          cc: [],
          subject: `Escalation L${level}: ${c.complaintId} ${c.title}`,
          body: `Complaint ${c.complaintId} escalated to L${level} by ${actor}.`,
          status: rcpt ? 'Sent' : 'Failed',
          taskId: openTask.id,
        },
        ...s.emails,
      ],
    })
    logAudit('Complaint', c.complaintId, `Escalated to L${level}`, rcpt?.name)
    saveLink(c.complaintId, {}, `Escalated via hierarchy to L${level}${rcpt ? ` · ${rcpt.name} (${rcpt.designation})` : ''}`)
    updateComplaint(c.complaintId, () => ({ lastAction: `Escalated to L${level}` }), {
      title: `Hierarchy escalation L${level}`,
      meta: `${actor} · ${rcpt?.name ?? 'No recipient'} · email ${rcpt?.email ?? '—'}`,
    })
    toast.success(`Escalated to L${level}`, rcpt?.name)
  }
  const checkOverdue = () => {
    const changed = runEscalations()
    if (changed) toast.success('Overdue tasks escalated per the escalation matrix')
    else toast.info('No overdue tasks to escalate')
  }
  const log = [
    ...(link?.log ?? []).map((l, i) => ({ key: `l-${i}-${l.at}`, at: l.at, text: `${l.by} · ${l.text}` })),
    ...audit.map((a) => ({ key: a.id, at: a.at, text: `${a.by} · ${a.action}${a.detail ? ` · ${a.detail}` : ''}` })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  return (
    <Card>
      <CardHeader
        title="Operations workflow"
        icon="layers"
        description="Site Master mapping, Complaint Master category, workflow task and hierarchy escalation"
        action={
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon="refresh" onClick={checkOverdue}>
              Run escalation check
            </Button>
            {open && openTask && canAssign ? (
              <Button size="sm" variant="secondary" icon="trendingUp" onClick={escalate}>
                Escalate via hierarchy
              </Button>
            ) : null}
          </span>
        }
      />
      <div className="grid lg:grid-cols-2">
        <DetailList
          items={[
            {
              label: 'Site Master',
              value: site
                ? `${site.siteId} · ATM ${site.atmId} · ${getFranchise(site.frId)?.name ?? site.frId}`
                : (link?.siteId ?? 'Not mapped'),
            },
            { label: 'Funding model', value: link?.fundingModel },
            { label: 'Category (master)', value: `${link?.categoryCode ?? cat?.code ?? '—'} · ${c.category} / ${c.subcategory}` },
            {
              label: 'SLA (category)',
              value: `${link?.slaHours ?? slaHoursFor(c.category, c.subcategory, c.priority)}h for ${c.priority} priority`,
            },
            {
              label: 'Assigned to',
              value: assignee
                ? `${assignee.name} · ${assignee.designation}${link ? ` · ${link.team} team` : ''}`
                : (c.ownerName ?? 'Not assigned'),
            },
            {
              label: 'Workflow task',
              value: openTask ? (
                <span>
                  <Link to={`/communication-hub/team-tasks/my/${enc(openTask.id)}`} className="font-medium text-brand-700 hover:underline">
                    {openTask.id}
                  </Link>{' '}
                  · {openTask.title} · due {fmtDateTime(openTask.dueAt)} · L{openTask.escalationLevel}
                </span>
              ) : tasks[0] ? (
                <span>
                  <Link to={`/communication-hub/team-tasks/my/${enc(tasks[0].id)}`} className="text-brand-700 hover:underline">
                    {tasks[0].id}
                  </Link>{' '}
                  · {tasks[0].status}
                </span>
              ) : undefined,
            },
            { label: 'Escalation chain', value: chain.length ? chain.map((e, i) => `L${i + 1} ${e.name}`).join(' → ') : undefined },
            { label: 'Evidence', value: link?.evidence.length ? link.evidence.map((e) => `${e.kind}: ${e.name}`).join(' · ') : 'None' },
            {
              label: 'Resolution',
              value: c.resolution
                ? `${c.resolution.by} · ${fmtDateTime(c.resolution.at)} · ${c.resolution.note}`
                : 'Pending (assigned employee only)',
            },
            {
              label: 'Closure',
              value: c.closedAt ? `${c.closedBy ?? '—'} · ${fmtDateTime(c.closedAt)}` : 'Pending (authorised user only)',
            },
          ]}
        />
        <div className="border-t border-line px-4 py-3 lg:border-t-0 lg:border-l">
          <p className="text-xs font-medium text-muted">Workflow audit</p>
          {log.length ? (
            <ul className="mt-1 max-h-56 space-y-1 overflow-y-auto">
              {log.map((x) => (
                <li key={x.key} className="text-xs text-ink-soft">
                  {fmtDateTime(x.at)} · {x.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-muted">No workflow events recorded yet.</p>
          )}
        </div>
      </div>
      {open && !rights.assign ? (
        <p className="border-t border-line px-4 py-2 text-xs text-warning-700">Reassigning needs the Complaint “Assign” permission.</p>
      ) : null}
      {esc && openTask ? (
        <Modal
          open
          title="Escalate via hierarchy"
          description={`${openTask.id} · now L${openTask.escalationLevel}. The next level of the escalation matrix is notified by email.`}
          onClose={() => !esc.busy && setEsc(null)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setEsc(null)} disabled={esc.busy}>
                Cancel
              </Button>
              <Button icon="trendingUp" onClick={() => void escalateApi()} loading={esc.busy} disabled={esc.busy}>
                Escalate to L{openTask.escalationLevel + 1}
              </Button>
            </>
          }
        >
          <Field label="Reason" required htmlFor="wf-esc-reason" error={esc.error ?? undefined}>
            <Textarea
              id="wf-esc-reason"
              rows={3}
              maxLength={500}
              value={esc.reason}
              onChange={(e: { target: { value: string } }) => setEsc({ ...esc, reason: e.target.value, error: null })}
            />
          </Field>
        </Modal>
      ) : null}
    </Card>
  )
}

/** Same Site Master / category link the current app saves when a complaint is (re)assigned. */
export function saveAssignLink(c: ApiComplaint, employeeId: string, employeeName: string, why: string) {
  const links = complaintLinkStore.get()
  const link = links[c.complaintId]
  const autoSite = link?.siteId ? undefined : siteByAtm(c.atmId)
  saveLink(
    c.complaintId,
    {
      assigneeId: employeeId,
      slaHours: link?.slaHours ?? slaHoursFor(c.category, c.subcategory, c.priority),
      categoryCode: link?.categoryCode ?? categoryFor(c.category, c.subcategory)?.code,
      ...(link?.siteId || !autoSite ? {} : { siteId: autoSite.siteId, frId: autoSite.frId, fundingModel: fundingOf(autoSite.siteType) }),
    },
    `${why} → ${employeeName}`,
  )
}

/* ------------------------------------------------------------------------------ field visits */

export function FieldVisitsCard({
  c,
  local,
  canEdit,
  onSchedule,
}: {
  c: ApiComplaint
  local?: Complaint
  canEdit: boolean
  onSchedule: () => void
}) {
  const toast = useToast()
  const mine = local?.visits ?? []
  const previous = complaintStore
    .get()
    .filter((x) => x.atmId === c.atmId && x.id !== c.complaintId)
    .flatMap((x) => x.visits.filter((v) => v.purpose.startsWith('Previous')))
  const ops = useRecordOps()
  const step = async (id: string, status: 'Confirmed' | 'Completed') => {
    const v = mine.find((x) => x.id === id)
    if (!v) return
    if (ops) {
      try {
        await ops.update(id, { status })
        toast.success(`${id} ${status.toLowerCase()}`)
      } catch (e) {
        toast.error('Field visit not updated', errMsg(e, 'Could not save'))
      }
      return
    }
    updateComplaint(
      c.complaintId,
      (x) => ({
        visits: x.visits.map((y) => (y.id === id ? { ...y, status } : y)),
        lastAction: `Field visit ${id} ${status.toLowerCase()}`,
      }),
      { title: `Field visit ${status.toLowerCase()}`, meta: `${CURRENT_USER} · ${id} · ${v.engineer}` },
    )
    toast.success(`${id} ${status.toLowerCase()}`)
  }
  const rows = [...mine, ...previous]
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Field visits"
        icon="truck"
        action={
          canEdit ? (
            <Button size="sm" variant="secondary" icon="calendar" onClick={onSchedule}>
              Schedule visit
            </Button>
          ) : null
        }
      />
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((v) => {
            const own = mine.some((x) => x.id === v.id)
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium text-ink">
                    {fmtDateTime(v.at)} · {v.purpose}
                  </p>
                  <p className="text-xs text-muted">
                    {v.id} · {v.engineer} · {v.note}
                  </p>
                </div>
                <StatusBadge value={v.status} />
                {own && canEdit && v.status !== 'Completed' ? (
                  <span className="flex gap-2">
                    {v.status !== 'Confirmed' ? (
                      <Button icon="check" size="sm" variant="secondary" onClick={() => step(v.id, 'Confirmed')}>
                        Confirm
                      </Button>
                    ) : null}
                    <Button size="sm" variant="secondary" icon="check" onClick={() => step(v.id, 'Completed')}>
                      Complete
                    </Button>
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-body text-muted">No field visits yet.</p>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------- follow-up tasks (store) */

export function FollowUpTasksCard({ c, local, canEdit, now }: { c: ApiComplaint; local?: Complaint; canEdit: boolean; now: number }) {
  const toast = useToast()
  const tasks = [...(local?.tasks ?? [])].sort((a, b) => Date.parse(a.due) - Date.parse(b.due))
  const overdue = tasks.filter((t) => taskStatus(t, now) === 'Overdue').length
  const ops = useRecordOps()
  const markDone = async (t: CTask) => {
    if (ops) {
      try {
        await ops.update(t.id, { done: true })
        toast.success(`${t.id} marked complete`)
      } catch (e) {
        toast.error('Task not updated', errMsg(e, 'Could not save'))
      }
      return
    }
    updateComplaint(
      c.complaintId,
      (x) => ({ tasks: x.tasks.map((y) => (y.id === t.id ? { ...y, done: true } : y)), lastAction: `${t.title} · completed` }),
      { title: 'Task completed', meta: `${CURRENT_USER} · ${t.id} · ${t.title}` },
    )
    toast.success(`${t.id} marked complete`)
  }
  const exportRows = () =>
    downloadCsv(
      `${c.complaintId}-follow-ups`,
      ['Task ID', 'Task / next action', 'Owner', 'Due date', 'Dependency', 'Status'],
      tasks.map((t) => [t.id, t.title, t.owner, fmtDateTime(t.due), t.dependency, taskStatus(t, now)]),
    )
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Follow-up tasks"
        icon="listChecks"
        description={`${tasks.length} linked · ${overdue} overdue · created from Add action and AI recommendations`}
        action={
          <span className="flex gap-2">
            {tasks.length ? (
              <Button size="sm" variant="secondary" icon="download" onClick={exportRows}>
                Export
              </Button>
            ) : null}
          </span>
        }
      />
      <DataTable
        rows={tasks}
        rowKey={(t: CTask) => t.id}
        minWidth={760}
        empty={<p className="px-4 py-6 text-center text-body text-muted">No follow-up tasks. Use Add action to create one.</p>}
        columns={[
          {
            key: 'id',
            header: 'Task ID',
            cell: (t: CTask) =>
              apiEnabled ? (
                <span className="font-medium tabular-nums">{t.id}</span>
              ) : (
                <Link
                  to={`/communication-hub/team-tasks/my/${enc(t.id)}`}
                  className="font-medium text-brand-700 tabular-nums hover:underline"
                >
                  {t.id}
                </Link>
              ),
          },
          {
            key: 't',
            header: 'Task / next action',
            cell: (t: CTask) => (
              <span className="block max-w-[24rem] truncate text-ink" title={t.title}>
                {t.title}
              </span>
            ),
          },
          { key: 'o', header: 'Owner', cell: (t: CTask) => t.owner },
          { key: 'd', header: 'Due', cell: (t: CTask) => <span className="whitespace-nowrap">{fmtDateTime(t.due)}</span> },
          { key: 'dep', header: 'Dependency', cell: (t: CTask) => t.dependency },
          { key: 's', header: 'Status', cell: (t: CTask) => <StatusBadge value={taskStatus(t, now)} /> },
          {
            key: 'a',
            header: '',
            align: 'right',
            cell: (t: CTask) =>
              !t.done && canEdit ? (
                <Button size="sm" variant="secondary" icon="check" onClick={() => markDone(t)}>
                  Mark done
                </Button>
              ) : null,
          },
        ]}
      />
    </Card>
  )
}

/* --------------------------------------------------------------------- logged emails (store) */

export function LoggedEmailsCard({ local, canEdit, onCompose }: { local?: Complaint; canEdit: boolean; onCompose: () => void }) {
  const emails = local?.emails ?? []
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Emails logged on the complaint"
        icon="send"
        description="Written from this record with Compose email"
        action={
          canEdit ? (
            <Button size="sm" variant="secondary" icon="mail" onClick={onCompose}>
              Compose email
            </Button>
          ) : null
        }
      />
      {emails.length ? (
        <ul className="divide-y divide-line">
          {emails.map((e) => (
            <li key={e.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <span className="block truncate text-body font-medium text-ink">{e.subject}</span>
                <p className="text-xs text-muted">
                  {e.route} · {fmtDateTime(e.at)} · {e.meta}
                </p>
              </div>
              <Badge tone={e.status === 'Awaiting reply' ? 'warning' : e.status === 'Sent' ? 'info' : 'neutral'}>{e.status}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-body text-muted">No emails logged yet.</p>
      )}
    </Card>
  )
}

/* ---------------------------------------------------------------------------- AI (store part) */

/** Merges the server advice into the shared AI summary (as the current app does) and offers review / accept. */
export function AiReviewCard({
  c,
  local,
  advice,
  canEdit,
  now,
}: {
  c: ApiComplaint
  local?: Complaint
  advice: { summary?: string; nextAction?: string; reason?: string } | null
  canEdit: boolean
  now: number
}) {
  const toast = useToast()
  useEffect(() => {
    if (!advice) return
    updateComplaint(c.complaintId, (y) => ({
      ai: y.ai
        ? {
            ...y.ai,
            summary: String(advice.summary ?? y.ai.summary),
            nextAction: String(advice.nextAction ?? y.ai.nextAction),
            reason: String(advice.reason ?? y.ai.reason),
            updated: new Date().toISOString(),
          }
        : y.ai,
    }))
  }, [advice, c.complaintId])
  const ops = useRecordOps()
  const state = useRecordStateCtx()
  const ai = local?.ai
  if (!ai) return null
  const open = c.status === 'Open'
  const review = async () => {
    if (state) {
      try {
        await state.aiReview({ decision: 'Reviewed', result: aiResult(ai) })
        toast.success('AI summary marked as reviewed')
      } catch (e) {
        toast.error('Review not saved', errMsg(e, 'Could not save'))
      }
      return
    }
    updateComplaint(c.complaintId, (x) => ({ ai: { ...x.ai!, reviewed: { by: CURRENT_USER, at: new Date(now).toISOString() } } }), {
      title: 'AI summary reviewed',
      meta: `${CURRENT_USER} · Human review recorded`,
    })
    toast.success('AI summary marked as reviewed')
  }
  const accept = async () => {
    if (ops) {
      const title = ai.nextAction.replace(/\.$/, '')
      try {
        const t = await ops.create({
          kind: 'task',
          complaintId: c.complaintId,
          title: title.length > 70 ? `${title.slice(0, 67)}…` : title,
          owner: c.ownerName ?? local?.owner ?? CURRENT_USER,
          due: new Date(now + 4 * H).toISOString(),
          dependency: 'AI recommendation',
        })
        if (state) await state.aiReview({ decision: 'Accepted', result: aiResult(ai), acceptedTask: t.itemId })
        else
          updateComplaint(c.complaintId, (x) => ({
            ai: { ...x.ai!, acceptedTask: t.itemId, reviewed: x.ai!.reviewed ?? { by: CURRENT_USER, at: new Date(now).toISOString() } },
            lastAction: `AI recommendation accepted · ${t.itemId}`,
          }))
        toast.success('Recommendation accepted', `${t.itemId} created`)
      } catch (e) {
        toast.error('Follow-up task not created', errMsg(e, 'Could not save'))
      }
      return
    }
    const id = nextTaskId(recStore.get().flatMap((r) => (r.taskId ? [r.taskId] : [])))
    const title = ai.nextAction.replace(/\.$/, '')
    updateComplaint(
      c.complaintId,
      (x) => ({
        ai: { ...x.ai!, acceptedTask: id, reviewed: x.ai!.reviewed ?? { by: CURRENT_USER, at: new Date(now).toISOString() } },
        tasks: [
          ...x.tasks,
          {
            id,
            title: title.length > 70 ? `${title.slice(0, 67)}…` : title,
            owner: x.owner,
            due: new Date(now + 4 * H).toISOString(),
            dependency: 'AI recommendation',
          },
        ],
        lastAction: `AI recommendation accepted · ${id}`,
      }),
      { title: 'AI recommendation accepted', meta: `${CURRENT_USER} · Follow-up ${id} created for ${local?.owner ?? c.ownerName ?? '—'}` },
    )
    toast.success('Recommendation accepted', `${id} created`)
  }
  const predicted = ai.prediction !== 'Within SLA'
  return (
    <Card className="mb-4">
      <CardHeader
        title="AI summary review"
        icon="checkCircle"
        description={
          ai.reviewed
            ? `Reviewed by ${ai.reviewed.by} · ${fmtDateTime(ai.reviewed.at)}`
            : `Updated ${fmtDateTime(ai.updated)} · human review required`
        }
        action={
          !ai.reviewed && canEdit ? (
            <Button size="sm" variant="secondary" icon="check" onClick={review}>
              Review summary
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap gap-2 px-4 pt-3">
        <Badge tone="info">
          {ai.faultLabel} · {ai.faultConfidence}% confidence
        </Badge>
        <Badge tone={predicted ? 'warning' : 'success'}>
          {predicted ? `${ai.prediction.replace(/^L\d /, '').replace(/^\w/, (m) => m.toUpperCase())} predicted` : 'Within SLA predicted'} ·{' '}
          {ai.confidence}%
        </Badge>
      </div>
      <div className="px-4 py-3">
        <p className="text-xs font-medium text-muted">Recommended next action</p>
        <p className="mt-0.5 text-body text-ink">{ai.nextAction}</p>
        {ai.acceptedTask ? (
          <p className="mt-2 text-body text-success-700">
            Accepted · follow-up{' '}
            <Link to={`/communication-hub/team-tasks/my/${enc(ai.acceptedTask)}`} className="font-semibold hover:underline">
              {ai.acceptedTask}
            </Link>{' '}
            created
          </p>
        ) : canEdit ? (
          <Button
            variant="success-outline"
            className="mt-2"
            size="sm"
            icon="check"
            onClick={accept}
            disabled={!open}
            title={open ? undefined : 'Only open complaints'}
          >
            Accept recommendation
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------- vendor & spare dependencies */

const SPARE_NEXT: Record<string, CSpare['status'] | undefined> = {
  'Awaiting approval': 'Approved',
  Approved: 'In transit',
  'In transit': 'Delivered',
}
const SPARE_ACTION: Record<string, string> = { 'Awaiting approval': 'Approve', Approved: 'Dispatched', 'In transit': 'Delivered' }

/** Vendor and spare-part dependencies of the complaint (server in API mode, shared store otherwise). */
export function DependenciesCard({ c, local, canEdit }: { c: ApiComplaint; local?: Complaint; canEdit: boolean }) {
  const toast = useToast()
  const ops = useRecordOps()
  const [adding, setAdding] = useState(false)
  const vendors = local?.vendors ?? []
  const spares = local?.spares ?? []
  const open = c.status !== 'Closed'
  const act = async (id: string, body: OpsItemPatch, ok: string, localFn: () => void) => {
    if (!ops) return (localFn(), toast.success(ok))
    try {
      await ops.update(id, body)
      toast.success(ok)
    } catch (e) {
      toast.error('Not saved', errMsg(e, 'Could not save'))
    }
  }
  const chase = (v: CVendor) =>
    act(v.id, { chase: true }, `${v.vendor} chased`, () => {
      const at = new Date().toISOString()
      updateComplaint(
        c.complaintId,
        (x) => ({
          vendors: x.vendors.map((y) =>
            y.id === v.id ? { ...y, lastChased: at, log: [...y.log, `${fmtDateTime(at)} · Chased by ${CURRENT_USER}`] } : y,
          ),
          lastAction: `${v.vendor} chased`,
        }),
        { title: 'Vendor chased', meta: `${CURRENT_USER} · ${v.vendor} · ${v.item}` },
      )
    })
  const received = (v: CVendor) =>
    act(v.id, { status: 'Received' }, `${v.item} received from ${v.vendor}`, () =>
      updateComplaint(
        c.complaintId,
        (x) => ({
          vendors: x.vendors.map((y) => (y.id === v.id ? { ...y, status: 'Received' } : y)),
          lastAction: `${v.vendor} · ${v.item} received`,
        }),
        { title: 'Vendor dependency cleared', meta: `${CURRENT_USER} · ${v.vendor} · ${v.item}` },
      ),
    )
  const spareStep = (s: CSpare) => {
    const next = SPARE_NEXT[s.status]
    if (!next) return
    return act(s.id, { status: next }, `${s.part} · ${next}`, () =>
      updateComplaint(
        c.complaintId,
        (x) => ({
          spares: x.spares.map((y) => (y.id === s.id ? { ...y, status: next } : y)),
          lastAction: `${s.part} ${next.toLowerCase()}`,
        }),
        { title: `Spare ${next.toLowerCase()}`, meta: `${CURRENT_USER} · ${s.part} · ${s.model}` },
      ),
    )
  }
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Vendor & spare dependencies"
        icon="store"
        description={`${vendors.filter((v) => v.status === 'Pending').length} vendor pending · ${spares.filter((s) => s.status !== 'Delivered').length} spares outstanding`}
        action={
          canEdit && open ? (
            <Button size="sm" variant="secondary" icon="plus" onClick={() => setAdding(true)}>
              Add dependency
            </Button>
          ) : null
        }
      />
      {vendors.length || spares.length ? (
        <ul className="divide-y divide-line">
          {vendors.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium text-ink">
                  {v.vendor} · {v.item}
                </p>
                <p className="text-xs text-muted" title={v.log.at(-1)}>
                  {v.id} · {v.lastChased ? `Last chased ${fmtDateTime(v.lastChased)}` : 'Not chased yet'}
                  {v.expectedBy ? ` · Expected by ${fmtDateTime(v.expectedBy)}` : ''}
                </p>
              </div>
              <StatusBadge value={v.status} />
              {canEdit && v.status === 'Pending' ? (
                <span className="flex flex-wrap gap-2">
                  <Button icon="bell" size="sm" variant="secondary" onClick={() => chase(v)}>
                    Chase
                  </Button>
                  <Button size="sm" variant="secondary" icon="check" onClick={() => received(v)}>
                    Received
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
          {spares.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium text-ink">
                  {s.part} · {s.model}
                </p>
                <p className="text-xs text-muted">
                  {s.id} · {s.depot}
                  {s.eta ? ` · ETA ${fmtDateTime(s.eta)}` : ''}
                  {s.cost ? ` · ${inr(s.cost)}` : ''}
                </p>
              </div>
              <StatusBadge value={s.status} />
              {canEdit && SPARE_NEXT[s.status] ? (
                <Button
                  size="sm"
                  variant={s.status === 'Awaiting approval' ? 'success-outline' : 'secondary'}
                  icon={s.status === 'Approved' ? 'truck' : 'check'}
                  onClick={() => spareStep(s)}
                >
                  {SPARE_ACTION[s.status]}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-body text-muted">No vendor or spare-part dependencies.</p>
      )}
      {adding ? <AddDependencyDialog c={c} onClose={() => setAdding(false)} /> : null}
    </Card>
  )
}
