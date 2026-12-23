import { isNetworkLogin } from '@/lib/auth'
import { isReportView } from '@/lib/reportView'
import { ComplaintsMis } from './ComplaintsMis'
import { withReport } from '@/lib/helpers'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useRole } from '@/lib/rbac'
import { useReportMode } from '@/lib/useReportMode'
import { getLastOpened } from '@/data/complaints'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Pagination,
  Select,
  Switch,
} from '@/ds/ui'
import { DateRange, Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar, FiltersButton, FilterField } from '@/ds/ListBar'
import { SelectionBar } from '@/ds/selection'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import {
  BASE,
  PRIORITY_TONE,
  STATUS_TONE,
  errMsg,
  fetchPages,
  plural,
  slaOf,
  useComplaintMeta,
  useEmployees,
  type ApiComplaint,
} from '../lib'
import { BulkAssignDialog, ReopenDialog } from './dialogs'
import { useComplaintRights } from './rights'
import { AtmLink, DatePresets, MultiPick, joinList, splitList, useHiddenColumns, useSiteLookup, type ColumnOption } from './list-tools'
import { CLIENT_CAP, QUICK, exportComplaints, matchLocal, needsClient, openOnly, statusLabel, type LocalFilter } from './list-data'
import { ColumnsButton } from '@/ds/columns'
import { SortHeader, nextSort, sortDir } from '@/ds/SortHeader'

const Overview = lazy(() => import('./Overview'))

type Change = React.ChangeEvent<HTMLSelectElement>

// Page views. Operations, Assets and AI insights are their own v2 pages (complaints/*Dashboard.tsx), opened from here.
const VIEWS = [
  { value: 'list', label: 'Complaints' },
  { value: 'overview', label: 'Overview' },
  { value: 'operations', label: 'Operations', to: `${BASE}/operations` },
  { value: 'assets', label: 'Assets', to: `${BASE}/assets` },
  { value: 'ai', label: 'AI insights', to: `${BASE}/ai` },
]
const TABS = [
  { value: 'open', label: 'Open', status: 'Open' },
  { value: 'resolved', label: 'Awaiting closure', status: 'Resolved' },
  { value: 'closed', label: 'Closed', status: 'Closed' },
  { value: 'all', label: 'All', status: undefined },
] as const
// state and project are comma lists (multi-select); sort is "field" / "-field" (server sort).
const FILTERS = [
  'view',
  'tab',
  'q',
  'priority',
  'category',
  'department',
  'state',
  'project',
  'sla',
  'quick',
  'sub',
  'atm',
  'owner',
  'mine',
  'from',
  'to',
  'sort',
] as const

const ESC_LABEL = ['', 'L1', 'L2 · Regional Manager', 'L3 · Operations Head']

const COLUMNS: ColumnOption[] = [
  { key: 'title', label: 'Complaint ID', locked: true },
  { key: 'received', label: 'Received' },
  { key: 'atm', label: 'ATM ID' },
  { key: 'site', label: 'Site' },
  { key: 'state', label: 'State' },
  { key: 'cat', label: 'Category' },
  { key: 'sub', label: 'Subcategory' },
  { key: 'pri', label: 'Priority' },
  { key: 'owner', label: 'Owner' },
  { key: 'sla', label: 'SLA' },
  { key: 'esc', label: 'Escalation' },
  { key: 'status', label: 'Status' },
  { key: 'docket', label: 'Docket' },
  { key: 'act', label: 'Actions' },
]
const DEFAULT_HIDDEN = ['docket']

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)
// Report mode travels as ?source=report on links out of this page (current app's SubNav).
// The complaint ComplaintRecord stored with setLastOpened; '' when none was opened yet (getLastOpened falls back to a demo id).
function lastOpened() {
  try {
    return localStorage.getItem('dexter.complaints.last.v1') ? getLastOpened() : ''
  } catch {
    return ''
  }
}

/** In MIS & Reports the queue opens as a view-only report of every complaint (ComplaintsMis). */
export default function ComplaintsPage() {
  return isReportView() ? <ComplaintsMis /> : <ComplaintsDesk />
}

function ComplaintsDesk() {
  const navigate = useNavigate()
  const { values, update } = useUrlFilters(FILTERS)
  const { isReport } = useReportMode()
  const view = values.view === 'overview' ? 'overview' : 'list'
  const [refreshN, setRefreshN] = useState(0)
  const rights = useComplaintRights()
  const allow = useCanIn('Complaints')
  const role = useRole()
  // Current app: report mode hides creation; outside it, view-only roles see a note (ComplaintsShell / ViewOnlyNote).
  const viewOnly = isNetworkLogin() ? !rights.create && !rights.edit : !allow('Create') && !allow('Edit') && !allow('Approve')
  const last = lastOpened()

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Complaints"
        singleLine
        actions={
          <>
            {
              <>
                {view !== 'overview' ? (
                  <Button variant="secondary" size="sm" icon="refresh" onClick={() => setRefreshN((n) => n + 1)}>
                    Refresh
                  </Button>
                ) : null}
                {last ? (
                  <LinkButton
                    to={withReport(`${BASE}/${encodeURIComponent(last)}`, isReport)}
                    variant="secondary"
                    size="sm"
                    icon="history"
                    title={`Reopen ${last}`}
                  >
                    Last opened · {last}
                  </LinkButton>
                ) : null}
                {rights.create && !isReport ? (
                  <LinkButton to={`${BASE}/new`} size="sm" icon="plus">
                    Log complaint
                  </LinkButton>
                ) : null}
              </>
            }
          </>
        }
      />
      {!isReport && viewOnly ? (
        <p className="mb-2 shrink-0 truncate rounded-md border border-line bg-warning-50 px-3 py-1 text-label text-warning-700">
          View only. Your role ({role}) cannot create, edit or approve complaints.
        </p>
      ) : null}
      <Tabs
        chips
        className="!mb-3"
        tabs={VIEWS}
        value={view}
        onChange={(v: string) => {
          const t = VIEWS.find((x) => x.value === v)
          if (t?.to) navigate(withReport(t.to, isReport))
          else update({ view: v === 'list' ? '' : v })
        }}
      />
      {view === 'overview' ? (
        <Suspense fallback={<Loading />}>
          <Overview />
        </Suspense>
      ) : (
        <ComplaintList isReport={isReport} refreshN={refreshN} />
      )}
    </div>
  )
}

function ComplaintList({ isReport, refreshN = 0 }: { isReport: boolean; refreshN?: number }) {
  const navigate = useNavigate()
  const toast = useToast()
  const meta = useComplaintMeta()
  const employees = useEmployees()
  const rights = useComplaintRights()
  const sites = useSiteLookup()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const atmSearch = useDebouncedSearch(values.atm, (atm) => update({ atm }, { replace: true }))
  const [selected, setSelected] = useState<string[]>([])
  const [bulk, setBulk] = useState(false)
  // Re-Open from the list / the MIS & Reports complaints report (UAT 15.12.2026), same right as close (Verify)
  const [reopenOf, setReopenOf] = useState<ApiComplaint | null>(null)
  const [exporting, setExporting] = useState(false)
  const [hidden, setHidden] = useHiddenColumns(DEFAULT_HIDDEN)
  const tab = TABS.find((t) => t.value === values.tab) ?? TABS[0]
  const sort = values.sort || (tab.value === 'open' ? 'slaDueAt' : '-receivedAt')
  const from = isDay(values.from) ? values.from : '' // "?from=reports" marks report mode, not a date
  const to = isDay(values.to) ? values.to : ''
  const states = splitList(values.state)
  const projects = splitList(values.project)

  // Filters the list API applies.
  const query = {
    q: values.q || undefined,
    priority: values.priority || undefined,
    category: values.category || undefined,
    department: values.department || undefined,
    state: states.length === 1 ? states[0] : undefined,
    slaBreached: values.sla === 'within' ? 'false' : undefined,
    atmId: values.atm ? values.atm.toUpperCase() : undefined,
    owner: values.owner || undefined,
    mine: values.mine === '1' ? 'true' : undefined,
    from: from || undefined,
    to: to || undefined,
  }
  // Filters the list API has no parameter for: applied here on the matching rows (up to CLIENT_CAP).
  const local: LocalFilter = { states, projects, subcategory: values.sub, quick: values.quick, breachedLive: values.sla === 'breached' }
  const clientMode = needsClient(local)
  const deps = [
    values.q,
    values.priority,
    values.category,
    values.department,
    values.state,
    values.project,
    values.sla,
    values.quick,
    values.sub,
    values.atm,
    values.owner,
    values.mine,
    from,
    to,
  ]
  // A selection belongs to the rows it was made on: drop it when the search, filters, tab, sort or page change.
  const selKey = [...deps, tab.value, sort, page, limit].join('|')
  const [selFor, setSelFor] = useState(selKey)
  if (selFor !== selKey) {
    setSelFor(selKey)
    setSelected([])
  }

  const list = useApi(
    () =>
      clientMode ? Promise.resolve(null) : get<Page<ApiComplaint>>('/complaints', { ...query, status: tab.status, page, limit, sort }),
    [clientMode, ...deps, tab.value, page, limit, sort],
  )
  // Tab counts for the same filters.
  const counts = useApi(
    () =>
      clientMode
        ? Promise.resolve(null)
        : Promise.all(
            TABS.map((t) => get<Page<ApiComplaint>>('/complaints', { ...query, status: t.status, limit: 1 }).then((r) => r.total)),
          ),
    [clientMode, ...deps],
  )
  const client = useApi(async () => {
    if (!clientMode) return null
    const r = await fetchPages<ApiComplaint>('/complaints', { ...query, status: openOnly(local) ? 'Open' : undefined, sort }, CLIENT_CAP)
    const now = Date.now()
    return { ...r, items: r.items.filter((c) => matchLocal(c, local, sites.site, now)) }
  }, [clientMode, ...deps, sort, sites.projects.length])
  // States seen in recent complaints and in the Site Master, for the state filter.
  const recentStates = useApi(() => get<Page<ApiComplaint>>('/complaints', { limit: 200 }).then((r) => r.items.map((c) => c.state)), [])
  const stateOptions = [...new Set([...(recentStates.data ?? []), ...sites.allStates])].filter(Boolean).sort()

  const clientTab = client.data ? client.data.items.filter((c) => !tab.status || c.status === tab.status) : []
  const rows = clientMode ? clientTab.slice((page - 1) * limit, page * limit) : (list.data?.items ?? [])
  const total = clientMode ? (client.data ? clientTab.length : undefined) : list.data?.total
  const tabCounts = clientMode
    ? client.data
      ? TABS.map((t) => client.data!.items.filter((c) => !t.status || c.status === t.status).length)
      : undefined
    : counts.data
  const src = clientMode ? client : list

  const filtered = Boolean(
    values.q ||
    values.priority ||
    values.category ||
    values.department ||
    values.state ||
    values.project ||
    values.sla ||
    values.quick ||
    values.sub ||
    values.atm ||
    values.owner ||
    values.mine ||
    from ||
    to,
  )
  const filterCount = [
    values.quick,
    values.priority,
    values.category,
    values.department,
    values.state,
    values.project,
    values.sub,
    values.atm,
    values.owner,
    values.mine,
    from || to,
  ].filter(Boolean).length
  const canSelect = rights.assign && tab.value === 'open' && !isReport
  const allOnPage = rows.length > 0 && rows.every((r) => selected.includes(r.complaintId))
  // Clears the filters only: the view, tab and sort stay, and a non-date `from` (report mode marker) is kept. One URL update.
  const clearAll = () => {
    search.reset()
    atmSearch.reset()
    update({
      q: '',
      priority: '',
      category: '',
      department: '',
      state: '',
      project: '',
      sla: '',
      quick: '',
      sub: '',
      atm: '',
      owner: '',
      mine: '',
      ...(from ? { from: '' } : {}),
      ...(to ? { to: '' } : {}),
    })
  }
  const reload = () => {
    list.reload()
    counts.reload()
    client.reload()
  }
  // the header Refresh (page level) re-reads this list
  const seenRefresh = useRef(refreshN)
  useEffect(() => {
    if (seenRefresh.current === refreshN) return
    seenRefresh.current = refreshN
    reload()
  }, [refreshN]) // eslint-disable-line react-hooks/exhaustive-deps

  const onSort = (next: string) => update({ sort: next })
  // A date replaces the "?from=reports" report-mode marker: keep report mode as source=report.
  const pickDates = (r: { from: string; to: string }) => {
    const next: Record<string, string> = { ...r }
    if (values.from === 'reports') next.source = 'report'
    update(next)
  }
  const exportCsv = async () => {
    setExporting(true)
    try {
      const r = await exportComplaints({ query: { ...query, status: tab.status }, local, site: sites.site, sort, name: 'complaints' })
      if (r.truncated)
        toast.success(
          `Exported ${plural(r.count, 'complaint')}`,
          `Only the first ${r.read} of ${r.total} matching complaints could be read. Narrow the filters for a full file.`,
        )
      else toast.success(`Exported ${plural(r.count, 'complaint')}`)
    } catch (e) {
      toast.error('Could not export', errMsg(e))
    } finally {
      setExporting(false)
    }
  }
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  // Filters offer the active Complaint Type Master values plus the older ones existing complaints still carry.
  const allCats: Record<string, string[]> = { ...(meta?.categories ?? {}) }
  for (const [k, v] of Object.entries(meta?.legacyCategories ?? {})) allCats[k] = [...new Set([...(allCats[k] ?? []), ...v])]
  const subOptions = values.category ? (allCats[values.category] ?? []) : [...new Set(Object.values(allCats).flat())].sort()
  const sortHead = (label: string, field: string) => (
    <SortHeader label={label} dir={sortDir(sort, field)} onSort={() => onSort(nextSort(sort, field))} />
  )

  const allColumns = [
    {
      key: 'title',
      header: sortHead('Complaint ID', 'complaintId'),
      cell: (c: ApiComplaint) => (
        <span className="block min-w-0">
          <span className="block font-medium whitespace-nowrap text-ink tabular-nums">{c.complaintId}</span>
          <span className="block max-w-[22rem] truncate text-caption text-muted" title={c.title}>
            {c.title}
          </span>
        </span>
      ),
    },
    {
      key: 'received',
      header: sortHead('Received', 'receivedAt'),
      cell: (c: ApiComplaint) => <span className="whitespace-nowrap text-ink-soft tabular-nums">{fmtDateTime(c.receivedAt)}</span>,
    },
    {
      key: 'atm',
      header: sortHead('ATM ID', 'atmId'),
      cell: (c: ApiComplaint) => (
        <span className="block">
          <AtmLink atmId={c.atmId} siteId={c.siteId || sites.site(c.atmId)?.siteId} canOpen={sites.canOpen} />
          <span className="block max-w-[12rem] truncate text-caption text-muted" title={c.franchiseName}>
            {c.franchiseName || c.frId}
          </span>
        </span>
      ),
    },
    {
      key: 'site',
      header: sortHead('Site', 'siteId'),
      cell: (c: ApiComplaint) => {
        const s = sites.site(c.atmId)
        return (
          <span className="block">
            <span className="block whitespace-nowrap text-ink-soft tabular-nums">{c.siteId || s?.siteId || '—'}</span>
            {s?.location ? (
              <span className="block max-w-[12rem] truncate text-caption text-muted" title={s.location}>
                {s.location}
              </span>
            ) : null}
          </span>
        )
      },
    },
    {
      key: 'state',
      header: sortHead('State', 'state'),
      cell: (c: ApiComplaint) => <span className="whitespace-nowrap text-ink-soft">{c.state || '—'}</span>,
    },
    {
      key: 'cat',
      header: sortHead('Category', 'category'),
      cell: (c: ApiComplaint) => (
        <span className="block max-w-[11rem] truncate text-ink-soft" title={c.category}>
          {c.category}
        </span>
      ),
    },
    {
      key: 'sub',
      header: 'Subcategory',
      cell: (c: ApiComplaint) => (
        <span className="block max-w-[11rem] truncate text-ink-soft" title={c.subcategory}>
          {c.subcategory || '—'}
        </span>
      ),
    },
    // slaHours follows priority (Critical 24h … Low 120h), so it sorts by urgency rather than alphabetically.
    {
      key: 'pri',
      header: sortHead('Priority', 'slaHours'),
      className: 'whitespace-nowrap',
      cell: (c: ApiComplaint) => <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge>,
    },
    {
      key: 'owner',
      header: sortHead('Owner', 'ownerName'),
      cell: (c: ApiComplaint) => (
        <span className="block">
          <span
            className={c.ownerName ? 'block max-w-[10rem] truncate text-ink' : 'block whitespace-nowrap text-warning-700'}
            title={c.ownerName}
          >
            {c.ownerName ?? 'Unassigned'}
          </span>
          <span className="block max-w-[10rem] truncate text-caption text-muted" title={c.department}>
            {c.department}
          </span>
        </span>
      ),
    },
    {
      key: 'sla',
      header: sortHead('SLA', 'slaDueAt'),
      cell: (c: ApiComplaint) => {
        const s = slaOf(c)
        return (
          <span className="block whitespace-nowrap" title={`Due ${fmtDateTime(c.slaDueAt)}`}>
            <StatusBadge value={s.state} />
            <span
              className={
                s.state === 'Breached' ? 'mt-0.5 block text-caption font-medium text-danger-700' : 'mt-0.5 block text-caption text-muted'
              }
            >
              {s.text}
            </span>
          </span>
        )
      },
    },
    {
      key: 'esc',
      header: sortHead('Escalation', 'escalationLevel'),
      cell: (c: ApiComplaint) =>
        c.status === 'Open' && c.escalationLevel > 1 ? (
          <Badge tone={c.escalationLevel >= 3 ? 'danger' : 'warning'}>{ESC_LABEL[c.escalationLevel] ?? `L${c.escalationLevel}`}</Badge>
        ) : (
          <span className="text-subtle">—</span>
        ),
    },
    {
      key: 'status',
      header: sortHead('Status', 'status'),
      cell: (c: ApiComplaint) => (
        <span className="block whitespace-nowrap">
          <StatusBadge value={c.status} map={STATUS_TONE} label={statusLabel(c)} />
          {c.status === 'Open' ? (
            <span className="mt-0.5 block max-w-[10rem] truncate text-caption text-muted" title={c.subStatus}>
              {c.subStatus}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'docket',
      header: sortHead('Docket', 'docket'),
      cell: (c: ApiComplaint) => <span className="whitespace-nowrap text-ink-soft tabular-nums">{c.docket || '—'}</span>,
    },
    {
      key: 'act',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (c: ApiComplaint) =>
        c.status === 'Closed' && rights.close ? (
          <Button
            size="sm"
            variant="danger-outline"
            icon="refresh"
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation()
              setReopenOf(c)
            }}
          >
            Re-Open
          </Button>
        ) : c.status === 'Open' && c.crmCheck === 'Pending' ? (
          <Badge tone="warning">{c.draft ? 'Draft · submit' : 'CRM check'}</Badge>
        ) : (
          <span className="text-subtle">—</span>
        ),
    },
  ]

  return (
    <>
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total}
          noun="complaints"
          view={
            <Select
              className="w-48! shrink-0"
              value={tab.value}
              aria-label="Status"
              onChange={(e: Change) => {
                setSelected([])
                update({ tab: e.target.value === 'open' ? '' : e.target.value, sort: '' })
              }}
            >
              {TABS.map((t, i) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                  {tabCounts?.[i] != null ? ` (${tabCounts[i].toLocaleString('en-IN')})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ID, ATM, title, franchise, docket',
            label: 'Search complaints',
          }}
        >
          <FiltersButton count={filterCount} onReset={clearAll} cols={2}>
            <FilterField label="Quick filter">
              <Select value={values.quick} onChange={(e: Change) => update({ quick: e.target.value })} aria-label="Quick filter">
                <option value="">All complaints</option>
                {QUICK.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Priority">
              <Select value={values.priority} onChange={(e: Change) => update({ priority: e.target.value })} aria-label="Priority">
                <option value="">Any priority</option>
                {(meta?.priorities ?? ['Critical', 'High', 'Medium', 'Low']).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="SLA">
              <Select value={values.sla} onChange={(e: Change) => update({ sla: e.target.value })} aria-label="SLA">
                <option value="">Any SLA</option>
                <option value="breached">SLA breached</option>
                <option value="within">Not breached</option>
              </Select>
            </FilterField>
            <FilterField label="Category">
              <Select value={values.category} onChange={(e: Change) => update({ category: e.target.value, sub: '' })} aria-label="Category">
                <option value="">Any category</option>
                {Object.keys(allCats).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Subcategory">
              <Select value={values.sub} onChange={(e: Change) => update({ sub: e.target.value })} aria-label="Subcategory">
                <option value="">Any subcategory</option>
                {[...new Set([...subOptions, ...(values.sub ? [values.sub] : [])])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Department">
              <Select value={values.department} onChange={(e: Change) => update({ department: e.target.value })} aria-label="Department">
                <option value="">Any department</option>
                {(meta?.departments ?? []).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="State">
              <MultiPick
                allLabel="All states"
                noun="states"
                options={stateOptions.map((s) => ({ value: s }))}
                value={states}
                onChange={(next) => update({ state: joinList(next) })}
              />
            </FilterField>
            {sites.projects.length || projects.length ? (
              <FilterField label="Project">
                <MultiPick
                  allLabel="All projects"
                  noun="projects"
                  width={260}
                  options={sites.projects.map((p) => ({ value: p }))}
                  value={projects}
                  onChange={(next) => update({ project: joinList(next) })}
                />
              </FilterField>
            ) : null}
            <FilterField label="Received">
              <div className="flex flex-col gap-2">
                <DatePresets from={from} to={to} onPick={pickDates} />
                <DateRange className="!flex-nowrap" />
              </div>
            </FilterField>
            <FilterField label="ATM ID">
              <Input
                value={atmSearch.draft}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => atmSearch.onChange(e.target.value)}
                placeholder="Exact ATM ID"
                aria-label="ATM ID"
              />
            </FilterField>
            <FilterField label="Owner">
              <Select
                value={values.owner}
                onChange={(e: Change) => update({ owner: e.target.value })}
                aria-label="Owner"
                disabled={values.mine === '1'}
              >
                <option value="">Any owner</option>
                {(employees ?? []).map((p) => (
                  <option key={p.employeeId} value={p.employeeId}>
                    {p.name}
                  </option>
                ))}
                {values.owner && !employees?.some((p) => p.employeeId === values.owner) ? (
                  <option value={values.owner}>{values.owner}</option>
                ) : null}
              </Select>
            </FilterField>
            <span className="flex items-center gap-2 text-body text-ink-soft">
              <Switch checked={values.mine === '1'} onChange={(v: boolean) => update({ mine: v ? '1' : '' })} label="Assigned to me" />
              Assigned to me
            </span>
          </FiltersButton>
          <ColumnsButton
            columns={COLUMNS.map((c) => ({ key: c.key, header: c.label }))}
            fixed={COLUMNS.filter((c) => c.locked).map((c) => c.key)}
            hidden={hidden}
            onChange={setHidden}
            defaults={DEFAULT_HIDDEN}
          />
          {rights.export ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              className="shrink-0"
              onClick={exportCsv}
              loading={exporting}
              disabled={!total}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <>
          {clientMode && client.data?.truncated ? (
            <p
              className="shrink-0 truncate border-b border-line bg-brand-50 px-3 py-1 text-label text-brand-800"
              title="Narrow the dates or other filters for a complete list."
            >
              These filters are applied in the browser on the first {CLIENT_CAP.toLocaleString('en-IN')} of{' '}
              {client.data.total.toLocaleString('en-IN')} matching complaints. Narrow the dates or other filters for a complete list.
            </p>
          ) : null}

          {selected.length && canSelect ? (
            <SelectionBar count={selected.length} onClear={() => setSelected([])}>
              <Button size="sm" variant="secondary" icon="userPlus" onClick={() => setBulk(true)}>
                Assign owner
              </Button>
            </SelectionBar>
          ) : null}

          {src.error && !src.data ? (
            <ErrorState message={src.error} onRetry={reload} />
          ) : (
            <DataTable
              numberFrom={(page - 1) * (clientMode ? limit : list.data?.limit || limit)}
              loading={src.loading && !src.data}
              rows={rows}
              rowKey={(c: ApiComplaint) => c.complaintId}
              onRowClick={(c: ApiComplaint) => navigate(withReport(`${BASE}/${encodeURIComponent(c.complaintId)}`, isReport))}
              minWidth={1320}
              empty={
                <EmptyState
                  icon={filtered ? 'search' : 'message'}
                  title={filtered ? 'No matching complaints' : tab.value === 'open' ? 'No open complaints' : 'No complaints here'}
                  description={
                    filtered ? 'Try another search or filter.' : 'Complaints logged by staff or raised from the franchise app show up here.'
                  }
                  action={
                    filtered ? (
                      <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : tab.value !== 'all' ? (
                      <Button icon="eye" variant="secondary" size="sm" onClick={() => update({ tab: 'all' })}>
                        Show all complaints
                      </Button>
                    ) : null
                  }
                />
              }
              columns={[
                ...(canSelect
                  ? [
                      {
                        key: 'sel',
                        className: 'w-8',
                        header: (
                          <input
                            type="checkbox"
                            aria-label="Select all on this page"
                            checked={allOnPage}
                            onChange={() =>
                              setSelected((s) =>
                                allOnPage
                                  ? s.filter((id) => !rows.some((r) => r.complaintId === id))
                                  : [...new Set([...s, ...rows.map((r) => r.complaintId)])],
                              )
                            }
                          />
                        ),
                        cell: (c: ApiComplaint) => (
                          <input
                            type="checkbox"
                            aria-label={`Select ${c.complaintId}`}
                            checked={selected.includes(c.complaintId)}
                            onChange={() => toggle(c.complaintId)}
                          />
                        ),
                      },
                    ]
                  : []),
                ...allColumns.filter((col) => !hidden.includes(col.key) || COLUMNS.find((x) => x.key === col.key)?.locked),
              ]}
            />
          )}
          {total ? (
            <Pagination
              page={page}
              limit={clientMode ? limit : list.data?.limit || limit}
              total={total}
              onPage={(p: number) => update({ page: p })}
              onLimit={setLimit}
            />
          ) : null}
        </>
      </Card>

      {reopenOf ? (
        <ReopenDialog
          c={reopenOf}
          onClose={() => setReopenOf(null)}
          onDone={(n) => {
            setReopenOf(null)
            toast.success(`${n.complaintId} re-opened`)
            reload()
          }}
        />
      ) : null}
      {bulk && canSelect ? (
        <BulkAssignDialog
          ids={selected}
          onClose={() => setBulk(false)}
          onDone={(done, failed, failedIds) => {
            if (done) toast.success(`${plural(done, 'complaint')} assigned`)
            // Keep only the complaints that could not be assigned, so a retry covers just those.
            setSelected(failedIds)
            if (!failed) setBulk(false)
            reload()
          }}
        />
      ) : null}
    </>
  )
}
