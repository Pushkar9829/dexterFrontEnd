import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fetchAll } from '@/data/bizApi'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { SelectionBar } from '@/ds/selection'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import {
  franchiseContacts,
  myDocs,
  myFranchise,
  mySites,
  parseSort,
  rq,
  siteDetails,
  siteFromMine,
  sortBy,
  sortParam,
  useNetworkIndex,
  type FrContact,
  type FrInfo,
  type Sort,
} from './data'
import {
  DOC_META,
  DOC_SEQUENCE,
  StatusPill,
  ViewOnlyNote,
  enc,
  errText,
  legalDocDone,
  sendReminder,
  sentence,
  useLegalAccess,
  type LegalDoc,
  type SiteInfo,
} from './shared'
import { SortHeader } from '@/ds/SortHeader'
import { LEGAL_STATUSES } from '@/data/legal'

// Legal data register (current /legal/data): one row per site with legal documents, readiness and agreement status.

type Row = {
  siteId: string
  atmId: string
  frId: string
  franchiseName: string
  location: string
  city: string
  state: string
  contact: string
  model: string
  loi: string
  docs: LegalDoc[]
  approved: number
  cleared: boolean
  agreement: string
  agreementVersion: string
  pending: LegalDoc[]
}

/** What the first rows need: the documents and the sites they belong to. */
type Base = { docs: LegalDoc[]; sites: Partial<SiteInfo>[] }

/** Staff: GET /legal/docs + GET /sites/directory. Franchise users: GET /my/legal/docs + /my/sites (+ /my/franchise). */
async function loadBase(franchisee: boolean): Promise<Base> {
  if (franchisee) {
    const [docs, sites, fr] = await Promise.all([myDocs(), mySites(), myFranchise()])
    const own = new Set(docs.map((d) => d.siteId))
    return { docs, sites: sites.filter((x) => own.has(x.siteId)).map((x) => siteFromMine(x, fr)) }
  }
  // Staff: every Site Master site is listed (sites with no legal document yet show 0 of 5 / Not started), so a new site is
  // visible here as soon as it exists.
  const [docs, dir] = await Promise.all([
    fetchAll<LegalDoc>('/legal/docs', { sort: 'siteId' }),
    get<{ items: DirRow[] }>('/sites/directory')
      .then((r) => r.items)
      .catch(() => [] as DirRow[]),
  ])
  return { docs, sites: dir.map(({ siteType, ...x }) => ({ ...x, model: siteType })) }
}

/**
 * One row per site. `details` (legal tracker) and `contacts` (franchise name, contact number) follow the first rows;
 * null = still loading.
 */
function buildRows(base: Base, details: Record<string, SiteInfo> | null, contacts: Record<string, FrContact> | null): Row[] {
  const bySite = new Map<string, LegalDoc[]>()
  const frNames = new Map<string, string>()
  for (const d of base.docs) {
    const ds = bySite.get(d.siteId)
    if (ds) ds.push(d)
    else bySite.set(d.siteId, [d])
    if (d.frId && d.franchiseName) frNames.set(d.frId, d.franchiseName)
  }
  const siteOf = new Map(base.sites.map((x) => [x.siteId!, x]))
  return [...new Set([...bySite.keys(), ...siteOf.keys()])]
    .map((id): Row => {
      const ds = bySite.get(id) ?? []
      const s: Partial<SiteInfo> = { ...siteOf.get(id), ...details?.[id] }
      const frId = s.frId ?? ds[0]?.frId ?? ''
      const agr = ds.find((d) => d.kind === 'AGR')
      // same rule as the Site Master / franchise page: Approved Legal record OR the site's legal tracker Complete (KYC, PVC)
      const approved = DOC_SEQUENCE.filter((k) => legalDocDone(k, ds, s.legal)).length
      return {
        siteId: id,
        atmId: s.atmId ?? ds[0]?.atmId ?? '',
        frId,
        franchiseName: s.franchiseName ?? contacts?.[frId]?.name ?? frNames.get(frId) ?? frId,
        location: s.location ?? '',
        city: s.district ?? '',
        state: s.state ?? '',
        contact: contacts?.[frId]?.phone ?? '',
        model: s.model ?? '',
        loi: ds.find((d) => d.siteLoi)?.siteLoi ?? '',
        docs: ds,
        approved,
        cleared: approved === DOC_SEQUENCE.length,
        agreement: agr?.status ?? 'Not started',
        agreementVersion: agr?.version ?? '',
        pending: ds.filter((d) => d.status === 'Action Required' || d.status === 'Resubmission Required'),
      }
    })
    .sort((x, y) => x.siteId.localeCompare(y.siteId))
}
type DirRow = { siteId: string; atmId?: string; frId?: string; location?: string; district?: string; state?: string; siteType?: string }

const FILTERS = ['q', 'clearance', 'state', 'city', 'agreement', 'franchise', 'model', 'mf', 'sort'] as const
const FILTER_KEYS = FILTERS.filter((k) => k !== 'sort')

/** Sortable value of a register column. */
const colValue = (r: Row & { mf: string }, key: string): string | number => {
  switch (key) {
    case 'site':
      return r.siteId
    case 'loc':
      return `${r.location} ${r.city} ${r.state}`
    case 'fr':
      return r.franchiseName
    case 'ph':
      return r.contact
    case 'md':
      return r.model
    case 'mf':
      return r.mf
    case 'agr':
      return r.agreement
    case 'ready':
      return r.approved
    case 'pend':
      return r.pending.length
    default:
      return ''
  }
}

export default function SiteRegister() {
  const pick = useColumnPick('legal-sites')
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [selected, setSelected] = useState<string[]>([])
  const [reminding, setReminding] = useState(false)
  const list = useApi(() => loadBase(a.franchisee), [a.franchisee])
  // The rows show as soon as the list is in; the legal tracker and the contact numbers fill in after it.
  const siteKey = useMemo(
    () => (list.data ? [...new Set([...list.data.docs, ...list.data.sites].map((x) => x.siteId!))].join('\n') : null),
    [list.data],
  )
  const frKey = useMemo(() => {
    if (!list.data) return null
    const siteOf = new Map([...list.data.docs, ...list.data.sites].map((x) => [x.frId ?? '', x.siteId!]))
    return [...siteOf].map((x) => x.join('\t')).join('\n')
  }, [list.data])
  const details = useApi(
    async () => (siteKey === null ? null : a.franchisee ? {} : siteDetails(siteKey.split('\n').filter(Boolean))),
    [siteKey, a.franchisee],
  )
  const contacts = useApi(async () => {
    if (frKey === null) return null
    if (a.franchisee) return {}
    const sites = frKey.split('\n').map((x) => x.split('\t'))
    return franchiseContacts(sites.map(([frId, siteId]) => ({ frId, siteId })))
  }, [frKey, a.franchisee])
  const legalReady = !!details.data
  const contactReady = !!contacts.data
  const base = useMemo(() => (list.data ? buildRows(list.data, details.data, contacts.data) : []), [list.data, details.data, contacts.data])
  const reload = () => {
    list.reload()
    details.reload()
    contacts.reload()
  }
  const net = useNetworkIndex()
  // Franchise name and MF from the franchise hierarchy (GET /franchises) when the role can read it; else the legal site record.
  const all = useMemo(
    () =>
      base.map((r) => {
        const f: FrInfo | undefined = net?.get(r.frId)
        return { ...r, franchiseName: f?.name ?? r.franchiseName, mf: f?.mf ?? '', mfKnown: !!f }
      }),
    [base, net],
  )
  type R = (typeof all)[number]
  const opts = (pick: (r: R) => string, from: R[] = all) => [...new Set(from.map(pick).filter(Boolean))].sort()
  const states = useMemo(() => opts((r) => r.state), [all]) // eslint-disable-line react-hooks/exhaustive-deps
  const cities = useMemo(
    () =>
      opts(
        (r) => r.city,
        all.filter((r) => !values.state || r.state === values.state),
      ),
    [all, values.state],
  ) // eslint-disable-line react-hooks/exhaustive-deps
  const franchiseOpts = useMemo(() => opts((r) => r.franchiseName), [all]) // eslint-disable-line react-hooks/exhaustive-deps
  const modelOpts = useMemo(() => opts((r) => r.model), [all]) // eslint-disable-line react-hooks/exhaustive-deps
  const mfOpts = useMemo(() => opts((r) => r.mf), [all]) // eslint-disable-line react-hooks/exhaustive-deps
  const sort = parseSort(values.sort)
  const setSort = (s: Sort) => update({ sort: sortParam(s) }, { replace: true })
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    const out = all.filter(
      (r) =>
        (!values.clearance || (values.clearance === 'cleared' ? r.cleared : !r.cleared)) &&
        (!values.state || r.state === values.state) &&
        (!values.city || r.city === values.city) &&
        (!values.agreement || r.agreement === values.agreement) &&
        (!values.franchise || r.franchiseName === values.franchise) &&
        (!values.model || r.model === values.model) &&
        (!values.mf || (values.mf === '-' ? r.mfKnown && !r.mf : r.mf === values.mf)) &&
        (!q ||
          `${r.siteId} ${r.atmId} ${r.loi} ${r.location} ${r.city} ${r.state} ${r.franchiseName} ${r.frId} ${r.contact} ${r.model} ${r.mf}`
            .toLowerCase()
            .includes(q)),
    )
    return sortBy(out, sort, colValue)
  }, [all, values.clearance, values.state, values.city, values.agreement, values.franchise, values.model, values.mf, values.q, values.sort]) // eslint-disable-line react-hooks/exhaustive-deps
  // A filter or sort on a value that is still loading waits for it, so no wrong or partial list is shown.
  const byFranchise = !!values.franchise || !!values.mf || sort?.key === 'fr' || sort?.key === 'mf'
  // the search also covers the contact number (digits) and the franchise and MF names
  const bySearch = !!values.q && (!net || !rows.length || /\d/.test(values.q))
  const waiting =
    (!legalReady && (!!values.clearance || sort?.key === 'ready')) ||
    (!contactReady && (sort?.key === 'ph' || bySearch || (!net && byFranchise)))
  const clearedCount = all.filter((r) => r.cleared).length
  const pendingCount = all.length - clearedCount
  const sh = (label: string, k: string) => (
    <SortHeader
      label={label}
      dir={sort?.key === k ? sort.dir : null}
      onSort={() => setSort({ key: k, dir: sort?.key === k && sort.dir === 'asc' ? 'desc' : 'asc' })}
    />
  )
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTER_KEYS.some((k) => values[k])
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.includes(r.siteId))
  // A selection belongs to the view it was made in: clear it when the filters, search, page or page size change.
  const viewKey = `${FILTER_KEYS.map((k) => values[k]).join('|')}|${page}|${limit}`
  useEffect(() => setSelected([]), [viewKey])
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const clearAll = () => {
    search.reset()
    update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])))
  }
  const missing = (contactReady ? (['contact', 'model'] as const) : [])
    .filter((k) => rows.some((r) => !r[k]))
    .map((k) => (k === 'contact' ? 'Contact number' : 'Model'))

  const exportRows = (pick: R[], name: string) => {
    downloadCsv(
      name,
      [
        'Site ID',
        'ATM ID',
        'Location',
        'City',
        'State',
        'Name of franchisee',
        'Franchise ID',
        'Contact number',
        'Model',
        'MF (Master Franchise)',
        'Agreement status',
        'Approved documents',
        'Compliance',
      ],
      pick.map((r) => [
        r.siteId,
        r.atmId,
        r.location,
        r.city,
        r.state,
        r.franchiseName,
        r.frId,
        r.contact,
        r.model,
        r.mf,
        r.agreementVersion ? `${r.agreement} · ${r.agreementVersion}` : r.agreement,
        `${r.approved} of ${DOC_SEQUENCE.length}`,
        r.cleared ? 'Legally cleared' : 'Compliance pending',
      ]),
    )
    toast.success(`Exported ${pick.length} sites`)
  }
  const remind = async () => {
    const pending = all.filter((r) => selected.includes(r.siteId)).flatMap((r) => r.pending)
    if (!pending.length) return toast.info('Nothing pending with the selected franchisees')
    setReminding(true)
    const res = await Promise.allSettled(pending.map((d) => sendReminder(d.docId)))
    const ok = res.filter((x) => x.status === 'fulfilled').length
    const bad = res.find((x): x is PromiseRejectedResult => x.status === 'rejected')
    if (ok) toast.success(`${ok} reminder${ok === 1 ? '' : 's'} sent to franchisees`, 'Recorded in each document history.')
    if (bad) toast.error('Some reminders failed', `${errText(bad.reason)} The sites that failed stay selected; try again.`)
    setReminding(false)
    // Keep only the sites whose reminder failed, so a retry does not remind the others twice.
    setSelected([...new Set(pending.filter((_, i) => res[i].status === 'rejected').map((d) => d.siteId))])
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Legal documents', to: rq('/legal/documents', a.report) }]}
        title="Legal sites"
        meta={
          legalReady ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {pendingCount ? <Badge tone="warning">{pendingCount} compliance pending</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
          </>
        }
      />
      <ViewOnlyNote />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={list.data && !waiting ? rows.length : null}
          noun={['site', 'sites']}
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search site, ATM, location or franchisee',
            label: 'Search sites',
          }}
        >
          <FiltersButton
            count={
              [values.clearance, values.state, values.city, values.franchise, values.model, values.mf, values.agreement].filter(Boolean)
                .length
            }
            onReset={() => update({ clearance: '', state: '', city: '', franchise: '', model: '', mf: '', agreement: '' })}
          >
            <FilterField label="Legal status">
              <Select
                value={values.clearance}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ clearance: e.target.value })}
                aria-label="Sites"
              >
                <option value="">All sites{list.data ? ` (${all.length})` : ''}</option>
                <option value="pending">Compliance pending{legalReady ? ` (${pendingCount})` : ''}</option>
                <option value="cleared">Legally cleared{legalReady ? ` (${clearedCount})` : ''}</option>
              </Select>
            </FilterField>
            <FilterField label="State">
              <Select
                value={values.state}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ state: e.target.value, city: '' })}
                aria-label="State"
              >
                <option value="">All states</option>
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="City">
              <Select
                value={values.city}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ city: e.target.value })}
                aria-label="City"
              >
                <option value="">All cities</option>
                {cities.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchisee">
              <Select
                value={values.franchise}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ franchise: e.target.value })}
                aria-label="Franchisee"
              >
                <option value="">All franchisees</option>
                {franchiseOpts.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Model">
              <Select
                value={values.model}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ model: e.target.value })}
                aria-label="Model"
              >
                <option value="">All models</option>
                {modelOpts.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            </FilterField>
            {net ? (
              <FilterField label="MF">
                <Select
                  value={values.mf}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ mf: e.target.value })}
                  aria-label="MF"
                >
                  <option value="">All MFs</option>
                  <option value="-">Not under an MF</option>
                  {mfOpts.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            <FilterField label="Agreement status">
              <Select
                value={values.agreement}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ agreement: e.target.value })}
                aria-label="Agreement status"
              >
                <option value="">Any agreement status</option>
                {[...LEGAL_STATUSES, 'Not started'].map((s) => (
                  <option key={s} value={s}>
                    Agreement: {sentence(s)}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          {a.exportCsv ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              onClick={() => exportRows(rows, 'legal-data-register')}
              disabled={!rows.length || !legalReady || !contactReady}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          {a.exportCsv ? (
            <Button
              size="sm"
              variant="secondary"
              icon="download"
              disabled={!legalReady || !contactReady}
              onClick={() =>
                exportRows(
                  all.filter((r) => selected.includes(r.siteId)),
                  'legal-data-selected',
                )
              }
            >
              Export selected
            </Button>
          ) : null}
          {a.edit ? (
            <Button size="sm" variant="secondary" icon="bell" loading={reminding} onClick={remind}>
              Send reminders
            </Button>
          ) : null}
        </SelectionBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={(list.loading && !list.data) || waiting}
            rows={pageRows}
            rowKey={(r: R) => r.siteId}
            onRowClick={(r: R) => navigate(rq(`/legal/sites/${enc(r.siteId)}`, a.report))}
            minWidth={1240}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'building'}
                title={filtered ? 'No matching sites' : 'No sites yet'}
                description={filtered ? 'Try another search or filter.' : 'Sites appear here as soon as they are created in Site master.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" icon="x" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'sel',
                header: (
                  <input
                    type="checkbox"
                    aria-label="Select all on this page"
                    checked={allOnPage}
                    onChange={() =>
                      setSelected((s) =>
                        allOnPage
                          ? s.filter((id) => !pageRows.some((r) => r.siteId === id))
                          : [...new Set([...s, ...pageRows.map((r) => r.siteId)])],
                      )
                    }
                  />
                ),
                className: 'w-8',
                cell: (r: R) => (
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.siteId}`}
                    checked={selected.includes(r.siteId)}
                    onChange={() => toggle(r.siteId)}
                  />
                ),
              },
              // plain names here so the Columns button can list them; the sort buttons are added after
              ...pickColumns(pick, [
                {
                  key: 'site',
                  header: 'Site ID',
                  cell: (r: R) => (
                    <span className="block">
                      <Link
                        to={rq(`/legal/sites/${enc(r.siteId)}`, a.report)}
                        className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                      >
                        {r.siteId}
                      </Link>
                      <span className="block whitespace-nowrap text-caption text-muted tabular-nums">
                        ATM {r.atmId || 'pending (Tech live)'}
                      </span>
                    </span>
                  ),
                },
                {
                  key: 'loc',
                  header: 'Location',
                  cell: (r: R) => (
                    <span className="block max-w-[14rem]">
                      <span className="block truncate text-ink" title={r.location}>
                        {r.location || '—'}
                      </span>
                      <span className="block truncate text-caption text-muted">{[r.city, r.state].filter(Boolean).join(', ')}</span>
                    </span>
                  ),
                },
                {
                  key: 'fr',
                  header: 'Name of franchisee',
                  cell: (r: R) => (
                    <span className="block max-w-[14rem]">
                      <span className="block truncate text-ink" title={r.franchiseName}>
                        {r.franchiseName}
                      </span>
                      <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{r.frId}</span>
                    </span>
                  ),
                },
                {
                  key: 'ph',
                  header: 'Contact number',
                  cell: (r: R) =>
                    contactReady ? (
                      <span className="whitespace-nowrap tabular-nums">{r.contact || <span className="text-subtle">—</span>}</span>
                    ) : (
                      <Skeleton className="h-4 w-24" />
                    ),
                },
                {
                  key: 'md',
                  header: 'Model',
                  cell: (r: R) => (r.model ? <span className="whitespace-nowrap">{r.model}</span> : <span className="text-subtle">—</span>),
                },
                {
                  key: 'mf',
                  header: 'MF',
                  cell: (r: R) =>
                    r.mf ? (
                      <span className="block max-w-[12rem] truncate" title={r.mf}>
                        {r.mf}
                      </span>
                    ) : (
                      <span
                        className="text-subtle"
                        title={r.mfKnown ? 'Not under a Master Franchise' : 'Hierarchy not available to your role'}
                      >
                        —
                      </span>
                    ),
                },
                {
                  key: 'agr',
                  header: 'Agreement',
                  cell: (r: R) => (
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      {r.agreement === 'Not started' ? <Badge>Not started</Badge> : <StatusPill status={r.agreement} />}
                      {r.agreementVersion ? <span className="text-caption text-muted">{r.agreementVersion}</span> : null}
                    </span>
                  ),
                },
                {
                  key: 'ready',
                  header: 'Readiness',
                  cell: (r: R) =>
                    legalReady ? (
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span className="tabular-nums">
                          {r.approved} of {DOC_SEQUENCE.length}
                        </span>
                        <StatusPill status={r.cleared ? 'Legally cleared' : 'Compliance pending'} />
                      </span>
                    ) : (
                      <Skeleton className="h-5 w-40" />
                    ),
                },
                {
                  key: 'pend',
                  header: 'Pending',
                  cell: (r: R) =>
                    r.pending.length ? (
                      <span className="whitespace-nowrap text-warning-700">{r.pending.map((d) => DOC_META[d.kind].short).join(', ')}</span>
                    ) : (
                      <span className="text-subtle">—</span>
                    ),
                },
              ]).map((c) => ({ ...c, header: sh(c.header, c.key) })),
            ]}
          />
        )}
        {rows.length > 0 && !waiting ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
        {list.data && missing.length ? (
          <p className="shrink-0 truncate border-t border-line px-4 py-1 text-caption text-muted">
            {missing.join(' and ')} not provided for some sites (— in the table).
          </p>
        ) : null}
      </Card>
    </div>
  )
}
