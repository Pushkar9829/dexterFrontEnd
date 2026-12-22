import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  CardHeader,
  Choice,
  DataTable,
  EmptyState,
  ErrorState,
  LinkButton,
  PageHeader,
  Select,
  StatCard,
} from '@/ds/ui'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useToast } from '@/ds/useToast'
import { TasksViewSwitch } from './TasksViewSwitch'
import { useApi } from '@/lib/useApi'
import { useUrlFilters } from '@/lib/listState'
import { toggleIn, type SelectEv } from '../lib'
import { DEPTS, REGIONS } from './taskTypes'
import { RebalanceDialog } from './RebalanceDialog'
import { useMasterOptions } from '@/lib/masters'

// Task command centre (/communication-hub/team-tasks/command-center): real KPIs from GET /tasks/command-center over a period,
// filtered by departments and regions; department × region matrix and blockers by department.

type Cell = { dept: string; region: string; total: number; closed: number; breaches: number; tatSumHours: number }
type CC = {
  total: number
  closed: number
  open: number
  overdueOpen: number
  pendingApproval: number
  blocked: number
  completionPct: number
  slaCompliancePct: number
  avgTatHours: number
  cells: Cell[]
  blockers: { department: string; count: number; tasks: string[] }[]
}
type Row = { dept: string; byRegion: Record<string, Cell | undefined>; total: number; closed: number; breaches: number; tat: number }

const PERIODS = [
  { value: 'month', label: 'Last 30 days' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'today', label: 'Last 24 hours' },
]
const csv = (v?: string) => (v ? v.split(',').filter(Boolean) : [])
const pctTone = (p: number) => (p >= 90 ? 'success' : p >= 75 ? 'warning' : 'danger')

export default function CommandCenter() {
  // Masters: departments are the admin-editable 'departments' list (DEPTS = fallback)
  const deptOpts = useMasterOptions('departments', { fallback: DEPTS }).options
  const allow = useCanIn('Tasks')
  const toast = useToast()
  const [rebalance, setRebalance] = useState(false)
  const { values, update } = useUrlFilters(['period', 'departments', 'regions'] as const)
  const period = values.period || 'month'
  const depts = csv(values.departments)
  const regions = csv(values.regions)
  const cc = useApi(
    () => get<CC>('/tasks/command-center', { period, departments: depts.join(',') || undefined, regions: regions.join(',') || undefined }),
    [period, values.departments, values.regions],
  )
  const d = cc.data

  const shownRegions = regions.length ? REGIONS.filter((r) => regions.includes(r)) : REGIONS
  // rows: the master's active departments (or the picked ones), plus any department the server reports cells for
  const allDepts = [...new Set([...deptOpts.map((o) => o.value), ...(d?.cells ?? []).map((c) => c.dept)])]
  const rows: Row[] = (depts.length ? allDepts.filter((x) => depts.includes(x)) : allDepts)
    .map((dept) => {
      const mine = (d?.cells ?? []).filter((c) => c.dept === dept)
      const closed = mine.reduce((s, c) => s + c.closed, 0)
      return {
        dept,
        byRegion: Object.fromEntries(mine.map((c) => [c.region, c])),
        total: mine.reduce((s, c) => s + c.total, 0),
        closed,
        breaches: mine.reduce((s, c) => s + c.breaches, 0),
        tat: closed ? mine.reduce((s, c) => s + c.tatSumHours, 0) / closed : 0,
      }
    })
    .filter((r) => r.total)

  const cellView = (c?: Cell) =>
    c ? (
      <span className="block tabular-nums">
        <span className="text-ink">
          {c.closed}/{c.total}
        </span>
        {c.breaches ? <span className="ml-1 text-caption text-danger-700">{c.breaches} breached</span> : null}
      </span>
    ) : (
      <span className="text-subtle">—</span>
    )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title="Task command centre"
        singleLine
        breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]}
        actions={
          <>
            <TasksViewSwitch />
            {allow('Assign') ? (
              <Button variant="edit-outline" size="sm" icon="users" onClick={() => setRebalance(true)}>
                Reassign tasks
              </Button>
            ) : null}
            {allow('Create') ? (
              <LinkButton to="/communication-hub/team-tasks/create" size="sm" icon="plus">
                Add task
              </LinkButton>
            ) : null}
          </>
        }
      />
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <StatCard
          label="Tasks in period"
          value={d?.total}
          hint={d ? `${d.open} open · ${d.closed} closed` : undefined}
          to="/communication-hub/team-tasks?tab=all"
        />
        <StatCard
          label="Overdue (open)"
          value={d?.overdueOpen}
          valueTone={d?.overdueOpen ? 'danger' : undefined}
          to="/communication-hub/team-tasks?tab=overdue"
        />
        <StatCard
          label="Awaiting approval"
          value={d?.pendingApproval}
          valueTone={d?.pendingApproval ? 'warning' : undefined}
          to="/communication-hub/team-tasks?tab=approval"
        />
        <StatCard
          label="Waiting / blocked"
          value={d?.blocked}
          valueTone={d?.blocked ? 'danger' : undefined}
          to="/communication-hub/team-tasks?tab=blocked"
        />
        <StatCard label="Completion" value={d ? `${d.completionPct}%` : undefined} />
        <StatCard
          label="SLA compliance"
          value={d ? `${d.slaCompliancePct}%` : undefined}
          valueTone={d ? pctTone(d.slaCompliancePct) : undefined}
        />
        <StatCard label="Average TAT" value={d ? `${d.avgTatHours}h` : undefined} hint="Closed tasks" />
      </div>

      <Card className="flex flex-col">
        <ListBar
          count={d ? rows.length : null}
          noun={['department', 'departments']}
          note="closed / total per cell"
          view={
            <Select
              className="w-40! shrink-0"
              value={period}
              onChange={(e: SelectEv) => update({ period: e.target.value === 'month' ? '' : e.target.value })}
              aria-label="Period"
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          }
        >
          <FiltersButton count={depts.length + regions.length} onReset={() => update({ departments: '', regions: '' })}>
            <FilterField label="Departments">
              <div className="flex flex-wrap gap-1.5">
                {deptOpts.map(({ value: x, label }) => (
                  <Choice key={x} checked={depts.includes(x)} onChange={() => update({ departments: toggleIn(depts, x).join(',') })}>
                    {label}
                  </Choice>
                ))}
              </div>
            </FilterField>
            <FilterField label="Regions">
              <div className="flex flex-wrap gap-1.5">
                {REGIONS.map((x) => (
                  <Choice key={x} checked={regions.includes(x)} onChange={() => update({ regions: toggleIn(regions, x).join(',') })}>
                    {x}
                  </Choice>
                ))}
              </div>
            </FilterField>
          </FiltersButton>
        </ListBar>
        {cc.error && !d ? (
          <ErrorState message={cc.error} onRetry={cc.reload} />
        ) : (
          <DataTable
            rows={rows}
            rowKey={(r: Row) => r.dept}
            loading={cc.loading && !d}
            numberFrom={0}
            minWidth={760}
            empty={<EmptyState icon="chart" title="No tasks in this period" />}
            columns={[
              {
                key: 'dept',
                header: 'Department',
                cell: (r: Row) => (
                  <Link
                    className="font-medium text-ink hover:text-brand-700"
                    to={`/communication-hub/team-tasks?tab=all&department=${encodeURIComponent(r.dept)}`}
                  >
                    {r.dept}
                  </Link>
                ),
              },
              ...shownRegions.map((reg) => ({ key: reg, header: reg, cell: (r: Row) => cellView(r.byRegion[reg]) })),
              {
                key: 'done',
                header: 'Completion',
                align: 'right',
                cell: (r: Row) => <span className="tabular-nums">{Math.round((r.closed / r.total) * 100)}%</span>,
              },
              {
                key: 'sla',
                header: 'SLA kept',
                align: 'right',
                cell: (r: Row) => {
                  const p = Math.round(((r.total - r.breaches) / r.total) * 100)
                  return <Badge tone={pctTone(p)}>{p}%</Badge>
                },
              },
              {
                key: 'tat',
                header: 'Avg TAT',
                align: 'right',
                cell: (r: Row) => <span className="tabular-nums text-ink-soft">{r.closed ? `${r.tat.toFixed(1)}h` : '—'}</span>,
              },
            ]}
          />
        )}
      </Card>

      <Card>
        <CardHeader title="Blockers by department" description="All tasks currently waiting or blocked" icon="alertTriangle" />
        {d?.blockers.length ? (
          <ul className="divide-y divide-line">
            {d.blockers.map((b) => (
              <li key={b.department} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <Link
                  to={`/communication-hub/team-tasks?tab=blocked&department=${encodeURIComponent(b.department)}`}
                  className="w-32 shrink-0 text-body font-medium text-ink hover:text-brand-700"
                >
                  {b.department}
                </Link>
                <Badge tone="danger">{b.count} blocked</Badge>
                <span className="flex flex-wrap gap-1.5">
                  {b.tasks.map((id) => (
                    <Link
                      key={id}
                      to={`/communication-hub/team-tasks/my/${encodeURIComponent(id)}`}
                      className="text-label text-brand-700 tabular-nums hover:underline"
                    >
                      {id}
                    </Link>
                  ))}
                  {b.count > b.tasks.length ? <span className="text-label text-muted">+{b.count - b.tasks.length} more</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-body text-muted">{d ? 'Nothing is blocked.' : '—'}</p>
        )}
      </Card>
      <RebalanceDialog
        open={rebalance}
        onClose={() => setRebalance(false)}
        onDone={(n) => {
          toast.success(`${n} task${n === 1 ? '' : 's'} reassigned`, 'The new assignees are notified. SLAs are unchanged.')
          cc.reload()
        }}
      />
    </div>
  )
}
