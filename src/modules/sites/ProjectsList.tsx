// Projects — v2 list of the Project Site Register (one project per site). Replaces the Projects hub tiles and the
// register pages /projects/{active,complete,incomplete,closed,archived} and Others (/projects/other[/closed]).
// Same filters (in the URL), lifecycle split, export and row actions; KPIs, charts and the AI overview stay on
// "Insights" (/projects/ai-overview, current screen).
import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LIFECYCLES, LIFECYCLE_MEANING, PENDING_CATEGORIES, exportSiteMaster, type Lifecycle, type SiteMasterRow } from '@/data/projects'
import { can, usePerms, useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { canInstall, useAiSummary, useInstallAccess } from '@/data/siteInstallation'
import { apiEnabled } from '@/lib/api'
import { Link } from 'react-router-dom'
import { useReportMode } from '@/lib/useReportMode'
import { isReportView } from '@/lib/reportView'
import SiteMis from './SiteMis'
import { siteIdsWithAging, useSiteMasterData } from './projects/metrics'
import { AGING, type AgingBucket } from './projects/format'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { Menu } from './RowMenu'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterChip, Progress, Status, dDate, enc, todayIso, uniq, useSitesReady, withReport } from './lib'
import { PendingApplicationsBox } from '@/modules/franchise/PendingApplications'

const PATH_STATUS: [string, Lifecycle][] = [
  ['/projects/complete', 'Completed'],
  ['/projects/incomplete', 'Incomplete'],
  ['/projects/closed', 'Closed'],
  ['/projects/archived', 'Archived'],
  ['/projects/other/closed', 'Closed'],
]
const FILTERS = [
  'q',
  'status',
  'fr',
  'mf',
  'smf',
  'state',
  'loc',
  'model',
  'stage',
  'exec',
  'pending',
  'from',
  'to',
  'month',
  'aging',
] as const
type FKey = (typeof FILTERS)[number]
type DialogKey = 'fr' | 'mf' | 'smf' | 'state' | 'loc' | 'model' | 'stage' | 'exec' | 'from' | 'to' | 'month' | 'aging'
const LABEL: Record<Exclude<FKey, 'q' | 'status'>, string> = {
  fr: 'Franchise',
  mf: 'Master franchise',
  smf: 'Super master franchise',
  state: 'State',
  loc: 'Location',
  model: 'Model',
  stage: 'Stage',
  exec: 'Project executive',
  pending: 'Pending module',
  from: 'Created from',
  to: 'Created to',
  month: 'Completed in',
  aging: 'Task age (days)',
}

// Sumit 8d8afe2 (modules/sites/projects/bands.tsx) "Stage" filter — same options and rule, read from the site's installation record.
const STAGES: [string, string][] = [
  ['prep', 'Site preparation'],
  ['install', 'Installation in progress'],
  ['tech', 'Tech live · cash pending'],
  ['live', 'Cash live'],
]
function stageOk(r: SiteMasterRow, stage: string) {
  if (!stage) return true
  const tech = r.install?.activation.techLive === 'Live'
  const cash = r.install?.activation.cashLive === 'Live'
  const atm = r.install?.equipment.atm_installed?.status ?? 'Pending'
  return (
    (stage === 'live' && cash) ||
    (stage === 'tech' && tech && !cash) ||
    (stage === 'install' && !tech && atm !== 'Pending') ||
    (stage === 'prep' && atm === 'Pending')
  )
}
const chipValue = (k: string, v: string) => (k === 'stage' ? (STAGES.find(([x]) => x === v)?.[1] ?? v) : v)

export default function ProjectsList() {
  return isReportView() ? <SiteMis /> : <ProjectsRegister />
}

function ProjectsRegister() {
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const role = useRole()
  usePerms()
  useInstallAccess()
  const { isReport } = useReportMode()
  const { rows, tasks, installs } = useSiteMasterData()
  const sitesLoading = useSitesReady()
  const { values, page, params, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [filtersOpen, setFiltersOpen] = useState(false)

  const isOther = location.pathname.startsWith('/projects/other')
  const pathStatus = PATH_STATUS.find(([p]) => location.pathname.startsWith(p))?.[1] ?? ''
  // The path picks the first tab (e.g. /projects/incomplete); "all" in the URL overrides it.
  // (The current app wrote an empty `?status=` for "All" on a preset path; old links keep working.)
  const status = values.status === 'all' || (params.has('status') && !values.status) ? '' : values.status || pathStatus

  const scope = useMemo(
    () => (isOther ? rows.filter((r) => r.lifecycle === 'Closed' || r.lifecycle === 'Archived') : rows),
    [rows, isOther],
  )
  const base = useMemo(() => {
    const q = values.q.toLowerCase()
    const loc = values.loc.toLowerCase()
    const agingSet = values.aging ? siteIdsWithAging(tasks, values.aging as AgingBucket) : null
    return scope.filter(
      (r) =>
        (!q ||
          r.site.siteId.toLowerCase().includes(q) ||
          r.p.loiNumber.toLowerCase().includes(q) ||
          r.site.atmId.toLowerCase().includes(q) ||
          r.p.siteName.toLowerCase().includes(q)) &&
        (!values.fr || r.frName === values.fr) &&
        (!values.mf || r.hier.mf === values.mf) &&
        (!values.smf || r.hier.smf === values.smf) &&
        (!values.state || r.site.state === values.state) &&
        (!loc || r.location.toLowerCase().includes(loc) || r.site.address.toLowerCase().includes(loc) || r.site.pin.includes(loc)) &&
        (!values.model || r.model === values.model) &&
        stageOk(r, values.stage) &&
        (!values.exec || r.p.executive === values.exec) &&
        (!values.pending || r.pending.some((p) => p.cat === values.pending)) &&
        (!values.from || r.p.createdAt.slice(0, 10) >= values.from) &&
        (!values.to || r.p.createdAt.slice(0, 10) <= values.to) &&
        (!values.month || (r.completedOn ?? '').startsWith(values.month)) &&
        (!agingSet || agingSet.has(r.site.siteId)),
    )
  }, [scope, values, tasks])
  const filtered = useMemo(() => (status ? base.filter((r) => r.lifecycle === status) : base), [base, status])
  const pageRows = filtered.slice((page - 1) * limit, page * limit)
  const count = (l: Lifecycle) => base.filter((r) => r.lifecycle === l).length

  const opts = useMemo(
    () => ({
      fr: uniq(scope.map((r) => r.frName)),
      mf: uniq(scope.map((r) => r.hier.mf)),
      smf: uniq(scope.map((r) => r.hier.smf)),
      state: uniq(scope.map((r) => r.site.state)),
      model: uniq(scope.map((r) => r.model)),
      exec: uniq(scope.map((r) => r.p.executive)),
    }),
    [scope],
  )
  const chipKeys = (Object.keys(LABEL) as (keyof typeof LABEL)[]).filter((k) => k !== 'pending' && values[k])
  const dialogCount = chipKeys.length
  const anyFilter = Boolean(values.q || values.pending || chipKeys.length)
  // Clears the filters only; the lifecycle tab stays (one URL update).
  const clearAll = () => {
    search.reset()
    update(Object.fromEntries(FILTERS.filter((k) => k !== 'status').map((k) => [k, ''])))
  }
  const canEdit = can('Edit') && !isReport
  const mayStartInstall = !isReport && canInstall('Start')
  const installBlocked = Boolean(routeGate('/projects/installation', role))
  const masterBlocked = Boolean(routeGate('/projects/site-master', role))
  const awaiting = installs.filter((r) => r.status === 'Pending Admin Approval').length
  const lifecycles: Lifecycle[] = isOther ? ['Closed', 'Archived'] : LIFECYCLES
  const recordPath = (r: SiteMasterRow) => `/projects/${r.lifecycle === 'Archived' ? 'archived' : 'active'}/${enc(r.p.id || r.site.siteId)}`
  const title = isOther ? 'Closed and archived sites' : 'Site mapping'

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        meta={<Badge>{scope.length.toLocaleString('en-IN')}</Badge>}
        singleLine
        actions={
          <>
            {
              <>
                {!isOther ? (
                  <LinkButton to={withReport('/projects/ai-overview', isReport)} variant="brand-outline" size="sm" icon="sparkles">
                    Insights
                  </LinkButton>
                ) : (
                  <LinkButton to={withReport('/projects/active', isReport)} variant="brand-outline" size="sm" icon="folder">
                    All projects
                  </LinkButton>
                )}
                {!isOther ? (
                  <LinkButton to={withReport('/projects/other', isReport)} variant="brand-outline" size="sm" icon="inbox">
                    Closed and archived
                  </LinkButton>
                ) : null}
                {!isReport && !isOther && !installBlocked && awaiting ? (
                  <LinkButton
                    to={withReport('/projects/installation?status=Pending%20Admin%20Approval', isReport)}
                    variant="brand-outline"
                    size="sm"
                    icon="clock"
                  >
                    Awaiting approval ({awaiting})
                  </LinkButton>
                ) : null}
                {!isReport && !masterBlocked ? (
                  <LinkButton to="/projects/site-master" variant="brand-outline" size="sm" icon="building">
                    Site master
                  </LinkButton>
                ) : null}
                {can('Export') ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="download"
                    onClick={() => {
                      exportSiteMaster(filtered, `site-master-${todayIso()}`)
                      toast.success(`${filtered.length} site record(s) exported`)
                    }}
                  >
                    Export CSV
                  </Button>
                ) : null}
              </>
            }
          </>
        }
      />

      {!isOther ? <AiStrip rows={rows} isReport={isReport} /> : null}
      {/* Applications submitted but not approved yet: their sites arrive here on approval. */}
      {!isOther && !isReport ? <PendingApplicationsBox title="Sites awaiting approval" /> : null}

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['site', 'sites']}
          view={
            <Select
              className="w-44! shrink-0"
              aria-label="Status"
              title={status ? LIFECYCLE_MEANING[status as Lifecycle] : undefined}
              value={status || 'all'}
              onChange={(e: { target: { value: string } }) => {
                const v = e.target.value
                update({ status: v === 'all' ? (pathStatus ? 'all' : '') : v === pathStatus ? '' : v })
              }}
            >
              <option value="all">All projects ({base.length.toLocaleString('en-IN')})</option>
              {lifecycles.map((l) => (
                <option key={l} value={l}>
                  {l} ({count(l).toLocaleString('en-IN')})
                </option>
              ))}
            </Select>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search site, LOI, ATM, name', label: 'Search projects' }}
        >
          <Select
            className="w-48! shrink-0"
            value={values.pending}
            onChange={(e: { target: { value: string } }) => update({ pending: e.target.value })}
            aria-label="Pending module"
          >
            <option value="">Any pending module</option>
            {PENDING_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Button variant="secondary" size="sm" icon="filter" className="shrink-0" onClick={() => setFiltersOpen(true)}>
            Filters{dialogCount ? ` (${dialogCount})` : ''}
          </Button>
          {chipKeys.map((k) => (
            <FilterChip key={k} label={`${LABEL[k]}: ${chipValue(k, values[k])}`} onClear={() => update({ [k]: '' })} />
          ))}
          {anyFilter ? (
            <Button variant="secondary" size="sm" icon="x" className="shrink-0" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          loading={sitesLoading && !rows.length}
          rows={pageRows}
          rowKey={(r: SiteMasterRow) => r.site.siteId}
          onRowClick={(r: SiteMasterRow) => navigate(withReport(recordPath(r), isReport))}
          minWidth={1180}
          empty={
            <EmptyState
              icon={anyFilter || status ? 'search' : 'folder'}
              title={anyFilter ? 'No projects match these filters' : status ? `No ${status.toLowerCase()} projects` : 'No projects yet'}
              description={
                anyFilter
                  ? 'Try another search or clear the filters.'
                  : status
                    ? 'Pick another tab to see the other projects.'
                    : 'A project is created with every site in Master Data.'
              }
              action={
                anyFilter ? (
                  <Button variant="secondary" size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          }
          columns={[
            {
              key: 'site',
              header: 'Site ID',
              cell: (r: SiteMasterRow) => (
                <span className="block whitespace-nowrap">
                  <span className="block font-medium text-brand-700">{r.site.siteId}</span>
                </span>
              ),
            },
            {
              key: 'fr',
              header: 'Franchise',
              cell: (r: SiteMasterRow) => (
                <span className="block max-w-52">
                  <span className="block truncate font-medium text-ink" title={r.frName}>
                    {r.frName}
                  </span>
                  <span className="block truncate text-caption text-muted">
                    {r.hier.mf ? `MF · ${r.hier.mf}` : r.hier.smf ? `SMF · ${r.hier.smf}` : 'Direct'}
                  </span>
                </span>
              ),
            },
            { key: 'loc', header: 'Location', cell: (r: SiteMasterRow) => <span className="whitespace-nowrap">{r.location}</span> },
            { key: 'model', header: 'Model', cell: (r: SiteMasterRow) => <span className="whitespace-nowrap">{r.model}</span> },
            {
              key: 'exec',
              header: 'Executive',
              cell: (r: SiteMasterRow) => <span className="whitespace-nowrap">{r.p.executive}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              cell: (r: SiteMasterRow) => (
                <span className="block w-32">
                  <Status s={r.lifecycle} dot />
                  <Progress pct={r.pct} className="mt-1" />
                </span>
              ),
            },
            {
              key: 'pending',
              header: 'Pending module',
              cell: (r: SiteMasterRow) =>
                r.pending.length ? (
                  <span className="flex max-w-72 flex-wrap gap-1">
                    {r.pending.slice(0, 2).map((p) => (
                      <Badge key={p.cat} tone="warning">
                        {p.cat}
                      </Badge>
                    ))}
                    {r.pending.length > 2 ? <span className="text-caption text-muted">+{r.pending.length - 2}</span> : null}
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                ),
            },
            {
              key: 'target',
              header: 'Target',
              cell: (r: SiteMasterRow) => (
                <span className="block whitespace-nowrap">
                  <span className="block text-muted">{dDate(r.p.targetDate) || '—'}</span>
                  {r.overdue ? <Badge tone="danger">Overdue</Badge> : null}
                </span>
              ),
            },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: SiteMasterRow) => (
                <span className="flex gap-0.5">
                  {canEdit ? (
                    <LinkButton
                      to={`${recordPath(r)}?edit=1`}
                      variant="ghost"
                      size="icon-sm"
                      icon="edit"
                      aria-label="Edit project"
                      title="Edit project"
                    />
                  ) : null}
                  <LinkButton
                    to={withReport(`${recordPath(r)}?tab=activity`, isReport)}
                    variant="ghost"
                    size="icon-sm"
                    icon="history"
                    aria-label="Activity history"
                    title="Activity history"
                  />
                  {!isReport && !installBlocked && (r.install || mayStartInstall) ? (
                    <LinkButton
                      to={
                        r.install
                          ? withReport(`/projects/installation/${enc(r.install.id)}`, isReport)
                          : `/projects/installation/new?site=${enc(r.site.siteId)}`
                      }
                      variant="ghost"
                      size="icon-sm"
                      icon="wrench"
                      aria-label={r.install ? `Site installation · ${r.install.status}` : 'Start site installation'}
                      title={r.install ? `Site installation · ${r.install.status}` : 'Start site installation'}
                    />
                  ) : null}
                  {isReport ? null : (
                    <Menu
                      label="Related modules"
                      items={[
                        { label: 'Site profile (Master Data)', to: `/projects/site-master/${enc(r.site.siteId)}` },
                        { label: 'Legal', to: `/legal/sites/${enc(r.site.siteId)}` },
                        { label: 'Finance · account mapping', to: '/finance/settlement-bank/account-mapping' },
                        { label: 'Franchise network', to: `/franchise/network/${enc(r.site.frId)}` },
                      ]
                        .filter((m) => !routeGate(m.to, role))
                        .map((m) => ({ ...m, to: withReport(m.to, isReport) }))}
                    />
                  )}
                </span>
              ),
            },
          ]}
        />
        {filtered.length > 0 ? (
          <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {filtersOpen ? (
        <FiltersDialog
          values={values}
          opts={opts}
          onClose={() => setFiltersOpen(false)}
          onApply={(next) => {
            update(next)
            setFiltersOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

function FiltersDialog({
  values,
  opts,
  onApply,
  onClose,
}: {
  values: Record<FKey, string>
  opts: Record<'fr' | 'mf' | 'smf' | 'state' | 'model' | 'exec', string[]>
  onApply: (v: Partial<Record<FKey, string>>) => void
  onClose: () => void
}) {
  const keys: DialogKey[] = ['fr', 'mf', 'smf', 'state', 'loc', 'model', 'stage', 'exec', 'from', 'to', 'month', 'aging']
  const [d, setD] = useState<Record<DialogKey, string>>(
    () => Object.fromEntries(keys.map((k) => [k, values[k]])) as Record<DialogKey, string>,
  )
  const on = (k: DialogKey) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value })
  const sel = (k: 'fr' | 'mf' | 'smf' | 'state' | 'model' | 'exec') => (
    <Field label={LABEL[k]} htmlFor={`pf-${k}`}>
      <Select id={`pf-${k}`} value={d[k]} onChange={on(k)}>
        <option value="">{k === 'model' ? 'All models' : 'All'}</option>
        {opts[k].map((o) => (
          <option key={o}>{o}</option>
        ))}
      </Select>
    </Field>
  )
  return (
    <Modal
      open
      size="lg"
      title="Filter projects"
      onClose={onClose}
      footer={
        <>
          <Button
            icon="refresh"
            variant="edit-outline"
            onClick={() => setD(Object.fromEntries(keys.map((k) => [k, ''])) as Record<DialogKey, string>)}
          >
            Reset
          </Button>
          <Button icon="search" onClick={() => onApply(d)}>
            Apply filters
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {sel('fr')}
        {sel('mf')}
        {sel('smf')}
        {sel('state')}
        <Field label={LABEL.loc} htmlFor="pf-loc">
          <Input id="pf-loc" value={d.loc} onChange={on('loc')} placeholder="City, district or PIN" />
        </Field>
        {sel('model')}
        <Field label={LABEL.stage} htmlFor="pf-stage">
          <Select id="pf-stage" value={d.stage} onChange={on('stage')}>
            <option value="">All stages</option>
            {STAGES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {sel('exec')}
        <Field label={LABEL.from} htmlFor="pf-from">
          <Input id="pf-from" type="date" value={d.from} onChange={on('from')} />
        </Field>
        <Field label={LABEL.to} htmlFor="pf-to">
          <Input id="pf-to" type="date" value={d.to} onChange={on('to')} />
        </Field>
        <Field label={LABEL.month} hint="Completed projects only" htmlFor="pf-month">
          <Input id="pf-month" type="month" value={d.month} onChange={on('month')} />
        </Field>
        <Field label={LABEL.aging} hint="Sites with an open project or installation task of this age" htmlFor="pf-aging">
          <Select id="pf-aging" value={d.aging} onChange={on('aging')}>
            <option value="">Any</option>
            {AGING.map((a) => (
              <option key={a} value={a}>
                {a} days
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

/** AI summary strip (Site spec §4.3): rule-based headline for the sites I can see, linking to the full AI overview. */
function AiStrip({ rows, isReport }: { rows: SiteMasterRow[]; isReport: boolean }) {
  const ai = useAiSummary(90, { log: false })
  const local = useMemo(() => {
    const incomplete = rows.filter((r) => r.lifecycle === 'Incomplete')
    const counts: Record<string, number> = {}
    incomplete.forEach((r) => r.pending.forEach((p) => (counts[p.cat] = (counts[p.cat] ?? 0) + 1)))
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
    return { total: rows.length, incomplete: incomplete.length, overdue: rows.filter((r) => r.overdue).length, top }
  }, [rows])
  const d = apiEnabled ? ai.data : null
  const total = d?.total ?? local.total
  const incomplete = d?.lifecycle.Incomplete ?? local.incomplete
  const overdue = d?.overdue ?? local.overdue
  const high = d ? d.recommendations.filter((r) => r.priority === 'High').length : null
  const text =
    d?.summary ??
    `${local.incomplete} of ${local.total} project(s) are incomplete${local.top ? `; the most common gap is ${local.top[0]} (${local.top[1]})` : ''}. ${local.overdue} project(s) are past their target date.`
  return (
    <Card className="mb-3 shrink-0 overflow-hidden">
      <div className="flex items-center gap-3 px-3 py-1.5">
        <Badge tone="info">AI summary</Badge>
        {(() => {
          const line =
            apiEnabled && ai.loading && !d ? 'Analysing projects…' : ai.error && apiEnabled ? `AI summary unavailable: ${ai.error}` : text
          return (
            <span className="min-w-0 flex-1 truncate text-body text-ink" title={line}>
              {line}
            </span>
          )
        })()}
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs">
          <Badge>{total} total</Badge>
          <Badge tone="warning">{incomplete} incomplete</Badge>
          <Badge tone={overdue ? 'danger' : 'neutral'}>{overdue} overdue</Badge>
          {high != null ? <Badge tone={high ? 'danger' : 'neutral'}>{high} high priority</Badge> : null}
        </span>
        <Link
          to={withReport('/projects/ai-overview', isReport)}
          className="shrink-0 whitespace-nowrap text-body font-medium text-brand-700 hover:underline"
        >
          Open AI overview
        </Link>
      </div>
    </Card>
  )
}
