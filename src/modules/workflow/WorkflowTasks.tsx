// /communication-hub/workflow-tasks — the central workflow task list (v2). Same as the current screen: open / overdue /
// escalated (L2+) / completed counts, the task + email flow legend, search (task ID, reference, site, ATM, title,
// assignee) with module / status / priority / assignee / escalation-level filters, Reset, CSV download of the filtered
// rows, all 15 columns (late due dates in red), and the task panel: details, linked emails (with the mail view), history,
// link to the workflow audit log, and — Edit right, open tasks only — Start (Pending only), Reassign (new assignee +
// reason) and Complete (remark required). "Run escalation check" and "Simulate module event" (Edit right) as before.
// Without an API the escalation scan also runs automatically every 60 s while the page is open, as in the current app.
// API mode: every change calls the same endpoints as the current app's data layer and WAITS for the answer — the
// server's own message is shown when it refuses, success only when it accepted, then the task list is reloaded.
// 21.12.2026: search, filters, pages and counts come from the server, over every task (before: the newest 200 only).
// Filters live in the URL (?q, module, status, priority, who, level, page, limit).
import { getSession } from '@/lib/auth'
import { PRIORITY_TONE, errMsg } from '@/lib/helpers'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, patch as apiPatch, post as apiPost } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import { toast } from '@/lib/toast'
import {
  WF_EVENTS,
  WF_MODULES,
  actorName,
  emitWorkflow,
  logAudit,
  nowIso,
  runEscalations,
  toEmail,
  toTask,
  useHierarchy,
  useWorkflow,
  useWorkflowLoad,
  wfStore,
  wid,
  type ApiEmail,
  type ApiTask,
  type EmailLog,
  type TaskSummary,
  type HierarchyState,
  type Priority,
  type WfEvent,
  type WfModule,
  type WfTask,
} from '@/data/workflow'
import { empLabel } from '@/modules/setup/workflow/helpers'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  Card,
  CRISP_SCOPE,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  PIN_ACTIONS,
  Select,
  Textarea,
} from '@/ds/ui'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { screenFor } from '@/lib/modules'
import { useApi, type Page } from '@/lib/useApi'
import { useAccess } from '@/lib/access'
import { isNetworkCrm } from '@/lib/auth'
import { Tabs } from '@/ds/kit'
import { TaskRules } from './TaskRules'
import { taskPerson } from './person'
import { useColumns } from '@/ds/columns'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { fmtDayTime } from '@/lib/format'

const CSV_HEAD = [
  'Task ID',
  'Module',
  'Reference',
  'Site',
  'Task Title',
  'Assigned To',
  'Assigned By',
  'Created',
  'Due',
  'Priority',
  'Status',
  'Esc. Level',
  'Remarks',
  'Completed',
  'Email Ref.',
]
const STATUSES = ['Pending', 'In Progress', 'Overdue', 'Completed', 'Cancelled']
const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical']
const LEVELS = ['L1', 'L2', 'L3', 'L4', 'L5']
const FILTERS = ['q', 'module', 'status', 'priority', 'who', 'level'] as const
const isOpen = (t: WfTask) => t.status !== 'Completed' && t.status !== 'Cancelled'

type Check = { at: string; escalated: number; auto: boolean }
/** No-API mode: run the engine's escalation scan locally and report how many tasks moved. */
function checkNow(auto: boolean): Check {
  const before = new Map(wfStore.get().tasks.map((t) => [t.id, `${t.status}|${t.escalationLevel}`]))
  runEscalations()
  const escalated = wfStore
    .get()
    .tasks.filter((t) => before.get(t.id) !== undefined && before.get(t.id) !== `${t.status}|${t.escalationLevel}`).length
  if (escalated)
    logAudit(
      'Work Management',
      'Escalation check',
      auto ? 'Automatic escalation check' : 'Manual escalation check',
      `${escalated} task(s) escalated`,
    )
  return { at: nowIso(), escalated, auto }
}

const VIEWS = [
  { value: 'tasks', label: 'Tasks' },
  { value: 'rules', label: 'Rules' },
]
export default function WorkflowTasks() {
  const [params] = useSearchParams()
  const net = isNetworkCrm()
  // the Rules tab reads the server's rules, so it is not there in demo mode
  const tabs = apiEnabled ? <Tabs chips className="!mb-0" param="view" tabs={VIEWS} /> : null
  if (!apiEnabled || params.get('view') !== 'rules') return <TaskList tabs={tabs} net={net} />
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader title="Workflow tasks" singleLine actions={tabs} />
      <TaskRules network={net} />
    </div>
  )
}

function TaskList({ tabs, net }: { tabs: React.ReactNode; net: boolean }) {
  const role = useRole()
  const access = useAccess()
  const canEdit = net ? access.can('comm.tasks', 'Edit', false) : can('Edit', role)
  const { tasks, emails } = useWorkflow()
  const people = useWorkflowLoad(net ? [] : ['hierarchy']) // API mode: /employees
  const h = useHierarchy()
  const { values: f, page, update, clear } = useUrlFilters(FILTERS)
  const search = useDebouncedSearch(f.q, (text) => update({ q: text }, { replace: true }))
  const [limit, setLimit] = usePageSize(10)
  const [sel, setSel] = useState<string | null>(null)
  const [sim, setSim] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [last, setLast] = useState<Check | null>(null)
  const [running, setRunning] = useState(false)

  // Automatic escalation check every 60 s while this page is open (§14.4). API mode: the server runs it (cron).
  useEffect(() => {
    if (apiEnabled) return
    const tick = () => {
      setLast(checkNow(true))
      setNow(Date.now())
    }
    const first = window.setTimeout(tick, 0)
    const id = window.setInterval(tick, 60_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [])

  const runManual = async () => {
    if (!apiEnabled) {
      const c = checkNow(false)
      setLast(c)
      setNow(Date.now())
      toast(
        c.escalated
          ? `${c.escalated} task(s) marked overdue / escalated; reminder emails logged.`
          : 'Escalation check done — nothing new to escalate.',
        c.escalated ? 'success' : 'info',
      )
      return
    }
    // POST /workflow/escalations/run (the server allows Super Admin / Admin)
    setRunning(true)
    try {
      const r = await apiPost<{ escalated?: number }>('/workflow/escalations/run')
      reload()
      const n = r?.escalated ?? 0
      setLast({ at: nowIso(), escalated: n, auto: false })
      setNow(Date.now())
      toast(n ? `${n} task(s) marked overdue / escalated.` : 'Escalation check done — nothing new to escalate.', n ? 'success' : 'info')
    } catch (e) {
      toast(errMsg(e, 'Escalation run failed.'), 'error')
    } finally {
      setRunning(false)
    }
  }

  // API mode: GET /workflow/tasks/summary (counts + who has tasks) and one page of GET /workflow/tasks
  const summary = useApi(() => (apiEnabled ? get<TaskSummary>('/workflow/tasks/summary') : Promise.resolve(null)))
  const holders = summary.data?.assignees
  const assignees = useMemo(
    () => [...new Set(holders ? holders.map((a) => a.name ?? empLabel(a.id)) : tasks.map((t) => taskPerson(t)))].sort(),
    [holders, tasks, h], // eslint-disable-line react-hooks/exhaustive-deps -- h: names arrive with the employees
  )
  // the address keeps the assignee's label; the server filters on the employee IDs behind it
  const waitWho = apiEnabled && !!f.who && (summary.loading || people.loading)
  const whoIds = f.who
    ? (holders ?? [])
        .filter((a) => (a.name ?? empLabel(a.id)) === f.who)
        .map((a) => a.id)
        .join(',') || f.who
    : undefined
  const query = {
    q: f.q.trim(),
    module: f.module,
    status: f.status,
    priority: f.priority,
    level: f.level.slice(1),
    assignedTo: whoIds,
    sort: '-createdAt',
  }
  const list = useApi<Page<ApiTask> | null>(
    () => (apiEnabled && !waitWho ? get<Page<ApiTask>>('/workflow/tasks', { ...query, page, limit }) : Promise.resolve(null)),
    [JSON.stringify(query), page, limit, waitWho],
  )
  const reload = () => {
    list.reload()
    summary.reload()
  }
  const localRows = useMemo(() => {
    const s = f.q.trim().toLowerCase()
    return tasks.filter(
      (t) =>
        (!f.module || t.module === f.module) &&
        (!f.status || t.status === f.status) &&
        (!f.priority || t.priority === f.priority) &&
        (!f.who || empLabel(t.assignedTo) === f.who) &&
        (!f.level || `L${t.escalationLevel}` === f.level) &&
        (!s || [t.id, t.refId, t.title, t.siteId ?? '', t.atmId ?? '', empLabel(t.assignedTo)].some((v) => v.toLowerCase().includes(s))),
    )
  }, [tasks, f])
  const total = apiEnabled ? (list.data?.total ?? 0) : localRows.length
  const pages = Math.max(1, Math.ceil(total / limit))
  const cur = Math.min(page, pages)
  const pageRows = useMemo(
    () => (apiEnabled ? (list.data?.items ?? []).map(toTask) : localRows.slice((cur - 1) * limit, cur * limit)),
    [list.data, localRows, cur, limit],
  )
  // rows left the view (or an old link): go back to the last page that exists
  const pastEnd = apiEnabled && !list.loading && !!list.data && page > pages
  useEffect(() => {
    if (pastEnd) update({ page: pages }, { replace: true })
  }, [pastEnd, pages]) // eslint-disable-line react-hooks/exhaustive-deps
  // the open task is read on its own, so it stays open when a change takes it out of the filtered page
  const one = useApi<ApiTask | null>(
    () => (apiEnabled && sel ? get<ApiTask>(`/workflow/tasks/${encodeURIComponent(sel)}`) : Promise.resolve(null)),
    [sel],
  )
  const selected = !sel
    ? undefined
    : apiEnabled
      ? one.data?.taskId === sel
        ? toTask(one.data)
        : pageRows.find((t) => t.id === sel)
      : tasks.find((t) => t.id === sel)
  const mails = useApi<EmailLog[]>(
    () =>
      apiEnabled && sel && !net
        ? get<Page<ApiEmail>>('/workflow/emails', { taskId: sel, limit: 200 }).then((r) => r.items.map(toEmail))
        : Promise.resolve([]),
    [sel],
  )
  const count = {
    open: summary.data?.open ?? tasks.filter(isOpen).length,
    overdue: summary.data?.overdue ?? tasks.filter((t) => t.status === 'Overdue').length,
    escalated: summary.data?.escalated ?? tasks.filter((t) => isOpen(t) && t.escalationLevel >= 2).length,
    completed: summary.data?.completed ?? tasks.filter((t) => t.status === 'Completed').length,
  }
  const allN = apiEnabled ? (summary.data?.total ?? total) : tasks.length
  const [exporting, setExporting] = useState(false)
  const filtered = FILTERS.some((k) => f[k])

  const reset = () => {
    search.reset()
    clear()
  }
  /** Every task of the current view, not only the page on screen. */
  const allRows = async () => {
    if (!apiEnabled) return localRows
    const read = (p: number) => get<Page<ApiTask>>('/workflow/tasks', { ...query, page: p, limit: 200 })
    const first = await read(1)
    const items = [...first.items]
    for (let p = 2; p <= first.pages; p++) items.push(...(await read(p)).items)
    return items.map(toTask)
  }
  const exportCsv = async () => {
    if (!total) return toast('No tasks to download', 'info')
    setExporting(true)
    try {
      saveCsv(await allRows())
    } catch (e) {
      toast(errMsg(e, 'The tasks could not be downloaded.'), 'error')
    } finally {
      setExporting(false)
    }
  }
  const saveCsv = (rows: WfTask[]) => {
    downloadCsv(
      'workflow-tasks',
      CSV_HEAD,
      rows.map((t) => [
        t.id,
        t.module,
        t.refId,
        t.siteId ?? '',
        t.title,
        taskPerson(t),
        t.assignedBy,
        fmtDayTime(t.createdAt),
        fmtDayTime(t.dueAt),
        t.priority,
        t.status,
        `L${t.escalationLevel}`,
        t.remarks ?? '',
        fmtDayTime(t.completedAt),
        t.emailRefs.join('; '),
      ]),
    )
  }
  const sel_ = (k: (typeof FILTERS)[number]) => (e: React.ChangeEvent<HTMLSelectElement>) => update({ [k]: e.target.value })

  const columns = [
    { key: 'id', header: 'Task ID', cell: (t: WfTask) => <span className="font-semibold whitespace-nowrap text-brand-700">{t.id}</span> },
    { key: 'mod', header: 'Module', cell: (t: WfTask) => <span className="whitespace-nowrap">{t.module}</span> },
    { key: 'ref', header: 'Reference', cell: (t: WfTask) => <span className="whitespace-nowrap">{t.refId}</span> },
    { key: 'site', header: 'Site', cell: (t: WfTask) => <span className="whitespace-nowrap">{t.siteId ?? '—'}</span> },
    {
      key: 'title',
      header: 'Task title',
      cell: (t: WfTask) => (
        <span className="block max-w-60 truncate" title={t.title}>
          {t.title}
        </span>
      ),
    },
    {
      key: 'to',
      header: 'Assigned to',
      cell: (t: WfTask) => (
        <span className="block max-w-48 truncate" title={taskPerson(t)}>
          {taskPerson(t)}
        </span>
      ),
    },
    { key: 'by', header: 'Assigned by', cell: (t: WfTask) => <span className="whitespace-nowrap">{t.assignedBy}</span> },
    { key: 'created', header: 'Created', cell: (t: WfTask) => <span className="whitespace-nowrap">{fmtDayTime(t.createdAt)}</span> },
    {
      key: 'due',
      header: 'Due',
      cell: (t: WfTask) => {
        const late = isOpen(t) && new Date(t.dueAt).getTime() < now
        return <span className={late ? 'font-semibold whitespace-nowrap text-danger-700' : 'whitespace-nowrap'}>{fmtDayTime(t.dueAt)}</span>
      },
    },
    { key: 'pr', header: 'Priority', cell: (t: WfTask) => <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge> },
    { key: 'st', header: 'Status', cell: (t: WfTask) => <StatusBadge value={t.status} /> },
    { key: 'lvl', header: 'Esc. level', cell: (t: WfTask) => <span className="whitespace-nowrap">L{t.escalationLevel}</span> },
    {
      key: 'rem',
      header: 'Remarks',
      cell: (t: WfTask) => (
        <span className="block max-w-44 truncate" title={t.remarks}>
          {t.remarks ?? '—'}
        </span>
      ),
    },
    { key: 'done', header: 'Completed', cell: (t: WfTask) => <span className="whitespace-nowrap">{fmtDayTime(t.completedAt)}</span> },
    {
      key: 'mail',
      header: 'Email ref.',
      cell: (t: WfTask) => (
        <span className="whitespace-nowrap">
          {t.emailRefs.length ? t.emailRefs[0] + (t.emailRefs.length > 1 ? ` +${t.emailRefs.length - 1}` : '') : '—'}
        </span>
      ),
    },
    {
      key: 'x',
      header: 'Actions',
      align: 'right',
      ...PIN_ACTIONS,
      cell: (t: WfTask) => (
        <Button size="sm" variant="secondary" icon="eye" onClick={() => setSel(t.id)}>
          View
        </Button>
      ),
    },
  ]

  // column chooser: Task ID, title and the Open link always show; the less-used ones start hidden
  const cols = useColumns('workflow-tasks', columns, { fixed: ['id', 'title', 'x'], defaultHidden: ['by', 'rem', 'done', 'mail'] })
  const checkHint = apiEnabled
    ? last
      ? `Last manual check ${fmtDayTime(last.at)} · the server checks every 15 min`
      : 'The server checks every 15 min'
    : last
      ? `Last check ${fmtDayTime(last.at)} (${last.auto ? 'auto' : 'manual'}) · auto every 60 s`
      : 'Auto check every 60 s'

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Workflow tasks"
        singleLine
        meta={
          allN ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand">{count.open} open</Badge>
              {count.overdue ? <Badge tone="danger">{count.overdue} overdue</Badge> : null}
              {count.escalated ? <Badge tone="violet">{count.escalated} escalated</Badge> : null}
              <Badge tone="success">{count.completed} completed</Badge>
            </span>
          ) : null
        }
        actions={
          <>
            {tabs}
            {canEdit && !net ? (
              <Button variant="secondary" size="sm" icon="zap" onClick={() => setSim(true)}>
                Simulate module event
              </Button>
            ) : null}
            {net ? null : (
              <span title={checkHint}>
                <Button size="sm" icon="refresh" loading={running} onClick={runManual}>
                  Run escalation check
                </Button>
              </span>
            )}
          </>
        }
      />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={total}
          noun={['task', 'tasks']}
          view={
            <span className="w-44 shrink-0">
              <FilterSelect label="Status" value={f.status} onChange={sel_('status')} options={STATUSES} all="All statuses" />
            </span>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search task ID, reference, site, title',
            label: 'Search tasks',
          }}
        >
          <FiltersButton
            count={[f.module, f.priority, f.who, f.level].filter(Boolean).length}
            onReset={() => update({ module: '', priority: '', who: '', level: '' })}
          >
            <FilterField label="Module">
              <FilterSelect label="Module" value={f.module} onChange={sel_('module')} options={WF_MODULES} all="All modules" />
            </FilterField>
            <FilterField label="Priority">
              <FilterSelect label="Priority" value={f.priority} onChange={sel_('priority')} options={PRIORITIES} all="All priorities" />
            </FilterField>
            <FilterField label="Assigned to">
              <FilterSelect label="Assigned to" value={f.who} onChange={sel_('who')} options={assignees} all="Everyone" />
            </FilterField>
            <FilterField label="Escalation level">
              <FilterSelect label="Escalation level" value={f.level} onChange={sel_('level')} options={LEVELS} all="All levels" />
            </FilterField>
          </FiltersButton>
          {cols.picker}
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={() => void exportCsv()}>
            Export CSV
          </Button>
        </ListBar>
        {list.error ? (
          <ErrorState message={list.error} onRetry={reload} />
        ) : (
          <DataTable
            columns={cols.visible}
            rows={pageRows}
            rowKey={(t: WfTask) => t.id}
            loading={(list.loading || waitWho) && !pageRows.length}
            onRowClick={(t: WfTask) => setSel(t.id)}
            numberFrom={(cur - 1) * limit}
            minWidth={Math.max(900, cols.visible.length * 120)}
            empty={
              <EmptyState
                icon="listChecks"
                title={allN ? 'No tasks match the filters' : 'No workflow tasks yet'}
                description={
                  allN
                    ? undefined
                    : net
                      ? 'A record that Dexter returns for correction becomes a task here.'
                      : 'Tasks are created when a module fires an event (use "Simulate module event" to try it).'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={reset}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
          />
        )}
        {total > 0 ? (
          <Pagination page={cur} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {selected ? (
        <TaskDialog
          key={selected.id}
          task={selected}
          emails={apiEnabled ? (mails.data ?? []) : emails}
          h={h}
          canEdit={canEdit}
          net={net}
          onChanged={() => (one.reload(), mails.reload(), reload())}
          onClose={() => setSel(null)}
        />
      ) : null}
      {sim ? <SimulateDialog h={h} onChanged={reload} onClose={() => setSim(false)} /> : null}
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string
  value: string
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void
  options: readonly string[]
  all: string
}) {
  return (
    <Select value={value} onChange={onChange} aria-label={label}>
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </Select>
  )
}

// ── Task panel ──────────────────────────────────────────────────────────
function TaskDialog({
  task,
  emails,
  h,
  canEdit,
  net,
  onChanged,
  onClose,
}: {
  task: WfTask
  emails: EmailLog[]
  h: HierarchyState
  canEdit: boolean
  net: boolean
  onChanged: () => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<'view' | 'reassign' | 'complete' | 'back'>('view')
  const [to, setTo] = useState('')
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState<{ to?: string; remark?: string }>({})
  const [serverErr, setServerErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [mail, setMail] = useState<EmailLog | null>(null)
  const linked = emails.filter((e) => task.emailRefs.includes(e.id) || e.taskId === task.id)
  const open = isOpen(task)
  // a task of an SMF / MF / franchise stays in its own team; Dexter's goes to an employee
  const team = useApi(
    () =>
      task.orgId
        ? get<{ items: { id: string; name: string; designation: string }[] }>(`/workflow/tasks/${encodeURIComponent(task.id)}/people`)
        : Promise.resolve({ items: [] }),
    [task.id, task.orgId],
  )
  const options = task.orgId ? (team.data?.items ?? []) : h.employees.filter((e) => e.status === 'Active' && e.id !== task.assignedTo)
  const access = useAccess()
  const canAssign = !net || access.can('comm.tasks', 'Assign', false)
  const me = getSession()
  const checks =
    !!task.hold &&
    (net
      ? (access.perms?.organisation?.superAdmin && access.perms.organisation.orgId === task.orgId) ||
        task.hold.checkers.includes(me?.userId ?? '')
      : me?.role === 'Super Admin')

  const patchLocal = (fn: (t: WfTask) => WfTask) =>
    wfStore.set((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === task.id ? fn(t) : t)) }))
  /** API mode: call, wait, reload the tasks. Returns true when the server accepted it. */
  const send = async (fn: () => Promise<unknown>, fallback: string) => {
    setBusy(true)
    setServerErr('')
    try {
      await fn()
      onChanged()
      return true
    } catch (e) {
      setServerErr(errMsg(e, fallback))
      onChanged()
      return false
    } finally {
      setBusy(false)
    }
  }
  const switchMode = (m: typeof mode) => {
    setMode(m)
    setErr({})
    setServerErr('')
  }

  const start = async () => {
    if (apiEnabled) {
      if (
        await send(() => apiPatch(`/workflow/tasks/${encodeURIComponent(task.id)}`, { status: 'In Progress' }), 'The task was not started.')
      )
        toast(`${task.id} is now In Progress.`)
      return
    }
    patchLocal((t) => ({
      ...t,
      status: 'In Progress',
      history: [...t.history, { at: nowIso(), by: actorName(), text: 'Marked In Progress' }],
    }))
    logAudit(task.module, task.id, 'Task started')
    toast(`${task.id} is now In Progress.`)
  }
  const reassign = async () => {
    const e: typeof err = {}
    if (!to) e.to = 'Select the new assignee.'
    if (remark.trim().length < 3) e.remark = 'Give a reason for reassignment.'
    setErr(e)
    if (Object.keys(e).length) return
    const emp = options.find((x) => x.id === to) as { name: string; email?: string } | undefined
    if (apiEnabled) {
      // POST /workflow/tasks/:id/assign { assignedTo, reason } (reason required: the server records it in the task history and audit)
      if (
        !(await send(
          () => apiPost(`/workflow/tasks/${encodeURIComponent(task.id)}/assign`, { assignedTo: to, reason: remark.trim() }),
          'The task was not reassigned.',
        ))
      )
        return
    } else {
      patchLocal((t) => ({
        ...t,
        assignedTo: to,
        history: [
          ...t.history,
          { at: nowIso(), by: actorName(), text: `Reassigned ${empLabel(task.assignedTo)} → ${empLabel(to)}: ${remark.trim()}` },
        ],
      }))
      if (emp)
        wfStore.set((s) => ({
          ...s,
          notices: [
            {
              id: wid('NTF'),
              at: nowIso(),
              to: emp.email ?? '',
              channel: 'In-app' as const,
              module: task.module,
              refId: task.refId,
              text: `Task ${task.id} reassigned to you: ${task.title}`,
              read: false,
            },
            ...s.notices,
          ].slice(0, 3000),
        }))
      logAudit(task.module, task.id, 'Task reassigned', `${task.assignedTo} → ${to}: ${remark.trim()}`)
    }
    toast(`${task.id} reassigned to ${emp?.name ?? to}.`)
    setMode('view')
    setRemark('')
    setTo('')
  }
  const complete = async () => {
    if (remark.trim().length < 3) return setErr({ remark: 'A completion remark is required.' })
    if (apiEnabled) {
      if (
        !(await send(
          () => apiPost(`/workflow/tasks/${encodeURIComponent(task.id)}/complete`, { remarks: remark.trim() }),
          'The task was not completed.',
        ))
      )
        return
    } else {
      const at = nowIso()
      patchLocal((t) => ({
        ...t,
        status: 'Completed',
        completedAt: at,
        remarks: remark.trim(),
        history: [...t.history, { at, by: actorName(), text: `Completed: ${remark.trim()} (reminders stopped)` }],
      }))
      logAudit(task.module, task.id, 'Task completed', remark.trim())
    }
    toast(`${task.id} completed. No further reminders will be sent.`)
    setMode('view')
    setRemark('')
  }

  const check = async (decision: 'ok' | 'back') => {
    if (decision === 'back' && remark.trim().length < 3) return setErr({ remark: 'Say what needs correcting.' })
    const body = { decision, ...(decision === 'back' ? { note: remark.trim() } : {}) }
    if (!(await send(() => apiPost(`/workflow/tasks/${encodeURIComponent(task.id)}/check`, body), 'The check was not saved.'))) return
    toast(decision === 'ok' ? `${task.refId} is with Dexter now.` : `${task.refId} was sent back.`)
    setMode('view')
    setRemark('')
  }

  const footer = (
    <>
      {open && checks && mode === 'back' ? (
        <>
          <Button variant="secondary" disabled={busy} onClick={() => switchMode('view')}>
            Cancel
          </Button>
          <Button variant="danger" icon="arrowLeft" loading={busy} onClick={() => check('back')}>
            Send back
          </Button>
        </>
      ) : canEdit && open && mode !== 'view' ? (
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={() => switchMode('view')}>
            Cancel
          </Button>
          <Button icon={mode === 'reassign' ? 'user' : 'checkCircle'} loading={busy} onClick={mode === 'reassign' ? reassign : complete}>
            {mode === 'reassign' ? 'Save reassignment' : 'Mark completed'}
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" icon="x" onClick={onClose}>
            Close
          </Button>
          {canEdit && open ? (
            <>
              {task.status === 'Pending' && !task.hold ? (
                <Button variant="secondary" icon="play" loading={busy} onClick={start}>
                  Start
                </Button>
              ) : null}
              {canAssign ? (
                <Button variant="edit-outline" icon="user" disabled={busy} onClick={() => switchMode('reassign')}>
                  Reassign
                </Button>
              ) : null}
              {task.hold ? null : (
                <Button icon="checkCircle" disabled={busy} onClick={() => switchMode('complete')}>
                  Complete
                </Button>
              )}
            </>
          ) : null}
          {open && checks ? (
            <>
              <Button variant="danger-outline" icon="arrowLeft" disabled={busy} onClick={() => switchMode('back')}>
                Send back
              </Button>
              <Button icon="checkCircle" loading={busy} onClick={() => check('ok')}>
                {task.hold?.confirm ? 'Confirm' : 'Send to Dexter'}
              </Button>
            </>
          ) : null}
        </>
      )}
    </>
  )

  return (
    <>
      <Modal
        open
        size="2xl"
        title={`${task.id} · ${task.title}`}
        description={`${task.status} · ${task.module} · ${task.refId}`}
        onClose={onClose}
        footer={footer}
      >
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {serverErr ? <Alert tone="error">{serverErr}</Alert> : null}
          {task.hold && open ? (
            <Alert tone="info">
              {task.hold.confirm
                ? 'A master above asks for another bank account. Dexter decides only after the member confirms it.'
                : 'Dexter gets this record after the check inside the organisation.'}
            </Alert>
          ) : null}
          {open && checks && mode === 'back' ? (
            <Field
              label="What needs correcting"
              required
              error={err.remark}
              htmlFor="wf-back"
              hint="The person who entered it gets this text."
            >
              <Textarea
                id="wf-back"
                rows={3}
                maxLength={500}
                value={remark}
                invalid={!!err.remark}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                  setRemark(e.target.value)
                  setErr({})
                }}
              />
            </Field>
          ) : null}
          {canEdit && open && mode === 'reassign' ? (
            <div className="space-y-3 rounded-lg border border-brand-100 bg-brand-50/40 p-3">
              <Field label="Reassign to" required error={err.to}>
                <Select
                  value={to}
                  invalid={!!err.to}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    setTo(e.target.value)
                    setErr((x) => ({ ...x, to: undefined }))
                  }}
                >
                  <option value="">{task.orgId ? 'Select person' : 'Select employee'}</option>
                  {options.map((e) => (
                    <option key={e.id} value={e.id}>{`${e.name} — ${e.designation}`}</option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Reason"
                required
                htmlFor="wf-reassign-reason"
                error={err.remark}
                hint="3 to 500 characters. Saved in the task history and audit."
              >
                <Textarea
                  id="wf-reassign-reason"
                  rows={3}
                  maxLength={500}
                  required
                  value={remark}
                  invalid={!!err.remark}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                    setRemark(e.target.value)
                    setErr((x) => ({ ...x, remark: undefined }))
                  }}
                />
              </Field>
            </div>
          ) : null}
          {canEdit && open && mode === 'complete' ? (
            <div className="rounded-lg border border-success-100 bg-success-50/40 p-3">
              <Field
                label="Completion remark"
                required
                error={err.remark}
                hint="Completing stops all further reminders and escalations for this task."
              >
                <Textarea
                  rows={3}
                  value={remark}
                  invalid={!!err.remark}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                    setRemark(e.target.value)
                    setErr({})
                  }}
                />
              </Field>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={task.status} />
            <Badge tone={PRIORITY_TONE[task.priority]}>{task.priority}</Badge>
            <LinkButton to={screenFor(task.module)} variant="brand-outline" size="sm" iconRight="externalLink">
              Open {task.module}
            </LinkButton>
            {apiEnabled ? (
              <LinkButton to={`/communication-hub/workflow-tasks/${encodeURIComponent(task.id)}`} variant="brand-outline" size="sm">
                Full history
              </LinkButton>
            ) : null}
          </div>
          <DetailList
            items={[
              { label: 'Module', value: task.module },
              { label: 'Reference', value: task.refId },
              { label: 'Site / ATM', value: [task.siteId, task.atmId].filter(Boolean).join(' / ') || '—' },
              { label: 'Assigned to', value: taskPerson(task) },
              { label: 'Assigned by', value: task.assignedBy },
              { label: 'Created', value: fmtDayTime(task.createdAt) },
              { label: 'Due', value: fmtDayTime(task.dueAt) },
              { label: 'Priority', value: task.priority },
              { label: 'Escalation level', value: `L${task.escalationLevel}` },
              { label: 'Completed', value: fmtDayTime(task.completedAt) },
              { label: 'Remarks', value: task.remarks ?? '—' },
            ]}
          />
          <div className={net ? 'hidden' : undefined}>
            <p className="mb-2 text-body font-semibold text-ink">Linked emails ({linked.length})</p>
            {linked.length === 0 ? (
              <p className="text-xs text-muted">No emails linked to this task.</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line text-xs">
                {linked.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">{m.subject}</div>
                      <div className="text-caption text-muted">
                        {m.id} · {m.templateCode} v{m.templateVersion} · {fmtDayTime(m.at)} · {m.to.join(', ') || 'no recipient'}
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <StatusBadge value={m.status} />
                      <Button variant="brand-outline" size="sm" onClick={() => setMail(m)}>
                        View
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-2 text-body font-semibold text-ink">History</p>
            <Timeline oldestFirst items={task.history.map((x) => ({ at: x.at, by: x.by, text: x.text, detail: x.comment }))} />
          </div>
          <p className={net ? 'hidden' : 'text-caption text-muted'}>
            Full activity:{' '}
            <Link to="/system-configuration/workflow-audit" className="font-semibold text-brand-700 hover:underline">
              Workflow audit log
            </Link>
          </p>
        </div>
      </Modal>
      {mail ? <MailDialog mail={mail} onClose={() => setMail(null)} /> : null}
    </>
  )
}

function MailDialog({ mail, onClose }: { mail: EmailLog; onClose: () => void }) {
  return (
    <Modal
      open
      size="xl"
      title={mail.subject}
      description={`${mail.id} · ${fmtDayTime(mail.at)}`}
      onClose={onClose}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="max-h-[60vh] space-y-3 overflow-y-auto">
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
        <pre className="rounded-lg bg-sunken p-3 font-sans text-xs whitespace-pre-wrap text-ink-soft">{mail.body}</pre>
      </div>
    </Modal>
  )
}

// ── Simulate a module event (fires the engine as a module would; Edit right) ──
function SimulateDialog({ h, onChanged, onClose }: { h: HierarchyState; onChanged: () => void; onClose: () => void }) {
  const [f, setF] = useState({
    module: 'CBR' as WfModule | '',
    event: 'Submit' as WfEvent | '',
    refId: '',
    siteId: '',
    atmId: '',
    title: '',
    owner: '',
    dueHours: '24',
    priority: 'Medium' as Priority | '',
  })
  const [err, setErr] = useState<Partial<Record<keyof typeof f, string>>>({})
  const [serverErr, setServerErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setErr((e) => ({ ...e, [k]: undefined }))
  }
  const owners = h.employees.filter((e) => e.status === 'Active')
  const ownerHint =
    f.module && h.moduleOwners[f.module] ? `Empty = module owner (${empLabel(h.moduleOwners[f.module])})` : 'Empty = module owner'
  const fire = async () => {
    const e: typeof err = {}
    if (!f.module) e.module = 'Select the module.'
    if (!f.event) e.event = 'Select the event.'
    if (!/^[A-Za-z0-9][A-Za-z0-9/_-]{2,39}$/.test(f.refId.trim())) e.refId = 'Enter the record ID (3–40 letters, digits, - / _).'
    const d = Number(f.dueHours)
    if (f.title.trim() && (!Number.isFinite(d) || d < -720 || d > 720))
      e.dueHours = 'Due in hours: −720 to 720 (negative = already overdue).'
    setErr(e)
    if (Object.keys(e).length) return
    if (apiEnabled) {
      // POST /workflow/events — the server engine creates the task, emails and notifications.
      setBusy(true)
      setServerErr('')
      try {
        const r = await apiPost<{ task?: { taskId: string } }>('/workflow/events', {
          module: f.module,
          event: f.event,
          refId: f.refId.trim(),
          vars: Object.fromEntries(Object.entries({ Site_ID: f.siteId.trim(), ATM_ID: f.atmId.trim() }).filter(([, v]) => v)),
          nextAction: f.title.trim()
            ? { title: f.title.trim(), ownerId: f.owner || undefined, dueHours: Math.max(0, d), priority: f.priority || 'Medium' }
            : undefined,
        })
        onChanged()
        toast(`${f.module} ${f.event} fired for ${f.refId.trim()}.${r?.task?.taskId ? ` Task ${r.task.taskId} created.` : ''}`)
        onClose()
      } catch (x) {
        setServerErr(errMsg(x, 'The server rejected the event.'))
      } finally {
        setBusy(false)
      }
      return
    }
    const task = emitWorkflow({
      module: f.module as WfModule,
      event: f.event as WfEvent,
      refId: f.refId.trim(),
      vars: { Site_ID: f.siteId.trim() || undefined, ATM_ID: f.atmId.trim() || undefined },
      nextAction: f.title.trim()
        ? { title: f.title.trim(), ownerId: f.owner || undefined, dueHours: d, priority: (f.priority || 'Medium') as Priority }
        : undefined,
    })
    const mail = wfStore.get().emails[0]
    const mailNote =
      mail && mail.refId === f.refId.trim() && mail.event === f.event
        ? ` Email ${mail.templateCode}: ${mail.status}.`
        : ' No active template for this module/event — no email sent.'
    toast(`${f.module} ${f.event} fired for ${f.refId.trim()}.${task ? ` Task ${task.id} created.` : ' Open task(s) closed.'}${mailNote}`)
    onClose()
  }
  const sel = (e: React.ChangeEvent<HTMLSelectElement>) => e.target.value
  const inp = (e: React.ChangeEvent<HTMLInputElement>) => e.target.value
  return (
    <Modal
      open
      size="xl"
      title="Simulate module event"
      description="Fires the workflow engine exactly as a module would: closes the record's open task, creates the next task, sends the active template, notifies and logs."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={fire}>
            Fire event
          </Button>
        </>
      }
    >
      {serverErr ? (
        <Alert tone="error" className="mb-3">
          {serverErr}
        </Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Module" required error={err.module}>
          <Select
            value={f.module}
            invalid={!!err.module}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('module', sel(e) as WfModule)}
          >
            <option value="">Select</option>
            {WF_MODULES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
        <Field label="Event" required error={err.event}>
          <Select
            value={f.event}
            invalid={!!err.event}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('event', sel(e) as WfEvent)}
          >
            <option value="">Select</option>
            {WF_EVENTS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
        <Field label="Record ID" required error={err.refId}>
          <Input
            value={f.refId}
            invalid={!!err.refId}
            placeholder="CBR-2026-00142"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('refId', inp(e))}
          />
        </Field>
        <Field label="Site ID">
          <Input value={f.siteId} placeholder="SITE-UP-0231" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('siteId', inp(e))} />
        </Field>
        <Field label="ATM ID">
          <Input value={f.atmId} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('atmId', inp(e))} />
        </Field>
        <Field label="Next action (task title)" hint="Leave empty to only complete the open task.">
          <Input value={f.title} placeholder="Verify CBR" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('title', inp(e))} />
        </Field>
        <Field label="Assign to" hint={ownerHint}>
          <Select value={f.owner} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('owner', sel(e))}>
            <option value="">Module owner</option>
            {owners.map((e) => (
              <option key={e.id} value={e.id}>{`${e.name} — ${e.designation}`}</option>
            ))}
          </Select>
        </Field>
        <Field label="Due in (hours)" error={err.dueHours} hint="Use a negative value to test overdue escalation.">
          <Input
            type="number"
            value={f.dueHours}
            invalid={!!err.dueHours}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('dueHours', inp(e))}
          />
        </Field>
        <Field label="Priority">
          <Select value={f.priority} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('priority', sel(e) as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}
