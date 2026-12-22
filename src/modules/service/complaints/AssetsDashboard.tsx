// Complaints › Assets (/operations/complaints/assets): ATM health, repeat faults, replacements and preventive maintenance.
// Current app: pages/complaints/AssetDashboard.tsx. Same data and actions (maintenance tasks go to /complaints/maintenance
// in API mode). With a server, the network size and asset details come from the Site Master instead of the current
// app's fixed demo figures (1,284 ATMs, demo model / serial / battery / engineer).
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { guardAct } from '@/lib/guard'
import { apiEnabled } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/lib/useReportMode'
import { resolveSite } from '@/lib/siteRef'
import { useSites } from '@/data/network'
import { getFranchise } from '@/data/franchises'
import {
  ATM_MASTER,
  NETWORK_ATM_COUNT,
  PROJECT_LIST,
  RECURRING_LABEL,
  REPLACEMENT_GROUPS,
  atmById,
  complaintStore,
  downtimeHours,
  fmtDT,
  fmtDate,
  fmtDay,
  fmtDur,
  isOpen,
  ist,
  istDay,
  maintenanceStore,
  nextTaskId,
  repeatOf,
  statusLabel,
  type Complaint,
} from '@/data/complaints'
import { recStore } from '@/data/complaintsAi'
import { addMaintenanceAsync, loadMaintenance, ownerOptions } from '@/data/complaintsApi'
import { toastError } from '@/data/opsApi'
import { filterStore, DEFAULT_FILTER } from './FilterBar'
import { RANGE_PRESETS, daysBetween, priorRange, projectKey, rangeLabel, shortRange, stateOf, type DashFilter } from './filters'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Input, Modal, Pagination, Select, StatCard } from '@/ds/ui'
import { BarChart, BarList } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { BASE } from '../lib'
import { MultiPick } from './list-tools'
import { DashShell, Empty, Entry, KV, TextBtn, withReport } from './dash-ui'
import { useNow } from './dash-data'
import { Panel } from '@/ds/Panel'
import { SortHeader, nextSort, sortDir } from '@/ds/SortHeader'
import { Popover } from '@/ds/Popover'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type Health = 'Healthy' | 'Degraded' | 'Down'

const PM_TASK: Record<string, string> = {
  'Power & UPS': 'Inspect UPS charging circuit & battery health',
  Network: 'Run link stability diagnostics & swap SIM',
  'Cash dispenser': 'Service dispenser module & pick belts',
  'Card reader': 'Clean & recalibrate card reader',
  'Receipt printer': 'Replace printer head & stock paper',
  'Cooling & environment': 'Clean filters & test cooling fans',
  'Software & EJ': 'Patch application & verify EJ upload',
}
const PM_HEAD: Record<string, string> = {
  'Power & UPS': 'Investigate charging faults before another replacement',
  Network: 'Stabilise the network link before the next outage',
  'Cash dispenser': 'Service the dispenser before the next jam',
  'Card reader': 'Recalibrate the card reader before replacing it',
  'Receipt printer': 'Service the printer before replacing the head',
  'Cooling & environment': 'Restore cooling before peak load',
  'Software & EJ': 'Patch software before the next EJ failure',
}
const watchText = (cat: string, days: number) =>
  cat === 'Power & UPS'
    ? `Battery recurrence in ${days} days`
    : cat === 'Cash dispenser'
      ? 'Repeated dispenser jams'
      : cat === 'Network'
        ? 'Intermittent network faults'
        : `${RECURRING_LABEL[cat] ?? cat} recurrence in ${days} days`
const COMPONENT_SHORT: Record<string, string> = {
  'Power & UPS': 'UPS battery',
  Network: 'Router',
  'Cash dispenser': 'Dispenser',
  'Card reader': 'Card reader',
  'Receipt printer': 'Printer',
  'Cooling & environment': 'Cooling',
  'Software & EJ': 'Software',
}
const REPL_SHORT: Record<string, string> = {
  'UPS batteries': 'battery',
  'Card readers': 'card reader',
  'Receipt printers': 'printer',
  'Dispenser modules': 'module',
  'Cooling fans': 'fan',
  Routers: 'router',
}

function healthOf(atmId: string, all: Complaint[]): Health {
  const open = all.filter((c) => c.atmId === atmId && isOpen(c))
  if (open.some((c) => c.impact === 'Down')) return 'Down'
  if (open.length) return 'Degraded'
  return 'Healthy'
}

/** ATM facts for the register and the asset record: Site Master with a server, the current app's demo asset in mock mode. */
function assetOf(atmId: string) {
  const s = resolveSite(atmId)
  const a = atmById(atmId)
  if (apiEnabled)
    return {
      atmId,
      siteId: s?.siteId ?? a?.siteId ?? '',
      siteName: s?.location ?? '',
      city: s?.district ?? '',
      state: s?.state ?? '',
      franchise: s ? (getFranchise(s.frId)?.name ?? s.frId) : '',
      project: s?.projectId ?? '',
      model: s?.machineType ?? '',
      engineer: s?.engineer ? `${s.engineer.name}${s.engineer.mobile ? ` · ${s.engineer.mobile}` : ''}` : '',
      engineerName: s?.engineer?.name ?? '',
      serial: '',
      installed: '',
      battery: '',
    }
  return {
    atmId,
    siteId: a?.siteId ?? '',
    siteName: a?.siteName ?? '',
    city: a?.city ?? '',
    state: a?.state ?? '',
    franchise: a?.franchise ?? '',
    project: a ? `${a.project} · ${a.projectId}` : '',
    model: a?.model ?? '',
    engineer: a ? `${a.engineer} · ${a.engineerPhone}` : '',
    engineerName: a?.engineer ?? '',
    serial: a?.serial ?? '',
    installed: a?.installed ?? '',
    battery: a?.battery ?? '',
  }
}

type Row = {
  atmId: string
  a: ReturnType<typeof assetOf>
  cases: Complaint[]
  repeats: Complaint[]
  repl: string[]
  downtime: number
  health: Health
  topCat: string
  score: number
}

export default function AssetsDashboard() {
  const all = complaintStore.use()
  const maint = maintenanceStore.use()
  const recs = recStore.use()
  const filter = filterStore.use()
  const { sites } = useSites()
  const now = useNow()
  const toast = useToast()
  const { isReport } = useReportMode()
  const rep = (to: string) => withReport(to, isReport)
  const [params, setParams] = useSearchParams()
  const selected = params.get('atm')
  const [showAllWatch, setShowAllWatch] = useState(false)
  const [registerAll, setRegisterAll] = useState(false)
  const [modal, setModal] = useState<{ atmId: string; title: string } | null>(null)
  const [sort, setSort] = useState('')
  const [healthFilter, setHealthFilter] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  useEffect(() => {
    if (apiEnabled) loadMaintenance().catch((e) => toastError(e, 'Could not load maintenance tasks'))
  }, [])

  const openAtm = (atmId: string) => {
    const next = new URLSearchParams(params)
    next.set('atm', atmId)
    setParams(next)
  }
  const closeAtm = () => {
    const next = new URLSearchParams(params)
    next.delete('atm')
    setParams(next)
  }

  // Projects: Site Master project IDs with a server; the current app's demo projects in mock mode.
  const siteByAtm = useMemo(() => new Map(sites.map((s) => [s.atmId.toLowerCase(), s])), [sites])
  const projectOf = (c: Complaint) => (apiEnabled ? (siteByAtm.get(c.atmId.toLowerCase())?.projectId ?? '') : projectKey(c))
  const matches = (c: Complaint, f: DashFilter) => {
    const day = istDay(c.receivedAt)
    if (day < f.from || day > f.to) return false
    if (f.projects.length && !f.projects.includes(projectOf(c))) return false
    if (f.states.length && !f.states.includes(stateOf(c))) return false
    return true
  }
  const projectOptions = apiEnabled ? [...new Set(sites.map((s) => s.projectId).filter(Boolean))].sort() : PROJECT_LIST
  const stateOptions = apiEnabled
    ? [...new Set([...sites.map((s) => s.state), ...all.map(stateOf)].filter(Boolean))].sort()
    : [...new Set(ATM_MASTER.map((a) => a.state))]
  // Network size: Site Master count with a server; the current app's fixed figure in mock mode.
  const networkCount = apiEnabled ? sites.length : NETWORK_ATM_COUNT

  const d = useMemo(() => {
    const period = all.filter((c) => matches(c, filter))
    const universe = apiEnabled ? [...new Set([...sites.map((s) => s.atmId), ...all.map((c) => c.atmId)])] : ATM_MASTER.map((a) => a.atmId)
    const health = new Map(universe.map((id) => [id, healthOf(id, all)]))
    const down = [...health.values()].filter((h) => h === 'Down').length
    const degraded = [...health.values()].filter((h) => h === 'Degraded').length
    const healthy = Math.max(0, networkCount - down - degraded)
    const repeats = period.filter((c) => repeatOf(c, all))
    const repl = period.filter((c) => c.replacement)
    const downtime = period.reduce((s, c) => s + downtimeHours(c, now), 0)
    const prior = all.filter((c) => matches(c, { ...filter, ...priorRange(filter) })).reduce((s, c) => s + downtimeHours(c, now), 0)
    const rows: Row[] = [...new Set(period.map((c) => c.atmId))].map((id) => {
      const cases = period.filter((c) => c.atmId === id)
      const rp = cases.filter((c) => repeatOf(c, all))
      const cats: Record<string, number> = {}
      cases.forEach((c) => (cats[c.category] = (cats[c.category] ?? 0) + 1))
      const topCat = cases.find(isOpen)?.category ?? Object.entries(cats).sort((a, b) => b[1] - a[1])[0][0]
      const dt = cases.reduce((s, c) => s + downtimeHours(c, now), 0)
      const h = health.get(id) ?? 'Healthy'
      return {
        atmId: id,
        a: assetOf(id),
        cases,
        repeats: rp,
        repl: cases.filter((c) => c.replacement).map((c) => c.replacement!),
        downtime: dt,
        health: h,
        topCat,
        score: rp.length * 3 + cases.length + dt / 12 + (h === 'Down' ? 2 : h === 'Degraded' ? 1 : 0),
      }
    })
    rows.sort((a, b) => b.score - a.score)
    const trend = daysBetween(filter.from, filter.to).map((day) => ({
      label: fmtDay(`${day}T12:00:00+05:30`),
      value: Math.round(period.filter((c) => istDay(c.receivedAt) === day).reduce((s, c) => s + downtimeHours(c, now), 0) * 10) / 10,
    }))
    const replData = REPLACEMENT_GROUPS.map((g) => ({ label: g, value: repl.filter((c) => c.replacement === g).length })).filter(
      (x) => x.value > 0,
    )
    return { period, health, down, degraded, healthy, repeats, repl, downtime, prior, rows, trend, replData }
  }, [all, filter, now, sites, networkCount]) // eslint-disable-line react-hooks/exhaustive-deps

  const repeatAtms = d.rows.filter((r) => r.repeats.length > 0)
  const batteries = d.repl.filter((c) => c.replacement === 'UPS batteries').length
  const pct = (n: number) => (networkCount ? `${((n / networkCount) * 100).toFixed(1)}%` : '—')
  const taskFor = (atmId: string) => maint.filter((m) => m.atmId === atmId).at(-1)

  const createTask = async (atmId: string, title: string, owner: string, due: string) => {
    if (!guardAct('Complaints', 'Create', 'create maintenance tasks')) return false
    if (apiEnabled) {
      try {
        const m = await addMaintenanceAsync({ atmId, title, owner, due: istDay(due), source: 'Asset Dashboard · Preventive maintenance' })
        toast.success(`${m.id} created`, `${title} (${atmId})`)
        return true
      } catch {
        return false // the API helper already showed the error
      }
    }
    const id = nextTaskId(recs.flatMap((r) => (r.taskId ? [r.taskId] : [])))
    maintenanceStore.set((xs) => [
      ...xs,
      { id, atmId, title, owner, due, createdAt: new Date(now).toISOString(), source: 'Asset Dashboard · Preventive maintenance' },
    ])
    toast.success(`${id} created`, `${title} (${atmId})`)
    return true
  }

  const regRows = useMemo(() => {
    const list = healthFilter ? d.rows.filter((r) => r.health === healthFilter) : d.rows
    if (!sort) return list
    const desc = sort.startsWith('-')
    const key = sort.replace(/^-/, '')
    const val = (r: Row): string | number =>
      key === 'atm' ? r.atmId : key === 'cases' ? r.cases.length : key === 'downtime' ? r.downtime : r.health
    return [...list].sort((a, b) => {
      const x = val(a)
      const y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1)
    })
  }, [d.rows, sort, healthFilter])
  const regShown = registerAll ? regRows.slice((page - 1) * limit, page * limit) : regRows.slice(0, 6)
  const head = (label: string, field: string) => (
    <SortHeader label={label} dir={sortDir(sort, field)} onSort={() => (setSort(nextSort(sort, field)), setPage(1))} />
  )
  const cols = [
    { key: 'atm', header: head('ATM ID', 'atm'), cell: (r: Row) => <TextBtn onClick={() => openAtm(r.atmId)}>{r.atmId}</TextBtn> },
    {
      key: 'site',
      header: 'Site / component context',
      cell: (r: Row) => `${r.a.siteId || '—'} · ${r.a.city || '—'} · ${COMPONENT_SHORT[r.topCat] ?? r.topCat}`,
    },
    { key: 'cases', header: head('Cases / repeats', 'cases'), cell: (r: Row) => `${r.cases.length} / ${r.repeats.length}` },
    {
      key: 'repl',
      header: 'Replacements',
      cell: (r: Row) => (r.repl.length ? r.repl.map((x) => `1 ${REPL_SHORT[x] ?? x}`).join(', ') : 'None'),
    },
    { key: 'downtime', header: head('Downtime', 'downtime'), cell: (r: Row) => (r.downtime ? fmtDur(r.downtime * 3_600_000) : '—') },
    { key: 'health', header: head('Health', 'health'), cell: (r: Row) => <StatusBadge value={r.health} /> },
  ]

  const pmTop = d.rows[0] as Row | undefined
  const pmLinked =
    pmTop && ([...pmTop.cases].filter(isOpen).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0] ?? pmTop.cases[0])
  const pmTask = pmTop && taskFor(pmTop.atmId)
  const pmBody = (r: Row) =>
    r.topCat === 'Power & UPS'
      ? `${r.atmId} has ${r.repl.length ? 'a recent battery replacement and ' : ''}a new power complaint. Validate charging voltage, wiring and load before accepting a new battery.`
      : `${r.atmId} has ${r.cases.length} complaint${r.cases.length === 1 ? '' : 's'} and ${r.repeats.length} repeat${r.repeats.length === 1 ? '' : 's'} on the ${(COMPONENT_SHORT[r.topCat] ?? r.topCat).toLowerCase()} this period. ${PM_TASK[r.topCat] ?? 'Inspect the asset'} before approving another replacement.`

  const sel = selected ? assetOf(selected) : undefined
  const selKnown = selected ? !!(resolveSite(selected) || atmById(selected)) : false
  const selComplaints = selected
    ? all.filter((c) => c.atmId === selected).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
    : []

  const exportRegister = () =>
    downloadCsv(
      'atm-health-register',
      ['ATM ID', 'Site ID', 'City', 'State', 'Model', 'Cases', 'Repeats', 'Replacements', 'Downtime (h)', 'Health'],
      d.rows.map((r) => [
        r.atmId,
        r.a.siteId,
        r.a.city,
        r.a.state,
        r.a.model,
        String(r.cases.length),
        String(r.repeats.length),
        r.repl.join('; ') || 'None',
        r.downtime.toFixed(1),
        r.health,
      ]),
    )

  return (
    <DashShell
      view="assets"
      title="Assets"
      sub="Connect service complaints to ATM health, repeat faults and replacement history."
      onExport={exportRegister}
    >
      <FilterRow
        value={filter}
        projects={projectOptions}
        states={stateOptions}
        summary={`${d.period.length} complaints received in period · ${d.period.filter(isOpen).length} currently open`}
      />

      {selected ? (
        <Card className="mb-4 border-brand-600/40">
          <CardHeader
            title={`Asset record · ${selected}`}
            description={
              sel && !apiEnabled ? `${sel.model} · ${sel.serial} · Installed ${sel.installed}` : sel?.model ? `${sel.model}` : undefined
            }
            icon="atm"
            action={<Button variant="ghost" size="icon-sm" icon="x" aria-label="Close asset record" onClick={closeAtm} />}
          />
          <div className="grid gap-4 p-4 md:grid-cols-3">
            <div className="text-xs text-ink-soft">
              {!selKnown ? <p className="mb-1 text-warning-700">Not found in the Site Master.</p> : null}
              <p className="py-0.5">
                Site · {sel?.siteId || '—'} · {sel?.siteName || '—'}
              </p>
              <p className="py-0.5">Franchise · {sel?.franchise || '—'}</p>
              <p className="py-0.5">Project · {sel?.project || '—'}</p>
              <p className="py-0.5">Engineer · {sel?.engineer || '—'}</p>
              {!apiEnabled ? <p className="py-0.5">Battery · {sel?.battery}</p> : null}
              <p className="py-0.5">
                Health · <StatusBadge value={d.health.get(selected) ?? healthOf(selected, all)} />
              </p>
            </div>
            <div className="md:col-span-2">
              <p className="mb-1 text-xs font-semibold text-ink">Complaint history ({selComplaints.length})</p>
              {selComplaints.slice(0, 6).map((c) => (
                <Entry
                  key={c.id}
                  title={
                    <>
                      <Link to={rep(`${BASE}/${encodeURIComponent(c.id)}`)} className="font-medium text-brand-700 hover:underline">
                        {c.id}
                      </Link>{' '}
                      · {fmtDate(c.receivedAt)} · {c.subcategory}
                    </>
                  }
                  status={statusLabel(c)}
                  tone={c.status === 'Closed' ? 'success' : 'info'}
                  meta={
                    c.status === 'Closed' ? `${c.outcomeRemark || 'Resolved'} · ${(c.downtimeH ?? 0).toFixed(1)}h downtime` : c.lastAction
                  }
                />
              ))}
              {maint
                .filter((m) => m.atmId === selected)
                .map((m) => (
                  <Entry
                    key={m.id}
                    title={`${m.id} · ${m.title}`}
                    status="Maintenance task"
                    tone="violet"
                    meta={`${m.owner} · Due ${fmtDT(m.due)}`}
                  />
                ))}
              {!selComplaints.length && !maint.some((m) => m.atmId === selected) ? (
                <Empty>No complaints or maintenance tasks for this ATM.</Empty>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="ATMs in network"
          value={networkCount.toLocaleString('en-IN')}
          hint={apiEnabled ? 'Sites in the Site Master' : 'Active commissioned assets'}
          icon="atm"
        />
        <StatCard
          label="ATMs with complaints"
          value={d.rows.length}
          hint={`${d.period.length} complaints · ${d.rows.length ? (d.period.length / d.rows.length).toFixed(2) : '0'} per affected ATM`}
          icon="alertCircle"
        />
        <StatCard
          label="Repeat-failure ATMs"
          value={repeatAtms.length}
          hint={`${d.repeats.length} repeat complaints in last 30 days`}
          icon="refresh"
        />
        <StatCard
          label="Replacements"
          value={d.repl.length}
          hint={`${batteries} batteries · ${d.repl.length - batteries} other components`}
          icon="wrench"
        />
        <StatCard
          label="Network downtime"
          value={`${Math.round(d.downtime)}h`}
          hint={`${shortRange(filter)} · ${d.downtime - d.prior <= 0 ? '↓' : '↑'} ${Math.abs(Math.round(d.downtime - d.prior))}h vs prior period`}
          icon="clock"
        />
        <StatCard
          label="Healthy assets"
          value={pct(d.healthy)}
          hint={`${d.healthy.toLocaleString('en-IN')} healthy · ${d.degraded} degraded · ${d.down} down`}
          icon="checkCircle"
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Downtime trend" description="Total hours across affected ATMs · daily" icon="chart">
          {d.trend.length ? (
            <BarChart series={d.trend} height={150} format={(v: number) => `${Math.round(v)}h`} />
          ) : (
            <Empty>No days in range.</Empty>
          )}
          <p className="mt-2 text-caption text-muted">{Math.round(d.downtime)} hours in period · Daily total includes all incidents.</p>
        </Panel>
        <Panel title="Component replacements" description={`${d.repl.length} completed · ${shortRange(filter)}`} icon="wrench">
          {d.replData.length === 0 ? (
            <Empty>No replacements in this period.</Empty>
          ) : (
            <BarList items={[...d.replData].sort((x, y) => y.value - x.value).slice(0, 5)} />
          )}
        </Panel>
        <Panel title="Asset health" description={`Network snapshot · ${fmtDT(now)}`} icon="atm">
          <KV k="Healthy">
            {d.healthy.toLocaleString('en-IN')} assets · {pct(d.healthy)}
          </KV>
          <KV k="Degraded">
            {d.degraded} assets · {pct(d.degraded)}
          </KV>
          <KV k="Down">
            {d.down} assets · {pct(d.down)}
          </KV>
          {d.down > 0 ? (
            <Badge tone="danger" className="mt-3">
              {d.down} assets need restoration
            </Badge>
          ) : null}
          <p className="mt-3 text-caption text-muted">
            {apiEnabled
              ? 'Health here comes from open complaints: Down when an open complaint has the ATM down, Degraded with any other open complaint.'
              : 'Health combines heartbeat, open faults and engineer validation. Percentages are rounded.'}
          </p>
        </Panel>
      </div>

      <Card className="mb-4 flex flex-col">
        <CardHeader
          title="ATM health and complaint register"
          description={`${d.rows.filter((r) => r.health !== 'Healthy' || r.repeats.length).length} assets requiring review · period complaints / 30-day repeats`}
          icon="list"
          action={
            <div className="flex items-center gap-2">
              <Select
                className="w-36!"
                aria-label="Health"
                value={healthFilter}
                onChange={(e: SelectEv) => (setHealthFilter(e.target.value), setPage(1))}
              >
                <option value="">All health</option>
                {(['Down', 'Degraded', 'Healthy'] as Health[]).map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </Select>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() => guardAct('Complaints', 'Export', 'export complaints') && exportRegister()}
              >
                CSV
              </Button>
              {regRows.length > 6 ? (
                <Button icon="eye" variant="brand-outline" size="sm" onClick={() => (setRegisterAll((x) => !x), setPage(1))}>
                  {registerAll ? 'Show fewer' : 'View all'}
                </Button>
              ) : null}
            </div>
          }
        />
        <DataTable
          numberFrom={(page - 1) * limit}
          columns={cols}
          rows={regShown}
          rowKey={(r: Row) => r.atmId}
          minWidth={860}
          empty={<EmptyState icon="atm" title="No ATMs with complaints in this period." />}
        />
        {registerAll ? (
          <Pagination
            page={page}
            limit={limit}
            total={regRows.length}
            onPage={setPage}
            onLimit={(n: number) => (setLimit(n), setPage(1))}
          />
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Repeat-failure watchlist"
          icon="refresh"
          action={
            repeatAtms.length > 3 ? (
              <TextBtn onClick={() => setShowAllWatch((s) => !s)}>{showAllWatch ? 'Show fewer' : `View all ${repeatAtms.length}`}</TextBtn>
            ) : null
          }
        >
          {repeatAtms.length === 0 ? <Empty>No repeat failures in this period.</Empty> : null}
          {(showAllWatch ? repeatAtms : repeatAtms.slice(0, 3)).map((r) => {
            const c = [...r.repeats].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0]
            const prev = repeatOf(c, all)!
            const days = Math.round((Date.parse(c.receivedAt) - Date.parse(prev.receivedAt)) / 86_400_000)
            return (
              <div key={r.atmId} className="border-b border-line py-1.5 text-xs leading-5 text-ink last:border-0">
                <TextBtn onClick={() => openAtm(r.atmId)}>{r.atmId}</TextBtn>
                <span className="mx-1.5 text-muted">·</span>
                <Link to={rep(`${BASE}/${encodeURIComponent(c.id)}`)} className="hover:text-brand-700">
                  {c.id}
                </Link>{' '}
                /{' '}
                <Link to={rep(`${BASE}/${encodeURIComponent(prev.id)}`)} className="hover:text-brand-700">
                  {prev.id}
                </Link>{' '}
                · {watchText(c.category, days)}
              </div>
            )
          })}
        </Panel>
        <Panel
          title="Preventive maintenance priorities"
          icon="wrench"
          action={
            <TextBtn
              icon="plus"
              variant="secondary"
              onClick={() =>
                setModal({
                  atmId: pmTop?.atmId ?? (apiEnabled ? '' : ATM_MASTER[0].atmId),
                  title: pmTop ? (PM_TASK[pmTop.topCat] ?? '') : '',
                })
              }
            >
              Create maintenance task
            </TextBtn>
          }
        >
          {!pmTop ? <Empty>No assets need preventive maintenance in this period.</Empty> : null}
          {pmTop ? (
            <>
              <p className="text-body font-semibold text-ink">{PM_HEAD[pmTop.topCat] ?? PM_TASK[pmTop.topCat] ?? 'Inspect the asset'}</p>
              <p className="mt-2 text-xs leading-5 text-ink-soft">{pmBody(pmTop)}</p>
              <p className="mt-3 flex flex-wrap gap-x-2 text-label">
                {pmLinked ? (
                  <Link to={rep(`${BASE}/${encodeURIComponent(pmLinked.id)}`)} className="text-brand-700 hover:underline">
                    Linked complaint: {pmLinked.id}
                  </Link>
                ) : null}
                <TextBtn onClick={() => openAtm(pmTop.atmId)}>
                  {pmTop.a.engineerName ? `Engineer: ${pmTop.a.engineerName}` : `Open ${pmTop.atmId}`}
                </TextBtn>
              </p>
              {pmTask ? (
                <p className="mt-2 text-xs text-success-700">
                  {pmTask.id} created · {pmTask.title}
                </p>
              ) : null}
            </>
          ) : null}
          {maint.length > 0 ? (
            <p className="mt-2 text-caption text-muted">
              {maint.length} preventive task{maint.length > 1 ? 's' : ''} created · visible in each asset record.
            </p>
          ) : null}
        </Panel>
      </div>

      <MaintenanceModal
        key={modal ? `${modal.atmId}-${modal.title}` : 'closed'}
        init={modal}
        onClose={() => setModal(null)}
        onCreate={createTask}
      />
    </DashShell>
  )
}

/** Date range (presets + custom), project and state filters, kept in the shared dashboard filter (as in the current app). */
function FilterRow({ value, projects, states, summary }: { value: DashFilter; projects: string[]; states: string[]; summary: string }) {
  const [from, setFrom] = useState(value.from)
  const [to, setTo] = useState(value.to)
  const bad = !from || !to || from > to
  const dirty = JSON.stringify(value) !== JSON.stringify(DEFAULT_FILTER)
  const set = (patch: Partial<DashFilter>) => filterStore.set({ ...value, ...patch })
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Popover label={rangeLabel(value)} icon="calendar" active width={300}>
        {(close) => (
          <div>
            <p className="mb-1 px-1 text-caption font-semibold tracking-wide text-muted uppercase">Presets</p>
            {RANGE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  set({ from: p.from, to: p.to })
                  setFrom(p.from)
                  setTo(p.to)
                  close()
                }}
                className={`flex w-full justify-between rounded px-2 py-1.5 text-left text-body hover:bg-sunken ${value.from === p.from && value.to === p.to ? 'bg-brand-50 font-semibold text-brand-700' : ''}`}
              >
                <span>{p.label}</span>
                <span className="text-muted">{rangeLabel(p)}</span>
              </button>
            ))}
            <p className="mt-3 mb-1 px-1 text-caption font-semibold tracking-wide text-muted uppercase">Custom range</p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" aria-label="From date" value={from} onChange={(e: InputEv) => setFrom(e.target.value)} />
              <Input type="date" aria-label="To date" value={to} onChange={(e: InputEv) => setTo(e.target.value)} />
            </div>
            {bad ? <p className="mt-1 text-caption text-danger-700">Choose a valid range.</p> : null}
            <Button
              icon="search"
              size="sm"
              className="mt-2 w-full"
              disabled={bad}
              onClick={() => {
                set({ from, to })
                close()
              }}
            >
              Apply range
            </Button>
          </div>
        )}
      </Popover>
      <MultiPick
        allLabel="All projects"
        noun="projects"
        options={projects.map((p) => ({ value: p, label: p.split(' · ')[0] }))}
        value={value.projects}
        onChange={(next) => set({ projects: next })}
      />
      <MultiPick
        allLabel="All states"
        noun="states"
        options={states.map((s) => ({ value: s }))}
        value={value.states}
        onChange={(next) => set({ states: next })}
        width={220}
      />
      {dirty ? (
        <Button
          icon="refresh"
          variant="edit-outline"
          size="sm"
          onClick={() => {
            filterStore.set(DEFAULT_FILTER)
            setFrom(DEFAULT_FILTER.from)
            setTo(DEFAULT_FILTER.to)
          }}
        >
          Reset filters
        </Button>
      ) : null}
      <span className="text-xs text-muted">{summary}</span>
    </div>
  )
}

/** The site's engineer as default owner; with a server only when they are an active employee (the task is assigned by employee). */
function defaultOwner(atmId: string) {
  const name = assetOf(atmId).engineerName
  return apiEnabled && !ownerOptions().includes(name) ? '' : name
}

function MaintenanceModal({
  init,
  onClose,
  onCreate,
}: {
  init: { atmId: string; title: string } | null
  onClose: () => void
  onCreate: (atmId: string, title: string, owner: string, due: string) => Promise<boolean>
}) {
  const [atmId, setAtm] = useState(init?.atmId ?? '')
  const [title, setTitle] = useState(init?.title ?? '')
  const [owner, setOwner] = useState(() => (init?.atmId ? defaultOwner(init.atmId) : ''))
  const [due, setDue] = useState(apiEnabled ? istDay(Date.now() + 2 * 86_400_000) : '2026-10-09')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!init) return null
  const a = atmId ? assetOf(atmId) : undefined
  const owners = [
    ...new Set([...(owner ? [owner] : []), ...(apiEnabled ? ownerOptions() : [...new Set(ATM_MASTER.map((x) => x.engineer))])]),
  ]
  const atmOptions = apiEnabled
    ? [...new Set([init.atmId, ...complaintStore.get().map((c) => c.atmId)].filter(Boolean))]
    : ATM_MASTER.map((x) => x.atmId)
  const ok = atmId && title.trim() && owner && due
  const save = async () => {
    setTried(true)
    if (!ok || busy) return
    setBusy(true)
    const done = await onCreate(atmId, title.trim(), owner, ist(due, '10:00'))
    setBusy(false)
    if (done) onClose()
  }
  return (
    <Modal
      open
      title="Create maintenance task"
      description="Preventive task linked to the asset record and task management."
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="plus" loading={busy} onClick={() => void save()}>
            Create task
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field
          label="ATM ID"
          required
          error={tried && !atmId ? 'Select an ATM' : undefined}
          hint={a?.siteId ? `${a.siteId} · ${a.siteName}` : undefined}
          htmlFor="mt-atm"
        >
          <Select
            id="mt-atm"
            value={atmId}
            onChange={(e: SelectEv) => {
              setAtm(e.target.value)
              setOwner(e.target.value ? defaultOwner(e.target.value) : '')
            }}
          >
            <option value="">Select</option>
            {atmOptions.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field label="Task" required error={tried && !title.trim() ? 'Enter the task' : undefined} htmlFor="mt-title">
          <Input
            id="mt-title"
            value={title}
            placeholder="e.g. Inspect UPS charging circuit"
            onChange={(e: InputEv) => setTitle(e.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Owner" required error={tried && !owner ? 'Select an owner' : undefined} htmlFor="mt-owner">
            <Select id="mt-owner" value={owner} onChange={(e: SelectEv) => setOwner(e.target.value)}>
              <option value="">Select</option>
              {owners.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field label="Due date" required error={tried && !due ? 'Select a date' : undefined} htmlFor="mt-due">
            <Input id="mt-due" type="date" value={due} onChange={(e: InputEv) => setDue(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  )
}
