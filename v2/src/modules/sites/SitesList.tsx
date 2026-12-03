// Sites (Master Data › Site Master) — v2 list. Same data, columns, role rules, filters, CSV export and Admin column
// manager as the current page; the filter panel moved into one "Filters" dialog and the page fits the window.
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFranchises, type Franchise } from '@/data/franchises'
import { ENGINEERS, MANAGERS, useCategories, useMasterLoad, useNetwork, useSites } from '@/data/network'
import { can, masterAccess, useRole, type MasterAccess } from '@/lib/rbac'
import { maskAccount } from '@/lib/mask'
import { downloadCsv } from '@/lib/export'
import { COMPLETION_BUCKETS, bucketOf, buildRows, canSeeAccountNo, isAdmin, useSiteMaster, type SiteRow } from '@/pages/masterdata/sites/siteData'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LinkButton, Modal, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { FilterChip, Progress, Status, Val, dDate, enc, selectChange, uniq } from './lib'
import { saveColumns, useSiteMetaLoad } from './siteMeta'

type Ctx = { showAcc: boolean; custom: Record<string, Record<string, string>> }
type Col = { key: string; label: string; access: MasterAccess[]; fixed?: boolean; cell: (r: SiteRow, c: Ctx) => ReactNode; csv: (r: SiteRow, c: Ctx) => string }

const ALL: MasterAccess[] = ['full', 'project', 'finance', 'legal']
const PROJ: MasterAccess[] = ['full', 'project']
const FIN: MasterAccess[] = ['full', 'project', 'finance']
const LEG: MasterAccess[] = ['full', 'project', 'legal']
const pend = (v?: string | number) => (v === undefined || v === '' ? 'Pending' : String(v))
const text = (key: string, label: string, access: MasterAccess[], get: (r: SiteRow) => string | undefined): Col => ({ key, label, access, cell: (r) => <Val v={get(r)} />, csv: (r) => pend(get(r)) })
const status = (key: string, label: string, access: MasterAccess[], get: (r: SiteRow) => string | undefined): Col => ({ key, label, access, cell: (r) => <Status s={get(r)} />, csv: (r) => pend(get(r)) })

// The current Site Master columns (§9.1), then the Finance-only and Legal-only extras. Same keys, so the
// Admin "hidden columns" and custom columns kept in the shared store apply to both apps.
const BASE_COLS: Col[] = [
  {
    key: 'siteId', label: 'Site ID', access: ALL, fixed: true,
    cell: (r) => (
      <span className="block">
        <span className="block font-medium text-brand-700">{r.site.siteId}</span>
        <span className="block text-[11px] text-muted tabular-nums">ATM {r.site.atmId}</span>
      </span>
    ),
    csv: (r) => r.site.siteId,
  },
  text('projectId', 'Project ID', PROJ, (r) => r.site.projectId),
  text('frId', 'FR ID', ALL, (r) => r.site.frId),
  { key: 'frName', label: 'Franchise', access: ALL, cell: (r) => <span className="block max-w-56 truncate" title={r.frName}><Val v={r.frName} /></span>, csv: (r) => pend(r.frName) },
  text('smf', 'Parent SMF', PROJ, (r) => r.h.smf),
  text('mf', 'Parent MF', PROJ, (r) => r.h.mf),
  text('tl', 'Team leader', PROJ, (r) => r.h.tl),
  text('projectType', 'Project type', PROJ, (r) => r.site.projectType),
  text('plan', 'Plan', PROJ, (r) => r.site.plan),
  text('siteType', 'Site type', PROJ, (r) => r.site.siteType),
  text('atmId', 'ATM ID', ALL, (r) => r.site.atmId),
  text('machineType', 'Machine type', PROJ, (r) => r.site.machineType),
  text('location', 'Location', PROJ, (r) => r.site.location),
  text('state', 'State', PROJ, (r) => r.site.state),
  text('district', 'District', PROJ, (r) => r.site.district),
  text('pin', 'PIN code', PROJ, (r) => r.site.pin),
  text('accountType', 'Account type', FIN, (r) => r.accountType),
  text('settlementBank', 'Settlement bank', FIN, (r) => r.site.account?.bank),
  text('manager', 'Manager / RM', PROJ, (r) => r.site.manager?.name),
  text('engineer', 'Engineer', PROJ, (r) => r.site.engineer?.name),
  status('projectStatus', 'Project status', PROJ, (r) => r.projectStatus),
  status('installation', 'Installation', PROJ, (r) => r.site.installation),
  status('legalStatus', 'Legal status', LEG, (r) => r.legalStatus),
  status('accountStatus', 'Account mapping', FIN, (r) => r.accountStatus),
  status('agreementStatus', 'Agreement', LEG, (r) => r.agreementStatus),
  text('tisBy', 'TIS created by', PROJ, (r) => r.tisBy),
  { key: 'completion', label: 'Completion', access: PROJ, cell: (r) => <Progress pct={r.pct} className="w-28" />, csv: (r) => `${r.pct}%` },
  { key: 'updated', label: 'Last updated', access: ALL, cell: (r) => <span className="whitespace-nowrap text-muted">{dDate(r.site.updatedAt)}</span>, csv: (r) => dDate(r.site.updatedAt) },
  {
    key: 'accountNo', label: 'Account no.', access: ['finance'],
    cell: (r, c) => <span className="tabular-nums"><Val v={r.site.account ? (c.showAcc ? r.site.account.accountNo : maskAccount(r.site.account.accountNo)) : ''} /></span>,
    csv: (r, c) => pend(r.site.account ? (c.showAcc ? r.site.account.accountNo : maskAccount(r.site.account.accountNo)) : ''),
  },
  text('ifsc', 'IFSC', ['finance'], (r) => r.site.account?.ifsc),
  status('settlement', 'Settlement', ['finance'], (r) => r.site.account?.settlement),
  text('payoutBank', 'Payout bank', ['finance'], (r) => r.site.payout?.bank),
  status('payoutStatus', 'Payout', ['finance'], (r) => r.site.payout?.status),
  ...(['LOI', 'Affidavit', 'Agreement', 'KYC', 'PVC'] as const).map((d) =>
    status(`legal_${d}`, `${d}`, ['legal'], (r) => (r.site.legal[d].verification === 'Re-upload Required' ? 'Re-upload Required' : r.site.legal[d].final)),
  ),
]
// The Sr. No. column (fixed, as in the current app) is the row position on screen; added in the table below.

const FILTERS = ['q', 'status', 'siteId', 'atmId', 'frName', 'smf', 'mf', 'tl', 'projectType', 'plan', 'siteType', 'accountType', 'machineType', 'manager', 'engineer', 'projectStatus', 'legalStatus', 'accountStatus', 'completion'] as const
type FKey = (typeof FILTERS)[number]
type DialogKey = Exclude<FKey, 'q' | 'status'>
const FILTER_LABEL: Record<DialogKey, string> = {
  siteId: 'Site ID', atmId: 'ATM ID', frName: 'Franchise', smf: 'SMF', mf: 'MF', tl: 'Team leader', projectType: 'Project type', plan: 'Plan', siteType: 'Site type', accountType: 'Account type',
  machineType: 'Machine type', manager: 'Manager / RM', engineer: 'Engineer', projectStatus: 'Project status', legalStatus: 'Legal status', accountStatus: 'Account mapping', completion: 'Completion',
}
const FILTER_ACCESS: Record<DialogKey, MasterAccess[]> = {
  siteId: ALL, atmId: ALL, frName: ALL, smf: PROJ, mf: PROJ, tl: PROJ, projectType: PROJ, plan: PROJ, siteType: PROJ, accountType: FIN, machineType: PROJ,
  manager: PROJ, engineer: PROJ, projectStatus: PROJ, legalStatus: LEG, accountStatus: FIN, completion: PROJ,
}
const TEXT_FILTERS: DialogKey[] = ['siteId', 'atmId', 'frName']

/** The status tab strip follows the part of Master Data the role works on. */
function tabSetFor(access: MasterAccess): { key: 'projectStatus' | 'legalStatus' | 'accountStatus'; values: string[] } {
  if (access === 'legal') return { key: 'legalStatus', values: ['Pending', 'Complete'] }
  if (access === 'finance') return { key: 'accountStatus', values: ['Approval Pending', 'Pending', 'Mapped'] }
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
  const ctx: Ctx = useMemo(() => ({ showAcc: canSeeAccountNo(role), custom: sm.values }), [role, sm.values])
  const tabSet = tabSetFor(access)

  const columns = useMemo(() => {
    const custom: Col[] = sm.custom.map((c) => ({ key: c.key, label: c.label, access: PROJ, cell: (r, x) => <Val v={x.custom[r.site.siteId]?.[c.key]} />, csv: (r, x) => pend(x.custom[r.site.siteId]?.[c.key]) }))
    return [...BASE_COLS, ...custom].filter((c) => c.access.includes(access) && (c.fixed || !sm.hidden.includes(c.key)))
  }, [sm.custom, sm.hidden, access])

  const options = useMemo<Partial<Record<DialogKey, string[]>>>(() => ({
    smf: uniq(rows.map((r) => r.h.smf)),
    mf: uniq(rows.map((r) => r.h.mf)),
    tl: uniq(rows.map((r) => r.h.tl)),
    projectType: uniq([...cats.projectTypes.map((c) => c.name), ...rows.map((r) => r.site.projectType)]),
    plan: uniq([...cats.plans.map((c) => c.name), ...rows.map((r) => r.site.plan)]),
    siteType: uniq([...cats.siteTypes.map((c) => c.code), ...rows.map((r) => r.site.siteType)]),
    accountType: uniq(cats.settlementTypes.map((c) => c.name)),
    machineType: uniq([...cats.machineTypes.map((c) => c.name), ...rows.map((r) => r.site.machineType)]),
    manager: uniq([...MANAGERS.map((m) => m.name), ...rows.map((r) => r.site.manager?.name)]),
    engineer: uniq([...ENGINEERS.map((m) => m.name), ...rows.map((r) => r.site.engineer?.name)]),
    projectStatus: ['Completed', 'Incomplete'],
    legalStatus: ['Complete', 'Pending'],
    accountStatus: ['Mapped', 'Approval Pending', 'Pending'],
    completion: [...COMPLETION_BUCKETS],
  }), [rows, cats])

  // Everything except the status tab (the tabs show the split).
  const base = useMemo(() => {
    const f = values
    const has = (v: string, q: string) => v.toLowerCase().includes(q.trim().toLowerCase())
    const q = f.q.trim().toLowerCase()
    return rows.filter((r) => {
      const s = r.site
      if (f.siteId && !has(s.siteId, f.siteId)) return false
      if (f.atmId && !has(s.atmId, f.atmId)) return false
      if (f.frName && !has(r.frName, f.frName) && !has(s.frId, f.frName)) return false
      if (f.smf && r.h.smf !== f.smf) return false
      if (f.mf && r.h.mf !== f.mf) return false
      if (f.tl && r.h.tl !== f.tl) return false
      if (f.projectType && s.projectType !== f.projectType) return false
      if (f.plan && s.plan !== f.plan) return false
      if (f.siteType && s.siteType !== f.siteType) return false
      if (f.accountType && r.accountType !== f.accountType) return false
      if (f.machineType && s.machineType !== f.machineType) return false
      if (f.manager && s.manager?.name !== f.manager) return false
      if (f.engineer && s.engineer?.name !== f.engineer) return false
      if (f.projectStatus && r.projectStatus !== f.projectStatus) return false
      if (f.legalStatus && r.legalStatus !== f.legalStatus) return false
      if (f.accountStatus && r.accountStatus !== f.accountStatus) return false
      if (f.completion && bucketOf(r.pct) !== f.completion) return false
      if (q && !`${s.siteId} ${s.atmId} ${s.projectId} ${s.frId} ${r.frName} ${s.location} ${s.district} ${s.state}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, values])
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
  const canCreate = access === 'full' || access === 'project'
  const admin = isAdmin(role)
  const exportCsv = () => {
    if (!mayExport) return toast.error('Your role cannot download Master Data.')
    if (!filtered.length) return toast.info('No records to export')
    downloadCsv(
      `site-master-${new Date().toISOString().slice(0, 10)}`,
      ['Sr. No.', ...columns.map((c) => c.label)],
      filtered.map((r, i) => [String(i + 1), ...columns.map((c) => c.csv(r, ctx))]),
    )
    toast.success(`${filtered.length} site record(s) exported`)
  }

  const counts = (v: string) => base.filter((r) => tabValue(r) === v).length

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Sites"
        meta={<Badge>{rows.length.toLocaleString('en-IN')}</Badge>}
        singleLine
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Site, ATM, project, franchise, location" aria-label="Search sites" />
            <Button variant="secondary" size="sm" icon="filter" onClick={() => setFiltersOpen(true)}>
              Filters{active.length ? ` (${active.length})` : ''}
            </Button>
            {access === 'full' ? (
              <LinkButton to="/master-data" variant="ghost" size="sm" icon="chart">
                Overview
              </LinkButton>
            ) : null}
            {admin ? (
              <Button variant="ghost" size="sm" icon="layers" onClick={() => setColsOpen(true)}>
                Columns
              </Button>
            ) : null}
            {mayExport ? (
              <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
                Export CSV
              </Button>
            ) : null}
            {canCreate ? (
              <LinkButton to="/master-data/sites/new" size="sm" icon="plus">
                Add site
              </LinkButton>
            ) : null}
          </>
        }
      />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs
            inline
            value={values.status || 'all'}
            onChange={(v: string) => update({ status: v === 'all' ? '' : v })}
            tabs={[{ value: 'all', label: 'All', count: base.length }, ...tabSet.values.map((v) => ({ value: v, label: v, count: counts(v) }))]}
          />
          {active.map((k) => (
            <FilterChip key={k} label={`${FILTER_LABEL[k]}: ${values[k]}`} onClear={() => update({ [k]: '' })} />
          ))}
          {anyFilter ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
          <span className="ml-auto text-xs text-muted">{filtered.length.toLocaleString('en-IN')} shown</span>
        </div>

        {load.error && !rows.length ? (
          <ErrorState message={load.error} />
        ) : (
          <DataTable
            loading={load.loading && !rows.length}
            rows={pageRows}
            rowKey={(r: SiteRow) => r.site.siteId}
            onRowClick={(r: SiteRow) => navigate(`/master-data/sites/${enc(r.site.siteId)}`)}
            minWidth={Math.max(980, columns.length * 120)}
            empty={
              <EmptyState
                icon={anyFilter || values.status ? 'search' : 'atm'}
                title={anyFilter || values.status ? 'No sites match these filters' : 'No sites yet'}
                description={anyFilter ? 'Try another search or clear the filters.' : values.status ? 'Pick another tab to see the other sites.' : canCreate ? 'Add the first site under a franchise.' : 'Sites appear here once the project team adds them.'}
                action={
                  anyFilter ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : canCreate ? (
                    <LinkButton to="/master-data/sites/new" size="sm" icon="plus">
                      Add site
                    </LinkButton>
                  ) : null
                }
              />
            }
            columns={[
              { key: 'sr', header: 'Sr. No.', className: 'whitespace-nowrap', cell: (r: SiteRow) => <span className="text-muted tabular-nums">{(page - 1) * limit + pageRows.indexOf(r) + 1}</span> },
              ...columns.map((c) => ({ key: c.key, header: c.label, className: 'whitespace-nowrap', cell: (r: SiteRow) => c.cell(r, ctx) })),
            ]}
          />
        )}
        {filtered.length > 0 ? <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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

function FiltersDialog({ keys, options, values, onApply, onClose }: { keys: DialogKey[]; options: Partial<Record<DialogKey, string[]>>; values: Record<FKey, string>; onApply: (v: Partial<Record<FKey, string>>) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Partial<Record<DialogKey, string>>>(() => Object.fromEntries(keys.map((k) => [k, values[k]])))
  const set = (k: DialogKey) => (v: string) => setDraft((d) => ({ ...d, [k]: v }))
  return (
    <Modal
      open
      size="xl"
      title="Filter sites"
      description="Only the filters for your part of Master Data are shown."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={() => setDraft(Object.fromEntries(keys.map((k) => [k, ''])))}>
            Reset
          </Button>
          <Button icon="search" onClick={() => onApply(Object.fromEntries(keys.map((k) => [k, (draft[k] ?? '').trim()])))}>
            Apply filters
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault()
          onApply(Object.fromEntries(keys.map((k) => [k, (draft[k] ?? '').trim()])))
        }}
      >
        {keys.map((k) => (
          <Field key={k} label={FILTER_LABEL[k]} htmlFor={`f-${k}`}>
            {TEXT_FILTERS.includes(k) ? (
              <Input id={`f-${k}`} value={draft[k] ?? ''} onChange={selectChange(set(k))} placeholder={k === 'frName' ? 'Name or FR ID' : k === 'siteId' ? 'SITE-…' : 'DX…'} />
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

/** Admin: add custom columns and hide / show any non-fixed column. API mode: org-wide on the server (/site-meta/columns), awaited. */
function ColumnManager({ onClose }: { onClose: () => void }) {
  const sm = useSiteMaster()
  const toast = useToast()
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const all = [{ key: 'sr', label: 'Sr. No.', fixed: true }, ...BASE_COLS.filter((c) => c.access.includes('full')).map((c) => ({ key: c.key, label: c.label, fixed: !!c.fixed })), ...sm.custom.map((c) => ({ key: c.key, label: c.label, fixed: false }))]
  const toggle = async (key: string) => {
    if (busy) return
    setBusy(key)
    const res = await saveColumns({ hidden: sm.hidden.includes(key) ? sm.hidden.filter((k) => k !== key) : [...sm.hidden, key] })
    setBusy(null)
    if (!res.ok) toast.error('Column not changed', res.error)
  }
  const add = async () => {
    if (busy) return
    const name = label.trim()
    if (!name) return setError('Enter a column name.')
    if (all.some((c) => c.label.toLowerCase() === name.toLowerCase())) return setError('A column with this name already exists.')
    const key = `cf_${Date.now().toString(36)}`
    setBusy('add')
    const res = await saveColumns({ custom: [...sm.custom, { key, label: name, createdOn: new Date().toISOString(), createdBy: 'Admin' }] })
    setBusy(null)
    if (!res.ok) return setError(res.error)
    setLabel('')
    setError('')
    toast.success(`Column "${name}" added`, 'Fill it per site on the site page, Details tab.')
  }
  return (
    <Modal open size="lg" title="Columns" description="Add Admin-defined fields and choose which columns the sites list shows." onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="flex items-start gap-2">
        <Field label="New column name" htmlFor="newColumn" error={error} className="flex-1">
          <Input id="newColumn" value={label} invalid={!!error} onChange={(e: { target: { value: string } }) => (setLabel(e.target.value), setError(''))} placeholder="For example: Electricity meter no." />
        </Field>
        <Button className="mt-[18px]" icon="plus" loading={busy === 'add'} disabled={!!busy} onClick={() => void add()}>
          Add
        </Button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {all.map((c) => (
          <label key={c.key} className={`flex items-center gap-2 text-[13px] ${c.fixed ? 'text-muted' : 'text-ink'}`}>
            <input type="checkbox" checked={c.fixed || !sm.hidden.includes(c.key)} disabled={c.fixed || !!busy} onChange={() => void toggle(c.key)} />
            {c.label}
            {c.key.startsWith('cf_') ? <Badge tone="violet">Custom</Badge> : null}
          </label>
        ))}
      </div>
    </Modal>
  )
}
