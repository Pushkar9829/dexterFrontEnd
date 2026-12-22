import { useMemo, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { STATES } from '@/data/applications'
import { useFranchises, type Franchise, type Tier, TIER_TITLE } from '@/data/franchises'
import {
  agreementStatusOf,
  completionOf,
  NETWORK_STATUSES,
  useNetwork,
  usePortability,
  useSites,
  type NetworkNode,
  type PortabilityState,
  TIER_CODE,
} from '@/data/network'
import { buildIndex, CHILD_TIER, descendants, inrShort, TIER_SLUGS, type NetIndex } from './network/model'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Pagination,
  Select,
  StatCard,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { csvDate } from './shared'
import { useNetworkData } from './networkData'
import { TIER_SLUG } from './tiers'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Network dashboards (/franchise/dashboard/super-master | master | franchise). Same KPIs, scope picker, per-entity
// breakdown, filters (search, status, state) and CSV as the current screen, computed with the current app's network
// maths — but from data loaded fresh from the server (see networkData.ts). Scope, filters and page live in the URL.
// Without a backend the current screen is shown.

type Metrics = {
  children: number
  activeChildren: number
  inactiveChildren: number
  frCount: number
  activeFr: number
  sites: number
  operational: number
  incomplete: number
  pendingAgr: number
  pendingNoc: number
  transfers: number
  exits: number
  investment: number
}
const OPEN_TRANSFER = new Set(['Pending', 'Under Review', 'Approved'])
const OPEN_EXIT = new Set(['Requested', 'Under Review', 'Approved'])

/** Same maths as the current dashboard. */
function metricsFor(roots: NetworkNode[], tier: Tier, idx: NetIndex, port: PortabilityState): Metrics {
  const childTier = CHILD_TIER[tier]
  const all = new Map<string, NetworkNode>()
  const kids: NetworkNode[] = []
  roots.forEach((r) => {
    all.set(r.frId, r)
    descendants(idx, r.frId).forEach((d) => all.set(d.frId, d))
    if (childTier) kids.push(...(idx.children.get(r.frId) ?? []).filter((c) => c.tier === childTier))
  })
  const nodes = [...all.values()]
  const frs = nodes.filter((n) => n.tier === 'Franchise')
  const sites = nodes.flatMap((n) => idx.sitesByFr.get(n.frId) ?? [])
  const ids = new Set(all.keys())
  return {
    children: kids.length,
    activeChildren: kids.filter((k) => k.status === 'Active').length,
    inactiveChildren: kids.filter((k) => k.status !== 'Active').length,
    frCount: frs.length,
    activeFr: frs.filter((f) => f.status === 'Active').length,
    sites: sites.length,
    operational: sites.filter((s) => s.operational).length,
    incomplete: sites.filter((s) => !completionOf(s).complete).length,
    pendingAgr: sites.filter((s) => agreementStatusOf(s) === 'Pending').length,
    pendingNoc: nodes.filter((n) => n.nocPending).length,
    transfers: port.transfers.filter(
      (t) => OPEN_TRANSFER.has(t.status) && (t.subjectIds.some((i) => ids.has(i)) || ids.has(t.current.id) || ids.has(t.next.id)),
    ).length,
    exits: port.exits.filter((x) => OPEN_EXIT.has(x.status) && ids.has(x.frId)).length,
    investment: sites.reduce((a, s) => a + (s.investment || 0), 0),
  }
}

export default function NetworkDashboardPage() {
  const { tier: slug = '' } = useParams()
  const tier = TIER_SLUG[slug]
  if (!tier) return <Navigate to="/franchise/dashboard/super-master" replace />
  if (!apiEnabled) return <NeedsBackend />
  return <DashboardView key={tier} tier={tier} />
}

type Row = { node: NetworkNode; fr?: Franchise; m: Metrics }
type Col = { h: string; v: (r: Row) => ReactNode; csv: (r: Row) => string; align?: 'right' }
const FILTERS = ['scope', 'q', 'status', 'state'] as const

function DashboardView({ tier }: { tier: Tier }) {
  const navigate = useNavigate()
  const toast = useToast()
  const load = useNetworkData()
  const net = useNetwork()
  const st = useSites()
  const port = usePortability()
  const frs = useFranchises()
  const { values, page, update } = useUrlFilters(FILTERS)
  // state filter = the 'states' master (the built-in list while it has no active value / offline)
  const stateMaster = useMasterOptions('states', { fallback: STATES }).options
  const stateList = stateMaster.some((o) => !o.inactive) ? stateMaster.map((o) => o.value) : STATES
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const short = TIER_CODE[tier]
  const childTier = CHILD_TIER[tier]
  const childShort = childTier ? TIER_CODE[childTier] : ''
  const ready = !load.loading && !load.error

  const sites = load.sitesOk ? st.sites : []
  const idx = useMemo(() => buildIndex(net.nodes, sites), [net.nodes, sites])
  const frById = useMemo(() => new Map(frs.map((f) => [f.id, f])), [frs])
  const entities = useMemo(() => Object.values(net.nodes).filter((n) => n.tier === tier && n.status !== 'Draft'), [net.nodes, tier])
  const rows: Row[] = useMemo(
    () => entities.map((node) => ({ node, fr: frById.get(node.frId), m: metricsFor([node], tier, idx, port) })),
    [entities, frById, tier, idx, port],
  )

  const scope = values.scope || 'all'
  const scopeNodes = useMemo(() => {
    if (scope === 'all') return entities
    if (tier === 'Franchise') return entities.filter((n) => n.parent.kind === scope)
    return entities.filter((n) => n.frId === scope)
  }, [scope, entities, tier])
  const k = useMemo(() => metricsFor(scopeNodes, tier, idx, port), [scopeNodes, tier, idx, port])

  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    return rows
      .filter((r) => (!values.status || r.node.status === values.status) && (!values.state || r.fr?.state === values.state))
      .filter(
        (r) =>
          !q ||
          [r.node.code, r.node.frId, r.fr?.name ?? '', r.node.parent.name, r.node.partnerCode].some((v) =>
            (v ?? '').toLowerCase().includes(q),
          ),
      )
      .sort((a, b) => b.m.sites - a.m.sites)
  }, [rows, values.q, values.status, values.state])
  const pageRows = filtered.slice((page - 1) * limit, page * limit)
  const filteredOn = Boolean(values.q || values.status || values.state)

  const kpis: { label: string; value: ReactNode; hint?: string }[] =
    tier === 'Franchise'
      ? [
          { label: 'Total franchise', value: k.frCount },
          { label: 'Active franchise', value: k.activeFr },
          { label: 'Inactive / hold franchise', value: k.frCount - k.activeFr },
          { label: 'Total ATM sites', value: k.sites },
          { label: 'Total investment', value: inrShort(k.investment) },
          { label: 'Operational sites', value: k.operational },
          { label: 'Pending projects', value: k.incomplete, hint: 'Project incomplete sites' },
          { label: 'Pending agreements', value: k.pendingAgr },
          { label: 'Pending NOC', value: k.pendingNoc },
          { label: 'Transfer requests', value: k.transfers, hint: 'Open requests' },
          { label: 'Exit requests', value: k.exits, hint: 'Open requests' },
        ]
      : [
          { label: `Total ${TIER_TITLE[childTier!]}`, value: k.children },
          { label: `Active ${TIER_TITLE[childTier!]}`, value: k.activeChildren },
          { label: `Inactive ${TIER_TITLE[childTier!]}`, value: k.inactiveChildren, hint: 'Inactive, hold, suspended, pending' },
          ...(tier === 'Super Master' ? [{ label: 'Total franchise network', value: k.frCount }] : []),
          { label: 'Total ATM sites', value: k.sites },
          { label: 'Operational sites', value: k.operational },
          { label: 'Project incomplete sites', value: k.incomplete },
          { label: 'Pending agreements', value: k.pendingAgr },
          { label: 'Pending NOC', value: k.pendingNoc },
          { label: 'Transfer requests', value: k.transfers, hint: 'Open requests' },
          { label: 'Exit requests', value: k.exits, hint: 'Open requests' },
          ...(tier === 'Master' ? [{ label: 'Total investment', value: inrShort(k.investment) }] : []),
        ]
  const kpiLink: Record<string, string> = { 'Transfer requests': '/franchise/mapping', 'Exit requests': '/franchise/exits' }

  const n = (v: number) => String(v)
  const num = (v: number) => <span className="tabular-nums">{v.toLocaleString('en-IN')}</span>
  const cols: Col[] = [
    {
      h: `${short} code`,
      v: (r) => (
        <Link to={`/franchise/network/${encodeURIComponent(r.node.frId)}`} className="font-medium text-brand-700 hover:underline">
          {r.node.code}
        </Link>
      ),
      csv: (r) => r.node.code,
    },
    {
      h: 'Name',
      v: (r) => (
        <Link
          to={`/franchise/master-data/${encodeURIComponent(r.node.frId)}`}
          className="block max-w-[16rem] truncate font-medium text-ink hover:text-brand-700"
        >
          {r.fr?.name ?? r.node.frId}
        </Link>
      ),
      csv: (r) => r.fr?.name ?? '',
    },
    ...(tier !== 'Super Master'
      ? [
          {
            h: 'Parent',
            v: (r: Row) => (
              <span className="block max-w-[12rem] truncate text-ink-soft">
                {r.node.parent.kind === 'Company' ? 'Direct company' : `${r.node.parent.kind} · ${r.node.parent.name}`}
              </span>
            ),
            csv: (r: Row) => `${r.node.parent.kind} ${r.node.parent.name}`,
          },
        ]
      : []),
    { h: 'State', v: (r) => r.fr?.state ?? '—', csv: (r) => r.fr?.state ?? '' },
    { h: 'Status', v: (r) => <StatusBadge value={r.node.status} />, csv: (r) => r.node.status },
    ...(tier !== 'Franchise'
      ? [
          { h: `${childShort}s`, v: (r: Row) => num(r.m.children), csv: (r: Row) => n(r.m.children), align: 'right' as const },
          {
            h: `Active ${childShort}s`,
            v: (r: Row) => num(r.m.activeChildren),
            csv: (r: Row) => n(r.m.activeChildren),
            align: 'right' as const,
          },
        ]
      : []),
    ...(tier === 'Super Master'
      ? [{ h: 'FR network', v: (r: Row) => num(r.m.frCount), csv: (r: Row) => n(r.m.frCount), align: 'right' as const }]
      : []),
    { h: 'Sites', v: (r) => <b className="tabular-nums">{r.m.sites}</b>, csv: (r) => n(r.m.sites), align: 'right' },
    { h: 'Operational', v: (r) => num(r.m.operational), csv: (r) => n(r.m.operational), align: 'right' },
    { h: 'Incomplete', v: (r) => num(r.m.incomplete), csv: (r) => n(r.m.incomplete), align: 'right' },
    {
      h: 'Investment',
      v: (r) => <span className="whitespace-nowrap tabular-nums">{inrShort(r.m.investment)}</span>,
      csv: (r) => String(r.m.investment),
      align: 'right',
    },
    { h: 'Pending agr.', v: (r) => num(r.m.pendingAgr), csv: (r) => n(r.m.pendingAgr), align: 'right' },
    { h: 'Pending NOC', v: (r) => num(r.m.pendingNoc), csv: (r) => n(r.m.pendingNoc), align: 'right' },
    { h: 'Transfers', v: (r) => num(r.m.transfers), csv: (r) => n(r.m.transfers), align: 'right' },
    { h: 'Exits', v: (r) => num(r.m.exits), csv: (r) => n(r.m.exits), align: 'right' },
  ]

  const download = () => {
    if (!filtered.length) return void toast.info('No records to download')
    downloadCsv(
      `${short.toLowerCase()}-network-breakdown-${csvDate()}`,
      cols.map((c) => c.h),
      filtered.map((r) => cols.map((c) => c.csv(r))),
    )
    toast.success(`${filtered.length} row(s) downloaded`)
  }

  const scopeOptions =
    tier === 'Franchise'
      ? [
          { value: 'MF', label: 'Under master franchise' },
          { value: 'Company', label: 'Direct company' },
          { value: 'Team Leader', label: 'Under Team Leader' },
        ]
      : [...rows]
          .sort((a, b) => a.node.code.localeCompare(b.node.code))
          .map((r) => ({ value: r.node.frId, label: `${r.node.code} · ${r.fr?.name ?? ''}` }))
  const clearAll = () => {
    search.reset()
    update({ q: '', status: '', state: '' })
  }

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={`${TIER_TITLE[tier]} dashboard`}
        info={
          tier === 'Franchise'
            ? 'Overall franchise dashboard — sites, investment, operational and pending projects.'
            : `${short} network: ${childShort}s, franchise network, sites and transfer status.`
        }
        breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]}
        actions={
          <>
            <Button variant="brand-outline" size="sm" icon="layers" onClick={() => navigate('/franchise/master-data/hierarchy')}>
              Hierarchy
            </Button>
            <Button variant="secondary" size="sm" icon="refresh" loading={load.loading} onClick={load.reload}>
              Refresh
            </Button>
            <Button size="sm" icon="plus" onClick={() => navigate(`/franchise/register/${TIER_SLUGS[tier]}`)}>
              Register {short}
            </Button>
          </>
        }
      />

      <Tabs
        value={tier}
        onChange={(t: Tier) => navigate(`/franchise/dashboard/${TIER_SLUGS[t]}`)}
        tabs={[
          { value: 'Super Master', label: 'SMF dashboard' },
          { value: 'Master', label: 'MF dashboard' },
          { value: 'Franchise', label: 'FR dashboard' },
        ]}
      />

      {load.error ? (
        <ErrorState message={load.error} onRetry={load.reload} />
      ) : !ready && !entities.length ? (
        <Loading />
      ) : (
        <>
          {!load.sitesOk ? (
            <Alert tone="warning" className="mb-3">
              Site figures are not shown: your role cannot read the site master.
            </Alert>
          ) : null}
          <Card className="mb-3 flex flex-wrap items-center gap-3 px-4 py-2.5">
            <span className="text-label font-medium text-ink">{tier === 'Franchise' ? 'Mapping' : `Scope (${short})`}</span>
            <Select
              className="min-w-64"
              value={scope}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ scope: e.target.value === 'all' ? '' : e.target.value })}
              aria-label="Scope"
            >
              <option value="all">{tier === 'Franchise' ? 'All franchises' : `All ${short}s (${rows.length})`}</option>
              {scopeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            {scope !== 'all' && tier !== 'Franchise' ? (
              <Link
                to={`/franchise/network/${encodeURIComponent(scope)}`}
                className="text-label font-medium text-brand-700 hover:underline"
              >
                Open profile
              </Link>
            ) : null}
            {load.loading ? <span className="text-label text-muted">Refreshing…</span> : null}
          </Card>

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((x) => (
              <StatCard key={x.label} label={x.label} value={x.value} hint={x.hint} to={kpiLink[x.label]} />
            ))}
          </div>

          <Card className="flex flex-col overflow-hidden">
            <ListBar
              title={`Per-${short} breakdown`}
              count={filtered.length}
              noun={['record', 'records']}
              view={
                <Select
                  className="w-40! shrink-0"
                  value={values.status}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
                  aria-label="Status"
                >
                  <option value="">All status</option>
                  {NETWORK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              }
              search={{
                value: search.draft,
                onChange: search.onChange,
                placeholder: `Search ${short} code, name, ID, parent`,
                label: 'Search',
              }}
            >
              <FiltersButton count={[values.state].filter(Boolean).length} onReset={() => update({ state: '' })}>
                <FilterField label="State">
                  <Select
                    value={values.state}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ state: e.target.value })}
                    aria-label="State"
                  >
                    <option value="">All states</option>
                    {stateList.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              </FiltersButton>
              <Button variant="secondary" size="sm" icon="download" onClick={download}>
                Export CSV
              </Button>
            </ListBar>
            <DataTable
              numberFrom={(page - 1) * limit}
              rows={pageRows}
              rowKey={(r: Row) => r.node.frId}
              minWidth={1300}
              empty={
                <EmptyState
                  icon={filteredOn ? 'search' : 'building'}
                  title={filteredOn ? 'No records match' : `No ${short}s yet`}
                  action={
                    filteredOn ? (
                      <Button variant="secondary" size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : null
                  }
                />
              }
              columns={cols.map((c) => ({ key: c.h, header: c.h, align: c.align, cell: c.v }))}
            />
            {filtered.length ? (
              <Pagination
                page={page}
                limit={limit}
                total={filtered.length}
                onPage={(p: number) => update({ page: p })}
                onLimit={setLimit}
              />
            ) : null}
          </Card>
        </>
      )}
    </div>
  )
}
