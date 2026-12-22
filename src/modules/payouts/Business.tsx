// /finance/business-model (and /business/sites): Business Model sites as a direct list instead of the tile hub.
// Same data as the current BM Site Master (search, approval / status / category filters, CSV download, open a site,
// map a new site) plus the hub's figures (latest P&L, loss-making sites, incomplete expenses, draft forecasts).
// The other BM screens (categories, site payouts, P&L, expenses, cash forecast) are the current screens, one click away.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { bmPnl, monthLabel, sumP, useBusiness, type BmSite } from '@/data/payout'
import { metaOf, useBmLocal } from './business/bmStore'
import { CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, LinkButton, PageHeader, Pagination, Select } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { AreaTabs, PayoutDataNotice, Status, dateOnly, inr, monthName, useFirstLoad, type SelectEvent, MetaBadge, NoteLine } from './shared'

const FILTERS = ['q', 'approval', 'status', 'cat'] as const
// The current app has no exported option lists for BM site approval / status (its screens inline them); these are
// typed against the data layer's BmSite, so the compiler fails if the data layer gains or drops a value.
const APPROVAL_LABEL = { Pending: 'Waiting for approval', Approved: 'Approved', Rejected: 'Rejected' } satisfies Record<
  BmSite['approval'],
  string
>
const STATUS_LABEL = { Active: 'Active', Inactive: 'Inactive' } satisfies Record<BmSite['status'], string>
const APPROVALS = Object.keys(APPROVAL_LABEL) as BmSite['approval'][]
const SITE_STATUSES = Object.keys(STATUS_LABEL) as BmSite['status'][]
const BM_SCREENS = [
  { value: 'sites', label: 'Sites', to: '/finance/business-model/sites' },
  { value: 'categories', label: 'Categories', to: '/finance/business-model/categories' },
  { value: 'payouts', label: 'Site payouts', to: '/finance/business-model/payouts' },
  { value: 'pnl', label: 'P&L', to: '/finance/business-model/pnl' },
  { value: 'expenses', label: 'Site expenses', to: '/finance/site-expenses' },
  { value: 'forecast', label: 'Cash forecast', to: '/operations/bm-cash-forecast' },
]

export default function Business() {
  useRole()
  const navigate = useNavigate()
  const b = useBusiness()
  const local = useBmLocal()
  const loading = useFirstLoad()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const catName = useMemo(() => new Map(b.bmCategories.map((c) => [c.code, c.name])), [b.bmCategories])

  const stats = useMemo(() => {
    const months = [...new Set(b.bmPayouts.map((p) => p.month))].sort()
    const latest = months[months.length - 1] ?? ''
    const pnl = b.bmSites.map((s) => bmPnl(b, s.atmId, latest))
    return {
      latest,
      pending: b.bmSites.filter((s) => s.approval === 'Pending').length,
      net: sumP(pnl.map((p) => p.net)),
      loss: pnl.filter((p) => p.status === 'Loss Making').length,
      incomplete: pnl.filter((p) => p.status === 'Incomplete').length,
      draftForecast: b.forecasts.filter((f) => f.status === 'Draft').length,
    }
  }, [b])

  // counts on the screen tabs, as the current hub's tile badges
  const tabCount: Record<string, string | number | undefined> = {
    sites: b.bmSites.length,
    categories: `${b.bmCategories.length} categories`,
    payouts: `${b.bmPayouts.length} entries`,
  }

  const rows = useMemo(() => {
    const s = values.q.toLowerCase()
    return b.bmSites.filter(
      (x) =>
        (!values.approval || x.approval === values.approval) &&
        (!values.status || x.status === values.status) &&
        (!values.cat || x.category === values.cat) &&
        (!s || `${x.code} ${x.atmId} ${x.siteId} ${x.mf} ${x.superMf} ${x.city} ${x.state}`.toLowerCase().includes(s)),
    )
  }, [b.bmSites, values.q, values.approval, values.status, values.cat])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.approval || values.status || values.cat)

  const download = () =>
    downloadCsv(
      'bm_site_master',
      [
        'BM Site Code',
        'ATM ID',
        'Site ID',
        'Vertical',
        'Category',
        'Super MF',
        'MF',
        'Business Model',
        'City',
        'State',
        'Effective From',
        'Effective To',
        'Approval',
        'Status',
      ],
      rows.map((r) => [
        r.code,
        r.atmId,
        r.siteId,
        'Business Model',
        catName.get(r.category) ?? r.category,
        r.superMf,
        r.mf,
        r.businessModel,
        r.city,
        r.state,
        r.effectiveFrom,
        r.effectiveTo ?? '',
        r.approval,
        r.status,
      ]),
    )
  const clearAll = () => {
    search.reset()
    clear()
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/business-model" />
      <PayoutDataNotice />
      <PageHeader
        title="Business model sites"
        meta={
          <>
            <Badge>{b.bmSites.length} sites</Badge>
            {stats.pending ? <Badge tone="warning">{stats.pending} waiting for approval</Badge> : null}
            <MetaBadge
              tone={stats.net < 0 ? 'danger' : 'brand'}
              to="/finance/business-model/pnl"
              title={stats.latest ? `Net P&L · latest month with payouts (${monthLabel(stats.latest)})` : 'No site payouts yet'}
            >
              P&L {inr(stats.net)}
              {stats.latest ? ` · ${monthName(stats.latest)}` : ''}
            </MetaBadge>
            {stats.loss ? (
              <MetaBadge tone="danger" to="/finance/business-model/pnl" title="Loss-making sites: open the P&L register">
                {stats.loss} loss-making
              </MetaBadge>
            ) : null}
            {stats.incomplete ? (
              <MetaBadge
                tone="warning"
                to="/finance/site-expenses"
                title="Sites with incomplete expenses: enter rent, electricity and staff costs"
              >
                {stats.incomplete} incomplete expenses
              </MetaBadge>
            ) : null}
            {stats.draftForecast ? (
              <MetaBadge tone="warning" to="/operations/bm-cash-forecast" title="Draft cash forecasts (cash forecast and ALF)">
                {stats.draftForecast} draft forecasts
              </MetaBadge>
            ) : null}
          </>
        }
        singleLine
        actions={
          <>
            <LinkButton to="/finance/business-model/sites/new" size="sm" icon="plus">
              Map BM site
            </LinkButton>
          </>
        }
      />

      <NoteLine text="Business model sites are a separate vertical. Only eligible master franchisees and super MFs can hold them (never a franchisee), they use their own categories, and BM profit never enters franchisee payout or team leader sharing. A changed mapping never deletes the old one; it goes back for approval." />
      <div className="mb-2 shrink-0">
        <Tabs
          chips
          className="!mb-0"
          value="sites"
          onChange={(v: string) => v !== 'sites' && navigate(BM_SCREENS.find((s) => s.value === v)!.to)}
          tabs={BM_SCREENS.map((s) => ({ ...s, count: tabCount[s.value] }))}
        />
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={rows.length}
          of={b.bmSites.length}
          noun={['site', 'sites']}
          view={
            <Select value={values.status} onChange={(e: SelectEvent) => update({ status: e.target.value })} aria-label="Status">
              <option value="">Any status</option>
              {SITE_STATUSES.map((v) => (
                <option key={v} value={v}>
                  {STATUS_LABEL[v]}
                </option>
              ))}
            </Select>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search code, ATM, MF, city', label: 'Search BM sites' }}
        >
          <FiltersButton count={[values.approval, values.cat].filter(Boolean).length} onReset={() => update({ approval: '', cat: '' })}>
            <FilterField label="Approval">
              <Select value={values.approval} onChange={(e: SelectEvent) => update({ approval: e.target.value })} aria-label="Approval">
                <option value="">Any approval</option>
                {APPROVALS.map((a) => (
                  <option key={a} value={a}>
                    {APPROVAL_LABEL[a]}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Category">
              <Select value={values.cat} onChange={(e: SelectEvent) => update({ cat: e.target.value })} aria-label="BM category">
                <option value="">Any category</option>
                {b.bmCategories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={download} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          loading={loading && !b.bmSites.length}
          rows={pageRows}
          rowKey={(r: BmSite) => r.code}
          onRowClick={(r: BmSite) => navigate(`/finance/business-model/sites/${r.code}`)}
          minWidth={1240}
          empty={
            <EmptyState
              icon={filtered ? 'search' : 'building'}
              title={filtered ? 'No BM sites match' : 'No business model sites yet'}
              description={filtered ? 'Try another search or filter.' : 'Map a BM site to an eligible MF or super MF.'}
              action={
                filtered ? (
                  <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                    Reset filters
                  </Button>
                ) : (
                  <LinkButton to="/finance/business-model/sites/new" size="sm" icon="plus">
                    Map BM site
                  </LinkButton>
                )
              }
            />
          }
          columns={[
            {
              key: 'code',
              header: 'BM site',
              cell: (r: BmSite) => (
                <span className="block whitespace-nowrap">
                  <span className="block font-medium text-ink">{r.atmId}</span>
                  <span className="block text-caption text-muted">
                    {r.code} · site {r.siteId}
                  </span>
                </span>
              ),
            },
            {
              key: 'cat',
              header: 'Category',
              cell: (r: BmSite) => (
                <span className="block max-w-44 truncate" title={catName.get(r.category) ?? r.category}>
                  {catName.get(r.category) ?? r.category}
                </span>
              ),
            },
            { key: 'smf', header: 'Super MF', cell: (r: BmSite) => <span className="whitespace-nowrap">{r.superMf || '—'}</span> },
            { key: 'mf', header: 'Master franchise', cell: (r: BmSite) => <span className="whitespace-nowrap">{r.mf || '—'}</span> },
            { key: 'model', header: 'Business model', cell: (r: BmSite) => <span className="whitespace-nowrap">{r.businessModel}</span> },
            {
              key: 'loc',
              header: 'City',
              cell: (r: BmSite) => (
                <span className="whitespace-nowrap">
                  {r.city}, {r.state}
                </span>
              ),
            },
            {
              key: 'eff',
              header: 'Effective',
              cell: (r: BmSite) => (
                <span className="whitespace-nowrap">
                  {dateOnly(r.effectiveFrom)} – {r.effectiveTo ? dateOnly(r.effectiveTo) : 'open'}
                </span>
              ),
            },
            {
              key: 'maker',
              header: 'Maker',
              cell: (r: BmSite) => <span className="whitespace-nowrap">{metaOf(local, 'siteMeta', r.code).maker}</span>,
            },
            { key: 'appr', header: 'Approval', cell: (r: BmSite) => <Status value={r.approval} /> },
            { key: 'st', header: 'Status', cell: (r: BmSite) => <Status value={r.status} dot={false} /> },
          ]}
        />
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
