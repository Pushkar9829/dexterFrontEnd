import { isReportView } from '@/lib/reportView'
import { ApnaMis } from './ApnaMis'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useReportMode } from '@/lib/useReportMode'
import { downloadCsv } from '@/lib/export'
import { api, ApiError, apiEnabled, del, get, patch, post } from '@/lib/api'
import {
  createEmptyApnaAppRegistration,
  deleteApnaAppRegistration,
  getApnaAppRegistration,
  nextSn,
  saveApnaAppRegistration,
  useApnaAppRegistrations,
  type ApnaAppRegistration,
} from '@/data/apnaAppStore'
import {
  FORM_BAR,
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { fmtDate } from '@/lib/dates'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { useApi } from '@/lib/useApi'
import { openStored } from '@/modules/legal/shared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { csvDate, message, useRights } from './shared'

// Apna app registrations (/projects/apna-app, /projects/apna-app/new, /projects/apna-app/:id), also opened from
// Reports with ?source=report (view-only). Same fields, filters, CSV and actions as the current screens.
//
// Server (apiEnabled): /apna-app — list with server filters + paging, filter options, CSV export, get, create, edit,
// delete; rights are Franchise View / Create / Edit / Delete; every change is audited. The Apna app password is
// write-only on the server: it is set on create / "Reset password" and never shown again (blank on edit = keep).
// Without a backend the current app's browser store is used (dexter.apna_app.registrations.v1, five sample rows).

const FILTERS = ['site', 'atm', 'location', 'franchise', 'master', 'from', 'to'] as const
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort()

/** Server record (password never returned). */
type ApiApna = Omit<ApnaAppRegistration, 'id' | 'password'> & {
  appId: string
  hasPassword?: boolean
  passwordSetAt?: string
  passwordSetBy?: string
  createdBy?: string
  updatedBy?: string
}
/** UAT 07.12.2026 p20: shared status + remark are stored; site ID, model and the latest PVC are joined by the server. */
type Extra = {
  sharedStatus?: 'Shared' | 'Not shared'
  remark?: string
  siteId?: string
  model?: string
  pvcDate?: string
  expiryDate?: string
  pvcStatus?: string
  pvcFileId?: string
  pvcFileName?: string
}
type Rec = ApnaAppRegistration & Extra & { hasPassword?: boolean; passwordSetAt?: string }
const fromApi = (r: ApiApna): Rec => ({ ...r, id: r.appId, password: '' })
type Options = {
  siteLoiNumber: string[]
  atmId: string[]
  location: string[]
  franchiseName: string[]
  masterFranchise: string[]
  nextSn: string
}
type Page = { items: ApiApna[]; total: number; page: number; limit: number; pages: number }

function LocalOnlyNote() {
  if (apiEnabled) return null
  return (
    <Alert tone="warning" className="mb-3 shrink-0">
      Stored in this browser only (no backend configured) — the first rows are generated samples. Other users and devices do not see these
      entries.
    </Alert>
  )
}

/** Rights: server mode → Franchise module rights (as the server checks); browser mode → open, as the current screens. */
function useApnaRights() {
  const allow = useRights('Franchise')
  return (a: 'View' | 'Create' | 'Edit' | 'Delete') => (apiEnabled ? allow(a) : true)
}

const serverQuery = (values: Record<(typeof FILTERS)[number], string>) => ({
  siteLoiNumber: values.site || undefined,
  atmId: values.atm || undefined,
  location: values.location || undefined,
  franchiseName: values.franchise || undefined,
  masterFranchise: values.master || undefined,
  from: values.from || undefined,
  to: values.to || undefined,
})

async function downloadServerCsv(query: Record<string, string | undefined>) {
  const res = await api<Response>('/apna-app/export', { raw: true, query })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body?.error?.code ?? `HTTP_${res.status}`, body?.error?.message ?? res.statusText)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Apna_App_Registration_Data_${csvDate()}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** In MIS & Reports the list opens as a view-only report of every registration (ApnaMis). */
export function ApnaAppList() {
  return isReportView() ? <ApnaMis /> : <ApnaAppDesk />
}

function ApnaAppDesk() {
  const navigate = useNavigate()
  const toast = useToast()
  const { isReport } = useReportMode()
  const can = useApnaRights()
  const local = useApnaAppRegistrations()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const [del_, setDel] = useState<Rec | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const suffix = isReport ? '?source=report' : ''
  const q = serverQuery(values)
  const qKey = JSON.stringify(q)

  const server = useApi(
    async () => (apiEnabled ? get<Page>('/apna-app', { ...q, page, limit, sort: '-createdAt' }) : null),
    [qKey, page, limit],
  )
  const serverOpts = useApi(async () => (apiEnabled ? get<Options>('/apna-app/options') : null), [])

  const opts = useMemo(
    () =>
      apiEnabled
        ? {
            site: serverOpts.data?.siteLoiNumber ?? [],
            atm: serverOpts.data?.atmId ?? [],
            location: serverOpts.data?.location ?? [],
            franchise: serverOpts.data?.franchiseName ?? [],
            master: serverOpts.data?.masterFranchise ?? [],
          }
        : {
            site: uniq(local.map((r) => r.siteLoiNumber)),
            atm: uniq(local.map((r) => r.atmId)),
            location: uniq(local.map((r) => r.location)),
            franchise: uniq(local.map((r) => r.franchiseName)),
            master: uniq(local.map((r) => r.masterFranchise)),
          },
    [local, serverOpts.data],
  )
  const localFiltered = useMemo(
    () =>
      local.filter((r) => {
        if (values.site && r.siteLoiNumber !== values.site) return false
        if (values.atm && r.atmId !== values.atm) return false
        if (values.location && r.location !== values.location) return false
        if (values.franchise && r.franchiseName !== values.franchise) return false
        if (values.master && r.masterFranchise !== values.master) return false
        const ts = new Date(r.createdAt).getTime()
        if (values.from && ts < new Date(values.from).getTime()) return false
        if (values.to && ts > new Date(values.to).getTime() + 86400000) return false
        return true
      }),
    [local, values.site, values.atm, values.location, values.franchise, values.master, values.from, values.to],
  )
  const rows: Rec[] = apiEnabled ? (server.data?.items ?? []).map(fromApi) : localFiltered.slice((page - 1) * limit, page * limit)
  const total = apiEnabled ? (server.data?.total ?? 0) : localFiltered.length
  const filteredOn = FILTERS.some((k) => values[k])

  const exportCsv = async () => {
    if (!apiEnabled) {
      if (!localFiltered.length) return void toast.info('No records to export')
      downloadCsv(
        `Apna_App_Registration_Data_${csvDate()}`,
        [
          'S.N.',
          'Site ID',
          'ATM ID',
          'Location',
          'Name of Franchise',
          'Franchise Contact Number',
          'Franchise Email ID',
          'Master Franchise',
          'Master Franchise Contact',
          'Master Franchise Email',
          'User ID',
        ],
        localFiltered.map((r) => [
          r.sn,
          r.siteLoiNumber,
          r.atmId,
          r.location,
          r.franchiseName,
          r.franchiseContact,
          r.franchiseEmail,
          r.masterFranchise,
          r.masterContact,
          r.masterEmail,
          r.userId,
        ]),
      )
      return void toast.success(`Exported ${localFiltered.length} records to CSV`)
    }
    if (!total) return void toast.info('No records to export')
    setExporting(true)
    try {
      await downloadServerCsv(q)
      toast.success(`Exported ${total} records to CSV`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  // Consolidated report (p20): Site ID, ATM ID, Franchisee, Mobile, Model, PVC date, expiry, shared status, upload, remark, MF
  const dash = (x?: string) => x || '—'
  const reportColumns = [
    {
      key: 'sid',
      header: 'Site ID',
      cell: (r: Rec) => <span className="whitespace-nowrap font-medium">{dash(r.siteId ?? r.siteLoiNumber)}</span>,
    },
    { key: 'atm', header: 'ATM ID', cell: (r: Rec) => <span className="whitespace-nowrap tabular-nums">{dash(r.atmId)}</span> },
    { key: 'rfr', header: 'Franchisee Name', cell: (r: Rec) => <span className="font-medium">{dash(r.franchiseName)}</span> },
    { key: 'rph', header: 'Mobile Number', cell: (r: Rec) => <span className="whitespace-nowrap">{dash(r.franchiseContact)}</span> },
    { key: 'model', header: 'Model', cell: (r: Rec) => dash(r.model) },
    { key: 'pvc', header: 'PVC Date', cell: (r: Rec) => <span className="whitespace-nowrap">{r.pvcDate ? fmtDate(r.pvcDate) : '—'}</span> },
    {
      key: 'exp',
      header: 'Expiry Date',
      cell: (r: Rec) => <span className="whitespace-nowrap">{r.expiryDate ? fmtDate(r.expiryDate) : '—'}</span>,
    },
    {
      key: 'shared',
      header: 'Shared Status',
      cell: (r: Rec) => <Badge tone={r.sharedStatus === 'Shared' ? 'success' : 'warning'}>{r.sharedStatus ?? 'Not shared'}</Badge>,
    },
    {
      key: 'up',
      header: 'Upload',
      cell: (r: Rec) =>
        r.pvcFileId ? (
          <Button
            size="sm"
            variant="brand-outline"
            icon="eye"
            title={r.pvcFileName}
            onClick={(e: React.MouseEvent) => (
              e.stopPropagation(),
              void openStored(r.pvcFileId).catch((x) => toast.error('Could not open the PVC', message(x)))
            )}
          >
            PVC
          </Button>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: 'rm',
      header: 'Remark',
      cell: (r: Rec) => (
        <span className="block max-w-[12rem] truncate" title={r.remark}>
          {dash(r.remark)}
        </span>
      ),
    },
    { key: 'mf', header: 'MF', cell: (r: Rec) => dash(r.masterFranchise) },
  ]

  const confirmDelete = async () => {
    if (!del_) return
    if (!apiEnabled) {
      deleteApnaAppRegistration(del_.id)
      toast.info(`Deleted entry S.N. ${del_.sn}`)
      return void setDel(null)
    }
    setDeleting(true)
    try {
      await del(`/apna-app/${encodeURIComponent(del_.id)}`)
      toast.success(`Deleted entry S.N. ${del_.sn}`)
      setDel(null)
      server.reload()
      serverOpts.reload()
    } catch (e) {
      toast.error('Could not delete the registration', message(e))
    } finally {
      setDeleting(false)
    }
  }

  const sel = (key: (typeof FILTERS)[number], label: string, list: string[], w = 'w-44') => (
    <Select
      className={w === 'panel' ? '' : w}
      value={values[key]}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ [key]: e.target.value })}
      aria-label={label}
    >
      <option value="">{label}: all</option>
      {list.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </Select>
  )

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={isReport ? 'Apna app registration report' : 'Apna App registration'}
        breadcrumbs={isReport ? [{ label: 'Reports & MIS', to: '/reports' }] : undefined}
        singleLine
        info={
          isReport
            ? 'Apna app user registration report for site, franchise and master franchise.'
            : 'Apna app user registration details for site, franchise and master franchise.'
        }
        actions={
          <>
            {
              <>
                <Button variant="secondary" size="sm" icon="refresh" onClick={() => (apiEnabled ? server.reload() : undefined)}>
                  Refresh
                </Button>
                {!isReport && can('Create') ? (
                  <Button size="sm" icon="plus" onClick={() => navigate('/projects/apna-app/new')}>
                    New registration
                  </Button>
                ) : null}
              </>
            }
          </>
        }
      />
      <LocalOnlyNote />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar count={total} noun={['registration', 'registrations']}>
          <FiltersButton count={FILTERS.filter((k) => values[k]).length} onReset={clear}>
            <FilterField label="Site ID">{sel('site', 'Site ID', opts.site, 'panel')}</FilterField>
            <FilterField label="ATM ID">{sel('atm', 'ATM ID', opts.atm, 'panel')}</FilterField>
            <FilterField label="Location">{sel('location', 'Location', opts.location, 'panel')}</FilterField>
            <FilterField label="Franchise Name">{sel('franchise', 'Franchise Name', opts.franchise, 'panel')}</FilterField>
            <FilterField label="Master Franchise">{sel('master', 'Master Franchise', opts.master, 'panel')}</FilterField>
            <FilterField label="Created">
              <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
                  aria-label="From date"
                />
                –
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
                  aria-label="To date"
                />
              </span>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={() => void exportCsv()}>
            Export CSV
          </Button>
        </ListBar>
        <>
          {apiEnabled && server.error && !server.data ? (
            <ErrorState message={server.error} onRetry={server.reload} />
          ) : (
            <DataTable
              numberFrom={(page - 1) * limit}
              loading={apiEnabled && server.loading && !server.data}
              rows={rows}
              rowKey={(r: Rec) => r.id}
              onRowClick={(r: Rec) => navigate(`/projects/apna-app/${encodeURIComponent(r.id)}${suffix}`)}
              minWidth={960}
              empty={
                <EmptyState
                  icon={filteredOn ? 'search' : 'smartphone'}
                  title="No records found"
                  description={
                    isReport
                      ? 'No Apna app registration records found for the selected filters.'
                      : 'Try adjusting your filters or add a new registration.'
                  }
                  action={
                    filteredOn ? (
                      <Button variant="secondary" size="sm" onClick={clear}>
                        Clear filters
                      </Button>
                    ) : !isReport && can('Create') ? (
                      <Button size="sm" icon="plus" onClick={() => navigate('/projects/apna-app/new')}>
                        New registration
                      </Button>
                    ) : null
                  }
                />
              }
              columns={[
                { key: 'sn', header: 'S.N.', cell: (r: Rec) => <span className="tabular-nums text-muted">{r.sn}</span> },
                ...(isReport ? reportColumns : []),
                {
                  key: 'site',
                  header: 'Site ID',
                  cell: (r: Rec) => (
                    <span className="block">
                      <span className="block font-medium whitespace-nowrap">{r.siteLoiNumber || '—'}</span>
                      <span className="block text-caption text-muted tabular-nums">{r.atmId}</span>
                    </span>
                  ),
                },
                {
                  key: 'loc',
                  header: 'Location',
                  cell: (r: Rec) => (
                    <span className="block max-w-[14rem] truncate text-ink-soft" title={r.location}>
                      {r.location || '—'}
                    </span>
                  ),
                },
                {
                  key: 'fr',
                  header: 'Name of Franchise',
                  cell: (r: Rec) => <span className="font-medium">{r.franchiseName || '—'}</span>,
                },
                {
                  key: 'ph',
                  header: 'Contact Number',
                  cell: (r: Rec) => <span className="whitespace-nowrap">{r.franchiseContact || '—'}</span>,
                },
                {
                  key: 'em',
                  header: 'Email Id',
                  cell: (r: Rec) => <span className="whitespace-nowrap text-muted">{r.franchiseEmail || '—'}</span>,
                },
                {
                  key: 'at',
                  header: 'Created',
                  cell: (r: Rec) => <span className="whitespace-nowrap text-muted">{r.createdAt ? fmtDate(r.createdAt) : '—'}</span>,
                },
                {
                  key: 'act',
                  header: 'Actions',
                  ...PIN_ACTIONS,
                  cell: (r: Rec) => (
                    <span className="flex gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {isReport ? (
                        <Button
                          size="sm"
                          icon="eye"
                          onClick={() => navigate(`/projects/apna-app/${encodeURIComponent(r.id)}?source=report`)}
                          variant="brand-outline"
                        >
                          View
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant={can('Edit') ? 'edit-outline' : 'brand-outline'}
                            icon={can('Edit') ? 'edit' : 'eye'}
                            title={can('Edit') ? 'Edit registration' : 'View registration'}
                            onClick={() => navigate(`/projects/apna-app/${encodeURIComponent(r.id)}`)}
                          >
                            {can('Edit') ? 'Edit' : 'View'}
                          </Button>
                          {can('Delete') ? (
                            <Button size="sm" icon="trash" title="Delete registration" onClick={() => setDel(r)} variant="danger-outline">
                              Delete
                            </Button>
                          ) : null}
                        </>
                      )}
                    </span>
                  ),
                },
              ]}
            />
          )}
          {total ? (
            <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null}
        </>
      </Card>

      <ConfirmDialog
        open={!!del_}
        title={`Delete registration S.N. ${del_?.sn ?? ''}?`}
        description={
          apiEnabled
            ? 'This removes the registration for everyone. It cannot be undone (the deletion is kept in the audit log).'
            : 'This removes the entry from this browser. It cannot be undone.'
        }
        confirmLabel="Delete"
        busy={deleting}
        onClose={() => setDel(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}

type Key = keyof ApnaAppRegistration
const REQUIRED: [Key, string][] = [
  ['sn', 'Serial number (S.N.)'],
  ['siteLoiNumber', 'Site ID'],
  ['atmId', 'ATM ID'],
  ['location', 'Location'],
  ['franchiseName', 'Franchise name'],
  ['franchiseContact', 'Franchise contact'],
  ['userId', 'User ID'],
  ['password', 'Password'],
]
const freshLocal = (): Rec => ({ ...createEmptyApnaAppRegistration(), sn: nextSn() })
const blank = (sn = ''): Rec => ({ ...createEmptyApnaAppRegistration(), sn, createdAt: '', updatedAt: '' })

export function ApnaAppRecord() {
  const { id = 'new' } = useParams()
  const isNew = id === 'new'
  if (apiEnabled) return <ServerApnaRecord id={decodeURIComponent(id)} isNew={isNew} />
  const found = isNew ? undefined : getApnaAppRegistration(decodeURIComponent(id))
  if (!isNew && !found) return <NotFound local />
  return <ApnaAppForm key={id} initial={found ? (JSON.parse(JSON.stringify(found)) as Rec) : freshLocal()} isNew={isNew} />
}

function NotFound({ local }: { local?: boolean }) {
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title="Registration not found" breadcrumbs={[{ label: 'Apna App registration', to: '/projects/apna-app' }]} />
      <EmptyState
        icon="search"
        title="No Apna app registration with this ID"
        description={
          local
            ? 'It may have been deleted, or it was saved in another browser (these entries are stored locally).'
            : 'It may have been deleted.'
        }
        action={
          <Link to="/projects/apna-app" className="text-body text-brand-700 hover:underline">
            Back to Apna app registrations
          </Link>
        }
      />
    </div>
  )
}

function ServerApnaRecord({ id, isNew }: { id: string; isNew: boolean }) {
  const rec = useApi(
    async () =>
      isNew ? blank((await get<Options>('/apna-app/options')).nextSn) : fromApi(await get<ApiApna>(`/apna-app/${encodeURIComponent(id)}`)),
    [id, isNew],
  )
  if (rec.error && !rec.data) {
    if (/not found/i.test(rec.error)) return <NotFound />
    return (
      <div data-crisp-page className={CRISP_SCOPE}>
        <PageHeader title="Apna app registration" breadcrumbs={[{ label: 'Apna App registration', to: '/projects/apna-app' }]} />
        <ErrorState message={rec.error} onRetry={rec.reload} />
      </div>
    )
  }
  if (!rec.data) return <Loading />
  return (
    <ApnaAppForm
      key={`${id}-${rec.data.updatedAt}`}
      initial={rec.data}
      isNew={isNew}
      onNewSn={async () => (await get<Options>('/apna-app/options')).nextSn}
    />
  )
}

/** Field errors from a server validation failure (details: [{ location, path, message }]). */
function serverFieldErrors(e: unknown): Partial<Record<Key, string>> {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {}
  const out: Partial<Record<Key, string>> = {}
  for (const d of e.details as { path?: string; message?: string }[])
    if (d?.path && d.message) out[d.path.split('.')[0] as Key] ??= d.message
  return out
}

function ApnaAppForm({ initial, isNew, onNewSn }: { initial: Rec; isNew: boolean; onNewSn?: () => Promise<string> }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { isReport } = useReportMode()
  const can = useApnaRights()
  const [form, setForm] = useState<Rec>(initial)
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [saving, setSaving] = useState<'save' | 'next' | null>(null)
  const ro = isReport || !can(isNew ? 'Create' : 'Edit')
  // server: the stored password is never shown; on edit a blank password keeps the current one
  const pwOptional = apiEnabled && !isNew
  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setErrors((x) => ({ ...x, [k]: undefined }))
  }
  const listUrl = isReport ? '/projects/apna-app?source=report' : '/projects/apna-app'

  const validate = () => {
    const errs: Partial<Record<Key, string>> = {}
    for (const [k, label] of REQUIRED)
      if (!(k === 'password' && pwOptional) && !String(form[k] ?? '').trim()) errs[k] = `${label} is required`
    setErrors(errs)
    const first = Object.values(errs)[0]
    if (first) toast.error('Check the form', first)
    return !first
  }
  const toBody = () => {
    const keys: Key[] = [
      'sn',
      'siteLoiNumber',
      'atmId',
      'location',
      'franchiseName',
      'franchiseContact',
      'franchiseEmail',
      'masterFranchise',
      'masterContact',
      'masterEmail',
      'userId',
    ]
    const body: Record<string, string> = Object.fromEntries(keys.map((k) => [k, String(form[k] ?? '').trim()]))
    body.sharedStatus = form.sharedStatus ?? 'Not shared'
    body.remark = (form.remark ?? '').trim()
    if (form.password) body.password = form.password
    return body
  }
  const save = async (addNew: boolean) => {
    if (saving || !validate()) return
    let saved: { sn: string }
    if (!apiEnabled) saved = saveApnaAppRegistration(form)
    else {
      setSaving(addNew ? 'next' : 'save')
      try {
        const r = isNew
          ? await post<ApiApna>('/apna-app', toBody())
          : await patch<ApiApna>(`/apna-app/${encodeURIComponent(form.id)}`, toBody())
        saved = r
      } catch (e) {
        const fe = serverFieldErrors(e)
        if (Object.keys(fe).length) setErrors(fe)
        toast.error('Could not save the registration', message(e))
        return
      } finally {
        setSaving(null)
      }
    }
    if (addNew) {
      toast.success(`Registration S.N. ${saved.sn} saved`, 'Ready for the next record.')
      let sn = ''
      try {
        sn = apiEnabled && onNewSn ? await onNewSn() : nextSn()
      } catch {
        sn = ''
      }
      setForm(apiEnabled ? blank(sn) : freshLocal())
      setShow(false)
      if (!isNew) navigate('/projects/apna-app/new', { replace: true })
    } else {
      toast.success(`Registration S.N. ${saved.sn} saved`)
      navigate('/projects/apna-app')
    }
  }
  const resetPassword = () => {
    const generated = `Apna@${Math.floor(1000 + Math.random() * 9000)}`
    setForm((f) => ({ ...f, password: generated }))
    setErrors((x) => ({ ...x, password: undefined }))
    setShow(true)
    toast.info(
      'New password generated',
      apiEnabled
        ? 'It is shown in the Password field until you save; after saving it is not shown again — note it down for the user.'
        : 'It is shown in the Password field; save to keep it.',
    )
  }
  const field = (k: Key, label: string, opts: { type?: string; placeholder?: string; mono?: boolean; required?: boolean } = {}) => (
    <Field label={label} required={opts.required ?? REQUIRED.some(([r]) => r === k)} error={errors[k]}>
      <Input
        type={opts.type ?? 'text'}
        value={String(form[k] ?? '')}
        readOnly={ro}
        placeholder={ro ? undefined : opts.placeholder}
        invalid={!!errors[k]}
        className={opts.mono ? 'font-mono' : ''}
        onChange={set(k)}
      />
    </Field>
  )
  const pwHint =
    apiEnabled && !isNew
      ? initial.hasPassword
        ? `A password is set${initial.passwordSetAt ? ` (${fmtDate(initial.passwordSetAt)})` : ''}; it is never shown. Leave blank to keep it.`
        : 'Leave blank to keep the current password.'
      : undefined

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={isReport ? 'Apna app user details' : isNew ? 'New Apna app registration' : `Apna app registration · S.N. ${initial.sn}`}
        breadcrumbs={
          isReport
            ? [
                { label: 'Reports & MIS', to: '/reports' },
                { label: 'Apna app registration report', to: listUrl },
              ]
            : [{ label: 'Apna App registration', to: listUrl }]
        }
        meta={isReport ? <Badge tone="info">View only (report)</Badge> : ro ? <Badge tone="neutral">View only</Badge> : null}
      />
      <LocalOnlyNote />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="1. Site details" description="Site and ATM details." icon="mapPin" />
          <div className="grid gap-3 px-4 py-3 sm:grid-cols-2">
            {field('sn', 'S.N.', { placeholder: 'Serial number' })}
            {field('siteLoiNumber', 'Site ID', { placeholder: 'Enter site ID' })}
            {field('atmId', 'ATM ID', { placeholder: 'Enter ATM ID', mono: true })}
            {field('location', 'Location', { placeholder: 'Enter location' })}
          </div>
        </Card>
        <Card>
          <CardHeader title="2. Franchise details" description="Franchise contact information." icon="building" />
          <div className="grid gap-3 px-4 py-3 sm:grid-cols-2">
            {field('franchiseName', 'FR name', { placeholder: 'Enter franchise name' })}
            {field('franchiseContact', 'Contact', { placeholder: 'Enter contact number', type: 'tel' })}
            {field('franchiseEmail', 'Email ID', { placeholder: 'Enter email id', type: 'email', required: true })}
          </div>
        </Card>
        <Card>
          <CardHeader title="3. Master franchise details" description="Master franchise contact information." icon="users" />
          <div className="grid gap-3 px-4 py-3 sm:grid-cols-2">
            {field('masterFranchise', 'Master Franchise', { placeholder: 'Enter master franchise name', required: true })}
            {field('masterContact', 'Contact number', { placeholder: 'Enter contact number', type: 'tel', required: true })}
            {field('masterEmail', 'Email ID', { placeholder: 'Enter email id', type: 'email', required: true })}
          </div>
        </Card>
        <Card>
          <CardHeader title="4. User credentials" description="User login for the Apna app." icon="key" />
          <div className="grid gap-3 px-4 py-3 sm:grid-cols-2">
            {field('userId', 'User ID', { placeholder: 'Enter user id' })}
            <Field label="Password" required={!pwOptional} error={errors.password} hint={pwHint}>
              <span className="flex gap-1.5">
                <Input
                  type={show ? 'text' : 'password'}
                  value={form.password}
                  readOnly={ro}
                  placeholder={pwOptional && !ro ? 'Unchanged' : pwOptional ? '••••••••' : undefined}
                  invalid={!!errors.password}
                  autoComplete="new-password"
                  onChange={set('password')}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="eye"
                  title={show ? 'Hide password' : 'Show password'}
                  onClick={() => setShow((s) => !s)}
                />
              </span>
            </Field>
            <Field label="Shared status">
              <Select
                value={form.sharedStatus ?? 'Not shared'}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setForm((f) => ({ ...f, sharedStatus: e.target.value as Extra['sharedStatus'] }))
                }
              >
                <option>Not shared</option>
                <option>Shared</option>
              </Select>
            </Field>
            <Field label="Remark">
              <Input
                value={form.remark ?? ''}
                readOnly={ro}
                maxLength={500}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, remark: e.target.value }))}
              />
            </Field>
            {!ro ? (
              <div className="sm:col-span-2">
                <Button variant="edit-outline" size="sm" icon="refresh" onClick={resetPassword}>
                  Reset password
                </Button>
              </div>
            ) : null}
          </div>
        </Card>
      </div>
      {/* 19.12.2026 (client): Cancel / save pinned to the bottom while the form scrolls — one format for every form */}
      <div className={`mt-4 ${FORM_BAR}`}>
        <Button
          variant={ro || isReport ? 'secondary' : 'danger-outline'}
          icon={ro || isReport ? 'arrowLeft' : 'x'}
          disabled={!!saving}
          onClick={() => navigate(listUrl)}
        >
          {isReport ? 'Back to report' : ro ? 'Back' : 'Cancel'}
        </Button>
        {!ro ? (
          <>
            <Button
              variant="brand-outline"
              icon="plus"
              loading={saving === 'next'}
              disabled={saving === 'save'}
              onClick={() => void save(true)}
            >
              Save & add new
            </Button>
            <Button icon="check" loading={saving === 'save'} disabled={saving === 'next'} onClick={() => void save(false)}>
              Save
            </Button>
          </>
        ) : null}
      </div>
    </div>
  )
}
