// Calling Module (`/operations/calling-module`, client UAT 16.12.2026): track franchisee / site calls for a Date of Calling.
// Tiles (Total Records · Connected · Not Connected · Follow-up) for the selected date, a "Due follow-ups" view (rows whose
// Next Calling Date is the selected date), "+ Add ATM" (ATM ID search → SPOC / FR name / mobile filled by the server
// from the HAMP report source and the Site Master), and a table S.N. | SPOC | ATM ID | FR NAME | Mobile | Purpose / Topic |
// Call Status | Next Calling Date | Call Summary with inline edits saved to /calling (history kept server-side).
// Search, SPOC / status / purpose filters, sort and page live in the URL; Excel / CSV export uses the same columns.
// Rights: Operations matrix module "Calling" (View / Create = add ATM / Process = inline edits).
// Spec 14.11.2026 ("Calling Sheet – Remarks Database"): Site Type column (FFM / SF from the Site Master funding,
// editable in the row), topics "Calling For EOD" / "Camera Installation"; the Call Summary is the sheet's Remark.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiEnabled, get, patch, post } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { downloadAuthed } from '@/data/docsApi'
import { useSites, type Site } from '@/data/network'
import { opsCan, opsMeIntelLoader } from '../intel/opsData'
import { resolveSite } from '@/lib/siteRef'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  StatCard,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterLabel, useMasterOptions } from '@/lib/masters'
import { MasterSelect } from '@/lib/MasterSelect'
import { NoAccess, onSelect, todayIso } from '../shared'
import { AtmSearch } from '../sumitForm'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { fmtSheetDay } from '@/lib/format'
import { Table } from '@/ds/Table'
import { SortHeader, sortDir } from '@/ds/SortHeader'

/** Purpose / Topic: admin-editable master 'callPurposes'; this list (client's order) is its seed and the offline fallback. */
export const CALL_PURPOSES = [
  'Monthly EOD',
  'Counter Slip',
  'EOD Reconciliation',
  'Pending Documentation',
  'Cash Loading (WLA)',
  'Settlement / Payout',
  'CBR Data Update',
  'HAMP Status',
  'Security Deposit',
  'Account Mapping',
  'KYC / PVC Status',
  'Agreement / LOI',
  'TDS / GST Compliance',
  'Payout Update',
  'CBR / Cash Replenishment',
  'Site Activation Status',
  'Installation / Equipment',
  'Operational Activation',
  'Final Status / Closure',
  'Documentation Status',
  'Calling For EOD',
  'Camera Installation',
] as const
const SITE_TYPES = ['FFM', 'SF'] as const
const CALL_STATUSES = ['Connected', 'Not Connected'] as const

type CallRow = {
  callId: string
  sn: number
  date: string
  doc?: string
  spoc: string
  atmId: string
  franchiseeName: string
  siteType?: '' | (typeof SITE_TYPES)[number]
  mobile: string
  purpose: string
  callStatus: '' | (typeof CALL_STATUSES)[number]
  nextCallingDate: string
  callSummary: string
}
type Tiles = { total: number; connected: number; notConnected: number; notCalled: number; followUp: number; dueFollowUps: number }
type ListRes = { items: CallRow[]; total: number; tiles: Tiles }
type Lookup = {
  atmId: string
  frId: string
  franchiseeName: string
  spoc: string
  mobile: string
  siteType?: '' | (typeof SITE_TYPES)[number]
}
type Patch = Partial<Pick<CallRow, 'callStatus' | 'nextCallingDate' | 'callSummary' | 'siteType'>>

const COLS: { key: keyof CallRow; label: string; sortable?: boolean; className?: string }[] = [
  { key: 'sn', label: 'S.N.', className: 'w-14' },
  { key: 'date', label: 'DOC', sortable: true, className: 'w-28' },
  { key: 'spoc', label: 'SPOC', sortable: true, className: 'w-32' },
  { key: 'atmId', label: 'ATM ID', sortable: true, className: 'w-32' },
  { key: 'franchiseeName', label: 'FR NAME', sortable: true },
  { key: 'siteType', label: 'Site Type', sortable: true, className: 'w-28' },
  { key: 'mobile', label: 'Mobile', className: 'w-32' },
  { key: 'purpose', label: 'Purpose / Topic', sortable: true, className: 'w-44' },
  { key: 'callStatus', label: 'Call Status', sortable: true, className: 'w-40' },
  { key: 'nextCallingDate', label: 'Next Calling Date', sortable: true, className: 'w-40' },
  { key: 'callSummary', label: 'Call Summary / Remark', className: 'min-w-64' },
]
const STATUS_CLASS: Record<string, string> = {
  Connected: 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
  'Not Connected': 'border-rose-200 bg-rose-50/70 text-rose-800',
}
const TH = 'text-center'
const TD = 'text-center'
const ddmmyyyy = (iso: string) => fmtSheetDay(iso, '')

export default function CallingModule() {
  const toast = useToast()
  opsMeIntelLoader.use()
  const canView = opsCan('Calling', 'View')
  const canCreate = opsCan('Calling', 'Create')
  const canEdit = opsCan('Calling', 'Process')
  // client 16.12.2026 (5:22 pm "Calling Module Database"): every date by default, newest DOC first, 10 rows per page;
  // DOC range (from / to) optional; "Due follow-ups" lists rows whose Next Calling Date is `date` (default today).
  const { values, page, update } = useUrlFilters([
    'from',
    'to',
    'date',
    'view',
    'q',
    'spoc',
    'status',
    'purpose',
    'siteType',
    'sort',
  ] as const)
  const [limit, setLimit] = usePageSize(10)
  const purposeOptions = useMasterOptions('callPurposes', { fallback: CALL_PURPOSES, current: values.purpose || undefined }).options
  const purposeLabel = useMasterLabel('callPurposes')
  const [draft, setDraft] = useState(values.q)
  useEffect(() => setDraft(values.q), [values.q])
  const due = values.view === 'due'
  const dueOn = values.date || todayIso()
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [spocs, setSpocs] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((n) => n + 1), [])

  const query = useMemo(
    () => ({
      view: due ? 'due' : 'all',
      date: due ? dueOn : '',
      from: due ? '' : values.from,
      to: due ? '' : values.to,
      q: values.q,
      spoc: values.spoc,
      callStatus: values.status,
      purpose: values.purpose,
      siteType: values.siteType,
      sort: values.sort,
      page,
      limit,
    }),
    [due, dueOn, values.from, values.to, values.q, values.spoc, values.status, values.purpose, values.siteType, values.sort, page, limit],
  )
  useEffect(() => {
    if (!apiEnabled || !canView) return
    let live = true
    setLoading(true)
    get<ListRes>('/calling', query)
      .then((r) => live && (setData(r), setError(null)))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [query, tick, canView])
  useEffect(() => {
    if (!apiEnabled || !canView) return
    get<{ spocs: string[] }>('/calling/options')
      .then((r) => setSpocs(r.spocs))
      .catch(() => undefined)
  }, [tick, canView])

  if (!canView) return <NoAccess what="the Calling Module" />

  const save = async (r: CallRow, body: Patch, msg: string) => {
    setData((d) => (d ? { ...d, items: d.items.map((x) => (x.callId === r.callId ? { ...x, ...body } : x)) } : d))
    try {
      await apiCall(() => patch(`/calling/${encodeURIComponent(r.callId)}`, body), 'Calling update failed')
      toast.info(msg)
    } catch {
      /* toast shown */
    }
    reload()
  }
  const sortKey = values.sort.replace(/^-/, '')
  const toggleSort = (k: string) => update({ sort: sortKey === k && !values.sort.startsWith('-') ? `-${k}` : k })
  const exportAs = async (format: 'csv' | 'xlsx') => {
    const qs = new URLSearchParams(
      Object.entries({ ...query, format, page: '', limit: '' })
        .filter(([, v]) => v !== '' && v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    )
    try {
      await downloadAuthed(`/calling/export?${qs}`, `calling.${format}`)
      toast.success(`Exported the calling list (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const t = data?.tiles
  const items = data?.items ?? []
  const filtersOn = !!(values.q || values.spoc || values.status || values.purpose || values.siteType || values.from || values.to)
  const applyFilter = () => update({ q: draft.trim() })
  const resetFilter = () => {
    setDraft('')
    update({ q: '', spoc: '', status: '', purpose: '', siteType: '', from: '', to: '' })
  }
  const scope = due
    ? `Follow-ups due on ${ddmmyyyy(dueOn)}`
    : values.from || values.to
      ? `DOC ${values.from ? ddmmyyyy(values.from) : '…'} to ${values.to ? ddmmyyyy(values.to) : '…'}`
      : 'All dates'

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Track franchisee / site calling, status, follow-up and final remarks."
        title="Calling Module"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Calling Module' }]}
        actions={
          apiEnabled ? (
            <>
              <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
                Refresh
              </Button>
              {canCreate ? (
                <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                  Add ATM
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      {!apiEnabled ? (
        <Alert tone="info">The Calling Module keeps its records on the server. Connect the backend (VITE_API_URL) to use it.</Alert>
      ) : (
        <>
          {/* Tiles count the filtered set; the last card holds the DOC range and the due follow-ups view */}
          <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total Records" value={t?.total} icon="listChecks" tone="brand" loading={!t} hint={scope} />
            <StatCard label="Connected" value={t?.connected} icon="checkCircle" tone="success" loading={!t} />
            <StatCard
              label="Not Connected"
              value={t?.notConnected}
              icon="alertCircle"
              tone="warning"
              loading={!t}
              hint={t ? `${t.notCalled} not called yet` : undefined}
            />
            <StatCard label="Follow-up" value={t?.followUp} icon="calendar" tone="info" loading={!t} hint="With a next calling date" />
            <Card className="flex flex-col justify-between gap-2 p-3.5">
              {due ? (
                <>
                  <span className="text-xs font-medium text-muted">Next Calling Date</span>
                  <Input
                    type="date"
                    value={dueOn}
                    onChange={onSelect((d) => d && update({ date: d === todayIso() ? '' : d }, { replace: true }))}
                    aria-label="Follow-ups due on"
                  />
                </>
              ) : (
                <>
                  <span className="text-xs font-medium text-muted">Date of Calling (DOC)</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input
                      type="date"
                      value={values.from}
                      max={values.to || undefined}
                      onChange={onSelect((from) => update({ from }))}
                      aria-label="DOC from"
                      title="From"
                    />
                    <Input
                      type="date"
                      value={values.to}
                      min={values.from || undefined}
                      onChange={onSelect((to) => update({ to }))}
                      aria-label="DOC to"
                      title="To"
                    />
                  </div>
                </>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={due ? 'arrowLeft' : 'calendar'}
                aria-pressed={due}
                onClick={() => update({ view: due ? '' : 'due', date: '' })}
              >
                {due ? 'Back to all calls' : `Due follow-ups today: ${t?.dueFollowUps ?? '—'}`}
              </Button>
            </Card>
          </div>

          <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
            {/* One-line toolbar (client drawing): one search across SPOC, Call Status, Purpose / Topic, ATM ID, FR Name, Mobile */}
            <ListBar
              onSubmit={applyFilter}
              count={data?.total ?? 0}
              noun={due ? 'due' : 'calls'}
              hint={scope}
              loading={loading}
              view={
                <Select
                  value={values.status}
                  onChange={onSelect((status) => update({ status }))}
                  aria-label="Call status"
                  className="w-44! shrink-0"
                >
                  <option value="">All statuses</option>
                  {CALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="Blank">Not called</option>
                </Select>
              }
              search={{
                value: draft,
                onChange: setDraft,
                placeholder: 'Search SPOC, Call Status, Purpose / Topic, ATM ID, FR Name, Mobile…',
                label: 'Filter',
              }}
            >
              <Button type="submit" variant="secondary" size="sm" icon="filter" className="shrink-0">
                Apply Filter
              </Button>
              <FiltersButton count={[values.spoc, values.purpose, values.siteType].filter(Boolean).length} onReset={resetFilter}>
                <FilterField label="SPOC">
                  <Select value={values.spoc} onChange={onSelect((spoc) => update({ spoc }))} aria-label="SPOC">
                    <option value="">All SPOCs</option>
                    {spocs.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Purpose / Topic">
                  <Select value={values.purpose} onChange={onSelect((purpose) => update({ purpose }))} aria-label="Purpose / Topic">
                    <option value="">All purposes</option>
                    {purposeOptions.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Site type">
                  <Select value={values.siteType} onChange={onSelect((siteType) => update({ siteType }))} aria-label="Site type">
                    <option value="">All site types</option>
                    {SITE_TYPES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              </FiltersButton>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('xlsx')}
              >
                Export Excel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('csv')}
              >
                Export CSV
              </Button>
            </ListBar>
            {error && !data ? (
              <ErrorState message={error} onRetry={reload} />
            ) : (
              <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto">
                <Table minWidth={1100}>
                  <thead className="sticky top-0 z-10">
                    <tr>
                      {COLS.map((c) => (
                        <th
                          key={c.key}
                          className={`${TH} ${c.className ?? ''}`}
                          aria-sort={sortKey === c.key ? (values.sort.startsWith('-') ? 'descending' : 'ascending') : undefined}
                        >
                          {c.sortable ? (
                            <SortHeader label={c.label} dir={sortDir(values.sort, c.key)} onSort={() => toggleSort(c.key)} />
                          ) : (
                            c.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {!data ? (
                      <tr>
                        <td colSpan={COLS.length} className="py-12 text-center text-muted">
                          <Spinner size={20} />
                        </td>
                      </tr>
                    ) : !items.length ? (
                      <tr>
                        <td colSpan={COLS.length} className="py-12 text-center">
                          <Icon name="phone" size={28} className="mx-auto mb-2 text-subtle" />
                          <p className="font-medium text-ink-soft">
                            {filtersOn ? 'No matching records' : due ? 'No follow-ups due on this date' : 'No calls recorded yet'}
                          </p>
                          <p className="mt-0.5 text-label text-muted">
                            {canCreate && !due && !filtersOn
                              ? 'Use “Add ATM” to add a site to the calling list.'
                              : 'Try another date or reset the filter.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      items.map((r) => (
                        <tr key={r.callId} className="transition-colors hover:bg-brand-50/50">
                          <td className={`${TD} font-semibold text-ink-soft tabular-nums`}>{r.sn}</td>
                          <td className={`${TD} text-body whitespace-nowrap text-ink-soft tabular-nums`}>{r.doc || r.date}</td>
                          <td className={`${TD} font-medium text-ink-soft`}>{r.spoc || '—'}</td>
                          <td className={`${TD} font-mono font-semibold text-ink`}>{r.atmId}</td>
                          <td className={`${TD} text-left font-medium text-ink`}>{r.franchiseeName}</td>
                          <td className={TD}>
                            <select
                              value={r.siteType || ''}
                              disabled={!canEdit}
                              onChange={(e) => void save(r, { siteType: e.target.value as CallRow['siteType'] }, 'Site type updated')}
                              aria-label={`Site type for ${r.atmId}`}
                              className="w-full max-w-[90px] cursor-pointer rounded-lg border border-line bg-paper px-2 py-1 text-label font-semibold text-ink-soft focus:ring-1 focus:ring-brand-500 focus:outline-none disabled:cursor-default"
                            >
                              <option value="">—</option>
                              {SITE_TYPES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className={`${TD} font-mono text-body whitespace-nowrap text-ink-soft`}>{r.mobile || '—'}</td>
                          <td className={`${TD} text-ink-soft`}>{purposeLabel(r.purpose)}</td>
                          <td className={TD}>
                            <select
                              value={r.callStatus || ''}
                              disabled={!canEdit}
                              onChange={(e) => void save(r, { callStatus: e.target.value as CallRow['callStatus'] }, 'Call status updated')}
                              aria-label={`Call status for ${r.atmId}`}
                              className={`w-full max-w-[150px] cursor-pointer rounded-lg border px-2 py-1 text-label font-semibold focus:ring-1 focus:ring-brand-500 focus:outline-none disabled:cursor-default ${STATUS_CLASS[r.callStatus] ?? 'border-line bg-paper text-ink-soft'}`}
                            >
                              <option value="">Select</option>
                              {CALL_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className={TD}>
                            <NextDateCell
                              row={r}
                              disabled={!canEdit}
                              onSave={(v) =>
                                void save(r, { nextCallingDate: v }, v ? 'Next calling date set' : 'Next calling date cleared')
                              }
                            />
                          </td>
                          <td className={`${TD} text-left`}>
                            <SummaryCell
                              key={`${r.callId}:${r.callSummary}`}
                              row={r}
                              disabled={!canEdit}
                              onSave={(v) => void save(r, { callSummary: v }, 'Call summary saved')}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </Table>
              </div>
            )}
            <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-3 text-label text-muted">
              <span>
                Showing <b className="font-semibold text-ink">{items.length}</b> of{' '}
                <b className="font-semibold text-ink">{data?.total ?? 0}</b> records
              </span>
              {canEdit ? (
                <span>
                  Tip: change Site Type, Call Status, Next Calling Date or Call Summary / Remark in the row; every change is saved with who
                  / when.
                </span>
              ) : null}
            </div>
            {(data?.total ?? 0) > limit ? (
              <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </Card>
        </>
      )}
      {adding ? (
        <AddAtmModal
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            if (due) update({ view: '' })
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

/** Next Calling Date: "Calender" placeholder when empty; the native date picker opens on click; × clears it. */
function NextDateCell({ row, disabled, onSave }: { row: CallRow; disabled: boolean; onSave: (v: string) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <label
        className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-body font-medium ${disabled ? 'text-ink-soft' : 'cursor-pointer text-ink-soft hover:bg-sunken'}`}
        title={disabled ? undefined : 'Pick the next calling date'}
      >
        <Icon name="calendar" size={13} className="text-brand-600" />
        <span className={row.nextCallingDate ? '' : 'text-subtle'}>{row.nextCallingDate ? ddmmyyyy(row.nextCallingDate) : 'Calender'}</span>
        {disabled ? null : (
          <input
            type="date"
            value={row.nextCallingDate}
            onChange={(e) => e.target.value && e.target.value !== row.nextCallingDate && onSave(e.target.value)}
            onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label={`Next calling date for ${row.atmId}`}
          />
        )}
      </label>
      {row.nextCallingDate && !disabled ? (
        <button
          type="button"
          onClick={() => onSave('')}
          className="rounded p-0.5 text-subtle hover:text-ink"
          aria-label={`Clear next calling date for ${row.atmId}`}
        >
          <Icon name="x" size={12} />
        </button>
      ) : null}
    </span>
  )
}

/** Call Summary typed in the row; saved on Enter or when the box loses focus (only when changed). */
function SummaryCell({ row, disabled, onSave }: { row: CallRow; disabled: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(row.callSummary)
  const commit = () => v.trim() !== row.callSummary && onSave(v.trim())
  if (disabled) return <span className="text-body text-ink-soft">{row.callSummary || '—'}</span>
  return (
    <Input
      value={v}
      maxLength={2000}
      placeholder="Type the call summary…"
      className="h-8! min-w-56"
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
        if (e.key === 'Escape') setV(row.callSummary)
      }}
      aria-label={`Call summary for ${row.atmId}`}
    />
  )
}

/** + Add ATM: pick the ATM (Site Master); SPOC, FR name and mobile come from the server's auto-fill; choose the purpose. */
function AddAtmModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const [atm, setAtm] = useState('')
  const [site, setSite] = useState<Site | undefined>()
  const [fill, setFill] = useState<Lookup | null>(null)
  const [spoc, setSpoc] = useState('')
  const [siteType, setSiteType] = useState('')
  const [purpose, setPurpose] = useState('')
  const [date, setDate] = useState(todayIso())
  const [busy, setBusy] = useState(false)

  const pick = (s: Site | undefined, typed: string) => {
    setSite(s)
    setAtm(s ? s.atmId : typed)
    setFill(null)
    if (!s) return
    get<Lookup>(`/calling/lookup/${encodeURIComponent(s.atmId)}`)
      .then((r) => {
        setFill(r)
        setSpoc(r.spoc)
        setSiteType(r.siteType ?? '')
      })
      .catch((e: Error) => toast.error(e.message))
  }
  const submit = async () => {
    const s = site ?? resolveSite(atm)
    if (!s) return toast.error(atm.trim() ? `ATM "${atm.trim()}" was not found in the Site Master` : 'Pick the ATM ID')
    if (!purpose) return toast.error('Choose the Purpose / Topic')
    if (!date) return toast.error('Pick the Date of Calling')
    setBusy(true)
    try {
      await apiCall(
        () =>
          post('/calling', { atmOrSite: s.atmId, purpose, date, spoc: spoc.trim() || undefined, siteType: fill ? siteType : undefined }),
        'Could not add the ATM',
      )
      toast.success(`${s.atmId} added to the calling list for ${ddmmyyyy(date)}`)
      onSaved()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title="Add ATM to the calling list"
      description="SPOC, FR name, mobile and site type are filled from the Site Master / HAMP report."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="plus" loading={busy} onClick={() => void submit()}>
            Add
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AtmSearch
          sites={sites}
          value={atm}
          pickedSiteId={site?.siteId}
          onChange={(v) => pick(resolveSite(v), v)}
          onPick={(s) => pick(s, s.atmId)}
        />
        <Field label="Purpose / Topic" required>
          <MasterSelect
            masterKey="callPurposes"
            value={purpose}
            onChange={setPurpose}
            placeholder="Select purpose"
            fallback={CALL_PURPOSES}
          />
        </Field>
        <Field label="Date of Calling (DOC)" required>
          <Input type="date" value={date} max={todayIso()} onChange={onSelect(setDate)} />
        </Field>
        <Field label="SPOC" hint={fill ? 'From the HAMP report / site manager; editable' : undefined}>
          <Input value={spoc} onChange={onSelect(setSpoc)} placeholder="Filled after picking the ATM" />
        </Field>
        <Field label="FR Name">
          <Input value={fill?.franchiseeName ?? ''} readOnly placeholder="Filled after picking the ATM" />
        </Field>
        <Field label="Mobile">
          <Input value={fill?.mobile ?? ''} readOnly placeholder="Franchise contact mobile" />
        </Field>
        <Field label="Site Type" hint={fill ? 'From the Site Master funding; editable' : undefined}>
          <Select value={siteType} onChange={onSelect(setSiteType)} disabled={!fill}>
            <option value="">—</option>
            {SITE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        {site && !fill ? (
          <p className="flex items-center gap-2 self-end text-label text-muted">
            <Spinner size={12} /> Fetching site details…
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
