import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { STATES } from '@/data/applications'
import { downloadCsv } from '@/lib/export'
import { ApplicationWizard } from './ApplicationWizard'
import { GstBadge } from './ApplicationDocs'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDate, fmtDateTime } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { useFranchiseImport } from './ImportFranchises'
import { usePendingApplications, type PendingApp } from './PendingApplications'
import { FRANCHISE_LINKS, QuickLinks } from './links'
import { csvDate, FR_KYC_TONE, sdListLink, message, NETWORK_STATUSES, NETWORK_TONE, parentText, TIER_SHORT, TIERS, ToneBadge, useRights, type ApiFranchise, type Tier } from './shared'

// Franchises: one list for every tier (replaces the Franchise hub, Franchise database, the three tier lists and
// "Franchise registration"). Same data as the current app (GET /franchises), filters kept in the URL.
//
// Everything is server-side (GET /franchises, one page at a time): the text search covers name, franchise ID, code, city,
// partner code, owner and state (as the current app's search did), and "Not active" (every status except Active, as the
// current app's "Inactive" tile counted) is notStatus=Active. Tab counts are `limit=1` totals.

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'kyc-pending', label: 'Pending KYC' },
  { value: 'kyc-review', label: 'KYC in review' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'not-active', label: 'Not active' },
] as const
type TabKey = (typeof TABS)[number]['value']
const TAB_QUERY: Record<TabKey, { status?: string; kyc?: string; notStatus?: string }> = {
  all: {},
  active: { status: 'Active' },
  'kyc-pending': { kyc: 'Pending' },
  'kyc-review': { kyc: 'In review' },
  inactive: { status: 'Inactive' },
  'not-active': { notStatus: 'Active' },
}
const FILTERS = ['tab', 'q', 'tier', 'state', 'status', 'kyc'] as const
/** One list row per ATM: a franchise with several ATMs shows one row for each (its details repeated); none → one row. */
type SiteInfo = NonNullable<ApiFranchise['sites']>[number]
type FrRow = { f: ApiFranchise; atmId?: string; siteId?: string; site?: SiteInfo; key: string; app?: boolean }
/** A submitted application (not a franchise yet) as a Master data row: Under review / KYC pending until approved. */
const APP_TIER: Record<string, Tier> = { Franchise: 'Franchise', 'Master Franchise': 'Master', 'Super Master Franchise': 'Super Master' }
const appRow = (a: PendingApp): FrRow => ({
  key: `app-${a.appId}`,
  app: true,
  atmId: a.form?.existingAtmId || undefined,
  f: { frId: a.appId, name: a.form?.franchiseName || a.applicantName, tier: APP_TIER[a.type] ?? 'Franchise', city: a.city ?? '', state: a.state ?? '', contactMobile: a.form?.contactNumber, contactEmail: a.form?.email ?? a.applicantEmail, status: a.status, kyc: a.status === 'Under review' ? 'Awaiting admin approval' : 'In review', updatedAt: a.submittedAt, appGst: { appId: a.appId, status: a.gst?.status ?? 'Pending', gstin: a.gst?.gstin } } as unknown as ApiFranchise,
})
const hrefOf = (r: FrRow) => (r.app ? `/onboarding/applications/${encodeURIComponent(r.f.frId)}` : `/franchise/master-data/${encodeURIComponent(r.f.frId)}`)
const atmRows = (list: ApiFranchise[]): FrRow[] =>
  list.flatMap((f) => (f.sites?.length ? f.sites.map((s) => ({ f, atmId: s.atmId, siteId: s.siteId, site: s, key: `${f.frId}:${s.siteId}` })) : [{ f, key: f.frId }]))
/** MF column: the parent franchise group (Dexter India when mapped directly to the company). */
const mfOf = (f: ApiFranchise) => (f.parent?.kind === 'Company' ? 'Dexter India' : f.parent?.name || f.parent?.id || '')
const districtOf = (r: FrRow) => r.site?.district || ''
const stateOf = (r: FrRow) => r.site?.state || r.f.state || ''
const mobileOf = (f: ApiFranchise) => (f.contactMobile ? `+91 ${f.contactMobile}` : '')
type Base = { tier?: string; state?: string; status?: string; kyc?: string; q?: string; notStatus?: string }

/** Query for a tab on top of the dropdown filters; null when the two contradict (the tab then has nothing). */
function tabQuery(t: TabKey, base: Base): Base | null {
  const q = TAB_QUERY[t]
  if (q.status && base.status && q.status !== base.status) return null
  if (q.kyc && base.kyc && q.kyc !== base.kyc) return null
  if (t === 'not-active' && base.status === 'Active') return null
  return { ...base, ...q }
}

export default function FranchiseList() {
  const navigate = useNavigate()
  const toast = useToast()
  const allowOnb = useRights('Onboarding')
  const allowFr = useRights('Franchise')
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [wizard, setWizard] = useState(false)
  const [exporting, setExporting] = useState(false)
  const tab = (TABS.some((t) => t.value === values.tab) ? values.tab : 'all') as TabKey
  const tier = (TIERS as string[]).includes(values.tier) ? (values.tier as Tier) : undefined

  // Dropdown filters + search shared by the list, the tab counts and the export. Tab and dropdowns combine (AND).
  const base: Base = { tier, state: values.state || undefined, status: values.status || undefined, kyc: values.kyc || undefined, q: values.q.trim() || undefined }
  const query = tabQuery(tab, base)

  const list = useApi(
    () => (query ? get<Page<ApiFranchise>>('/franchises', { ...query, page, limit }) : Promise.resolve({ items: [], total: 0, page: 1, limit, pages: 1 } as Page<ApiFranchise>)),
    [JSON.stringify(query), page, limit],
  )
  const serverCounts = useApi(
    () =>
      Promise.all(
        TABS.map((t) => {
          const q = tabQuery(t.value, base)
          return q ? get<Page<ApiFranchise>>('/franchises', { ...q, limit: 1 }).then((r) => [t.value, r.total] as const) : Promise.resolve([t.value, 0] as const)
        }),
      ).then((pairs) => Object.fromEntries(pairs) as Record<TabKey, number>),
    [JSON.stringify(base)],
  )
  const counts: Partial<Record<TabKey, number>> | null = serverCounts.data
  const total = list.data?.total
  // Submitted applications sit at the top of the first page of the full list (they become franchises on approval).
  const pending = usePendingApplications()
  const showApps = tab === 'all' && page === 1 && !values.status && !values.kyc
  const qq = values.q.trim().toLowerCase()
  const appRows = showApps
    ? (pending.data ?? [])
        .filter((a) => !a.network?.frId) // installation started → the franchise itself is in the list
        .map(appRow)
        .filter(({ f, atmId }) => (!tier || f.tier === tier) && (!values.state || f.state === values.state) && (!qq || [f.frId, f.name, atmId, f.city, f.state].some((x) => (x ?? '').toLowerCase().includes(qq))))
    : []
  const rows = [...appRows, ...atmRows(list.data?.items ?? [])]
  const loading = list.loading
  const error = list.error
  const reload = () => (list.reload(), serverCounts.reload())

  const filtered = Boolean(values.q || values.tier || values.state || values.status || values.kyc)
  const clearAll = () => {
    search.reset()
    clear()
  }
  // A tab and a dropdown that say different things: picking one clears the other (one URL update).
  const pickTab = (v: string) => {
    const q = TAB_QUERY[v as TabKey] ?? {}
    update({ tab: v === 'all' ? '' : v, ...(q.status || (v === 'not-active' && base.status === 'Active') ? { status: '' } : {}), ...(q.kyc ? { kyc: '' } : {}) })
  }
  const pickStatus = (status: string) => update({ status, ...(TAB_QUERY[tab].status || (tab === 'not-active' && status === 'Active') ? { tab: '' } : {}) })
  const pickKyc = (kyc: string) => update({ kyc, ...(TAB_QUERY[tab].kyc ? { tab: '' } : {}) })

  const exportCsv = async () => {
    setExporting(true)
    try {
      const all = query ? await fetchAll<ApiFranchise>('/franchises', query) : []
      if (!all.length) {
        toast.info('No records to export')
        return
      }
      downloadCsv(
        `franchises-${csvDate()}`,
        ['Franchise ID', 'Site ID', 'ATM ID', 'Franchise name', 'Mobile number', 'Email ID', 'MF', 'Location', 'District', 'State', 'Project cash live date', 'Tier', 'Code', 'Parent', 'KYC status', 'GST status', 'Status', 'Owner', 'Last updated'],
        atmRows(all).map((r) => {
          const { f, atmId, siteId } = r
          return [f.frId, siteId ?? '', atmId ?? '', f.name, f.contactMobile ?? '', f.contactEmail ?? '', mfOf(f), f.city, districtOf(r), stateOf(r), r.site?.cashLiveDate ?? '', f.tier, f.code, parentText(f.parent), f.kyc, f.appGst?.status ?? '', f.status, f.owner ?? '', f.updatedAt ? fmtDateTime(f.updatedAt) : '']
        }),
      )
      toast.success(`${all.length} franchise records exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }
  // "Add franchise" opened the application form for a super master / master franchise (same rule as the current tier pages).
  const canAdd = (tier === 'Super Master' || tier === 'Master') && allowOnb('Create')
  const importer = useFranchiseImport({ defaultTier: tier, onDone: reload })

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Master data"
        meta={
          total != null ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge>{total.toLocaleString('en-IN')}</Badge>
              {pending.data?.length ? <Badge tone="warning">{pending.data.length.toLocaleString('en-IN')} awaiting approval</Badge> : null}
              {counts?.['kyc-pending'] ? <Badge tone="warning">{counts['kyc-pending'].toLocaleString('en-IN')} pending KYC</Badge> : null}
              {counts?.['kyc-review'] ? <Badge tone="info">{counts['kyc-review'].toLocaleString('en-IN')} KYC in review</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            {allowFr('Create') ? (
              <Button variant="secondary" size="sm" icon="file" onClick={importer.pick}>
                Import
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
              Export CSV
            </Button>
            {canAdd ? (
              <Button size="sm" icon="plus" onClick={() => setWizard(true)}>
                Add {TIER_SHORT[tier!]}
              </Button>
            ) : allowOnb('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/onboarding/applications/new')}>
                New application
              </Button>
            ) : null}
          </>
        }
      />
      <QuickLinks links={FRANCHISE_LINKS} />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={tab} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickTab(e.target.value)} aria-label="View">
            {TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value === 'all' ? 'All franchises' : t.label}
                {counts?.[t.value] != null ? ` (${counts[t.value]!.toLocaleString('en-IN')})` : ''}
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="Name, ID, ATM ID, Site ID, city or owner" aria-label="Search franchises" />
          <Select value={values.tier} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tier: e.target.value })} aria-label="Tier">
            <option value="">All tiers</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {t === 'Franchise' ? 'Franchise (FR)' : `${t} (${TIER_SHORT[t]})`}
              </option>
            ))}
          </Select>
          <Select value={values.state} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ state: e.target.value })} aria-label="State">
            <option value="">All states</option>
            {STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select value={values.status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickStatus(e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            {NETWORK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select value={values.kyc} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickKyc(e.target.value)} aria-label="KYC status">
            <option value="">Any KYC</option>
            <option value="Verified">Verified</option>
            <option value="Pending">Pending</option>
            <option value="In review">In review</option>
          </Select>
          {filtered || tab !== 'all' ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>

        {error && total == null ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            loading={loading}
            rows={rows}
            rowKey={(r: FrRow) => r.key}
            onRowClick={(r: FrRow) => navigate(hrefOf(r))}
            minWidth={1900}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'building'}
                title={filtered || tab !== 'all' ? 'No franchises match' : 'No franchises yet'}
                description={filtered || tab !== 'all' ? 'Try another search, tab or filter.' : 'Approved applications create franchises here.'}
                action={
                  filtered || tab !== 'all' ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'frId',
                header: 'Franchise ID',
                cell: (r: FrRow) => (
                  <Link to={hrefOf(r)} className="whitespace-nowrap font-medium text-brand-700 tabular-nums hover:underline">
                    {r.f.frId}
                  </Link>
                ),
              },
              {
                key: 'siteId',
                header: 'Site ID',
                cell: (r: FrRow) =>
                  r.siteId ? (
                    <Link to={`/master-data/sites/${encodeURIComponent(r.siteId)}`} onClick={(e) => e.stopPropagation()} className="whitespace-nowrap text-brand-700 tabular-nums hover:underline">
                      {r.siteId}
                    </Link>
                  ) : (
                    <span className="text-muted">—</span>
                  ),
              },
              { key: 'atmId', header: 'ATM ID', cell: (r: FrRow) => (r.atmId ? <span className="font-mono text-[12.5px] whitespace-nowrap text-ink">{r.atmId}</span> : <span className="text-muted">—</span>) },
              {
                key: 'name',
                header: 'Franchise name',
                cell: ({ f, ...r }: FrRow) => (
                  <span className="block min-w-0">
                    <Link to={hrefOf({ f, ...r })} className="block max-w-[22rem] truncate font-medium text-ink hover:text-brand-700" title={f.name}>
                      {f.name}
                    </Link>
                    {r.app ? <span className="block text-[11px] whitespace-nowrap text-muted">Application · not approved yet</span> : f.code ? <span className="block text-[11px] whitespace-nowrap text-muted tabular-nums">{f.code}</span> : null}
                  </span>
                ),
              },
              { key: 'mobile', header: 'Mobile number', cell: ({ f }: FrRow) => (f.contactMobile ? <span className="whitespace-nowrap tabular-nums">{mobileOf(f)}</span> : <span className="text-muted">—</span>) },
              { key: 'email', header: 'Email ID', cell: ({ f }: FrRow) => (f.contactEmail ? <span className="block max-w-[14rem] truncate" title={f.contactEmail}>{f.contactEmail}</span> : <span className="text-muted">—</span>) },
              { key: 'mf', header: 'MF', cell: ({ f, app }: FrRow) => (app || !mfOf(f) ? <span className="text-muted">—</span> : <span className="block max-w-[12rem] truncate text-ink-soft" title={parentText(f.parent)}>{mfOf(f)}</span>) },
              { key: 'loc', header: 'Location', cell: ({ f }: FrRow) => <span className="block max-w-[10rem] truncate text-ink-soft" title={f.city || undefined}>{f.city || '—'}</span> },
              { key: 'district', header: 'District', cell: (r: FrRow) => <span className="whitespace-nowrap">{districtOf(r) || <span className="text-muted">—</span>}</span> },
              { key: 'state', header: 'State', cell: (r: FrRow) => <span className="whitespace-nowrap">{stateOf(r) || <span className="text-muted">—</span>}</span> },
              { key: 'live', header: 'Project cash live date', cell: (r: FrRow) => (r.site?.cashLiveDate ? <span className="whitespace-nowrap tabular-nums">{fmtDate(r.site.cashLiveDate)}</span> : <span className="text-muted">—</span>) },
              { key: 'kyc', header: 'KYC', cell: ({ f }: FrRow) => <span className="whitespace-nowrap"><ToneBadge map={FR_KYC_TONE} value={f.kyc} /></span> },
              { key: 'gst', header: 'GST', cell: ({ f }: FrRow) => <span className="whitespace-nowrap">{f.appGst ? <GstBadge status={f.appGst.status} /> : <span className="text-muted">—</span>}</span> },
              { key: 'status', header: 'Status', cell: ({ f, app }: FrRow) => <span className="whitespace-nowrap">{app ? <Badge tone={String(f.status) === 'KYC pending' ? 'info' : 'warning'} dot>{f.status}</Badge> : <ToneBadge map={NETWORK_TONE} value={f.status} />}</span> },
              { key: 'updated', header: 'Updated', cell: ({ f }: FrRow) => <span className="whitespace-nowrap text-muted">{f.updatedAt ? fmtDateTime(f.updatedAt) : '—'}</span> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: ({ f, app }: FrRow) => app ? null : (
                  <span className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" title="Security deposits of this franchise" onClick={() => navigate(sdListLink(f.frId))}>
                      SD
                    </Button>
                    <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => navigate(`/franchise/master-data/${encodeURIComponent(f.frId)}`)}>
                      Open
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
        {total ? <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {importer.ui}
      {wizard && tier ? (
        <ApplicationWizard
          app={null}
          initialTier={tier}
          onClose={() => {
            setWizard(false)
            reload()
          }}
        />
      ) : null}
    </div>
  )
}
