// HAMP report (`/operations/hamp-report`, `/operations/hamp-report`) in Sumit's format (client UAT 14.12.2026): title
// "HAMP Report", FFM ATM / FFM CRM toggle buttons, search + Status filter + Total Sites / Updated / Pending chips +
// Add Row / Export CSV, then an "ATM" / "CRM" card with the report date and a dark-header table (S.N., SPOC, ATM ID,
// Franchisee Name, CBR Last Update, Counter Last Update, HAMP Status as a coloured inline dropdown).
// Same store and server calls (/ops-intel/hamp) as before: inline status and date edits, add row (Site Master
// validated, ATM ID search auto-fills franchisee / SPOC), CSV export. `?tab=crm` kept; search / status in the URL.
// Client UAT 16.12.2026 columns — FFM CRM: S.N. | SPOC | ATM ID | Franchise Name | Mobile | Last CBR Email | Status / Remark |
// Last Counter Received; FFM ATM: S.N. | SPOC | ATM ID | Franchise Name | Mobile | HAMP Last Update | HAMP Status (As on
// Date) | Received Last Counter. Same stored fields (cbrDate / status / counterDate); Mobile = franchise contact (server).
import { useMemo, useState } from 'react'
import { patch } from '@/lib/api'
import { apiCall, apiEnabled } from '@/data/opsApi'
import { useSites, type Site } from '@/data/network'
import {
  HAMP_STATUS_OPTIONS,
  addHampRowAsync,
  hampLoader,
  hampStore,
  updateHampRow,
  type HampRow,
  type HampViewType,
} from '@/data/hampReport'
import { downloadCsv } from '@/lib/export'
import { franchiseNameOf, resolveSite } from '@/lib/siteRef'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Segmented,
  Select,
  Spinner,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { onSelect } from '../shared'
import { AtmSearch, FetchedBoxes, useAtmDetails } from '../sumitForm'
import { Table } from '@/ds/Table'

/** Sumit's per-status dropdown colours (frontend-main pages/operations/HampReport.tsx). */
const STATUS_CLASS: Record<string, string> = {
  'Hamp Updated': 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
  'HAMP Not Open': 'border-rose-200 bg-rose-50/70 text-rose-800',
  'FR Wrong Feeding': 'border-orange-200 bg-orange-50/70 text-orange-800',
  'Counter Not Received': 'border-amber-200 bg-amber-50/70 text-amber-800',
  'Discussion Pending at FR End': 'border-brand-200 bg-brand-50/70 text-brand-800',
  'Manually can add by setup': 'border-purple-200 bg-purple-50/70 text-purple-800',
}
/** Statuses: admin-editable master 'opsChecklistStatuses' ('Hamp Updated' locked: the KPI counts it); HAMP_STATUS_OPTIONS = offline fallback. */
const useHampStatuses = () => useMasterOptions('opsChecklistStatuses', { fallback: HAMP_STATUS_OPTIONS }).options
/** dd.mm.yyyy ↔ yyyy-mm-dd (the register stores dates as written in the sheet: dd.mm.yyyy). */
const toIso = (v: string) => (/^\d{2}\.\d{2}\.\d{4}$/.test(v) ? `${v.slice(6, 10)}-${v.slice(3, 5)}-${v.slice(0, 2)}` : '')
const fromIso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}` : v)
const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}
const DEFAULT_DATE = '2026-11-03' // as in Sumit's page
/** Column labels per tab (client UAT 16.12.2026): first date = cbrDate, second date = counterDate. */
const labelsOf = (atm: boolean, date: string) => ({
  cbr: atm ? 'HAMP Last Update' : 'Last CBR Email',
  status: atm ? `HAMP Status (As on ${date.split('-').reverse().join('-')})` : 'Status / Remark',
  counter: atm ? 'Received Last Counter' : 'Last Counter Received',
})

type ApiHamp = { hampId: string; spoc: string; cbrDate?: string; counterDate?: string; status?: string; remarks?: string }

/** Saves an inline edit and resolves true only when it was stored (API mode waits for the server). */
async function saveRow(id: string, updates: Partial<HampRow>): Promise<boolean> {
  if (!apiEnabled) {
    updateHampRow(id, updates)
    return true
  }
  hampStore.set((rows) => rows.map((r) => (r.id === id ? { ...r, ...updates } : r)))
  const body: Record<string, string> = {}
  for (const k of ['status', 'remarks', 'cbrDate', 'counterDate', 'spoc'] as const)
    if (updates[k] !== undefined) body[k] = String(updates[k])
  try {
    const r = await apiCall(() => patch<ApiHamp>(`/ops-intel/hamp/${encodeURIComponent(id)}`, body), 'HAMP update failed')
    hampStore.set((rows) =>
      rows.map((x) =>
        x.id === id
          ? {
              ...x,
              spoc: r.spoc ?? x.spoc,
              cbrDate: r.cbrDate ?? '',
              counterDate: r.counterDate ?? '',
              status: r.status ?? '',
              remarks: r.remarks ?? '',
            }
          : x,
      ),
    )
    return true
  } catch {
    void hampLoader.reload()
    return false
  }
}

const TH = 'text-center'
const TD = 'text-center'

export default function HampReport() {
  const rows = hampStore.use()
  const load = hampLoader.use()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['tab', 'q', 'status', 'date'] as const)
  const [limit, setLimit] = usePageSize(50)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [adding, setAdding] = useState(false)
  const statusOptions = useHampStatuses()
  const statusFilters: [string, string][] = [...statusOptions.map((o): [string, string] => [o.value, o.label]), ['EMPTY', 'Unselected']]
  const [editing, setEditing] = useState<{ id: string; field: 'cbrDate' | 'counterDate' } | null>(null)
  const tab: HampViewType = values.tab === 'crm' ? 'CRM' : 'ATM'
  const date = values.date || DEFAULT_DATE
  const isAtm = tab === 'ATM'
  const L = labelsOf(isAtm, date)

  const tabRows = useMemo(() => rows.filter((r) => r.type === tab), [rows, tab])
  const filtered = useMemo(
    () =>
      tabRows.filter((r) => {
        if (values.status === 'EMPTY' && r.status) return false
        if (values.status && values.status !== 'EMPTY' && r.status !== values.status) return false
        const q = values.q.trim().toLowerCase()
        return !q || [r.atmId, r.franchiseeName, r.spoc, r.status || '', r.mobile || ''].some((v) => v.toLowerCase().includes(q))
      }),
    [tabRows, values.status, values.q],
  )
  const updated = tabRows.filter((r) => r.status === 'Hamp Updated').length
  const pending = tabRows.filter((r) => r.status === 'Discussion Pending at FR End' || r.status === 'Counter Not Received').length
  const shown = filtered.slice((page - 1) * limit, page * limit)

  const exportCsv = () => {
    downloadCsv(
      `HAMP_Report_${tab}_${date}`,
      ['S.N.', 'SPOC', 'ATM ID', 'Franchise Name', 'Mobile', L.cbr, L.status, L.counter],
      filtered.map((r) => [
        String(r.sn),
        r.spoc,
        r.atmId,
        r.franchiseeName,
        r.mobile || '',
        r.cbrDate || '',
        r.status || '',
        r.counterDate || '',
      ]),
    )
    toast.success(`Exported HAMP ${tab} Report to CSV`)
  }
  const setStatus = async (r: HampRow, v: string) => {
    if (await saveRow(r.id, { status: v })) toast.info('Status updated')
  }
  const setDate = async (r: HampRow, field: 'cbrDate' | 'counterDate', iso: string) => {
    if (!iso) return
    setEditing(null)
    if (await saveRow(r.id, { [field]: fromIso(iso) })) toast.info('Date updated')
  }
  const dateCell = (r: HampRow, field: 'cbrDate' | 'counterDate') =>
    editing?.id === r.id && editing.field === field ? (
      <span className="inline-flex items-center gap-1">
        <Input
          type="date"
          autoFocus
          className="h-8! w-36!"
          defaultValue={toIso(r[field]) || dayBefore(date)}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => void setDate(r, field, e.target.value)}
          aria-label={`${field === 'cbrDate' ? L.cbr : L.counter} for ${r.atmId}`}
        />
        <button type="button" onClick={() => setEditing(null)} className="rounded p-1 text-subtle hover:text-ink" aria-label="Cancel">
          <Icon name="x" size={13} />
        </button>
      </span>
    ) : (
      <button
        type="button"
        onClick={() => setEditing({ id: r.id, field })}
        className="rounded-md px-2.5 py-1 text-body font-medium text-ink-soft hover:bg-sunken"
        title="Click to edit date"
      >
        {r[field] || 'Calender'}
      </button>
    )
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Monitor CBR and counter update status across FFM sites."
        title="HAMP Report"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'HAMP Report' }]}
        meta={
          <>
            <Badge tone="success">Updated {updated}</Badge>
            <Badge tone="warning">Pending {pending}</Badge>
          </>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void hampLoader.reload()}>
              Refresh
            </Button>
            <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
              Add Row
            </Button>
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={`${tab} sites`}
          view={
            <>
              <Segmented
                neutral
                value={tab}
                onChange={(t: string) => update({ tab: t === 'CRM' ? 'crm' : '' }, { replace: true })}
                options={[
                  { value: 'ATM', label: 'FFM ATM' },
                  { value: 'CRM', label: 'FFM CRM' },
                ]}
              />
              <Select
                className="w-44! shrink-0"
                value={values.status}
                onChange={onSelect((status) => update({ status }))}
                aria-label="Status"
              >
                <option value="">All statuses ({tabRows.length})</option>
                {statusFilters.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                    {v === 'Hamp Updated' ? ` (${updated})` : ''}
                  </option>
                ))}
              </Select>
            </>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: `Search ${tab} ID, SPOC, franchisee…`, label: 'Search' }}
        >
          <span className="flex shrink-0 items-center" title="Report date (used for new rows and the export file name)">
            <Input
              type="date"
              className="w-36!"
              value={date}
              onChange={onSelect((d) => d && update({ date: d === DEFAULT_DATE ? '' : d }, { replace: true }))}
              aria-label="Report date"
            />
          </span>
          <Button variant="secondary" size="sm" icon="download" className="shrink-0" disabled={!filtered.length} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>

        {apiEnabled && load.error && rows.length ? (
          <Alert
            tone="error"
            className="m-3 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void hampLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !rows.length ? (
          <ErrorState message={load.error} onRetry={() => void hampLoader.reload()} />
        ) : (
          <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto">
            <Table minWidth={960}>
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className={`${TH} w-14`}>S.N.</th>
                  <th className={`${TH} w-28`}>SPOC</th>
                  <th className={`${TH} w-36`}>ATM ID</th>
                  <th className={TH}>Franchise Name</th>
                  <th className={`${TH} w-32`}>Mobile</th>
                  <th className={`${TH} w-44`}>{L.cbr}</th>
                  <th className={`${TH} w-64`}>{L.status}</th>
                  <th className={`${TH} w-44`}>{L.counter}</th>
                </tr>
              </thead>
              <tbody>
                {apiEnabled && load.loading && !rows.length ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted">
                      <Spinner size={20} />
                    </td>
                  </tr>
                ) : !shown.length ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center">
                      <Icon name="alertCircle" size={28} className="mx-auto mb-2 text-subtle" />
                      <p className="font-medium text-ink-soft">No matching records found</p>
                      <p className="mt-0.5 text-label text-muted">Try resetting the search or status filter</p>
                    </td>
                  </tr>
                ) : (
                  shown.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-brand-50/50">
                      <td className={`${TD} font-semibold text-ink-soft tabular-nums`}>{r.sn}</td>
                      <td className={`${TD} font-medium text-ink-soft`}>{r.spoc}</td>
                      <td className={`${TD} font-mono font-semibold text-ink`}>{r.atmId}</td>
                      <td className={`${TD} font-medium text-ink`}>{r.franchiseeName}</td>
                      <td className={`${TD} font-mono text-body whitespace-nowrap text-ink-soft`}>{r.mobile || '—'}</td>
                      <td className={TD}>{dateCell(r, 'cbrDate')}</td>
                      <td className={TD}>
                        <select
                          value={r.status || ''}
                          onChange={(e) => void setStatus(r, e.target.value)}
                          aria-label={`Status for ${r.atmId}`}
                          className={`w-full max-w-[230px] cursor-pointer rounded-lg border px-2 py-1 text-label font-semibold focus:ring-1 focus:ring-brand-500 focus:outline-none ${STATUS_CLASS[r.status] ?? 'border-line bg-paper text-ink-soft'}`}
                        >
                          <option value="">Select</option>
                          {statusOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                          {r.status && !statusOptions.some((o) => o.value === r.status) ? (
                            <option value={r.status}>{r.status}</option>
                          ) : null}
                        </select>
                      </td>
                      <td className={TD}>{dateCell(r, 'counterDate')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        )}
        <div className="flex shrink-0 items-center border-t border-[#dfe5ee] px-4 py-2 text-label text-muted">
          <span>
            Tip: Click any date cell to update the {L.cbr} or {L.counter} date.
          </span>
        </div>
        {filtered.length > limit ? (
          <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      {adding ? <AddRowModal tab={tab} date={date} rows={rows} onClose={() => setAdding(false)} /> : null}
    </div>
  )
}

/** Add record: searching / typing the ATM ID pulls Franchisee Name, SPOC and the site details from the Site Master. */
function AddRowModal({ tab, date, rows, onClose }: { tab: HampViewType; date: string; rows: HampRow[]; onClose: () => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const prev = dayBefore(date)
  const [f, setF] = useState({ spoc: '', atmId: '', franchiseeName: '', cbrDate: prev, counterDate: prev, status: '' })
  const statusOptions = useHampStatuses()
  const [site, setSite] = useState<Site | undefined>()
  const [busy, setBusy] = useState(false)
  const details = useAtmDetails(site)
  // CRM sites first on the CRM tab, ATM sites first on the ATM tab (any site can still be picked).
  const ordered = useMemo(
    () =>
      [...sites].sort(
        (a, b) => Number((b.machineType === 'CRM') === (tab === 'CRM')) - Number((a.machineType === 'CRM') === (tab === 'CRM')),
      ),
    [sites, tab],
  )
  const existing = site ? rows.find((r) => r.type === tab && r.atmId.toLowerCase() === site.atmId.toLowerCase()) : undefined
  const set = (k: keyof typeof f) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))

  /** Fill everything the Site Master (and the last HAMP row of this ATM) knows. */
  const pick = (s: Site | undefined, typed: string) => {
    setSite(s)
    if (!s) return setF((p) => ({ ...p, atmId: typed, ...(site ? { franchiseeName: '' } : {}) }))
    const last = rows.filter((r) => r.atmId.toLowerCase() === s.atmId.toLowerCase()).sort((a, b) => b.sn - a.sn)[0]
    setF((p) => ({ ...p, atmId: s.atmId, franchiseeName: franchiseNameOf(s), spoc: last?.spoc || s.manager?.name || p.spoc }))
  }

  const submit = async () => {
    if (!f.atmId.trim()) return toast.error(`Enter the ${tab} ID`)
    const s = site ?? resolveSite(f.atmId)
    if (!s) return toast.error(`ATM / site "${f.atmId.trim()}" was not found in the Site Master`)
    if (f.spoc.trim().length < 2) return toast.error('Enter the SPOC')
    setBusy(true)
    try {
      await addHampRowAsync({
        siteId: s.siteId,
        type: tab,
        spoc: f.spoc.trim(),
        atmId: s.atmId,
        franchiseeName: f.franchiseeName.trim() || franchiseNameOf(s),
        cbrDate: fromIso(f.cbrDate),
        counterDate: fromIso(f.counterDate),
        status: f.status,
        date,
      })
    } catch {
      setBusy(false)
      return // the data layer already showed the error
    }
    setBusy(false)
    toast.success(`Added new ${tab} record`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title={`Add New ${tab} Record`}
      description="Search the ATM ID: franchisee, SPOC and site details are fetched from the Site Master."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void submit()}>
            Save Record
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AtmSearch
          label={`${tab} ID`}
          sites={ordered}
          value={f.atmId}
          pickedSiteId={site?.siteId}
          onChange={(v) => pick(resolveSite(v), v)}
          onPick={(s) => pick(s, s.atmId)}
        />
        <Field label="SPOC" required hint={site ? 'Filled from the last HAMP entry / site manager; editable' : undefined}>
          <Input value={f.spoc} onChange={set('spoc')} placeholder="e.g. Harsh" />
        </Field>
        {site ? (
          <div className="sm:col-span-2">
            <FetchedBoxes items={details} cols={3} />
          </div>
        ) : f.atmId.trim() ? (
          <p className="text-label text-muted sm:col-span-2">No Site Master record for this ID yet. Pick one from the list.</p>
        ) : null}
        {existing ? (
          <Alert tone="warning" className="sm:col-span-2">
            {site?.atmId} is already in the {tab} report (S.N. {existing.sn}, {existing.status || 'no status'}).
          </Alert>
        ) : null}
        <Field label="Franchise Name" required className="sm:col-span-2">
          <Input value={f.franchiseeName} onChange={set('franchiseeName')} placeholder="Filled from the Site Master" />
        </Field>
        <Field label={labelsOf(tab === 'ATM', date).cbr}>
          <Input type="date" value={f.cbrDate} onChange={set('cbrDate')} />
        </Field>
        <Field label={labelsOf(tab === 'ATM', date).counter}>
          <Input type="date" value={f.counterDate} onChange={set('counterDate')} />
        </Field>
        <Field label={labelsOf(tab === 'ATM', date).status} className="sm:col-span-2">
          <select
            value={f.status}
            onChange={set('status')}
            className={`h-8 w-full rounded-lg border px-2.5 text-body font-medium focus:ring-1 focus:ring-brand-500 focus:outline-none ${STATUS_CLASS[f.status] ?? 'border-line bg-paper text-ink'}`}
          >
            <option value="">Select (Select Status)</option>
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  )
}
