// Sites (Master Data › Site Master) — v2 list. Same data, columns, role rules, filters, CSV export and Admin column
// manager as the current page; the filter panel moved into one "Filters" dialog and the page fits the window.
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFranchises, type Franchise } from '@/data/franchises'
import { ENGINEERS, MANAGERS, loadSites, useCategories, useMasterLoad, useNetwork, useSites } from '@/data/network'
import { can, masterAccess, useRole, type MasterAccess } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { accessCan } from '@/lib/access'
import { COMPLETION_BUCKETS, bucketOf, buildRows, isAdmin, useSiteMaster, type SiteRow } from './masterdata/sites/siteData'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterChip, Progress, Status, Val, dDate, enc, selectChange, uniq } from './lib'
import { saveColumns, useSiteMetaLoad } from './siteMeta'
import { CellBadge, LifecycleStatus, type LifecycleRow } from './Lifecycle'
import { get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { todayIso } from '@/lib/format'

type Ctx = { custom: Record<string, Record<string, string>>; lc: Map<string, LifecycleRow> }
type Col = {
  key: string
  label: string
  access: MasterAccess[]
  fixed?: boolean
  sticky?: boolean
  width?: number
  group?: string
  cell: (r: SiteRow, c: Ctx) => ReactNode
  csv: (r: SiteRow, c: Ctx) => string
}

const ALL: MasterAccess[] = ['full', 'project', 'finance', 'legal']
const PROJ: MasterAccess[] = ['full', 'project']
const pend = (v?: string | number) => (v === undefined || v === '' ? 'Pending' : String(v))
const text = (key: string, label: string, access: MasterAccess[], get: (r: SiteRow) => string | undefined, group?: string): Col => ({
  key,
  label,
  access,
  group,
  cell: (r) => <Val v={get(r)} />,
  csv: (r) => pend(get(r)),
})
const status = (key: string, label: string, access: MasterAccess[], get: (r: SiteRow) => string | undefined, group?: string): Col => ({
  key,
  label,
  access,
  group,
  cell: (r) => <Status s={get(r)} />,
  csv: (r) => pend(get(r)),
})
const stepOf = (r: SiteRow, k: string) => r.site.steps?.[k]?.status ?? 'Not Started'
const step = (k: string, label: string, group: string, access: MasterAccess[] = ALL): Col =>
  status(`step_${k}`, label, access, (r) => stepOf(r, k), group)
/** A lifecycle cell (Done / In Progress / Pending / Locked) from GET /sites/lifecycle. */
const lcCell = (
  key: string,
  label: string,
  group: string,
  get: (l: LifecycleRow) => string | undefined,
  access: MasterAccess[] = ALL,
): Col => ({
  key,
  label,
  access,
  group,
  cell: (r, c) => {
    const l = c.lc.get(r.site.siteId)
    const v = l ? get(l) : undefined
    return v ? <CellBadge c={v as never} /> : <span className="text-muted">—</span>
  },
  csv: (r, c) => {
    const l = c.lc.get(r.site.siteId)
    return (l && get(l)) || ''
  },
})
const lcText = (
  key: string,
  label: string,
  group: string,
  get: (l: LifecycleRow) => string | undefined,
  access: MasterAccess[] = ALL,
  badge = false,
): Col => ({
  key,
  label,
  access,
  group,
  cell: (r, c) => {
    const l = c.lc.get(r.site.siteId)
    const v = l ? get(l) : undefined
    return badge && v ? <Status s={v} /> : <Val v={v} />
  },
  csv: (r, c) => {
    const l = c.lc.get(r.site.siteId)
    return (l && get(l)) || ''
  },
})

// 09.12: Master Data › Site master is view-only. Site ID and Project ID stay fixed on the left; every step of the site
// (site model → legal → finance → project → go-live → handover) slides to the right, grouped under header bands.
// 09.12: one column per fact (repeats removed: ATM ID column, LOI doc, account mapping, cash loading register, engineer
// mapping, site setup, assets delivery, 1st transaction, final completion, project status, location) and no franchise
// columns — franchise details live in Franchise master data.
// Same keys as before for the existing columns, so the Admin "hidden columns" kept in the shared store still apply.
const BASE_COLS: Col[] = [
  {
    key: 'siteId',
    label: 'Site ID',
    access: ALL,
    fixed: true,
    sticky: true,
    width: 150,
    cell: (r) => (
      <span className="block">
        <span className="block font-medium text-brand-700">{r.site.siteId}</span>
        <span className="block text-caption text-muted tabular-nums">ATM {r.site.atmId || '—'}</span>
      </span>
    ),
    csv: (r) => (r.site.atmId ? `${r.site.siteId} (ATM ${r.site.atmId})` : r.site.siteId),
  },
  { ...text('projectId', 'Project ID', ALL, (r) => r.site.projectId), fixed: true, sticky: true, width: 210 },

  // Overview
  {
    key: 'lifecycle',
    label: 'Overall status',
    access: ALL,
    group: 'Overview',
    cell: (r) => <LifecycleStatus s={(r.site as { lifecycleStatus?: string }).lifecycleStatus} />,
    csv: (r) => (r.site as { lifecycleStatus?: string }).lifecycleStatus ?? '',
  },
  {
    key: 'completion',
    label: 'Completion',
    access: ALL,
    group: 'Overview',
    cell: (r) => <Progress pct={r.pct} className="w-28" />,
    csv: (r) => `${r.pct}%`,
  },
  {
    key: 'tasks',
    label: 'Open tasks',
    access: ALL,
    group: 'Overview',
    cell: (r, c) => {
      const t = c.lc.get(r.site.siteId)?.tasks
      return t ? (
        <span className="tabular-nums">
          {t.open}
          {t.overdue ? <span className="ml-1 text-danger-700">({t.overdue} overdue)</span> : null}
        </span>
      ) : (
        <span className="text-muted">—</span>
      )
    },
    csv: (r, c) => String(c.lc.get(r.site.siteId)?.tasks.open ?? ''),
  },
  text('district', 'District', ALL, (r) => r.site.district, 'Overview'),
  text('state', 'State', ALL, (r) => r.site.state, 'Overview'),
  text('pin', 'PIN code', PROJ, (r) => r.site.pin, 'Overview'),

  // Site model & project mapping
  step('projectMapping', 'Project mapping', 'Site model'),
  text('projectType', 'Project type', PROJ, (r) => r.site.projectType, 'Site model'),
  text('plan', 'Plan', PROJ, (r) => r.site.plan, 'Site model'),
  text(
    'siteType',
    'Funding model',
    PROJ,
    (r) => `${r.site.siteType ?? ''}${(r.site as { siteTypeDefaulted?: boolean }).siteTypeDefaulted ? ' (default)' : ''}`,
    'Site model',
  ),
  text('machineType', 'Machine type', PROJ, (r) => r.site.machineType, 'Site model'),

  // Legal
  lcText('loiStage', 'LOI stage', 'Legal', (l) => l.loiStage, ALL, true),
  lcCell('docAffidavit', 'Affidavit', 'Legal', (l) => l.docs?.Affidavit),
  lcCell('docAgreement', 'Agreement', 'Legal', (l) => l.docs?.Agreement),
  lcCell('docKYC', 'KYC', 'Legal', (l) => l.docs?.KYC),
  lcCell('docPVC', 'PVC', 'Legal', (l) => l.docs?.PVC),
  step('legal', 'Legal completion', 'Legal'),

  // Finance
  lcCell('sd', 'Security deposit', 'Finance', (l) => l.sd),
  lcCell('settlement', 'WLA / settlement a/c', 'Finance', (l) => l.settlement),
  lcCell('payout', 'Payout a/c', 'Finance', (l) => l.payout),
  lcText('clfStage', 'CLF stage', 'Finance', (l) => l.clfStage, ALL, true),

  // Project / installation
  step('tis', 'TIS', 'Project'),
  text('tisBy', 'TIS created by', PROJ, (r) => r.tisBy, 'Project'),
  text('engineer', 'Engineer', ALL, (r) => r.site.engineer?.name, 'Project'),
  text('manager', 'Manager / RM', ALL, (r) => r.site.manager?.name, 'Project'),
  lcText('installRecord', 'Installation record', 'Project', (l) => l.installStatus, ALL, true),
  status('installation', 'Installation', ALL, (r) => r.site.installation, 'Project'),
  lcCell('techLive', 'Tech live', 'Project', (l) => l.techLive),
  lcCell('cashLive', 'Cash live', 'Project', (l) => l.cashLive),

  // Go-live
  lcCell('apna', 'Apna App', 'Go-live', (l) => l.apna),

  // Handover to Operations
  lcCell('handover', 'Handover', 'Handover', (l) => l.handover),
  lcText('opsExec', 'Operations executive', 'Handover', (l) => l.operationsExecutive),
  lcText('handoverAt', 'Taken over on', 'Handover', (l) => dDate(l.handoverAt)),

  {
    key: 'updated',
    label: 'Last updated',
    access: ALL,
    group: 'Record',
    cell: (r) => <span className="whitespace-nowrap text-muted">{dDate(r.site.updatedAt)}</span>,
    csv: (r) => dDate(r.site.updatedAt),
  },
]

const FILTERS = [
  'q',
  'status',
  'siteId',
  'atmId',
  'lifecycle',
  'projectType',
  'plan',
  'siteType',
  'machineType',
  'manager',
  'engineer',
  'projectStatus',
  'completion',
  'fLegal',
  'fFinance',
  'fProject',
  'fGoLive',
  'fHandover',
] as const
type FKey = (typeof FILTERS)[number]
type DialogKey = Exclude<FKey, 'q' | 'status'>
const FILTER_LABEL: Record<DialogKey, string> = {
  siteId: 'Site ID',
  atmId: 'ATM ID',
  projectType: 'Project type',
  plan: 'Plan',
  siteType: 'Funding model',
  machineType: 'Machine type',
  manager: 'Manager / RM',
  engineer: 'Engineer',
  projectStatus: 'Project status',
  completion: 'Completion',
  lifecycle: 'Overall status',
  fLegal: 'Legal (LOI)',
  fFinance: 'Finance (payout a/c)',
  fProject: 'Installation (cash live)',
  fGoLive: 'Go-live (1st transaction)',
  fHandover: 'Handover',
}
const FILTER_ACCESS: Record<DialogKey, MasterAccess[]> = {
  siteId: ALL,
  atmId: ALL,
  projectType: PROJ,
  plan: PROJ,
  siteType: PROJ,
  machineType: PROJ,
  manager: PROJ,
  engineer: PROJ,
  projectStatus: PROJ,
  completion: PROJ,
  lifecycle: ALL,
  fLegal: ALL,
  fFinance: ALL,
  fProject: ALL,
  fGoLive: ALL,
  fHandover: ALL,
}
/** Band filters: which lifecycle cell each one checks. */
const BAND_FILTER: Partial<Record<DialogKey, (l: LifecycleRow) => string | undefined>> = {
  fLegal: (l) => l.docs?.LOI ?? l.loi,
  fFinance: (l) => l.payout,
  fProject: (l) => l.cashLive,
  fGoLive: (l) => l.firstTxn,
  fHandover: (l) => l.handover,
}
const CELL_VALUES = ['Done', 'In Progress', 'Pending', 'Locked']
const LIFECYCLE_VALUES = [
  'Mapping Pending',
  'Mapping Done',
  'In-Pipeline',
  'Incomplete',
  'Completed',
  'Handed over to Operations',
  'Under Closure',
  'Closed',
]
const TEXT_FILTERS: DialogKey[] = ['siteId', 'atmId']

/** The status tab strip follows the part of Master Data the role works on. */
// Client 07.12: Site master shows site data and step status only (legal / account columns removed), so every role
// gets the project-status split.
function tabSetFor(_access: MasterAccess): { key: 'projectStatus'; values: string[] } {
  return { key: 'projectStatus', values: ['Incomplete', 'Completed'] }
}

export default function SitesList() {
  const load = useMasterLoad(['sites']) // API mode: refresh GET /sites
  const navigate = useNavigate()
  const toast = useToast()
  const role = useRole()
  const access = masterAccess(role)
  const { sites } = useSites()
  const franchises = useFranchises()
  const network = useNetwork()
  const cats = useCategories()
  const sm = useSiteMaster()
  useSiteMetaLoad() // API mode: custom fields / hidden columns / values from /site-meta
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [colsOpen, setColsOpen] = useState(false)

  const frMap = useMemo(() => new Map<string, Franchise>(franchises.map((f) => [f.id, f])), [franchises])
  const rows = useMemo(() => buildRows(sites, frMap, network, cats), [sites, frMap, network, cats])
  // Every step's status per site in one call (GET /sites/lifecycle) — merged by Site ID.
  const lcLoad = useApi(() => get<{ items: LifecycleRow[] }>('/sites/lifecycle'), [])
  const lc = useMemo(() => new Map((lcLoad.data?.items ?? []).map((l) => [l.siteId, l])), [lcLoad.data])
  const ctx: Ctx = useMemo(() => ({ custom: sm.values, lc }), [sm.values, lc])
  const tabSet = tabSetFor(access)

  const columns = useMemo(() => {
    const custom: Col[] = sm.custom.map((c) => ({
      key: c.key,
      label: c.label,
      access: PROJ,
      group: 'Custom fields',
      cell: (r, x) => <Val v={x.custom[r.site.siteId]?.[c.key]} />,
      csv: (r, x) => pend(x.custom[r.site.siteId]?.[c.key]),
    }))
    return [...BASE_COLS, ...custom].filter((c) => c.access.includes(access) && (c.fixed || !sm.hidden.includes(c.key)))
  }, [sm.custom, sm.hidden, access])

  const options = useMemo<Partial<Record<DialogKey, string[]>>>(
    () => ({
      projectType: uniq([...cats.projectTypes.map((c) => c.name), ...rows.map((r) => r.site.projectType)]),
      plan: uniq([...cats.plans.map((c) => c.name), ...rows.map((r) => r.site.plan)]),
      siteType: uniq([...cats.siteTypes.map((c) => c.code), ...rows.map((r) => r.site.siteType)]),
      machineType: uniq([...cats.machineTypes.map((c) => c.name), ...rows.map((r) => r.site.machineType)]),
      manager: uniq([...MANAGERS.map((m) => m.name), ...rows.map((r) => r.site.manager?.name)]),
      engineer: uniq([...ENGINEERS.map((m) => m.name), ...rows.map((r) => r.site.engineer?.name)]),
      projectStatus: ['Completed', 'Incomplete'],
      completion: [...COMPLETION_BUCKETS],
      lifecycle: LIFECYCLE_VALUES,
      fLegal: CELL_VALUES,
      fFinance: CELL_VALUES,
      fProject: CELL_VALUES,
      fGoLive: CELL_VALUES,
      fHandover: CELL_VALUES,
    }),
    [rows, cats],
  )

  // Everything except the status tab (the tabs show the split).
  const base = useMemo(() => {
    const f = values
    const has = (v: string, q: string) => v.toLowerCase().includes(q.trim().toLowerCase())
    const q = f.q.trim().toLowerCase()
    return rows.filter((r) => {
      const s = r.site
      if (f.siteId && !has(s.siteId, f.siteId)) return false
      if (f.atmId && !has(s.atmId, f.atmId)) return false
      if (f.projectType && s.projectType !== f.projectType) return false
      if (f.plan && s.plan !== f.plan) return false
      if (f.siteType && s.siteType !== f.siteType) return false
      if (f.machineType && s.machineType !== f.machineType) return false
      if (f.manager && s.manager?.name !== f.manager) return false
      if (f.engineer && s.engineer?.name !== f.engineer) return false
      if (f.projectStatus && r.projectStatus !== f.projectStatus) return false
      if (f.completion && bucketOf(r.pct) !== f.completion) return false
      if (f.lifecycle && (s as { lifecycleStatus?: string }).lifecycleStatus !== f.lifecycle) return false
      for (const [k, getCell] of Object.entries(BAND_FILTER) as [DialogKey, (l: LifecycleRow) => string | undefined][]) {
        if (!f[k]) continue
        const l = lc.get(s.siteId)
        if (!l || getCell(l) !== f[k]) return false
      }
      if (q && !`${s.siteId} ${s.atmId} ${s.projectId} ${s.location} ${s.district} ${s.state}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, values, lc])
  const tabValue = (r: SiteRow) => r[tabSet.key]
  const filtered = useMemo(() => (values.status ? base.filter((r) => tabValue(r) === values.status) : base), [base, values.status]) // eslint-disable-line react-hooks/exhaustive-deps
  const pageRows = filtered.slice((page - 1) * limit, page * limit)

  const dialogKeys = (Object.keys(FILTER_LABEL) as DialogKey[]).filter((k) => FILTER_ACCESS[k].includes(access))
  const active = dialogKeys.filter((k) => values[k])
  const anyFilter = Boolean(values.q || active.length)
  // Clears the filters only; the status tab stays (one URL update).
  const clearAll = () => {
    search.reset()
    update(Object.fromEntries(FILTERS.filter((k) => k !== 'status').map((k) => [k, ''])))
  }

  const mayExport = can('Export', role) || can('Download', role)
  const admin = accessCan('system.master-columns', 'Edit', isAdmin(role), role)
  const exportCsv = () => {
    if (!mayExport) return toast.error('Your role cannot download Master Data.')
    if (!filtered.length) return toast.info('No records to export')
    downloadCsv(
      `site-master-${todayIso()}`,
      ['Sr. No.', ...columns.map((c) => c.label)],
      filtered.map((r, i) => [String(i + 1), ...columns.map((c) => c.csv(r, ctx))]),
    )
    toast.success(`${filtered.length} site record(s) exported`)
  }

  const counts = (v: string) => base.filter((r) => tabValue(r) === v).length

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Site master"
        meta={<Badge tone="info">View only</Badge>}
        singleLine
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void loadSites(true)}>
            Refresh
          </Button>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['site', 'sites']}
          view={
            <Select
              className="w-48! shrink-0"
              aria-label="Status"
              value={values.status || ''}
              onChange={(e: { target: { value: string } }) => update({ status: e.target.value })}
            >
              <option value="">All sites ({base.length.toLocaleString('en-IN')})</option>
              {tabSet.values.map((v) => (
                <option key={v} value={v}>
                  {v} ({counts(v).toLocaleString('en-IN')})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search site, ATM, project, location',
            label: 'Search sites',
          }}
        >
          <Button variant="secondary" size="sm" icon="filter" className="shrink-0" onClick={() => setFiltersOpen(true)}>
            Filters{active.length ? ` (${active.length})` : ''}
          </Button>
          {active.map((k) => (
            <FilterChip key={k} label={`${FILTER_LABEL[k]}: ${values[k]}`} onClear={() => update({ [k]: '' })} />
          ))}
          {anyFilter ? (
            <Button variant="secondary" size="sm" icon="x" className="shrink-0" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
          {admin ? (
            <Button variant="secondary" size="sm" icon="listChecks" className="shrink-0" onClick={() => setColsOpen(true)}>
              Columns
            </Button>
          ) : null}
          {mayExport ? (
            <Button variant="secondary" size="sm" icon="download" className="shrink-0" onClick={exportCsv}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>

        {load.error && !rows.length ? (
          <ErrorState message={load.error} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !rows.length}
            rows={pageRows}
            rowKey={(r: SiteRow) => r.site.siteId}
            onRowClick={(r: SiteRow) => navigate(`/projects/site-master/${enc(r.site.siteId)}`)}
            minWidth={Math.max(
              980,
              columns.reduce((n, c) => n + (c.width ?? 140), 0),
            )}
            empty={
              <EmptyState
                icon={anyFilter || values.status ? 'search' : 'atm'}
                title={anyFilter || values.status ? 'No sites match these filters' : 'No sites yet'}
                description={
                  anyFilter
                    ? 'Try another search or clear the filters.'
                    : values.status
                      ? 'Pick another tab to see the other sites.'
                      : 'Sites appear here once a franchise application is approved with its Site Number.'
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
              ...columns.map((c) => ({
                key: c.key,
                header: c.label,
                sticky: c.sticky,
                width: c.width,
                group: c.group,
                className: 'whitespace-nowrap',
                cell: (r: SiteRow) => c.cell(r, ctx),
              })),
            ]}
          />
        )}
        {filtered.length > 0 ? (
          <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {filtersOpen ? (
        <FiltersDialog
          keys={dialogKeys}
          options={options}
          values={values}
          onClose={() => setFiltersOpen(false)}
          onApply={(next) => {
            update(next)
            setFiltersOpen(false)
          }}
        />
      ) : null}
      {colsOpen ? <ColumnManager onClose={() => setColsOpen(false)} /> : null}
    </div>
  )
}

function FiltersDialog({
  keys,
  options,
  values,
  onApply,
  onClose,
}: {
  keys: DialogKey[]
  options: Partial<Record<DialogKey, string[]>>
  values: Record<FKey, string>
  onApply: (v: Partial<Record<FKey, string>>) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Partial<Record<DialogKey, string>>>(() => Object.fromEntries(keys.map((k) => [k, values[k]])))
  const set = (k: DialogKey) => (v: string) => setDraft((d) => ({ ...d, [k]: v }))
  return (
    <Modal
      open
      size="lg"
      title="Filter sites"
      description="Only the filters for your part of Master Data are shown."
      onClose={onClose}
      footer={
        <>
          <Button icon="refresh" variant="edit-outline" onClick={() => setDraft(Object.fromEntries(keys.map((k) => [k, ''])))}>
            Reset
          </Button>
          <Button icon="search" onClick={() => onApply(Object.fromEntries(keys.map((k) => [k, (draft[k] ?? '').trim()])))}>
            Apply filters
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          onApply(Object.fromEntries(keys.map((k) => [k, (draft[k] ?? '').trim()])))
        }}
      >
        {keys.map((k) => (
          <Field key={k} label={FILTER_LABEL[k]} htmlFor={`f-${k}`}>
            {TEXT_FILTERS.includes(k) ? (
              <Input id={`f-${k}`} value={draft[k] ?? ''} onChange={selectChange(set(k))} placeholder={k === 'siteId' ? 'SITE-…' : 'DX…'} />
            ) : (
              <Select id={`f-${k}`} value={draft[k] ?? ''} onChange={selectChange(set(k))}>
                <option value="">All</option>
                {(options[k] ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ))}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}

/** Admin: hide / show any non-fixed column (view-only page: no new fields are added here). API mode: org-wide on the server (/site-meta/columns), awaited. */
function ColumnManager({ onClose }: { onClose: () => void }) {
  const sm = useSiteMaster()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const all = [
    ...BASE_COLS.filter((c) => c.access.includes('full')).map((c) => ({
      key: c.key,
      label: c.label,
      fixed: !!c.fixed,
      group: c.group ?? '',
    })),
    ...sm.custom.map((c) => ({ key: c.key, label: c.label, fixed: false, group: 'Custom fields' })),
  ]
  const toggle = async (key: string) => {
    if (busy) return
    setBusy(key)
    const res = await saveColumns({ hidden: sm.hidden.includes(key) ? sm.hidden.filter((k) => k !== key) : [...sm.hidden, key] })
    setBusy(null)
    if (!res.ok) toast.error('Column not changed', res.error)
  }
  const groups = [...new Set(all.map((c) => c.group))]
  return (
    <Modal
      open
      size="lg"
      title="Columns"
      description="Choose which columns the site master shows. Site ID and Project ID always stay fixed on the left."
      onClose={onClose}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-3">
        {groups.map((g) => (
          <div key={g || 'fixed'}>
            <p className="mb-1 text-caption font-semibold tracking-wide text-muted uppercase">{g || 'Fixed'}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {all
                .filter((c) => c.group === g)
                .map((c) => (
                  <label key={c.key} className={`flex items-center gap-2 text-body ${c.fixed ? 'text-muted' : 'text-ink'}`}>
                    <input
                      type="checkbox"
                      checked={c.fixed || !sm.hidden.includes(c.key)}
                      disabled={c.fixed || !!busy}
                      onChange={() => void toggle(c.key)}
                    />
                    {c.label}
                    {c.key.startsWith('cf_') ? <Badge tone="violet">Custom</Badge> : null}
                  </label>
                ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
