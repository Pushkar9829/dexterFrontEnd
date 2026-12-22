// Projects › Site installation list (v2 of pages/projects/SiteInstallationList), at /projects/installation.
// Only eligible running / in-progress records are listed; approved records and sites closed / archived in the Site
// Master move to History (?history=1, or ?history=all for both). Every filter, tile and chart drill-down lives in the URL
// (q, fr, status, stage, st, approval, exec, history, item, aging, plus Sumit 8d8afe2's contact, elec, tis, atm, vsat, ups)
// and report mode (?source=report) is kept.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { can, usePerms, useRole } from '@/lib/rbac'
import { useReportMode } from '@/lib/useReportMode'
import {
  installLoader,
  STAGES,
  INSTALL_STATUSES,
  currentStage,
  exportInstallations,
  franchiseContactOf,
  installCompletion,
  canInstall,
  useInstallAccess,
  isDone,
  isNA,
  isRunning,
  stageState,
  type InstallRecord,
  type StageKey,
} from '@/data/siteInstallation'
import { useChecklists } from '@/data/workflow'
import type { SiteMasterRow } from '@/data/projects'
import { Bars, Donut } from '../projects/bands'
import { AGING, agingOf, isOpenTask, pctTxt, type AgingBucket } from '../projects/format'
import {
  approvalSplit,
  computeKpis,
  equipmentStatus,
  pendingReviewCount,
  rejectedPhotoCount,
  stageProgress,
  useSiteMasterData,
} from '../projects/metrics'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
} from '@/ds/ui'
import { Strip, StripItem } from '@/ds/Strip'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { FilterChip, Progress, Status, withReport } from '../lib'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { fmtDay, todayIso } from '@/lib/format'

type Item = { r: InstallRecord; row?: SiteMasterRow; running: boolean }
const KEYS = [
  'q',
  'fr',
  'status',
  'stage',
  'st',
  'approval',
  'exec',
  'history',
  'item',
  'aging',
  'contact',
  'elec',
  'tis',
  'atm',
  'vsat',
  'ups',
] as const
type Key = (typeof KEYS)[number]
const LABEL: Record<Key, string> = {
  q: 'Search',
  fr: 'Franchise Name',
  status: 'Status',
  stage: 'Stage',
  st: 'Stage state',
  approval: 'Approval',
  exec: 'Executive',
  history: 'Records',
  item: 'Equipment',
  aging: 'Task age',
  contact: 'FR Contact Number',
  elec: 'Electrical Work',
  tis: 'TIS Status',
  atm: 'Installation Status (ATM)',
  vsat: 'V-SAT / Router',
  ups: 'UPS',
}
/** Sumit 8d8afe2 list filters → the checklist entry each one reads (stage, item key). */
const ITEM_FILTERS: { key: 'elec' | 'tis' | 'atm' | 'vsat' | 'ups'; stage: 'readiness' | 'equipment'; item: string }[] = [
  { key: 'elec', stage: 'readiness', item: 'electrical_work' },
  { key: 'tis', stage: 'readiness', item: 'tis_status' },
  { key: 'atm', stage: 'equipment', item: 'atm_installed' },
  { key: 'vsat', stage: 'equipment', item: 'vsat' },
  { key: 'ups', stage: 'equipment', item: 'ups' },
]
const contactOf = ({ r, row }: { r: InstallRecord; row?: SiteMasterRow }) => franchiseContactOf(row?.fr, r.franchiseContact)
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
  const cfg = useChecklists()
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
  const q = f('q').toLowerCase(),
    fr = f('fr'),
    status = f('status'),
    stage = f('stage') as StageKey | '',
    st = f('st'),
    approval = f('approval'),
    exec = f('exec'),
    item = f('item'),
    aging = f('aging')
  const contact = f('contact').replace(/\D/g, '')
  const itemF = ITEM_FILTERS.map((x) => ({ ...x, v: f(x.key) })).filter((x) => x.v)
  const itemSig = itemF.map((x) => `${x.key}=${x.v}`).join('&')
  const scope = useMemo(() => items.filter((x) => (history === 'all' ? true : history === '1' ? !x.running : x.running)), [items, history])
  const filtered = useMemo(() => {
    const agingIds = aging
      ? new Set(tasks.filter((t) => t.module === 'Site Installation' && isOpenTask(t) && agingOf(t) === aging).map((t) => t.refId))
      : null
    return scope.filter(({ r, row }) => {
      if (
        q &&
        !(r.siteId.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || (row?.p.loiNumber ?? '').toLowerCase().includes(q))
      )
        return false
      if (fr && row?.frName !== fr) return false
      if (status && r.status !== status) return false
      if (approval && r.approval !== approval) return false
      if (exec && r.executive !== exec && r.crmExecutive !== exec) return false
      if (stage) {
        if (st) {
          const s = stageState(r, stage)
          if (st === 'Complete' ? s !== 'Complete' : st === 'Correction' ? s !== 'Correction' : s === 'Complete' || s === 'Correction')
            return false
        } else if (currentStage(r).key !== stage) return false
      }
      if (item) {
        const e = r.equipment[item]
        if (!e || isNA(e.status) || (st === 'Done' ? !isDone(e.status) : isDone(e.status))) return false
      }
      if (agingIds && !agingIds.has(r.id)) return false
      if (contact && !(contactOf({ r, row }).mobile ?? '').replace(/\D/g, '').includes(contact)) return false
      for (const x of itemF) if ((r[x.stage][x.item]?.status ?? 'Pending') !== x.v) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- itemF is derived from itemSig
  }, [scope, q, fr, status, approval, exec, stage, st, item, aging, tasks, contact, itemSig])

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
  // 21.12.2026 (client): the Charts and Insights buttons are removed from this page; the charts stay hidden
  const showCharts = false as boolean
  const canStart = !isReport && canInstall('Start')

  const badge = (
    label: string,
    value: number,
    title: string,
    on: boolean,
    go: () => void,
    tone?: 'info' | 'warning' | 'danger' | 'success' | 'violet',
  ) => (
    <button
      key={label}
      type="button"
      onClick={go}
      title={title}
      aria-pressed={on}
      className={`rounded-full ${on ? 'ring-2 ring-brand-500' : ''}`}
    >
      <Badge tone={value ? tone : undefined}>
        {value.toLocaleString('en-IN')} {label}
      </Badge>
    </button>
  )
  const select = (label: string, key: Key, options: string[], all = 'All', value = f(key)) => (
    <Select value={value} onChange={(e: Ev) => setF(key, e.target.value)} aria-label={label} title={label}>
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </Select>
  )
  /** Status options of a Sumit item filter: the configured statuses of that checklist item (+ Pending). */
  const itemOpts = (x: (typeof ITEM_FILTERS)[number]) => [
    ...new Set([...(cfg[x.stage].find((i) => i.key === x.item)?.statuses ?? []), 'Pending']),
  ]

  return (
    <div
      data-fill={showCharts ? undefined : true}
      data-crisp-page
      className={`${showCharts ? 'space-y-3' : 'flex min-h-0 flex-1 flex-col gap-3'} ${CRISP_SCOPE}`}
    >
      <PageHeader
        title="Site installation"
        breadcrumbs={[{ label: 'Site installation' }]}
        singleLine
        meta={
          <span
            className="flex items-center gap-1.5 whitespace-nowrap"
            title="Readiness, equipment installation, operational activation, documentation and final approval — one workflow shared with the franchise mobile app. Only running records are listed; completed, closed and archived records are under History."
          >
            {badge('running', items.filter((x) => x.running).length, 'Eligible in-progress records', !history && !status, () => drill({}))}
            {badge(
              'CRM verify',
              count('Submitted by Franchise'),
              'Awaiting CRM verification · franchise submitted',
              status === 'Submitted by Franchise',
              () => drill({ status: 'Submitted by Franchise' }),
              'info',
            )}
            {badge(
              'correction',
              count('Correction Requested'),
              'Correction requested · with franchise',
              status === 'Correction Requested',
              () => drill({ status: 'Correction Requested' }),
              'warning',
            )}
            {badge(
              'admin approval',
              count('Pending Admin Approval'),
              'Pending Admin approval · verified by CRM',
              status === 'Pending Admin Approval',
              () => drill({ status: 'Pending Admin Approval' }),
              'violet',
            )}
            {badge(
              'rejected',
              count('Rejected by Admin'),
              'Rejected by Admin · CRM correction task',
              status === 'Rejected by Admin',
              () => drill({ status: 'Rejected by Admin' }),
              'danger',
            )}
            {badge(
              'approved',
              items.filter((x) => x.r.status === 'Approved').length,
              'Approved (history) · locked & synced to Site Master',
              history === '1',
              () => drill({ history: '1' }),
              'success',
            )}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void installLoader.reload()}>
              Refresh
            </Button>
            {canStart ? (
              <LinkButton to="/projects/installation/new" size="sm" icon="plus">
                New site installation
              </LinkButton>
            ) : null}
          </>
        }
      />

      <Strip>
        <span className="font-medium text-ink-soft" title="Running and history records · N/A items are left out">
          KPIs
        </span>
        <StripItem
          label="Installation completion"
          value={pctTxt(kpi.installCompletion.n, kpi.installCompletion.d)}
          title="Completed mandatory ÷ applicable items (N/A excluded)"
        />
        <StripItem
          label="Approval time"
          value={Number.isNaN(kpi.approvalTatHrs) ? 'N/A' : `${Math.round(kpi.approvalTatHrs)} h`}
          title="Admin approval − final submission"
        />
        <StripItem
          label="Avg installation time"
          value={Number.isNaN(kpi.avgInstallTatDays) ? 'N/A' : `${Math.round(kpi.avgInstallTatDays)} days`}
          title="Approval − installation start"
        />
        <StripItem
          label="Rejection rate"
          value={pctTxt(kpi.rejection.n, kpi.rejection.d)}
          title="Rejected ÷ reviewed photos + Admin decisions"
        />
      </Strip>

      {showCharts ? (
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
            <Bars
              data={charts.aging}
              series={[{ key: 'Tasks', label: 'Open tasks', color: '#7c3aed' }]}
              onPick={(n) => drill({ aging: n as AgingBucket, history: 'all' })}
            />
          </ChartBox>
        </div>
      ) : null}

      <Card
        className={`${showCharts ? 'flex h-[70vh] flex-col overflow-hidden' : 'flex min-h-72 flex-1 flex-col overflow-hidden'} ${CRISP_CARD}`}
      >
        <ListBar
          count={filtered.length}
          noun={['installation', 'installations']}
          view={
            <Select className="w-48! shrink-0" value={history} onChange={(e: Ev) => setF('history', e.target.value)} aria-label="Records">
              <option value="">Running ({items.filter((x) => x.running).length.toLocaleString('en-IN')})</option>
              <option value="1">History (approved / closed / archived)</option>
              <option value="all">All (running + history)</option>
            </Select>
          }
          search={{
            value: f('q'),
            onChange: (v: string) => setF('q', v),
            placeholder: 'Search site, LOI or installation ID',
            label: 'Site, LOI or installation ID',
          }}
        >
          <FiltersButton cols={3} count={active.filter((k) => k !== 'q').length} onReset={() => drill({ history })}>
            <FilterField label="Franchise Name">{select('Franchise Name', 'fr', opts.fr, 'All franchises')}</FilterField>
            <FilterField label="Workflow status">{select('Workflow status', 'status', INSTALL_STATUSES, 'All statuses')}</FilterField>
            <FilterField label="Current stage">
              {select(
                'Current stage',
                'stage',
                STAGES.filter((s) => s.key !== 'tis').map((s) => s.key),
                'All stages',
                st ? '' : stage,
              )}
            </FilterField>
            <FilterField label="Admin approval">
              {select('Admin approval', 'approval', ['Not Submitted', 'Pending', 'Approved', 'Rejected'], 'Any admin approval')}
            </FilterField>
            <FilterField label="Executive / CRM">{select('Executive / CRM', 'exec', opts.exec, 'Any executive / CRM')}</FilterField>
            <FilterField label="FR Contact Number">
              <SearchInput
                value={f('contact')}
                onChange={(v: string) => setF('contact', v)}
                placeholder="FR Contact Number"
                aria-label="FR Contact Number"
              />
            </FilterField>
            {ITEM_FILTERS.map((x) => (
              <FilterField key={x.key} label={LABEL[x.key]}>
                {select(LABEL[x.key], x.key, itemOpts(x), `${LABEL[x.key]}: all`)}
              </FilterField>
            ))}
          </FiltersButton>
          {can('Export') ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              onClick={() => {
                exportInstallations(
                  filtered.map(({ r, row }) => ({
                    r,
                    franchise: row?.frName ?? r.frId,
                    location: row?.location ?? '',
                    model: row?.model ?? '',
                  })),
                  `site-installation-${todayIso()}`,
                )
                toast.success(`${filtered.length} installation record(s) exported`)
              }}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {active.length ? (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line px-3 py-1.5">
            {active.map((k) => (
              <FilterChip key={k} label={`${LABEL[k]}: ${f(k)}`} onClear={() => setF(k, '')} />
            ))}
            <Button size="sm" variant="secondary" icon="x" className="shrink-0" onClick={() => drill({ history })}>
              Clear
            </Button>
          </div>
        ) : null}
        <DataTable
          numberFrom={(cur - 1) * size}
          minWidth={1480}
          rows={pageRows}
          rowKey={(x: Item) => x.r.id}
          empty={
            <EmptyState
              icon="wrench"
              title="No installation records found."
              action={
                canStart ? (
                  <LinkButton to="/projects/installation/new" size="sm" icon="plus">
                    Start a new site installation
                  </LinkButton>
                ) : undefined
              }
            />
          }
          columns={[
            {
              key: 'sn',
              header: 'S.N.',
              cell: (x: Item) => <span className="whitespace-nowrap text-muted">{(cur - 1) * size + pageRows.indexOf(x) + 1}</span>,
            },
            {
              key: 'id',
              header: 'Installation',
              cell: ({ r }: Item) => (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Link
                    to={link(`/projects/installation/${encodeURIComponent(r.id)}`)}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {r.id}
                  </Link>
                  {r.locked ? <Icon name="lock" size={11} className="text-success-700" /> : null}
                </span>
              ),
            },
            { key: 'site', header: 'Site ID', cell: ({ r }: Item) => <span className="whitespace-nowrap">{r.siteId}</span> },
            {
              key: 'fr',
              header: 'Franchise',
              cell: ({ r, row }: Item) => <span className="block max-w-[200px] truncate">{row?.frName ?? r.frId}</span>,
            },
            {
              key: 'frContact',
              header: 'FR Contact Number',
              cell: (x: Item) => <span className="whitespace-nowrap">{contactOf(x).mobile || '—'}</span>,
            },
            {
              key: 'frEmail',
              header: 'FR Email',
              cell: (x: Item) => (
                <span className="block max-w-[200px] truncate" title={contactOf(x).email}>
                  {contactOf(x).email || '—'}
                </span>
              ),
            },
            {
              key: 'loc',
              header: 'Site Location',
              cell: ({ row }: Item) => (
                <span className="block max-w-[180px] truncate" title={row?.location}>
                  {row?.location}
                </span>
              ),
            },
            { key: 'model', header: 'Model', cell: ({ row }: Item) => <span className="whitespace-nowrap">{row?.model}</span> },
            {
              key: 'exec',
              header: 'Executive / CRM',
              cell: ({ r }: Item) => (
                <span className="whitespace-nowrap">
                  {r.executive}
                  <span className="block text-caption text-muted">CRM · {r.crmExecutive}</span>
                </span>
              ),
            },
            {
              key: 'stage',
              header: 'Current stage',
              cell: ({ r }: Item) => (
                <span className="whitespace-nowrap">
                  {currentStage(r).n}. {currentStage(r).short}
                </span>
              ),
            },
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
                    {!pr && !rj ? (
                      <span className="text-label text-muted">
                        {r.photos.some((p) => !p.deleted && !p.replacedById) ? 'All reviewed' : 'None yet'}
                      </span>
                    ) : null}
                  </span>
                )
              },
            },
            {
              key: 'status',
              header: 'Status',
              cell: ({ r }: Item) => (
                <span className="whitespace-nowrap">
                  <Status s={r.status} />
                </span>
              ),
            },
            { key: 'approval', header: 'Admin approval', cell: ({ r }: Item) => <span className="whitespace-nowrap">{r.approval}</span> },
            {
              key: 'upd',
              header: 'Updated',
              cell: ({ r }: Item) => <span className="whitespace-nowrap text-muted">{fmtDay(r.updatedAt)}</span>,
            },
            {
              key: 'open',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: ({ r }: Item) => (
                <LinkButton to={link(`/projects/installation/${encodeURIComponent(r.id)}`)} size="sm" icon="eye" variant="brand-outline">
                  Open
                </LinkButton>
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
