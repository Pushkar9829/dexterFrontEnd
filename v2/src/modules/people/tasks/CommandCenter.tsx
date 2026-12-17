import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, LinkButton, PageHeader, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { useUrlFilters } from '~/lib/listState'
import { toggleIn, type SelectEv } from '../lib'
import { DEPTS, REGIONS } from './taskTypes'
import { RebalanceDialog } from './RebalanceDialog'
import { useMasterOptions } from '~/lib/masters'

// Task command centre (current /tasks/command-center): real KPIs from GET /tasks/command-center over a period,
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
const PCT_TEXT: Record<string, string> = { success: 'text-success-700', warning: 'text-warning-700', danger: 'text-danger-700' }

/** One cell of the KPI strip; a link when `to` is given. */
function Kpi({ label, value, hint, tone, to }: { label: string; value?: string | number; hint?: string; tone?: string; to?: string }) {
  const body = (
    <>
      <span className="block text-[11px] font-medium text-muted">{label}</span>
      <span className={`block text-lg leading-6 font-semibold tabular-nums ${tone ?? 'text-ink'}`}>{value ?? '—'}</span>
      {hint ? <span className="block truncate text-[11px] text-muted">{hint}</span> : null}
    </>
  )
  const cls = 'min-w-0 border-r border-b border-line px-3.5 py-2.5 last:border-r-0'
  return to ? (
    <Link to={to} className={`${cls} transition hover:bg-sunken`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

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
  const cc = useApi(() => get<CC>('/tasks/command-center', { period, departments: depts.join(',') || undefined, regions: regions.join(',') || undefined }), [period, values.departments, values.regions])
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
        {c.breaches ? <span className="ml-1 text-[11px] text-danger-700">{c.breaches} breached</span> : null}
      </span>
    ) : (
      <span className="text-subtle">—</span>
    )

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Task command centre"
        singleLine
        breadcrumbs={[{ label: 'Tasks', to: '/tasks' }]}
        actions={
          <>
            <LinkButton to="/tasks" variant="secondary" size="sm" icon="list">
              All tasks
            </LinkButton>
            {allow('Assign') ? (
              <Button variant="secondary" size="sm" icon="users" onClick={() => setRebalance(true)}>
                Reassign tasks
              </Button>
            ) : null}
            {allow('Create') ? (
              <LinkButton to="/tasks/create" size="sm" icon="plus">
                Create task
              </LinkButton>
            ) : null}
          </>
        }
      />
      {/* compact KPI strip (one row) */}
      <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded-xl border border-line bg-paper sm:grid-cols-4 xl:grid-cols-7">
        <Kpi label="Tasks in period" value={d?.total} hint={d ? `${d.open} open · ${d.closed} closed` : undefined} to="/tasks?tab=all" />
        <Kpi label="Overdue (open)" value={d?.overdueOpen} tone={d?.overdueOpen ? 'text-danger-700' : undefined} to="/tasks?tab=overdue" />
        <Kpi label="Awaiting approval" value={d?.pendingApproval} tone={d?.pendingApproval ? 'text-warning-700' : undefined} to="/tasks?tab=approval" />
        <Kpi label="Waiting / blocked" value={d?.blocked} tone={d?.blocked ? 'text-danger-700' : undefined} to="/tasks?tab=blocked" />
        <Kpi label="Completion" value={d ? `${d.completionPct}%` : undefined} />
        <Kpi label="SLA compliance" value={d ? `${d.slaCompliancePct}%` : undefined} tone={d ? PCT_TEXT[pctTone(d.slaCompliancePct)] : undefined} />
        <Kpi label="Average TAT" value={d ? `${d.avgTatHours}h` : undefined} hint="Closed tasks" />
      </div>

      <Card className="flex flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:shrink-0">
          <Select className="w-40" value={period} onChange={(e: SelectEv) => update({ period: e.target.value === 'month' ? '' : e.target.value })} aria-label="Period">
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
          <Select className="w-44" value="" onChange={(e: SelectEv) => e.target.value && update({ departments: toggleIn(depts, e.target.value).join(',') })} aria-label="Add department">
            <option value="">Departments…</option>
            {deptOpts.map(({ value: x, label }) => (
              <option key={x} value={x}>
                {depts.includes(x) ? `✓ ${label}` : label}
              </option>
            ))}
          </Select>
          <Select className="w-40" value="" onChange={(e: SelectEv) => e.target.value && update({ regions: toggleIn(regions, e.target.value).join(',') })} aria-label="Add region">
            <option value="">Regions…</option>
            {REGIONS.map((x) => (
              <option key={x} value={x}>
                {regions.includes(x) ? `✓ ${x}` : x}
              </option>
            ))}
          </Select>
          {[...depts, ...regions].map((x) => (
            <Badge key={x} tone="brand">
              {x}
            </Badge>
          ))}
          {depts.length || regions.length ? (
            <Button variant="ghost" size="sm" icon="x" onClick={() => update({ departments: '', regions: '' })}>
              Clear
            </Button>
          ) : null}
          <span className="ml-auto text-[12px] whitespace-nowrap text-muted">Closed / total per cell</span>
        </div>
        {cc.error && !d ? (
          <ErrorState message={cc.error} onRetry={cc.reload} />
        ) : (
          <DataTable
            rows={rows}
            rowKey={(r: Row) => r.dept}
            loading={cc.loading && !d}
            minWidth={760}
            empty={<EmptyState icon="chart" title="No tasks in this period" />}
            columns={[
              { key: 'dept', header: 'Department', cell: (r: Row) => <Link className="font-medium text-ink hover:text-brand-700" to={`/tasks?tab=all&department=${encodeURIComponent(r.dept)}`}>{r.dept}</Link> },
              ...shownRegions.map((reg) => ({ key: reg, header: reg, cell: (r: Row) => cellView(r.byRegion[reg]) })),
              { key: 'done', header: 'Completion', align: 'right', cell: (r: Row) => <span className="tabular-nums">{Math.round((r.closed / r.total) * 100)}%</span> },
              {
                key: 'sla',
                header: 'SLA kept',
                align: 'right',
                cell: (r: Row) => {
                  const p = Math.round(((r.total - r.breaches) / r.total) * 100)
                  return <Badge tone={pctTone(p)}>{p}%</Badge>
                },
              },
              { key: 'tat', header: 'Avg TAT', align: 'right', cell: (r: Row) => <span className="tabular-nums text-ink-soft">{r.closed ? `${r.tat.toFixed(1)}h` : '—'}</span> },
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
                <Link to={`/tasks?tab=blocked&department=${encodeURIComponent(b.department)}`} className="w-32 shrink-0 text-[13px] font-medium text-ink hover:text-brand-700">
                  {b.department}
                </Link>
                <Badge tone="danger">{b.count} blocked</Badge>
                <span className="flex flex-wrap gap-1.5">
                  {b.tasks.map((id) => (
                    <Link key={id} to={`/tasks/my/${encodeURIComponent(id)}`} className="text-[12px] text-brand-700 tabular-nums hover:underline">
                      {id}
                    </Link>
                  ))}
                  {b.count > b.tasks.length ? <span className="text-[12px] text-muted">+{b.count - b.tasks.length} more</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-[13px] text-muted">{d ? 'Nothing is blocked.' : '—'}</p>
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
