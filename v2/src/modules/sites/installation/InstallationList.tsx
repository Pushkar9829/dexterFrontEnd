// Projects › Site installation list (v2 of pages/projects/SiteInstallationList), at /projects/installation.
// Only eligible running / in-progress records are listed; approved records and sites closed / archived in the Site
// Master move to History (?history=1, or ?history=all for both). Every filter, tile and chart drill-down lives in the URL
// (q, fr, status, stage, st, approval, exec, history, item, aging) and report mode (?source=report) is kept.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { can, usePerms, useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { STAGES, INSTALL_STATUSES, currentStage, exportInstallations, installCompletion, canInstall, useInstallAccess, isDone, isNA, isRunning, stageState, type InstallRecord, type StageKey } from '@/data/siteInstallation'
import type { SiteMasterRow } from '@/data/projects'
import { Bars, Donut } from '@/pages/projects/bands'
import { AGING, agingOf, fmtD, isOpenTask, pctTxt, todayIso, type AgingBucket } from '@/pages/projects/format'
import { approvalSplit, computeKpis, equipmentStatus, pendingReviewCount, rejectedPhotoCount, stageProgress, useSiteMasterData } from '@/pages/projects/metrics'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, LinkButton, PageHeader, Pagination, SearchInput, Select, StatCard } from '~/ds/ui'
import { Stat } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { FilterChip, Progress, toneOf, withReport } from '../lib'

type Item = { r: InstallRecord; row?: SiteMasterRow; running: boolean }
const KEYS = ['q', 'fr', 'status', 'stage', 'st', 'approval', 'exec', 'history', 'item', 'aging'] as const
type Key = (typeof KEYS)[number]
const LABEL: Record<Key, string> = { q: 'Search', fr: 'Franchise', status: 'Status', stage: 'Stage', st: 'Stage state', approval: 'Approval', exec: 'Executive', history: 'Records', item: 'Equipment', aging: 'Task age' }
type Ev = { target: { value: string } }

export default function InstallationList() {
  useRole()
  usePerms()
  const toast = useToast()
  const { isReport } = useReportMode()
  const link = (to: string) => withReport(to, isReport)
  const [sp, setSp] = useSearchParams()
  const { rows, installs, tasks } = useSiteMasterData()
  useInstallAccess()
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(25)
  const f = (k: Key) => sp.get(k) ?? ''
  /** One URL update per change (keeps the other params, incl. source=report). */
  const setF = (k: Key, v: string) => {
    setPage(1)
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    setSp(n, { replace: true })
  }
  /** Replace all filters (tiles, charts, Clear) — keeps only report mode. */
  const drill = (params: Partial<Record<Key, string>>) => {
    setPage(1)
    const n = new URLSearchParams()
    const src = sp.get('source')
    if (src) n.set('source', src)
    Object.entries(params).forEach(([k, v]) => v && n.set(k, v))
    setSp(n)
  }

  const items = useMemo<Item[]>(() => {
    const byId = new Map(rows.map((x) => [x.site.siteId, x]))
    return installs.map((r) => {
      const row = byId.get(r.siteId)
      const siteClosed = row?.lifecycle === 'Closed' || row?.lifecycle === 'Archived'
      return { r, row, running: isRunning(r) && !siteClosed }
    })
  }, [rows, installs])

  const history = f('history') // '' running · '1' history · 'all'
  const q = f('q').toLowerCase(), fr = f('fr'), status = f('status'), stage = f('stage') as StageKey | '', st = f('st'), approval = f('approval'), exec = f('exec'), item = f('item'), aging = f('aging')
  const scope = useMemo(() => items.filter((x) => (history === 'all' ? true : history === '1' ? !x.running : x.running)), [items, history])
  const filtered = useMemo(() => {
    const agingIds = aging ? new Set(tasks.filter((t) => t.module === 'Site Installation' && isOpenTask(t) && agingOf(t) === aging).map((t) => t.refId)) : null
    return scope.filter(({ r, row }) => {
      if (q && !(r.siteId.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || (row?.p.loiNumber ?? '').toLowerCase().includes(q))) return false
      if (fr && row?.frName !== fr) return false
      if (status && r.status !== status) return false
      if (approval && r.approval !== approval) return false
      if (exec && r.executive !== exec && r.crmExecutive !== exec) return false
      if (stage) {
        if (st) {
          const s = stageState(r, stage)
          if (st === 'Complete' ? s !== 'Complete' : st === 'Correction' ? s !== 'Correction' : s === 'Complete' || s === 'Correction') return false
        } else if (currentStage(r).key !== stage) return false
      }
      if (item) {
        const e = r.equipment[item]
        if (!e || isNA(e.status) || (st === 'Done' ? !isDone(e.status) : isDone(e.status))) return false
      }
      if (agingIds && !agingIds.has(r.id)) return false
      return true
    })
  }, [scope, q, fr, status, approval, exec, stage, st, item, aging, tasks])

  const recs = useMemo(() => scope.map((x) => x.r), [scope])
  const charts = useMemo(() => {
    const ap = approvalSplit(recs)
    const instTasks = tasks.filter((t) => t.module === 'Site Installation' && isOpenTask(t))
    return {
      stages: stageProgress(recs),
      approval: [
        { name: 'Pending', value: ap.Pending, color: '#7c3aed' },
        { name: 'Approved', value: ap.Approved, color: '#10b981' },
        { name: 'Rejected', value: ap.Rejected, color: '#ef4444' },
        { name: 'Not Submitted', value: ap['Not Submitted'], color: '#cbd5e1' },
      ],
      equipment: equipmentStatus(recs).map((e) => ({ ...e, name: e.name.length > 16 ? `${e.name.slice(0, 15)}…` : e.name, full: e.name })),
      aging: AGING.map((b) => ({ name: b, Tasks: instTasks.filter((t) => agingOf(t) === b).length })),
    }
  }, [recs, tasks])
  const kpi = useMemo(() => computeKpis([], installs, tasks), [installs, tasks])
  const count = (s: string) => items.filter((x) => x.running && x.r.status === s).length
  const opts = useMemo(() => {
    const u = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort()
    return { fr: u(items.map((x) => x.row?.frName)), exec: u(items.flatMap((x) => [x.r.executive, x.r.crmExecutive])) }
  }, [items])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const cur = Math.min(page, pages)
  const pageRows = filtered.slice((cur - 1) * size, cur * size)
  const active = KEYS.filter((k) => f(k) && k !== 'history')
  const canStart = !isReport && canInstall('Start')

  const tile = (label: string, value: number, hint: string, on: boolean, go: () => void, tone?: string) => (
    <button type="button" onClick={go} className={`rounded-lg text-left ring-brand-500 ${on ? 'ring-2' : ''}`} aria-pressed={on}>
      <StatCard label={label} value={value.toLocaleString('en-IN')} hint={hint} tone={tone} />
    </button>
  )
  const select = (label: string, key: Key, options: string[], all = 'All', value = f(key)) => (
    <Field label={label} className="min-w-[150px] flex-1">
      <Select value={value} onChange={(e: Ev) => setF(key, e.target.value)} aria-label={label}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    </Field>
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Site installation"
        breadcrumbs={[{ label: 'Projects', to: link('/projects/active') }, { label: 'Site installation' }]}
        actions={
          <>
            <LinkButton to={link('/projects/ai-overview')} variant="secondary" icon="chart">
              Insights
            </LinkButton>
            {can('Export') ? (
              <Button
                variant="secondary"
                icon="download"
                onClick={() => {
                  exportInstallations(filtered.map(({ r, row }) => ({ r, franchise: row?.frName ?? r.frId, location: row?.location ?? '', model: row?.model ?? '' })), `site-installation-${todayIso()}`)
                  toast.success(`${filtered.length} installation record(s) exported`)
                }}
              >
                Download
              </Button>
            ) : null}
            {canStart ? (
              <LinkButton to="/projects/installation/new" icon="plus">
                New site installation
              </LinkButton>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 max-w-3xl text-[13px] text-muted">Readiness, equipment installation, operational activation, documentation and final approval — one workflow shared with the franchise mobile app. Only running records are listed; completed, closed and archived records are under History.</p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tile('Running installations', items.filter((x) => x.running).length, 'Eligible in-progress records', !history && !status, () => drill({}))}
        {tile('Awaiting CRM verification', count('Submitted by Franchise'), 'Franchise submitted', status === 'Submitted by Franchise', () => drill({ status: 'Submitted by Franchise' }), 'info')}
        {tile('Correction requested', count('Correction Requested'), 'With franchise', status === 'Correction Requested', () => drill({ status: 'Correction Requested' }), 'warning')}
        {tile('Pending Admin approval', count('Pending Admin Approval'), 'Verified by CRM', status === 'Pending Admin Approval', () => drill({ status: 'Pending Admin Approval' }), 'violet')}
        {tile('Rejected by Admin', count('Rejected by Admin'), 'CRM correction task', status === 'Rejected by Admin', () => drill({ status: 'Rejected by Admin' }), 'warning')}
        {tile('Approved (history)', items.filter((x) => x.r.status === 'Approved').length, 'Locked & synced to Site Master', history === '1', () => drill({ history: '1' }), 'success')}
      </div>

      <Card>
        <CardHeader title="Key performance indicators" description="Running and history records · N/A items are left out" />
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
          <Stat label="Installation completion" value={pctTxt(kpi.installCompletion.n, kpi.installCompletion.d)} hint="Completed mandatory ÷ applicable items (N/A excluded)" />
          <Stat label="Approval time" value={Number.isNaN(kpi.approvalTatHrs) ? 'N/A' : `${Math.round(kpi.approvalTatHrs)} h`} hint="Admin approval − final submission" />
          <Stat label="Average installation time" value={Number.isNaN(kpi.avgInstallTatDays) ? 'N/A' : `${Math.round(kpi.avgInstallTatDays)} days`} hint="Approval − installation start" />
          <Stat label="Rejection rate" value={pctTxt(kpi.rejection.n, kpi.rejection.d)} hint="Rejected ÷ reviewed photos + Admin decisions" />
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <ChartBox title="Installation stage progress" sub="Stage-wise completion · click a bar segment to open the list">
          <Bars
            data={charts.stages}
            horizontal
            series={[
              { key: 'Complete', label: 'Complete', color: '#10b981', stack: 'a' },
              { key: 'Pending', label: 'Pending', color: '#93c5fd', stack: 'a' },
              { key: 'Correction', label: 'Correction', color: '#f59e0b', stack: 'a' },
            ]}
            onPick={(name, series) => {
              const s = STAGES.find((x) => x.label === name)
              if (s) drill({ stage: s.key, st: series, history })
            }}
          />
        </ChartBox>
        <ChartBox title="Approval status" sub="Admin approval split · click a slice">
          <Donut data={charts.approval} onPick={(n) => drill({ approval: n, history: n === 'Approved' ? 'all' : history })} />
        </ChartBox>
        <ChartBox title="Equipment status" sub="Asset-wise installation status · click a bar">
          <Bars
            data={charts.equipment}
            series={[
              { key: 'Done', label: 'Done / Installed / Delivered', color: '#10b981', stack: 'a' },
              { key: 'Pending', label: 'Pending', color: '#f59e0b', stack: 'a' },
            ]}
            onPick={(name, series) => {
              const e = charts.equipment.find((x) => x.name === name)
              if (e) drill({ item: e.key, st: series, history })
            }}
          />
        </ChartBox>
        <ChartBox title="Pending task aging" sub="Open installation tasks by age (days) · click a bar">
          <Bars data={charts.aging} series={[{ key: 'Tasks', label: 'Open tasks', color: '#7c3aed' }]} onPick={(n) => drill({ aging: n as AgingBucket, history: 'all' })} />
        </ChartBox>
      </div>

      <Card className="flex flex-col overflow-hidden">
        <CardHeader title={history === '1' ? 'History — approved / closed / archived' : history === 'all' ? 'All installation records' : 'Running installations'} description={`${filtered.length} record(s)`} />
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">
          <Field label="Site / LOI / installation ID" className="min-w-[220px] flex-1">
            <SearchInput value={f('q')} onChange={(v: string) => setF('q', v)} placeholder="Search" aria-label="Site, LOI or installation ID" />
          </Field>
          {select('Franchise', 'fr', opts.fr)}
          {select('Workflow status', 'status', INSTALL_STATUSES)}
          {select('Current stage', 'stage', STAGES.map((s) => s.key), 'All', st ? '' : stage)}
          {select('Admin approval', 'approval', ['Not Submitted', 'Pending', 'Approved', 'Rejected'])}
          {select('Executive / CRM', 'exec', opts.exec)}
          <Field label="Records" className="min-w-[170px] flex-1">
            <Select value={history} onChange={(e: Ev) => setF('history', e.target.value)} aria-label="Records">
              <option value="">Running (in progress)</option>
              <option value="1">History (approved / closed / archived)</option>
              <option value="all">All (running + history)</option>
            </Select>
          </Field>
        </div>
        {active.length ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
            {active.map((k) => (
              <FilterChip key={k} label={`${LABEL[k]}: ${f(k)}`} onClear={() => setF(k, '')} />
            ))}
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => drill({ history })}>
              Clear
            </Button>
          </div>
        ) : null}
        <DataTable
          minWidth={1240}
          rows={pageRows}
          rowKey={(x: Item) => x.r.id}
          empty={
            <EmptyState
              icon="wrench"
              title="No installation records found."
              action={canStart ? <LinkButton to="/projects/installation/new" size="sm" icon="plus">Start a new site installation</LinkButton> : undefined}
            />
          }
          columns={[
            { key: 'sn', header: 'S.N.', cell: (x: Item) => <span className="text-muted">{(cur - 1) * size + pageRows.indexOf(x) + 1}</span> },
            {
              key: 'id',
              header: 'Installation',
              cell: ({ r }: Item) => (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Link to={link(`/projects/installation/${encodeURIComponent(r.id)}`)} className="font-medium text-brand-700 hover:underline">
                    {r.id}
                  </Link>
                  {r.locked ? <Icon name="lock" size={11} className="text-success-700" /> : null}
                </span>
              ),
            },
            { key: 'site', header: 'Site / LOI number', cell: ({ r, row }: Item) => <span className="whitespace-nowrap">{r.siteId}<span className="block text-[11px] text-muted">{row?.p.loiNumber}</span></span> },
            { key: 'fr', header: 'Franchise', cell: ({ r, row }: Item) => <span className="block max-w-[200px] truncate">{row?.frName ?? r.frId}</span> },
            { key: 'loc', header: 'Location', cell: ({ row }: Item) => row?.location },
            { key: 'model', header: 'Model', cell: ({ row }: Item) => row?.model },
            { key: 'exec', header: 'Executive / CRM', cell: ({ r }: Item) => <span className="whitespace-nowrap">{r.executive}<span className="block text-[11px] text-muted">CRM · {r.crmExecutive}</span></span> },
            { key: 'stage', header: 'Current stage', cell: ({ r }: Item) => <span className="whitespace-nowrap">{currentStage(r).n}. {currentStage(r).short}</span> },
            { key: 'pct', header: 'Completion', cell: ({ r }: Item) => <Progress pct={installCompletion(r).pct} className="w-[120px]" /> },
            {
              key: 'photos',
              header: 'Photos',
              cell: ({ r }: Item) => {
                const pr = pendingReviewCount(r)
                const rj = rejectedPhotoCount(r)
                return (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Icon name="image" size={12} className="text-muted" />
                    {pr > 0 ? <Badge tone="warning">{pr} to review</Badge> : null}
                    {rj > 0 ? <Badge tone="danger">{rj} rejected</Badge> : null}
                    {!pr && !rj ? <span className="text-[12px] text-muted">OK</span> : null}
                  </span>
                )
              },
            },
            { key: 'status', header: 'Status', cell: ({ r }: Item) => <Badge tone={toneOf(r.status)}>{r.status}</Badge> },
            { key: 'approval', header: 'Admin approval', cell: ({ r }: Item) => <span className="whitespace-nowrap">{r.approval}</span> },
            { key: 'upd', header: 'Updated', cell: ({ r }: Item) => <span className="whitespace-nowrap text-muted">{fmtD(r.updatedAt)}</span> },
            {
              key: 'open',
              header: '',
              cell: ({ r }: Item) => (
                <Link to={link(`/projects/installation/${encodeURIComponent(r.id)}`)} className="text-[12px] font-medium text-brand-700 hover:underline">
                  Open
                </Link>
              ),
            },
          ]}
        />
        {filtered.length ? (
          <Pagination
            page={cur}
            limit={size}
            total={filtered.length}
            onPage={setPage}
            onLimit={(n: number) => {
              setSize(n)
              setPage(1)
            }}
          />
        ) : null}
      </Card>
    </div>
  )
}

function ChartBox({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={sub} />
      <div className="h-[236px] p-4">{children}</div>
    </Card>
  )
}
