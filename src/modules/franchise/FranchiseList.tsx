import { useRef, useState } from 'react'
import { legalDocsCell } from './FranchiseReport'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { STATES } from '@/data/applications'
import { downloadCsv } from '@/lib/export'
import { ApplicationWizard } from './ApplicationWizard'
import { GstBadge } from './ApplicationDocs'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_CARD, CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, ErrorState, PageHeader, Pagination, Select } from '@/ds/ui'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { useFranchiseImport } from './ImportFranchises'
import { usePendingApplications, type PendingApp } from './PendingApplications'
import { CellBadge, LifecycleStatus, type LifecycleRow } from '@/modules/sites/Lifecycle'
import { Status } from '@/modules/sites/lib'
import { MASTER_VIEW_ONLY, csvDate, message, parentText, useRights, type ApiFranchise, type Tier } from './shared'
import { ColumnsButton } from '@/ds/columns'
import { NETWORK_STATUSES, TIER_CODE } from '@/data/network'
import { TIERS } from '@/data/franchises'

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
  f: {
    frId: a.appId,
    siteNumber: a.form?.siteNumber,
    name: a.form?.franchiseName || a.applicantName,
    tier: APP_TIER[a.type] ?? 'Franchise',
    city: a.city ?? '',
    state: a.state ?? '',
    contactMobile: a.form?.contactNumber,
    contactEmail: a.form?.email ?? a.applicantEmail,
    status: a.status,
    kyc:
      a.status === 'Under review'
        ? 'Awaiting admin approval'
        : a.kycStatus === 'Approved'
          ? 'Verified'
          : a.kycStatus === 'Resubmission requested'
            ? 'Pending'
            : 'In review',
    updatedAt: a.submittedAt,
    appGst: {
      appId: a.appId,
      status: a.kycStatus === 'Approved' && a.gst?.status === 'Uploaded' ? 'Verified' : (a.gst?.status ?? 'Pending'),
      gstin: a.gst?.gstin,
    },
  } as unknown as ApiFranchise,
})
const hrefOf = (r: FrRow) =>
  r.app ? `/franchise/registrations/${encodeURIComponent(r.f.frId)}` : `/franchise/master-data/${encodeURIComponent(r.f.frId)}`
const atmRows = (list: ApiFranchise[]): FrRow[] =>
  list.flatMap((f) =>
    f.sites?.length
      ? f.sites.map((s) => ({ f, atmId: s.atmId, siteId: s.siteId, site: s, key: `${f.frId}:${s.siteId}` }))
      : [{ f, key: f.frId }],
  )
/** MF column: the parent franchise group (Dexter India when mapped directly to the company). */
const mfOf = (f: ApiFranchise) => (f.parent?.kind === 'Company' ? 'Dexter India' : f.parent?.name || f.parent?.id || '')
/** Site ID from the registration form (franchise dossier "Site Number", or the application form) while no site record exists. */
const plannedSiteOf = (r: FrRow) =>
  r.site ? '' : (r.f as { dossier?: { siteNumber?: string } }).dossier?.siteNumber || (r.f as { siteNumber?: string }).siteNumber || ''
const districtOf = (r: FrRow) => r.site?.district || ''
const locationOf = (r: FrRow) => r.site?.location || r.f.city || ''
const stateOf = (r: FrRow) => r.site?.state || r.f.state || ''
const mobileOf = (f: ApiFranchise) => (f.contactMobile ? `+91 ${f.contactMobile}` : '')
/** 09.12 view-only grid: a lifecycle cell (Done / In Progress / Pending / Locked) or text for the row's site. */
type LcGet = (l: LifecycleRow) => string | undefined
const noVal = <span className="text-muted">—</span>
const cellCol = (lc: Map<string, LifecycleRow>, key: string, header: string, group: string, getV: LcGet) => ({
  key,
  header,
  group,
  cell: (r: FrRow) => {
    const l = r.siteId ? lc.get(r.siteId) : undefined
    const v = l ? getV(l) : undefined
    return v ? (
      <span className="whitespace-nowrap">
        <CellBadge c={v as never} />
      </span>
    ) : (
      noVal
    )
  },
})
const stepCol = (lc: Map<string, LifecycleRow>, key: string, header: string, group: string) => ({
  key: `step_${key}`,
  header,
  group,
  cell: (r: FrRow) => {
    const l = r.siteId ? lc.get(r.siteId) : undefined
    return l ? (
      <span className="whitespace-nowrap">
        <Status s={l.steps?.[key] ?? 'Not Started'} />
      </span>
    ) : (
      noVal
    )
  },
})
const textCol = (lc: Map<string, LifecycleRow>, key: string, header: string, group: string, getV: LcGet, badge = false) => ({
  key,
  header,
  group,
  cell: (r: FrRow) => {
    const l = r.siteId ? lc.get(r.siteId) : undefined
    const v = l ? getV(l) : undefined
    return v ? <span className="whitespace-nowrap">{badge ? <Status s={v} /> : v}</span> : noVal
  },
})
/** CSV: the same step statuses as the grid. */
const LC_CSV: [string, LcGet][] = [
  ['Overall status', (l) => l.status],
  ['LOI stage', (l) => l.loiStage],
  ['Affidavit', (l) => l.docs?.Affidavit],
  ['Agreement', (l) => l.docs?.Agreement],
  ['KYC (legal)', (l) => l.docs?.KYC],
  ['PVC', (l) => l.docs?.PVC],
  ['Legal completion', legalDocsCell],
  ['Security deposit', (l) => l.sd],
  ['Account mapping', (l) => l.steps?.accountMapping],
  ['CLF stage', (l) => l.clfStage],
  ['Installation record', (l) => l.installStatus],
  ['Tech live', (l) => l.techLive],
  ['Cash live', (l) => l.cashLive],
  ['1st transaction', (l) => l.firstTxn],
  ['Apna App', (l) => l.apna],
  ['Handover', (l) => l.handover],
  ['Operations executive', (l) => l.operationsExecutive],
  ['Taken over on', (l) => (l.handoverAt ? fmtDate(l.handoverAt) : '')],
]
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
  // state filter = the 'states' master (the built-in list while it has no active value / offline)
  const stateMaster = useMasterOptions('states', { fallback: STATES }).options
  const stateList = stateMaster.some((o) => !o.inactive) ? stateMaster.map((o) => o.value) : STATES
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [wizard, setWizard] = useState(false)
  const [exporting, setExporting] = useState(false)
  // Column chooser: hidden column keys, remembered per browser. Frozen columns (IDs + name) and the actions column always show.
  // null = nothing chosen yet in this browser: every column outside SHOWN_BY_DEFAULT is hidden
  const [saved, setHidden] = useState<string[] | null>(() => readHidden())
  const allCols = useRef<ColInfo[]>([])
  const hiddenNow = useRef<string[]>([])
  const saveHidden = (next: string[]) => {
    setHidden(next)
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(next))
    } catch {
      /* storage blocked: the choice lasts for this visit only */
    }
  }
  const tableCols = <C extends { key: string; header: React.ReactNode; sticky?: boolean; width?: number; group?: string }>(cols: C[]) => {
    allCols.current = cols
      .filter((c) => !c.sticky && c.key !== 'act')
      .map((c) => ({ key: c.key, label: typeof c.header === 'string' ? c.header : c.key, group: c.group ?? 'Other' }))
    hiddenNow.current = saved ?? allCols.current.map((c) => c.key).filter((k) => !SHOWN_BY_DEFAULT.includes(k))
    const hidden = hiddenNow.current
    // client 10.12.2026: no Contact / Franchise / Record band above the headers — `group` is kept only for the Columns chooser
    const columns = cols.filter((c) => c.sticky || c.key === 'act' || !hidden.includes(c.key)).map(({ group: _g, ...c }) => c)
    return {
      columns,
      minWidth: Math.max(
        1100,
        columns.reduce((w, c) => w + (c.width ?? 150), 0),
      ),
    }
  }
  const tab = (TABS.some((t) => t.value === values.tab) ? values.tab : 'all') as TabKey
  const tier = (TIERS as string[]).includes(values.tier) ? (values.tier as Tier) : undefined

  // Dropdown filters + search shared by the list, the tab counts and the export. Tab and dropdowns combine (AND).
  const base: Base = {
    tier,
    state: values.state || undefined,
    status: values.status || undefined,
    kyc: values.kyc || undefined,
    q: values.q.trim() || undefined,
  }
  const query = tabQuery(tab, base)

  const list = useApi(
    () =>
      query
        ? get<Page<ApiFranchise>>('/franchises', { ...query, page, limit })
        : Promise.resolve({ items: [], total: 0, page: 1, limit, pages: 1 } as Page<ApiFranchise>),
    [JSON.stringify(query), page, limit],
  )
  const serverCounts = useApi(
    () =>
      Promise.all(
        TABS.map((t) => {
          const q = tabQuery(t.value, base)
          return q
            ? get<Page<ApiFranchise>>('/franchises', { ...q, limit: 1 }).then((r) => [t.value, r.total] as const)
            : Promise.resolve([t.value, 0] as const)
        }),
      ).then((pairs) => Object.fromEntries(pairs) as Record<TabKey, number>),
    [JSON.stringify(base)],
  )
  // Every site's step status in one call (GET /sites/lifecycle), matched to the row by Site ID.
  const lcLoad = useApi(() => get<{ items: LifecycleRow[] }>('/sites/lifecycle'), [])
  const lc = new Map((lcLoad.data?.items ?? []).map((l) => [l.siteId, l]))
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
        .filter(
          ({ f, atmId }) =>
            (!tier || f.tier === tier) &&
            (!values.state || f.state === values.state) &&
            (!qq || [f.frId, f.name, atmId, f.city, f.state].some((x) => (x ?? '').toLowerCase().includes(qq))),
        )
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
    update({
      tab: v === 'all' ? '' : v,
      ...(q.status || (v === 'not-active' && base.status === 'Active') ? { status: '' } : {}),
      ...(q.kyc ? { kyc: '' } : {}),
    })
  }
  const pickStatus = (status: string) =>
    update({ status, ...(TAB_QUERY[tab].status || (tab === 'not-active' && status === 'Active') ? { tab: '' } : {}) })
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
        [
          'Franchise ID',
          'Site ID',
          'ATM ID',
          'Franchise name',
          'Mobile number',
          'Email ID',
          'MF',
          'Location',
          'District',
          'State',
          'Project cash live date',
          'Tier',
          'Code',
          'Parent',
          'KYC status',
          'GST status',
          'Status',
          'Owner',
          'Last updated',
          ...LC_CSV.map(([h]) => h),
        ],
        atmRows(all).map((r) => {
          const { f, atmId, siteId } = r
          return [
            f.frId,
            siteId ?? plannedSiteOf(r),
            atmId ?? '',
            f.name,
            f.contactMobile ?? '',
            f.contactEmail ?? '',
            mfOf(f),
            locationOf(r),
            districtOf(r),
            stateOf(r),
            r.site?.cashLiveDate ?? '',
            f.tier,
            f.code,
            parentText(f.parent),
            f.kyc,
            f.appGst?.status ?? '',
            f.status,
            f.owner ?? '',
            f.updatedAt ? fmtDateTime(f.updatedAt) : '',
            ...LC_CSV.map(([, g]) => {
              const l = siteId ? lc.get(siteId) : undefined
              return (l && g(l)) || ''
            }),
          ]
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
  const canAdd = !MASTER_VIEW_ONLY && (tier === 'Super Master' || tier === 'Master') && allowOnb('Create')
  const importer = useFranchiseImport({ defaultTier: tier, onDone: reload })

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Master data"
        meta={
          total != null ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {MASTER_VIEW_ONLY ? <Badge tone="info">View only</Badge> : null}
              {pending.data?.length ? <Badge tone="warning">{pending.data.length.toLocaleString('en-IN')} awaiting approval</Badge> : null}
              {counts?.['kyc-pending'] ? <Badge tone="warning">{counts['kyc-pending'].toLocaleString('en-IN')} pending KYC</Badge> : null}
              {counts?.['kyc-review'] ? <Badge tone="info">{counts['kyc-review'].toLocaleString('en-IN')} KYC in review</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            {!MASTER_VIEW_ONLY && allowFr('Create') ? (
              <Button variant="secondary" size="sm" icon="file" onClick={importer.pick}>
                Import
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
            {canAdd ? (
              <Button size="sm" icon="plus" onClick={() => setWizard(true)}>
                Add {TIER_CODE[tier!]}
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total ?? 0}
          noun={['franchise', 'franchises']}
          view={
            <Select
              className="w-48! shrink-0"
              value={tab}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickTab(e.target.value)}
              aria-label="View"
            >
              {TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.value === 'all' ? 'All franchises' : t.label}
                  {counts?.[t.value] != null ? ` (${counts[t.value]!.toLocaleString('en-IN')})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search name, ID, ATM ID, Site ID, city or owner',
            label: 'Search franchises',
          }}
        >
          <FiltersButton
            count={[values.tier, values.state, values.status, values.kyc].filter(Boolean).length}
            onReset={() => update({ tier: '', state: '', status: '', kyc: '' })}
          >
            <FilterField label="Tier">
              <Select
                value={values.tier}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tier: e.target.value })}
                aria-label="Tier"
              >
                <option value="">All tiers</option>
                {TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t === 'Franchise' ? 'Franchise (FR)' : `${t} (${TIER_CODE[t]})`}
                  </option>
                ))}
              </Select>
            </FilterField>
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
            <FilterField label="Status">
              <Select
                value={values.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickStatus(e.target.value)}
                aria-label="Status"
              >
                <option value="">Any status</option>
                {NETWORK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="KYC status">
              <Select
                value={values.kyc}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => pickKyc(e.target.value)}
                aria-label="KYC status"
              >
                <option value="">Any KYC</option>
                <option value="Verified">Verified</option>
                <option value="Pending">Pending</option>
                <option value="In review">In review</option>
              </Select>
            </FilterField>
          </FiltersButton>
          <MasterColumns cols={allCols} hidden={hiddenNow} onChange={saveHidden} />
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>

        {error && total == null ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={loading}
            rows={rows}
            rowKey={(r: FrRow) => r.key}
            onRowClick={(r: FrRow) => navigate(hrefOf(r))}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'building'}
                title={filtered || tab !== 'all' ? 'No franchises match' : 'No franchises yet'}
                description={
                  filtered || tab !== 'all' ? 'Try another search, tab or filter.' : 'Approved applications create franchises here.'
                }
                action={
                  filtered || tab !== 'all' ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            {...tableCols([
              {
                key: 'frId',
                header: 'Franchise ID',
                sticky: true,
                width: 130,
                cell: (r: FrRow) => (
                  <Link to={hrefOf(r)} className="whitespace-nowrap font-medium text-brand-700 tabular-nums hover:underline">
                    {r.f.frId}
                  </Link>
                ),
              },
              {
                key: 'siteId',
                // client 11.12.2026: Site ID and ATM ID in one column (ATM "NA" until it is assigned at Tech live)
                header: 'Site ID / ATM ID',
                sticky: true,
                width: 150,
                cell: (r: FrRow) => {
                  if (r.siteId)
                    return (
                      <span className="block whitespace-nowrap tabular-nums">
                        <Link
                          to={`/projects/site-master/${encodeURIComponent(r.siteId)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-brand-700 hover:underline"
                        >
                          {r.siteId}
                        </Link>
                        <span className={`block font-mono text-label ${r.atmId ? 'text-ink' : 'text-muted'}`}>{r.atmId || 'NA'}</span>
                      </span>
                    )
                  // client 09.12.2026: the Site ID entered on the registration form, before the site record exists
                  const planned = plannedSiteOf(r)
                  return planned ? (
                    <span
                      className="block whitespace-nowrap tabular-nums text-ink"
                      title="From the registration form — the site is created with Start site installation"
                    >
                      {planned}
                      <span className="block text-caption text-muted">Not created yet</span>
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )
                },
              },
              {
                key: 'name',
                header: 'Franchise name',
                sticky: true,
                width: 230,
                cell: ({ f, ...r }: FrRow) => (
                  <span className="block min-w-0">
                    <Link to={hrefOf({ f, ...r })} className="block truncate font-medium text-ink hover:text-brand-700" title={f.name}>
                      {f.name}
                    </Link>
                    {r.app ? (
                      <span className="block text-caption whitespace-nowrap text-muted">Application · not approved yet</span>
                    ) : f.code ? (
                      <span className="block text-caption whitespace-nowrap text-muted tabular-nums">{f.code}</span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'mobile',
                group: 'Contact',
                header: 'Mobile number',
                cell: ({ f }: FrRow) =>
                  f.contactMobile ? (
                    <span className="whitespace-nowrap tabular-nums">{mobileOf(f)}</span>
                  ) : (
                    <span className="text-muted">—</span>
                  ),
              },
              {
                key: 'email',
                group: 'Contact',
                header: 'Email ID',
                cell: ({ f }: FrRow) =>
                  f.contactEmail ? (
                    <span className="block max-w-[14rem] truncate" title={f.contactEmail}>
                      {f.contactEmail}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  ),
              },
              {
                key: 'mf',
                group: 'Contact',
                header: 'MF',
                cell: ({ f, app }: FrRow) =>
                  app || !mfOf(f) ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <span className="block max-w-[12rem] truncate text-ink-soft" title={parentText(f.parent)}>
                      {mfOf(f)}
                    </span>
                  ),
              },
              {
                key: 'loc',
                group: 'Contact',
                header: 'Location',
                cell: (r: FrRow) => {
                  const v = locationOf(r)
                  return (
                    <span className="block max-w-[10rem] truncate text-ink-soft" title={v || undefined}>
                      {v || '—'}
                    </span>
                  )
                },
              },
              {
                key: 'district',
                group: 'Contact',
                header: 'District',
                cell: (r: FrRow) => {
                  const v = districtOf(r)
                  return (
                    <span className="block max-w-[10rem] truncate text-ink-soft" title={v || undefined}>
                      {v || '—'}
                    </span>
                  )
                },
              },
              {
                key: 'state',
                group: 'Contact',
                header: 'State',
                cell: (r: FrRow) => <span className="whitespace-nowrap">{stateOf(r) || <span className="text-muted">—</span>}</span>,
              },
              // client 10.12.2026: the project cash-live date sits in the front grid
              {
                key: 'cashLiveDate',
                group: 'Contact',
                header: 'Project Cash Live Date',
                cell: (r: FrRow) =>
                  r.site?.cashLiveDate ? (
                    <span className="whitespace-nowrap tabular-nums text-warning-700">{fmtDate(r.site.cashLiveDate)}</span>
                  ) : (
                    noVal
                  ),
              },
              {
                key: 'kyc',
                group: 'Franchise',
                header: 'KYC',
                cell: ({ f }: FrRow) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={f.kyc} />
                  </span>
                ),
              },
              {
                key: 'gst',
                group: 'Franchise',
                header: 'GST',
                cell: ({ f }: FrRow) => (
                  <span className="whitespace-nowrap">
                    {f.appGst ? (
                      <>
                        <GstBadge status={f.appGst.status} />
                        {f.appGst.status === 'Verified' && (f.appGst as { via?: string }).via ? (
                          <span className="block text-caption text-muted">with KYC approval</span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </span>
                ),
              },
              {
                key: 'status',
                group: 'Franchise',
                header: 'Status',
                cell: ({ f, app }: FrRow) => (
                  <span className="whitespace-nowrap">
                    {app ? (
                      <Badge tone={String(f.status) === 'KYC pending' ? 'info' : 'warning'} dot>
                        {f.status}
                      </Badge>
                    ) : (
                      <StatusBadge value={f.status} />
                    )}
                  </span>
                ),
              },
              {
                key: 'overall',
                header: 'Overall status',
                group: 'Franchise',
                cell: (r: FrRow) => {
                  const l = r.siteId ? lc.get(r.siteId) : undefined
                  return l ? (
                    <span className="whitespace-nowrap">
                      <LifecycleStatus s={l.status} />
                    </span>
                  ) : (
                    noVal
                  )
                },
              },
              stepCol(lc, 'onboarding', 'Registration & KYC', 'Franchise'),
              stepCol(lc, 'projectMapping', 'Project mapping', 'Franchise'),
              textCol(lc, 'loiStage', 'LOI stage', 'Legal', (l) => l.loiStage, true),
              cellCol(lc, 'docAffidavit', 'Affidavit', 'Legal', (l) => l.docs?.Affidavit),
              cellCol(lc, 'docAgreement', 'Agreement', 'Legal', (l) => l.docs?.Agreement),
              cellCol(lc, 'docKYC', 'KYC', 'Legal', (l) => l.docs?.KYC),
              cellCol(lc, 'docPVC', 'PVC', 'Legal', (l) => l.docs?.PVC),
              cellCol(lc, 'legalDone', 'Legal completion', 'Legal', legalDocsCell),
              cellCol(lc, 'sd', 'Security deposit', 'Finance', (l) => l.sd),
              stepCol(lc, 'accountMapping', 'Account mapping', 'Finance'),
              textCol(lc, 'clfStage', 'CLF stage', 'Finance', (l) => l.clfStage, true),
              stepCol(lc, 'tis', 'TIS', 'Project'),
              stepCol(lc, 'engineerMapping', 'Engineer mapping', 'Project'),
              stepCol(lc, 'siteSetup', 'Site setup & signage', 'Project'),
              stepCol(lc, 'assetsDelivery', 'Assets delivery', 'Project'),
              textCol(lc, 'installRecord', 'Installation record', 'Project', (l) => l.installStatus, true),
              cellCol(lc, 'techLive', 'Tech live', 'Project', (l) => l.techLive),
              {
                key: 'cashLive',
                group: 'Project',
                header: 'Cash live',
                cell: (r: FrRow) => {
                  const c = r.siteId ? lc.get(r.siteId)?.cashLive : undefined
                  if (!c && !r.site?.cashLiveDate) return noVal
                  return (
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      {c ? <CellBadge c={c} /> : null}
                      {r.site?.cashLiveDate ? <span className="tabular-nums text-ink-soft">{fmtDate(r.site.cashLiveDate)}</span> : null}
                    </span>
                  )
                },
              },
              cellCol(lc, 'firstTxn', '1st transaction', 'Go-live', (l) => l.firstTxn),
              cellCol(lc, 'apna', 'Apna App', 'Go-live', (l) => l.apna),
              stepCol(lc, 'final', 'Final completion', 'Go-live'),
              cellCol(lc, 'handover', 'Handover', 'Handover', (l) => l.handover),
              textCol(lc, 'opsExec', 'Operations executive', 'Handover', (l) => l.operationsExecutive),
              textCol(lc, 'handoverAt', 'Taken over on', 'Handover', (l) => (l.handoverAt ? fmtDate(l.handoverAt) : undefined)),
              {
                key: 'tasks',
                header: 'Open tasks',
                group: 'Record',
                cell: (r: FrRow) => {
                  const t = r.siteId ? lc.get(r.siteId)?.tasks : undefined
                  return t ? (
                    <span className="whitespace-nowrap tabular-nums">
                      {t.open}
                      {t.overdue ? <span className="ml-1 text-danger-700">({t.overdue} overdue)</span> : null}
                    </span>
                  ) : (
                    noVal
                  )
                },
              },
              {
                key: 'updated',
                group: 'Record',
                header: 'Updated',
                cell: ({ f }: FrRow) => (
                  <span className="whitespace-nowrap text-muted">{f.updatedAt ? fmtDateTime(f.updatedAt) : '—'}</span>
                ),
              },
            ])}
          />
        )}
        {total ? (
          <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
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

// v2 (client 10.12.2026): the front grid shows only Franchise ID, Site ID, ATM ID, name, mobile, email, MF, location, district,
// state, project cash live date, status and updated — every other column starts hidden (Columns adds it back).
const COLS_KEY = 'dexter.franchiseMaster.hiddenCols.v2'
const SHOWN_BY_DEFAULT = ['mobile', 'email', 'mf', 'loc', 'district', 'state', 'cashLiveDate', 'status', 'updated']
type ColInfo = { key: string; label: string; group: string }
function readHidden(): string[] | null {
  try {
    const raw = localStorage.getItem(COLS_KEY)
    if (raw == null) return null
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : null
  } catch {
    return null
  }
}

/** Which columns the master table shows, by section. The list fills both refs while it draws, so they are read here, after it. */
function MasterColumns({
  cols,
  hidden,
  onChange,
}: {
  cols: { current: ColInfo[] }
  hidden: { current: string[] }
  onChange: (next: string[]) => void
}) {
  return (
    <ColumnsButton
      columns={cols.current.map((c) => ({ key: c.key, header: c.label, group: c.group }))}
      hidden={hidden.current}
      onChange={onChange}
      defaults={cols.current.map((c) => c.key).filter((k) => !SHOWN_BY_DEFAULT.includes(k))}
      note="Franchise ID, Site ID, ATM ID and Franchise name always stay fixed on the left."
    />
  )
}
