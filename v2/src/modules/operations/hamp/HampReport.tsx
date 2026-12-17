// HAMP report (`/operations/hamp-report`, `/operations/hamp`) in Sumit's format (client UAT 14.12.2026): title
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
import { HAMP_STATUS_OPTIONS, addHampRowAsync, hampLoader, hampStore, updateHampRow, type HampRow, type HampViewType } from '@/data/hampReport'
import { downloadCsv } from '@/lib/export'
import { franchiseNameOf, resolveSite } from '~/lib/siteRef'
import { Alert, Button, Card, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Spinner } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { useMasterOptions } from '~/lib/masters'
import { onSelect } from '../shared'
import { AtmSearch, FetchedBoxes, useAtmDetails } from '../sumitForm'

/** Sumit's per-status dropdown colours (frontend-main pages/operations/HampReport.tsx). */
const STATUS_CLASS: Record<string, string> = {
  'Hamp Updated': 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
  'HAMP Not Open': 'border-rose-200 bg-rose-50/70 text-rose-800',
  'FR Wrong Feeding': 'border-orange-200 bg-orange-50/70 text-orange-800',
  'Counter Not Received': 'border-amber-200 bg-amber-50/70 text-amber-800',
  'Discussion Pending at FR End': 'border-blue-200 bg-blue-50/70 text-blue-800',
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
  for (const k of ['status', 'remarks', 'cbrDate', 'counterDate', 'spoc'] as const) if (updates[k] !== undefined) body[k] = String(updates[k])
  try {
    const r = await apiCall(() => patch<ApiHamp>(`/ops-intel/hamp/${encodeURIComponent(id)}`, body), 'HAMP update failed')
    hampStore.set((rows) => rows.map((x) => (x.id === id ? { ...x, spoc: r.spoc ?? x.spoc, cbrDate: r.cbrDate ?? '', counterDate: r.counterDate ?? '', status: r.status ?? '', remarks: r.remarks ?? '' } : x)))
    return true
  } catch {
    void hampLoader.reload()
    return false
  }
}

const TH = 'border-r border-white/15 px-3 py-3 text-center text-[12px] font-bold tracking-wider uppercase last:border-r-0'
const TD = 'border-r border-line px-3 py-2 text-center last:border-r-0'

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
      filtered.map((r) => [String(r.sn), r.spoc, r.atmId, r.franchiseeName, r.mobile || '', r.cbrDate || '', r.status || '', r.counterDate || '']),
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
      <button type="button" onClick={() => setEditing({ id: r.id, field })} className="rounded-md px-2.5 py-1 text-[12.5px] font-medium text-ink-soft hover:bg-sunken" title="Click to edit date">
        {r[field] || 'Calender'}
      </button>
    )
  const tabButton = (t: HampViewType) => (
    <button
      type="button"
      aria-pressed={tab === t}
      onClick={() => {
        setEditing(null)
        update({ tab: t === 'CRM' ? 'crm' : '' }, { replace: true })
      }}
      className={`rounded-xl px-6 py-2 text-[13.5px] font-semibold transition-colors ${tab === t ? 'bg-brand-600 text-white shadow-sm ring-2 ring-brand-600 ring-offset-1' : 'border border-brand-600 bg-paper text-brand-600 hover:bg-brand-50'}`}
    >
      FFM {t}
    </button>
  )

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-3">
      <PageHeader
        title="HAMP Report"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'HAMP Report' }]}
        actions={
          <div className="flex items-center gap-3">
            {tabButton('ATM')}
            {tabButton('CRM')}
          </div>
        }
      />
      <p className="-mt-3 text-[13px] text-muted">Monitor CBR and counter update status across FFM sites.</p>

      {/* Search, status filter, counters, Add Row / Export CSV */}
      <Card className="flex shrink-0 flex-wrap items-center justify-between gap-3 p-3">
        <SearchInput className="max-w-md min-w-60 flex-1" value={search.draft} onChange={search.onChange} placeholder={`Search ${tab} ID, SPOC, franchisee...`} aria-label="Search" />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-xl border border-line bg-paper px-2.5 py-1 text-[12px]">
            <Icon name="filter" size={13} className="text-brand-600" />
            <span className="font-medium text-muted">Status:</span>
            <select value={values.status} onChange={onSelect((status) => update({ status }))} className="bg-transparent text-[12px] font-semibold text-ink focus:outline-none" aria-label="Status">
              <option value="">All ({tabRows.length})</option>
              {statusFilters.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                  {v === 'Hamp Updated' ? ` (${updated})` : ''}
                </option>
              ))}
            </select>
          </label>
          <span className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11.5px] font-semibold text-brand-700">Total Sites: {tabRows.length}</span>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700">Updated: {updated}</span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11.5px] font-semibold text-amber-700">Pending: {pending}</span>
          <Button variant="secondary" size="sm" icon="plus" onClick={() => setAdding(true)}>
            Add Row
          </Button>
          <Button variant="secondary" size="sm" icon="download" disabled={!filtered.length} onClick={exportCsv}>
            Export CSV
          </Button>
        </div>
      </Card>

      {/* ATM / CRM card with the report date and the dark-header table */}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden p-4">
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600">
              <Icon name="monitor" size={17} />
            </span>
            <h2 className="text-[17px] font-bold tracking-tight text-ink">{tab}</h2>
          </div>
          <label className="relative flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-sunken/50 px-3 py-1.5 text-[12.5px] font-bold text-ink hover:bg-brand-50" title="Report date (used for new rows and the export file name)">
            <Icon name="calendar" size={15} className="shrink-0 text-brand-600" />
            <span>{date.split('-').reverse().join('-')}</span>
            <input
              type="date"
              value={date}
              onChange={onSelect((d) => d && update({ date: d === DEFAULT_DATE ? '' : d }, { replace: true }))}
              onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label="Report date"
            />
          </label>
        </div>

        {apiEnabled && load.error && rows.length ? (
          <Alert tone="error" className="mb-3 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void hampLoader.reload()}>Retry</Button>}>
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !rows.length ? (
          <ErrorState message={load.error} onRetry={() => void hampLoader.reload()} />
        ) : (
          <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-navy-900/30">
            <table className="w-full min-w-[960px] border-collapse text-[13px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-navy-900 text-white">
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
              <tbody className="divide-y divide-line">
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
                      <p className="mt-0.5 text-[12px] text-muted">Try resetting the search or status filter</p>
                    </td>
                  </tr>
                ) : (
                  shown.map((r) => (
                    <tr key={r.id} className={`transition-colors hover:bg-brand-50/50 ${r.sn % 2 === 0 ? 'bg-canvas' : 'bg-paper'}`}>
                      <td className={`${TD} font-semibold text-ink-soft tabular-nums`}>{r.sn}</td>
                      <td className={`${TD} font-medium text-ink-soft`}>{r.spoc}</td>
                      <td className={`${TD} font-mono font-semibold text-ink`}>{r.atmId}</td>
                      <td className={`${TD} font-medium text-ink`}>{r.franchiseeName}</td>
                      <td className={`${TD} font-mono text-[12.5px] whitespace-nowrap text-ink-soft`}>{r.mobile || '—'}</td>
                      <td className={TD}>{dateCell(r, 'cbrDate')}</td>
                      <td className={TD}>
                        <select
                          value={r.status || ''}
                          onChange={(e) => void setStatus(r, e.target.value)}
                          aria-label={`Status for ${r.atmId}`}
                          className={`w-full max-w-[230px] cursor-pointer rounded-lg border px-2 py-1 text-[12px] font-semibold focus:ring-1 focus:ring-brand-500 focus:outline-none ${STATUS_CLASS[r.status] ?? 'border-line bg-paper text-ink-soft'}`}
                        >
                          <option value="">Select</option>
                          {statusOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                          {r.status && !statusOptions.some((o) => o.value === r.status) ? <option value={r.status}>{r.status}</option> : null}
                        </select>
                      </td>
                      <td className={TD}>{dateCell(r, 'counterDate')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-3 text-[12px] text-muted">
          <span>
            Showing <b className="font-semibold text-ink">{filtered.length}</b> of <b className="font-semibold text-ink">{tabRows.length}</b> {tab} site records
          </span>
          <span>Tip: Click any date cell to update the {L.cbr} or {L.counter} date.</span>
        </div>
        {filtered.length > limit ? <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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
  const ordered = useMemo(() => [...sites].sort((a, b) => Number((b.machineType === 'CRM') === (tab === 'CRM')) - Number((a.machineType === 'CRM') === (tab === 'CRM'))), [sites, tab])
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
      await addHampRowAsync({ siteId: s.siteId, type: tab, spoc: f.spoc.trim(), atmId: s.atmId, franchiseeName: f.franchiseeName.trim() || franchiseNameOf(s), cbrDate: fromIso(f.cbrDate), counterDate: fromIso(f.counterDate), status: f.status, date })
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
      size="xl"
      title={`Add New ${tab} Record`}
      description="Search the ATM ID: franchisee, SPOC and site details are fetched from the Site Master."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Save Record
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AtmSearch label={`${tab} ID`} sites={ordered} value={f.atmId} pickedSiteId={site?.siteId} onChange={(v) => pick(resolveSite(v), v)} onPick={(s) => pick(s, s.atmId)} />
        <Field label="SPOC" required hint={site ? 'Filled from the last HAMP entry / site manager; editable' : undefined}>
          <Input value={f.spoc} onChange={set('spoc')} placeholder="e.g. Harsh" />
        </Field>
        {site ? (
          <div className="sm:col-span-2">
            <FetchedBoxes items={details} cols={3} />
          </div>
        ) : f.atmId.trim() ? (
          <p className="text-[12px] text-muted sm:col-span-2">No Site Master record for this ID yet. Pick one from the list.</p>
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
          <select value={f.status} onChange={set('status')} className={`h-9 w-full rounded-lg border px-2.5 text-[13px] font-medium focus:ring-1 focus:ring-brand-500 focus:outline-none ${STATUS_CLASS[f.status] ?? 'border-line bg-paper text-ink'}`}>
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
