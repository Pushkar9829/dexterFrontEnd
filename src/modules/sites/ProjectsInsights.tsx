// Projects › Insights (v2). Replaces the current register's summary tiles, the Projects hub counts, KPIs, the six
// charts and the Dexter AI overview. Every count, slice and bar opens the v2 Projects list with that filter, so the
// list stays the single place to act on sites.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LIFECYCLES, LIFECYCLE_MEANING, PENDING_CATEGORIES, type Lifecycle } from '@/data/projects'
import { useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { AiProjectOverview } from './projects/AiProjectOverview'
import { Bars, Donut, Trend } from './projects/bands'
import { lifecycleSlices, pctTxt } from './projects/format'
import {
  computeKpis,
  employeePerf,
  franchisePerf,
  lifecycleCounts,
  monthlyCompletion,
  pendingCounts,
  taskAging,
  useSiteMasterData,
} from './projects/metrics'
import { CRISP_SCOPE, Card, CardHeader, LinkButton, Loading, PageHeader, Select, StatCard } from '@/ds/ui'
import { fmtDay } from '@/lib/format'
import { useAiSummary } from '@/data/siteInstallation'
import { apiEnabled } from '@/lib/api'
import { Stat } from '@/ds/kit'
import { useReportMode } from '@/lib/useReportMode'
import { useSitesReady, withReport } from './lib'

export default function ProjectsInsights() {
  const navigate = useNavigate()
  const role = useRole()
  const { isReport } = useReportMode()
  const link = (to: string) => withReport(to, isReport)
  const { rows, installs, tasks } = useSiteMasterData()
  const sitesLoading = useSitesReady()
  const counts = useMemo(() => lifecycleCounts(rows), [rows])
  // KPI reporting period (Site spec §9.2): installation KPIs count records started, submitted or approved in the period.
  const [days, setDays] = useState(90)
  const [trendBy, setTrendBy] = useState<'month' | 'quarter'>('month')
  const fromIso = useMemo(() => new Date(Date.now() - days * 86400_000).toISOString(), [days])
  const periodInstalls = useMemo(
    () => installs.filter((r) => [r.startedAt, r.submittedAt, r.approvedAt].some((d) => d && d >= fromIso)),
    [installs, fromIso],
  )
  const kpi = useMemo(() => computeKpis(rows, periodInstalls, tasks), [rows, periodInstalls, tasks])
  const server = useAiSummary(days, { log: false })
  const sk = apiEnabled ? server.data?.kpis : undefined
  const periodLabel = `Last ${days} days · ${new Date(fromIso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} to today`
  const running = installs.filter((r) => r.status !== 'Approved').length
  const awaiting = installs.filter((r) => r.status === 'Pending Admin Approval').length
  const charts = useMemo(() => {
    const frp = franchisePerf(rows, installs)
      .sort((a, b) => b.sites - a.sites)
      .slice(0, 8)
    const pc = pendingCounts(rows)
    return {
      monthly: monthlyCompletion(rows),
      quarterly: quarterlyCompletion(rows),
      fr: frp.map((x) => ({
        name: x.name.length > 18 ? `${x.name.slice(0, 17)}…` : x.name,
        full: x.name,
        Completed: x.completed,
        Incomplete: x.incomplete,
        Other: x.sites - x.completed - x.incomplete,
      })),
      emp: employeePerf(rows).map((e) => ({ name: e.name, Assigned: e.assigned, Completed: e.completed })),
      aging: taskAging(tasks),
      pending: PENDING_CATEGORIES.map((c) => ({ name: c.replace(' – Incomplete', ''), full: c, Sites: pc[c] })),
    }
  }, [rows, installs, tasks])

  /** Opens the Projects list with these filters ("all" tab unless a status is given). */
  const drill = (params: Record<string, string>) => {
    const n = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => v && n.set(k, v))
    if (isReport) n.set('source', 'report')
    navigate(`/projects/active${n.toString() ? `?${n}` : ''}`)
  }
  const installBlocked = Boolean(routeGate('/projects/installation', role))

  if (sitesLoading && !rows.length) return <Loading label="Loading projects…" />

  return (
    <div data-crisp-page className={`space-y-4 pb-6 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Project insights"
        breadcrumbs={[{ label: 'Projects', to: link('/projects/active') }, { label: 'Insights' }]}
        actions={
          <>
            <LinkButton to={link('/projects/active')} variant="brand-outline" size="sm" icon="folder">
              Projects
            </LinkButton>
            {!installBlocked ? (
              <LinkButton to={link('/projects/installation')} variant="brand-outline" size="sm" icon="wrench">
                Site installation
              </LinkButton>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="All sites"
          value={rows.length.toLocaleString('en-IN')}
          hint="Project Site Register"
          to={link('/projects/active')}
        />
        {LIFECYCLES.map((l: Lifecycle) => (
          <StatCard
            key={l}
            label={l}
            value={counts[l].toLocaleString('en-IN')}
            hint={LIFECYCLE_MEANING[l]}
            to={link(
              l === 'Closed' || l === 'Archived' ? `/projects/other?status=${l}` : `/projects/active?status=${encodeURIComponent(l)}`,
            )}
          />
        ))}
        {!installBlocked ? (
          <>
            <StatCard
              label="Installations running"
              value={running.toLocaleString('en-IN')}
              hint="Not yet approved"
              to={link('/projects/installation')}
            />
            <StatCard
              label="Awaiting Admin approval"
              value={awaiting.toLocaleString('en-IN')}
              hint="Installations submitted for approval"
              tone="violet"
              to={link('/projects/installation?status=Pending%20Admin%20Approval')}
            />
          </>
        ) : null}
      </div>

      <AiProjectOverview rows={rows} installs={installs} tasks={tasks} onDrill={drill} defaultOpen />

      <Card>
        <CardHeader
          title="Key performance indicators"
          description={`${periodLabel} · Live · Site Master, Site installation and Task management · N/A items are left out of the totals`}
          action={
            <Select
              className="w-40"
              value={String(days)}
              onChange={(e: { target: { value: string } }) => setDays(Number(e.target.value))}
              aria-label="Reporting period"
            >
              {[30, 90, 180, 365].map((d) => (
                <option key={d} value={d}>
                  {d === 365 ? 'Last 12 months' : `Last ${d} days`}
                </option>
              ))}
            </Select>
          }
        />
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 xl:grid-cols-7">
          <Stat
            label="Site completion"
            value={pctTxt(kpi.siteCompletion.n, kpi.siteCompletion.d)}
            hint={`${kpi.siteCompletion.n} of ${kpi.siteCompletion.d} eligible`}
          />
          <Stat
            label="Installation completion"
            value={pctTxt(kpi.installCompletion.n, kpi.installCompletion.d)}
            hint={`${kpi.installCompletion.n} of ${kpi.installCompletion.d} items`}
          />
          <Stat
            label="Approval time"
            value={Number.isNaN(kpi.approvalTatHrs) ? 'N/A' : `${Math.round(kpi.approvalTatHrs)} h`}
            hint="Submission to Admin approval"
          />
          <Stat
            label="Avg installation time"
            value={Number.isNaN(kpi.avgInstallTatDays) ? 'N/A' : `${Math.round(kpi.avgInstallTatDays)} d`}
            hint="Start to approval"
          />
          <Stat
            label="Overdue tasks"
            value={String(kpi.overdueTasks)}
            hint="Open past the due date"
            className={kpi.overdueTasks > 0 ? 'border-danger-600' : ''}
          />
          <Stat
            label="Rejection rate"
            value={pctTxt(kpi.rejection.n, kpi.rejection.d)}
            hint={`${kpi.rejection.n} of ${kpi.rejection.d} reviewed`}
          />
          <Stat
            label="Employee completion"
            value={pctTxt(kpi.employeeCompletion.n, kpi.employeeCompletion.d)}
            hint="Completed of assigned sites"
          />
        </div>
        {sk ? (
          <div className="grid grid-cols-2 gap-2 border-t border-line p-4 sm:grid-cols-4">
            <Stat
              label="Installations completed"
              value={String(sk.completedInPeriod)}
              hint={`First Admin approval in the period (${fmtDay(server.data?.period.from)} to ${fmtDay(server.data?.period.to)})`}
            />
            <Stat label="Installations started" value={String(sk.startedInPeriod)} hint="Started in the period" />
            <Stat
              label="Approval time (server)"
              value={sk.approvalTatDays == null ? 'N/A' : `${sk.approvalTatDays} d`}
              hint="Submission to approval, in the period"
            />
            <Stat
              label="Rejection rate (server)"
              value={sk.rejectionRatePct == null ? 'N/A' : `${sk.rejectionRatePct}%`}
              hint="Admin decisions in the period"
            />
          </div>
        ) : null}
      </Card>

      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        <ChartBox title="Site lifecycle" sub="Click a slice to open those sites">
          <Donut data={lifecycleSlices(counts)} onPick={(n) => drill({ status: n })} />
        </ChartBox>
        <ChartBox
          title={trendBy === 'month' ? 'Sites completed per month' : 'Sites completed per quarter'}
          sub={trendBy === 'month' ? 'Last 12 months · click a point' : 'Last 8 quarters'}
          actions={
            <Select
              className="w-32"
              value={trendBy}
              onChange={(e: { target: { value: string } }) => setTrendBy(e.target.value as 'month' | 'quarter')}
              aria-label="Trend period"
            >
              <option value="month">Monthly</option>
              <option value="quarter">Quarterly</option>
            </Select>
          }
        >
          {trendBy === 'month' ? (
            <Trend data={charts.monthly} onPick={(k) => drill({ status: 'Completed', month: k })} />
          ) : (
            <Trend data={charts.quarterly} />
          )}
        </ChartBox>
        <ChartBox title="Pending modules" sub="Sites per pending module · click a bar">
          <Bars
            data={charts.pending}
            series={[{ key: 'Sites', label: 'Sites', color: '#f59e0b' }]}
            horizontal
            onPick={(n) => drill({ pending: charts.pending.find((p) => p.name === n)?.full ?? '' })}
          />
        </ChartBox>
        <ChartBox title="Franchise performance" sub="Top franchises by sites · click a bar">
          <Bars
            data={charts.fr}
            series={[
              { key: 'Completed', label: 'Completed', color: '#10b981', stack: 'a' },
              { key: 'Incomplete', label: 'Incomplete', color: '#f59e0b', stack: 'a' },
              { key: 'Other', label: 'Active / pipeline', color: '#93c5fd', stack: 'a' },
            ]}
            onPick={(n) => drill({ fr: charts.fr.find((x) => x.name === n)?.full ?? '' })}
          />
        </ChartBox>
        <ChartBox title="Employee performance" sub="Assigned and completed sites · click a bar">
          <Bars
            data={charts.emp}
            series={[
              { key: 'Assigned', label: 'Assigned', color: '#1e3f95' },
              { key: 'Completed', label: 'Completed', color: '#10b981' },
            ]}
            onPick={(n) => drill({ exec: n })}
          />
        </ChartBox>
        <ChartBox title="Open task age" sub="Open project and installation tasks by age in days · click a bar">
          <Bars
            data={charts.aging}
            series={[
              { key: 'Site Installation', label: 'Site installation', color: '#7c3aed', stack: 'a' },
              { key: 'Projects', label: 'Projects', color: '#0ea5e9', stack: 'a' },
            ]}
            onPick={(n) => drill({ aging: n })}
          />
        </ChartBox>
      </div>
    </div>
  )
}

/** Sites completed per calendar quarter, last 8 quarters (Site spec §9.2 quarterly trend). */
function quarterlyCompletion(rows: { completedOn?: string }[]) {
  const now = new Date()
  const qs = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (7 - i) * 3, 1)
    const q = Math.floor(d.getMonth() / 3) + 1
    return { key: `${d.getFullYear()}-Q${q}`, name: `Q${q} ${String(d.getFullYear()).slice(2)}`, value: 0 }
  })
  rows.forEach((r) => {
    if (!r.completedOn) return
    const d = new Date(r.completedOn)
    const k = `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`
    const q = qs.find((x) => x.key === k)
    if (q) q.value++
  })
  return qs
}

function ChartBox({ title, sub, actions, children }: { title: string; sub: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={sub} action={actions} />
      <div className="h-[236px] p-4">{children}</div>
    </Card>
  )
}
