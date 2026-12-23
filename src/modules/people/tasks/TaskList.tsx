import TaskMis from './TaskMis'
import { isReportView } from '@/lib/reportView'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Modal,
  PIN_ACTIONS,
  PageHeader,
  Pagination,
  PersonCell,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { TasksViewSwitch } from './TasksViewSwitch'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { downloadServerCsv, errMsg, istToday, type InputEv, type SelectEv } from '../lib'
import { SelectionBar, selectColumn } from '@/ds/selection'
import {
  DEPTS,
  KINDS,
  PRIORITIES,
  PRIORITY_TONE,
  REGIONS,
  STATUS_LABEL,
  STATUSES,
  loadPeople,
  slaLine,
  slaTone,
  type Employee,
  type Task,
} from './taskTypes'
import { DUE_FILTERS, dueParam, riskOf, riskTone, type DueFilter } from './taskExtras'
import { QuickCreateDialog } from './QuickCreateDialog'
import { useMasterOptions } from '@/lib/masters'

// One team task list for the current Tasks hub tiles (my, today, daily, monthly, overdue, blocked, approval pending)
// and the "Team tasks" tab: GET /tasks with view / status / filters / due (IST) / sort=risk, all paged by the server;
// bulk reassign (Tasks › Assign); CSV export from GET /tasks/export.csv with the same params (Tasks › Export).

export type Preset = 'open' | 'mine' | 'today' | 'overdue' | 'blocked' | 'approval' | 'toApprove' | 'created' | 'closed' | 'all'
const TABS: { value: Preset; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'mine', label: 'Mine' },
  { value: 'today', label: 'Due today' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'blocked', label: 'Waiting / blocked' },
  { value: 'approval', label: 'Awaiting approval' },
  { value: 'toApprove', label: 'To approve' },
  { value: 'created', label: 'Created by me' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
]
const FILTERS = ['tab', 'q', 'priority', 'status', 'department', 'region', 'kind', 'sort', 'due'] as const
const SORTS = [
  { value: 'dueAt', label: 'Due: soonest first' },
  { value: '-dueAt', label: 'Due: latest first' },
  { value: 'risk', label: 'Risk (rule-based): highest first' },
  { value: '-createdAt', label: 'Newest first' },
]
/** Tab values of the current app's workspace (?tab=team / my) and older links, mapped to the v2 tabs. */
const TAB_ALIAS: Record<string, Preset> = {
  team: 'open',
  my: 'mine',
  'approval-pending': 'approval',
  pending: 'approval',
  waiting: 'blocked',
  approvals: 'toApprove',
  daily: 'open',
  monthly: 'open',
}
const normaliseTab = (raw: string, preset: Preset): Preset =>
  TABS.some((t) => t.value === raw) ? (raw as Preset) : (TAB_ALIAS[raw] ?? preset)

function queryFor(tab: Preset) {
  switch (tab) {
    case 'open':
      return { open: 'true' }
    case 'mine':
      return { view: 'mine', open: 'true' }
    case 'today':
      return { open: 'true' }
    case 'overdue':
      return { overdue: 'true' }
    case 'blocked':
      return { status: 'Waiting/Blocked' }
    case 'approval':
      return { status: 'Pending Approval' }
    case 'toApprove':
      return { view: 'approvals' }
    case 'created':
      return { view: 'created' }
    case 'closed':
      return { status: 'Closed' }
    default:
      return {}
  }
}

/** MIS & Reports has its own view-only page (TaskMis). */
export default function TaskList(props: { preset?: Preset; kind?: string }) {
  return isReportView() ? <TaskMis /> : <TaskRegister {...props} />
}

function TaskRegister({ preset = 'open', kind: presetKind = '' }: { preset?: Preset; kind?: string }) {
  // Masters: departments are the admin-editable 'departments' list (DEPTS = fallback)
  const deptOpts = useMasterOptions('departments', { fallback: DEPTS }).options
  const nav = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Tasks')
  const { values, page, params, update } = useUrlFilters(FILTERS)
  const [, setParams] = useSearchParams()
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const tab = normaliseTab(values.tab, preset)
  // "any" in the URL = the preset kind (daily / monthly) was cleared on purpose
  const kind = values.kind === 'any' ? '' : values.kind || presetKind
  const sort = values.sort || (tab === 'closed' ? '-createdAt' : 'dueAt')
  const due = (DUE_FILTERS.some((d) => d.value === values.due) ? values.due : '') as DueFilter
  const [selected, setSelected] = useState<string[]>([])
  const [reassigning, setReassigning] = useState<string[] | null>(null)
  const [exporting, setExporting] = useState(false)
  const creating = params.get('create') === '1' && allow('Create')
  const setCreate = (on: boolean) =>
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (on) q.set('create', '1')
        else q.delete('create')
        return q
      },
      { replace: true },
    )
  const closeCreate = () => setCreate(false)

  const base = queryFor(tab)
  // "Due today" is the server's due=today bucket; otherwise the due filter (today / next48h / week / overdue, IST)
  const dueQ = tab === 'today' ? 'today' : dueParam(due)
  const q = {
    ...base,
    ...(values.status && !('status' in base) ? { status: values.status } : {}),
    priority: values.priority || undefined,
    department: values.department || undefined,
    region: values.region || undefined,
    kind: kind || undefined,
    q: values.q || undefined,
    due: dueQ,
    sort, // "risk" = rule-based risk, highest first, sorted and paged by the server
  }
  const qKey = JSON.stringify(q)
  const list = useApi<Page<Task>>(() => get<Page<Task>>('/tasks', { ...q, page, limit }), [qKey, page, limit])
  useEffect(() => setSelected([]), [tab, page, limit, qKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // At-risk banner: the riskiest open task in this view (still within SLA first, as in the current screen). The
  // server sorts the view by risk; the first page of high scores is enough to pick from.
  const scopeQ = { ...q, ...('status' in base ? {} : { open: 'true' }), sort: 'risk', page: 1, limit: 100 }
  const scope = useApi(
    () => (tab === 'closed' ? Promise.resolve([] as Task[]) : get<Page<Task>>('/tasks', scopeQ).then((r) => r.items)),
    [JSON.stringify(scopeQ), tab],
  )
  const alertTask = useMemo(() => {
    const c = (scope.data ?? []).filter((t) => t.status !== 'Closed' && riskOf(t) >= 70)
    return c.sort((a, b) => Number(b.sla.remainingMin > 0) - Number(a.sla.remainingMin > 0) || riskOf(b) - riskOf(a))[0]
  }, [scope.data])
  // open tasks that wait on it (GET /tasks/:id lists what it blocks)
  const blocks = useApi(
    () =>
      alertTask
        ? get<{ blocks?: { status: string }[] }>(`/tasks/${encodeURIComponent(alertTask.taskId)}`).then(
            (d) => (d.blocks ?? []).filter((x) => x.status !== 'Closed').length,
          )
        : Promise.resolve(0),
    [alertTask?.taskId],
  )
  const alertBlocks = blocks.data ?? 0

  const rows = list.data?.items ?? []
  const filtered = Boolean(values.q || values.priority || values.status || values.department || values.region || values.kind || due)
  // Clear resets search and filters only, in one URL update; the tab and the sort stay
  const clearAll = () => {
    search.reset()
    update({ q: '', priority: '', status: '', department: '', region: '', kind: '', due: '' })
  }
  const exportCsv = async () => {
    if (list.data && !list.data.total) return toast.info('Nothing to export', 'No tasks match the current view.')
    setExporting(true)
    try {
      // the server export takes the same tab, filters and sort as the list (Tasks › Export right)
      await downloadServerCsv('/tasks/export.csv', q, `tasks-${tab}-${istToday()}`)
      toast.success(list.data ? `${list.data.total} task${list.data.total === 1 ? '' : 's'} exported` : 'Tasks exported')
    } catch (e) {
      toast.error('Could not export', errMsg(e))
    } finally {
      setExporting(false)
    }
  }
  const canAssign = allow('Assign')
  const selectable = rows.filter((t) => t.status !== 'Closed').map((t) => t.taskId)
  const effTitle = kind === 'Daily Routine' ? 'Daily routine tasks' : kind === 'Monthly' ? 'Monthly tasks' : 'Team tasks'

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={effTitle}
        singleLine
        actions={
          <>
            {
              <>
                <TasksViewSwitch />
                {allow('Create') ? (
                  <>
                    <Button variant="secondary" size="sm" icon="zap" onClick={() => setCreate(true)}>
                      Quick add
                    </Button>
                    <LinkButton to="/communication-hub/team-tasks/create" size="sm" icon="plus">
                      Add task
                    </LinkButton>
                  </>
                ) : null}
              </>
            }
          </>
        }
      />

      {alertTask ? (
        <Alert
          tone="warning"
          className="mb-3 mt-1 shrink-0"
          action={
            <LinkButton
              to={`/communication-hub/team-tasks/my/${encodeURIComponent(alertTask.taskId)}`}
              variant="brand-outline"
              size="sm"
              iconRight="arrowRight"
            >
              Open task
            </LinkButton>
          }
        >
          <span className="font-medium">{alertTask.taskId}</span> needs attention: {STATUS_LABEL[alertTask.status].toLowerCase()} ·{' '}
          {slaLine(alertTask.sla)} · risk {riskOf(alertTask)} (rule-based)
          {alertBlocks ? ` · ${alertBlocks} task${alertBlocks === 1 ? '' : 's'} wait${alertBlocks === 1 ? 's' : ''} on it` : ''}.
        </Alert>
      ) : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={list.data?.total ?? null}
          noun={['task', 'tasks']}
          view={
            <Select
              className="w-44! shrink-0"
              value={tab}
              onChange={(e: SelectEv) => update({ tab: e.target.value === preset ? '' : e.target.value, status: '' })}
              aria-label="View"
            >
              {TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search task ID, title, entity or assignee',
            label: 'Search tasks',
          }}
        >
          <FiltersButton
            count={
              [
                values.priority,
                !('status' in base) && values.status,
                values.department,
                values.region,
                kind !== presetKind,
                tab !== 'today' && due,
              ].filter(Boolean).length
            }
            onReset={() => update({ priority: '', status: '', department: '', region: '', kind: '', due: '' })}
            cols={2}
          >
            <FilterField label="Priority">
              <Select value={values.priority} onChange={(e: SelectEv) => update({ priority: e.target.value })} aria-label="Priority">
                <option value="">Any priority</option>
                {PRIORITIES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </FilterField>
            {!('status' in base) ? (
              <FilterField label="Status">
                <Select value={values.status} onChange={(e: SelectEv) => update({ status: e.target.value })} aria-label="Status">
                  <option value="">Any status</option>
                  {STATUSES.filter((s) => !(base as { open?: string }).open || s !== 'Closed').map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            <FilterField label="Department">
              <Select value={values.department} onChange={(e: SelectEv) => update({ department: e.target.value })} aria-label="Department">
                <option value="">Any department</option>
                {deptOpts.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Region">
              <Select value={values.region} onChange={(e: SelectEv) => update({ region: e.target.value })} aria-label="Region">
                <option value="">Any region</option>
                {REGIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Kind">
              <Select
                value={kind}
                onChange={(e: SelectEv) => update({ kind: e.target.value || (presetKind ? 'any' : '') })}
                aria-label="Kind"
              >
                <option value="">Any kind</option>
                {KINDS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </FilterField>
            {tab !== 'today' ? (
              <FilterField label="Due date">
                <Select value={due} onChange={(e: SelectEv) => update({ due: e.target.value })} aria-label="Due date">
                  {DUE_FILTERS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            <FilterField label="Sort by">
              <Select value={sort} onChange={(e: SelectEv) => update({ sort: e.target.value })} aria-label="Sort">
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {allow('Export') ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              loading={exporting}
              onClick={exportCsv}
              title="Exports every task in the current tab and filters"
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          {canAssign ? (
            <Button size="sm" variant="edit-outline" icon="users" onClick={() => setReassigning(selected)}>
              Reassign
            </Button>
          ) : null}
        </SelectionBar>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading}
            rows={rows}
            rowKey={(t: Task) => t.taskId}
            onRowClick={(t: Task) => nav(`/communication-hub/team-tasks/my/${encodeURIComponent(t.taskId)}`)}
            numberFrom={(page - 1) * (list.data?.limit || limit)}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filtered ? 'search' : tab === 'overdue' ? 'checkCircle' : 'listChecks'}
                title={
                  filtered
                    ? 'No matching tasks'
                    : tab === 'overdue'
                      ? 'Nothing overdue'
                      : tab === 'mine'
                        ? 'Nothing assigned to you'
                        : 'No tasks in this list'
                }
                description={filtered ? 'Try another search or filter.' : 'Tasks show up here as they are created and assigned.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : tab !== 'all' ? (
                    <Button variant="secondary" size="sm" onClick={() => update({ tab: 'all' })}>
                      Show all tasks
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              ...(canAssign
                ? [
                    selectColumn<Task>(
                      selectable,
                      selected,
                      setSelected,
                      (t) => t.taskId,
                      (t) => t.status === 'Closed',
                    ),
                  ]
                : []),
              {
                key: 'task',
                header: 'Task',
                cell: (t: Task) => (
                  <span className="block min-w-0">
                    <span className="block max-w-[20rem] truncate font-medium text-ink" title={t.title}>
                      {t.title}
                    </span>
                    <span className="block max-w-[20rem] truncate text-caption text-muted tabular-nums">
                      {t.taskId}
                      {t.entityLabel ? ` · ${t.entityLabel}` : ''}
                    </span>
                    {t.expectedOutcome ? (
                      <span
                        className="block max-w-[20rem] truncate text-caption text-muted"
                        title={`Expected outcome: ${t.expectedOutcome}`}
                      >
                        Outcome: {t.expectedOutcome}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'who',
                header: 'Assignee',
                cell: (t: Task) =>
                  t.assignee ? <PersonCell name={t.assignee.name} secondary={t.department} /> : <Badge tone="warning">Unassigned</Badge>,
              },
              { key: 'priority', header: 'Priority', cell: (t: Task) => <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge> },
              {
                key: 'sla',
                header: 'SLA',
                cell: (t: Task) => (
                  <span className="block whitespace-nowrap" title={`Due ${fmtDateTime(t.dueAt)} · target ${t.tatHours}h`}>
                    <Badge tone={slaTone(t.sla)}>{slaLine(t.sla)}</Badge>
                    <span className="mt-0.5 block text-caption text-muted">Due {fmtDateTime(t.dueAt)}</span>
                  </span>
                ),
              },
              {
                key: 'risk',
                header: 'Risk',
                align: 'right',
                cell: (t: Task) => {
                  if (t.status === 'Closed') return <span className="text-subtle">—</span>
                  const r = riskOf(t)
                  return (
                    <span title="Rule-based: share of SLA used, priority and status">
                      <Badge tone={riskTone(r)}>{r}</Badge>
                    </span>
                  )
                },
              },
              { key: 'status', header: 'Status', cell: (t: Task) => <StatusBadge value={t.status} label={STATUS_LABEL[t.status]} /> },
              { key: 'kind', header: 'Kind', cell: (t: Task) => <span className="whitespace-nowrap text-ink-soft">{t.kind}</span> },
              ...(canAssign && tab !== 'closed'
                ? [
                    {
                      key: 'act',
                      header: 'Actions',
                      align: 'right',
                      ...PIN_ACTIONS,
                      cell: (t: Task) =>
                        t.status !== 'Closed' ? (
                          <Button size="sm" variant="edit-outline" icon="users" onClick={() => setReassigning([t.taskId])}>
                            Reassign
                          </Button>
                        ) : null,
                    },
                  ]
                : []),
            ]}
          />
        )}
        {list.data && list.data.total > 0 ? (
          <Pagination
            page={page}
            limit={list.data.limit || limit}
            total={list.data.total}
            onPage={(p: number) => update({ page: p })}
            onLimit={setLimit}
          />
        ) : null}
      </Card>

      <QuickCreateDialog
        open={creating}
        onClose={closeCreate}
        onCreated={() => {
          closeCreate()
          list.reload()
        }}
      />
      <ReassignDialog
        ids={reassigning}
        onClose={() => setReassigning(null)}
        onDone={(n, to, okIds) => {
          toast.success(`${n} task${n === 1 ? '' : 's'} reassigned${to ? ` to ${to}` : ''}`)
          // after a partial failure only the failed tasks stay selected
          setSelected((s) => s.filter((id) => !okIds.includes(id)))
          list.reload()
        }}
      />
    </div>
  )
}

/** POST /tasks/:id/reassign for one or many tasks (Tasks › Assign). The original SLA is kept. */
export function ReassignDialog({
  ids,
  onClose,
  onDone,
}: {
  ids: string[] | null
  onClose: () => void
  onDone: (n: number, to: string | undefined, okIds: string[]) => void
}) {
  const [people, setPeople] = useState<Employee[]>([])
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // ids already reassigned in this dialog: a retry after a partial failure only re-posts the failed ones
  const [doneIds, setDoneIds] = useState<string[]>([])
  const pending = ids?.filter((id) => !doneIds.includes(id)) ?? null
  useEffect(() => {
    setDoneIds([])
    if (ids) void loadPeople().then(setPeople)
  }, [ids])
  const close = () => {
    if (busy) return
    setDoneIds([])
    setReason('')
    setTo('')
    setError(null)
    onClose()
  }
  const submit = async () => {
    if (!pending) return
    if (reason.trim().length < 3) return setError('Give a reason of at least 3 characters.')
    setBusy(true)
    setError(null)
    const failed: string[] = []
    const ok: string[] = []
    for (const id of pending) {
      try {
        await post(`/tasks/${encodeURIComponent(id)}/reassign`, { assigneeId: to || undefined, reason: reason.trim() })
        ok.push(id)
      } catch (e) {
        failed.push(`${id}: ${errMsg(e)}`)
      }
    }
    setBusy(false)
    if (ok.length) setDoneIds((d) => [...d, ...ok])
    const done = ok.length
    if (done) onDone(done, people.find((p) => p.employeeId === to)?.name ?? (to ? to : 'Unassigned'), ok)
    if (failed.length) setError(failed.join(' · '))
    else close()
  }
  return (
    <Modal
      size="lg"
      open={!!ids}
      onClose={close}
      dismissible={!busy}
      title={pending && pending.length > 1 ? `Reassign ${pending.length} tasks` : `Reassign ${pending?.[0] ?? ''}`}
      description="The new assignee is notified. The original SLA is kept."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button icon="users" loading={busy} onClick={submit}>
            Reassign
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="New assignee" htmlFor="ra-to" hint="Leave as Unassigned to send it back to the queue.">
          <Select id="ra-to" value={to} onChange={(e: SelectEv) => setTo(e.target.value)}>
            <option value="">Unassigned</option>
            {people.map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.name}
                {p.department ? ` · ${p.department}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason" required error={error ?? undefined} htmlFor="ra-reason">
          <Input
            id="ra-reason"
            placeholder="Rebalance the Verification queue"
            value={reason}
            onChange={(e: InputEv) => (setReason(e.target.value), setError(null))}
          />
        </Field>
      </div>
    </Modal>
  )
}
