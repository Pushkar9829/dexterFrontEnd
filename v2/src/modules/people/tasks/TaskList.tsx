import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { fetchAll } from '@/data/bizApi'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LinkButton, Modal, PageHeader, Pagination, PersonCell, SearchInput, Select, StatCard } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDateTime } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { downloadServerCsv, errMsg, istToday, type InputEv, type SelectEv } from '../lib'
import { SelectionBar, Toolbar, selectColumn } from '../ui'
import { DEPTS, KINDS, PRIORITIES, PRIORITY_TONE, REGIONS, STATUS_LABEL, STATUS_TONE, STATUSES, loadPeople, slaLine, slaTone, type Employee, type Task } from './taskTypes'
import { DUE_FILTERS, dueParam, istDay, riskOf, riskTone, type DueFilter } from './taskExtras'
import { QuickCreateDialog } from './QuickCreateDialog'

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
const TAB_ALIAS: Record<string, Preset> = { team: 'open', my: 'mine', 'approval-pending': 'approval', pending: 'approval', waiting: 'blocked', approvals: 'toApprove', daily: 'open', monthly: 'open' }
const normaliseTab = (raw: string, preset: Preset): Preset => (TABS.some((t) => t.value === raw) ? (raw as Preset) : (TAB_ALIAS[raw] ?? preset))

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

export default function TaskList({ preset = 'open', kind: presetKind = '' }: { preset?: Preset; kind?: string }) {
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
  const scope = useApi(() => (tab === 'closed' ? Promise.resolve([] as Task[]) : get<Page<Task>>('/tasks', scopeQ).then((r) => r.items)), [JSON.stringify(scopeQ), tab])
  const alertTask = useMemo(() => {
    const c = (scope.data ?? []).filter((t) => t.status !== 'Closed' && riskOf(t) >= 70)
    return c.sort((a, b) => Number(b.sla.remainingMin > 0) - Number(a.sla.remainingMin > 0) || riskOf(b) - riskOf(a))[0]
  }, [scope.data])
  // open tasks that wait on it (GET /tasks/:id lists what it blocks)
  const blocks = useApi(
    () => (alertTask ? get<{ blocks?: { status: string }[] }>(`/tasks/${encodeURIComponent(alertTask.taskId)}`).then((d) => (d.blocks ?? []).filter((x) => x.status !== 'Closed').length) : Promise.resolve(0)),
    [alertTask?.taskId],
  )
  const alertBlocks = blocks.data ?? 0

  // Personal tiles and the monthly card: my own tasks, counted from the server list.
  const mine = useApi(() => fetchAll<Task>('/tasks', { view: 'mine', open: 'true' }), [])
  const monthly = useApi(() => fetchAll<Task>('/tasks', { view: 'mine', kind: 'Monthly' }), [])
  // Team leader overview: server counts (limit 1, total only) instead of loading every open task
  const team = useApi(async () => {
    if (!allow('Assign')) return null
    const count = (query: Record<string, string>) => get<Page<Task>>('/tasks', { ...query, limit: 1 }).then((r) => r.total)
    // SLA risk (server rule): open, not yet overdue, under 120 minutes to due
    const [open, unassigned, review, slaRisk] = await Promise.all([count({ open: 'true' }), count({ open: 'true', assignee: 'none' }), count({ status: 'Pending Approval' }), count({ slaRisk: 'true' })])
    return { open, unassigned, review, slaRisk }
  }, [])
  const tiles = useMemo(() => {
    const now = Date.now()
    const today = istToday()
    const open = mine.data ?? []
    const dueToday = open.filter((t) => istDay(t.dueAt) === today)
    return {
      open: open.length,
      assigned: open.filter((t) => t.status === 'New' || t.status === 'Assigned').length,
      today: dueToday.length,
      approaching: dueToday.filter((t) => Date.parse(t.dueAt) > now && Date.parse(t.dueAt) - now <= 4 * 3600_000).length,
      overdue: open.filter((t) => Date.parse(t.dueAt) < now).length,
      waiting: open.filter((t) => t.status === 'Waiting/Blocked').length,
      pending: open.filter((t) => t.status === 'Pending Approval').length,
    }
  }, [mine.data])
  const month = istToday().slice(0, 7)
  const monthRows = (monthly.data ?? []).filter((t) => istDay(t.dueAt).slice(0, 7) === month)
  const nextMonthly = (monthly.data ?? []).filter((t) => t.status !== 'Closed').sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0]
  const teamStats = team.data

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
  const loadingTiles = mine.loading && !mine.data

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={effTitle}
        meta={list.data ? <Badge>{list.data.total} tasks</Badge> : null}
        singleLine
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Task ID, title, entity or assignee" aria-label="Search tasks" />
            <LinkButton to="/tasks/command-center" variant="secondary" size="sm" icon="chart">
              Command centre
            </LinkButton>
            {/* v1 showed Export to every role that can open tasks, but GET /tasks/export.csv requires Tasks › Export (403 otherwise), so v2 follows the server */}
            {allow('Export') ? (
              <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv} title="Exports every task in the current tab and filters">
                Export CSV
              </Button>
            ) : null}
            {allow('Create') ? (
              <>
                <Button variant="secondary" size="sm" icon="zap" onClick={() => setCreate(true)}>
                  Quick create
                </Button>
                <LinkButton to="/tasks/create" size="sm" icon="plus">
                  Create task
                </LinkButton>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="My open tasks" value={mine.data ? tiles.open : '—'} hint={`${tiles.assigned} new or assigned`} icon="inbox" to="/tasks/my" loading={loadingTiles} />
        <StatCard label="Due today" value={mine.data ? tiles.today : '—'} hint={`${tiles.approaching} due within 4 hours`} icon="clock" tone="warning" to="/tasks/my?due=today" loading={loadingTiles} />
        <StatCard label="Overdue" value={mine.data ? tiles.overdue : '—'} hint={tiles.overdue ? 'Escalation needed' : 'No escalations'} icon="alertTriangle" tone={tiles.overdue ? 'warning' : 'success'} to="/tasks/my?due=overdue" loading={loadingTiles} />
        <StatCard label="Waiting / blocked" value={mine.data ? tiles.waiting : '—'} hint={`${tiles.pending} awaiting approval`} icon="pause" to="/tasks/my?status=Waiting%2FBlocked" loading={loadingTiles} />
        <Card className="flex flex-col p-3.5">
          <p className="text-xs font-medium text-muted">My monthly tasks</p>
          <p className="mt-0.5 text-[13px] text-ink">
            {monthly.data ? (
              <>
                <span className="font-semibold tabular-nums">{monthRows.filter((t) => t.status === 'Closed').length}</span> of <span className="tabular-nums">{monthRows.length}</span> done this month
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1 min-w-0 flex-1 truncate text-[11px] text-muted">
            {nextMonthly ? (
              <button type="button" className="text-left text-brand-700 hover:underline" onClick={() => nav(`/tasks/my/${encodeURIComponent(nextMonthly.taskId)}`)} title={nextMonthly.title}>
                Next: {nextMonthly.title} · due {fmtDateTime(nextMonthly.dueAt)}
              </button>
            ) : monthly.data ? (
              'No open monthly tasks'
            ) : null}
          </p>
          <button type="button" className="mt-1 self-start text-[11px] font-medium text-brand-700 hover:underline" onClick={() => nav('/tasks/monthly')}>
            View monthly tasks
          </button>
        </Card>
        {canAssign ? (
          <Card className="flex flex-col p-3.5">
            <p className="text-xs font-medium text-muted">Team leader overview</p>
            <p className="mt-0.5 flex-1 text-[13px] text-ink">
              {teamStats ? (
                <>
                  <span className="tabular-nums">{teamStats.unassigned}</span> unassigned · <span className="tabular-nums">{teamStats.review}</span> awaiting review ·{' '}
                  <span className="tabular-nums">{teamStats.slaRisk}</span> SLA risk{teamStats.slaRisk === 1 ? '' : 's'}
                </>
              ) : (
                '—'
              )}
            </p>
            <p className="text-[11px] text-muted">{teamStats ? `${teamStats.open} open tasks you can reassign` : null}</p>
            <button type="button" className="mt-1 self-start text-[11px] font-medium text-brand-700 hover:underline" onClick={() => update({ tab: preset === 'open' ? '' : 'open', sort: '' })}>
              Review team queue
            </button>
          </Card>
        ) : null}
      </div>

      {alertTask ? (
        <Alert
          tone="warning"
          className="mb-3 shrink-0"
          action={
            <LinkButton to={`/tasks/my/${encodeURIComponent(alertTask.taskId)}`} variant="secondary" size="sm" iconRight="arrowRight">
              Open task
            </LinkButton>
          }
        >
          <span className="font-medium">{alertTask.taskId}</span> needs attention: {STATUS_LABEL[alertTask.status].toLowerCase()} · {slaLine(alertTask.sla)} · risk {riskOf(alertTask)} (rule-based)
          {alertBlocks ? ` · ${alertBlocks} task${alertBlocks === 1 ? '' : 's'} wait${alertBlocks === 1 ? 's' : ''} on it` : ''}.
        </Alert>
      ) : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 py-2">
          <Tabs inline tabs={TABS} value={tab} onChange={(v: string) => update({ tab: v === preset ? '' : v, status: '' })} />
        </div>
        <Toolbar>
          <Select className="w-36" value={values.priority} onChange={(e: SelectEv) => update({ priority: e.target.value })} aria-label="Priority">
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
          {!('status' in base) ? (
            <Select className="w-40" value={values.status} onChange={(e: SelectEv) => update({ status: e.target.value })} aria-label="Status">
              <option value="">Any status</option>
              {STATUSES.filter((s) => !(base as { open?: string }).open || s !== 'Closed').map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          ) : null}
          <Select className="w-40" value={values.department} onChange={(e: SelectEv) => update({ department: e.target.value })} aria-label="Department">
            <option value="">Any department</option>
            {DEPTS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
          <Select className="w-32" value={values.region} onChange={(e: SelectEv) => update({ region: e.target.value })} aria-label="Region">
            <option value="">Any region</option>
            {REGIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
          <Select className="w-36" value={kind} onChange={(e: SelectEv) => update({ kind: e.target.value || (presetKind ? 'any' : '') })} aria-label="Kind">
            <option value="">Any kind</option>
            {KINDS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
          {tab !== 'today' ? (
            <Select className="w-36" value={due} onChange={(e: SelectEv) => update({ due: e.target.value })} aria-label="Due date">
              {DUE_FILTERS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          ) : null}
          <Select className="w-52" value={sort} onChange={(e: SelectEv) => update({ sort: e.target.value })} aria-label="Sort">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          {filtered ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </Toolbar>

        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          {canAssign ? (
            <Button size="sm" variant="secondary" icon="users" onClick={() => setReassigning(selected)}>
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
            onRowClick={(t: Task) => nav(`/tasks/my/${encodeURIComponent(t.taskId)}`)}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filtered ? 'search' : tab === 'overdue' ? 'checkCircle' : 'listChecks'}
                title={filtered ? 'No matching tasks' : tab === 'overdue' ? 'Nothing overdue' : tab === 'mine' ? 'Nothing assigned to you' : 'No tasks in this list'}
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
              ...(canAssign ? [selectColumn<Task>(selectable, selected, setSelected, (t) => t.taskId, (t) => t.status === 'Closed')] : []),
              {
                key: 'task',
                header: 'Task',
                cell: (t: Task) => (
                  <span className="block min-w-0">
                    <span className="block max-w-[26rem] truncate font-medium text-ink" title={t.title}>
                      {t.title}
                    </span>
                    <span className="block max-w-[26rem] truncate text-[11px] text-muted tabular-nums">
                      {t.taskId}
                      {t.entityLabel ? ` · ${t.entityLabel}` : ''}
                    </span>
                    {t.expectedOutcome ? (
                      <span className="block max-w-[26rem] truncate text-[11px] text-muted" title={`Expected outcome: ${t.expectedOutcome}`}>
                        Outcome: {t.expectedOutcome}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              { key: 'who', header: 'Assignee', cell: (t: Task) => (t.assignee ? <PersonCell name={t.assignee.name} secondary={t.department} /> : <Badge tone="warning">Unassigned</Badge>) },
              { key: 'priority', header: 'Priority', cell: (t: Task) => <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge> },
              {
                key: 'sla',
                header: 'SLA',
                cell: (t: Task) => (
                  <span className="block whitespace-nowrap" title={`Due ${fmtDateTime(t.dueAt)} · target ${t.tatHours}h`}>
                    <Badge tone={slaTone(t.sla)}>{slaLine(t.sla)}</Badge>
                    <span className="mt-0.5 block text-[11px] text-muted">Due {fmtDateTime(t.dueAt)}</span>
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
              { key: 'status', header: 'Status', cell: (t: Task) => <Badge tone={STATUS_TONE[t.status]} dot>{STATUS_LABEL[t.status]}</Badge> },
              { key: 'kind', header: 'Kind', cell: (t: Task) => <span className="whitespace-nowrap text-ink-soft">{t.kind}</span> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (t: Task) =>
                  canAssign && t.status !== 'Closed' ? (
                    <Button size="sm" variant="ghost" icon="users" onClick={() => setReassigning([t.taskId])}>
                      Reassign
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
        {list.data && list.data.total > 0 ? <Pagination page={page} limit={list.data.limit || limit} total={list.data.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      <QuickCreateDialog
        open={creating}
        onClose={closeCreate}
        onCreated={() => {
          closeCreate()
          list.reload()
          mine.reload()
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
export function ReassignDialog({ ids, onClose, onDone }: { ids: string[] | null; onClose: () => void; onDone: (n: number, to: string | undefined, okIds: string[]) => void }) {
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
      open={!!ids}
      onClose={close}
      dismissible={!busy}
      title={pending && pending.length > 1 ? `Reassign ${pending.length} tasks` : `Reassign ${pending?.[0] ?? ''}`}
      description="The new assignee is notified. The original SLA is kept."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Reassign
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Assign to" htmlFor="ra-to" hint="Leave as Unassigned to send it back to the queue.">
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
          <Input id="ra-reason" placeholder="Rebalance the Verification queue" value={reason} onChange={(e: InputEv) => (setReason(e.target.value), setError(null))} />
        </Field>
      </div>
    </Modal>
  )
}
