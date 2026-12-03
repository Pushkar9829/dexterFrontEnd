// HAMP report (`/operations/hamp-report`, `/operations/hamp`): FFM ATM / FFM CRM sites with SPOC, CBR and counter
// last-update dates and HAMP status. Same store and server calls (/ops-intel/hamp) as the current page: inline
// status and date edits, add row (Site Master validated), CSV export. `?tab=crm` kept; search / status in the URL.
import { useMemo, useState } from 'react'
import { patch } from '@/lib/api'
import { apiCall, apiEnabled } from '@/data/opsApi'
import { HAMP_STATUS_OPTIONS, addHampRowAsync, hampLoader, hampStore, updateHampRow, type HampRow, type HampViewType } from '@/data/hampReport'
import { downloadCsv } from '@/lib/export'
import { franchiseNameOf, resolveSite } from '~/lib/siteRef'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { onSelect } from '../shared'

const STATUS_TONE: Record<string, string> = {
  'Hamp Updated': 'success',
  'HAMP Not Open': 'danger',
  'FR Wrong Feeding': 'warning',
  'Counter Not Received': 'warning',
  'Discussion Pending at FR End': 'info',
  'Manually can add by setup': 'violet',
}
const DOT: Record<string, string> = { success: 'bg-success-600', danger: 'bg-danger-600', warning: 'bg-warning-600', info: 'bg-info-600', violet: 'bg-violet-600' }
const STATUS_FILTERS: [string, string][] = [
  ['Hamp Updated', 'Hamp Updated'],
  ['HAMP Not Open', 'HAMP Not Open'],
  ['FR Wrong Feeding', 'FR Wrong Feeding'],
  ['Counter Not Received', 'Counter Not Received'],
  ['Discussion Pending at FR End', 'Discussion pending'],
  ['Manually can add by setup', 'Manual setup'],
  ['EMPTY', 'Unselected'],
]
/** dd.mm.yyyy ↔ yyyy-mm-dd (the register stores dates as written in the sheet: dd.mm.yyyy). */
const toIso = (v: string) => (/^\d{2}\.\d{2}\.\d{4}$/.test(v) ? `${v.slice(6, 10)}-${v.slice(3, 5)}-${v.slice(0, 2)}` : '')
const fromIso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}` : v)
const DEFAULT_DATE = '2026-11-03' // as in the current page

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

export default function HampReport() {
  const rows = hampStore.use()
  const load = hampLoader.use()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['tab', 'q', 'status', 'date'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [adding, setAdding] = useState(false)
  const tab: HampViewType = values.tab === 'crm' ? 'CRM' : 'ATM'
  const date = values.date || DEFAULT_DATE

  const tabRows = useMemo(() => rows.filter((r) => r.type === tab), [rows, tab])
  const filtered = useMemo(
    () =>
      tabRows.filter((r) => {
        if (values.status === 'EMPTY' && r.status) return false
        if (values.status && values.status !== 'EMPTY' && r.status !== values.status) return false
        const q = values.q.trim().toLowerCase()
        return !q || [r.atmId, r.franchiseeName, r.spoc, r.status || ''].some((v) => v.toLowerCase().includes(q))
      }),
    [tabRows, values.status, values.q],
  )
  const updated = tabRows.filter((r) => r.status === 'Hamp Updated').length
  const pending = tabRows.filter((r) => r.status === 'Discussion Pending at FR End' || r.status === 'Counter Not Received').length
  const isAtm = tab === 'ATM'
  const hasFilter = Boolean(values.q || values.status)

  const exportCsv = () => {
    downloadCsv(
      `HAMP_Report_${tab}_${date}`,
      ['S.N.', 'SPOC', 'ATM ID', 'Franchisee Name', isAtm ? 'CBR Last Update' : 'CBR Email Done', 'Counter Last Update', isAtm ? 'HAMP Status' : 'Status / Remark'],
      filtered.map((r) => [String(r.sn), r.spoc, r.atmId, r.franchiseeName, r.cbrDate || 'Calender', r.counterDate || 'Calender', r.status || 'Select']),
    )
    toast.success(`Exported the HAMP ${tab} report`)
  }
  const setStatus = async (r: HampRow, v: string) => {
    if (await saveRow(r.id, { status: v })) toast.info('Status updated')
  }
  const setDate = async (r: HampRow, field: 'cbrDate' | 'counterDate', iso: string) => {
    if (!iso) return
    if (await saveRow(r.id, { [field]: fromIso(iso) })) toast.info('Date updated')
  }
  const dateCell = (r: HampRow, field: 'cbrDate' | 'counterDate') => (
    <Input type="date" className="h-8! w-36!" value={toIso(r[field])} onChange={(e: React.ChangeEvent<HTMLInputElement>) => void setDate(r, field, e.target.value)} aria-label={`${field === 'cbrDate' ? 'CBR' : 'Counter'} date for ${r.atmId}`} title={r[field] || 'Not set'} />
  )

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="HAMP report"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'HAMP report' }]}
        meta={
          <>
            <Badge>Total sites {tabRows.length}</Badge>
            <Badge tone="success">Updated {updated}</Badge>
            <Badge tone="warning">Pending {pending}</Badge>
          </>
        }
        actions={
          <>
            <Input type="date" className="w-36!" value={date} onChange={onSelect((d) => update({ date: d === DEFAULT_DATE ? '' : d }, { replace: true }))} aria-label="Report date" title="Report date (used for new rows and the export file name)" />
            <Button variant="secondary" size="sm" icon="download" disabled={!filtered.length} onClick={exportCsv}>
              Export CSV
            </Button>
            <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
              Add row
            </Button>
          </>
        }
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">Monitor CBR and counter update status across FFM sites.</p>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={tab}
            onChange={(v: string) => update({ tab: v === 'CRM' ? 'crm' : 'atm' }, { replace: true })}
            tabs={[
              { value: 'ATM', label: 'FFM ATM', count: rows.filter((r) => r.type === 'ATM').length },
              { value: 'CRM', label: 'FFM CRM', count: rows.filter((r) => r.type === 'CRM').length },
            ]}
          />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <SearchInput className="w-full sm:w-72" value={search.draft} onChange={search.onChange} placeholder={`Search ${tab} ID, SPOC, franchisee…`} aria-label="Search" />
          <Select className="w-52!" value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
            <option value="">All ({tabRows.length})</option>
            {STATUS_FILTERS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
                {v === 'Hamp Updated' ? ` (${updated})` : ''}
              </option>
            ))}
          </Select>
          {hasFilter ? (
            <Button
              variant="ghost"
              size="sm"
              icon="x"
              onClick={() => {
                search.reset()
                update({ q: '', status: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
          <span className="ml-auto text-[12px] text-muted">
            Showing {filtered.length} of {tabRows.length} {tab} site records
          </span>
        </div>
        {apiEnabled && load.error && rows.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void hampLoader.reload()}>Retry</Button>}>
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !rows.length ? (
          <ErrorState message={load.error} onRetry={() => void hampLoader.reload()} />
        ) : (
          <DataTable
            loading={apiEnabled && load.loading && !rows.length}
            rows={filtered.slice((page - 1) * limit, page * limit)}
            rowKey={(r: HampRow) => r.id}
            minWidth={1000}
            empty={<EmptyState icon="search" title="No matching records" description="Try resetting the search or status filter." />}
            columns={[
              { key: 'sn', header: 'S.N.', cell: (r: HampRow) => <span className="tabular-nums">{r.sn}</span> },
              { key: 'spoc', header: 'SPOC', cell: (r: HampRow) => r.spoc },
              { key: 'atm', header: `${tab} ID`, cell: (r: HampRow) => <span className="font-mono font-medium">{r.atmId}</span> },
              { key: 'fr', header: 'Franchisee name', cell: (r: HampRow) => r.franchiseeName },
              { key: 'cbr', header: isAtm ? 'CBR last update' : 'CBR email done', cell: (r: HampRow) => dateCell(r, 'cbrDate') },
              { key: 'ctr', header: 'Counter last update', cell: (r: HampRow) => dateCell(r, 'counterDate') },
              {
                key: 'st',
                header: isAtm ? 'HAMP status' : 'Status / remark',
                cell: (r: HampRow) => (
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[STATUS_TONE[r.status] ?? ''] ?? 'bg-line-strong'}`} aria-hidden />
                    <Select className="h-8! w-56!" value={r.status || ''} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => void setStatus(r, e.target.value)} aria-label={`Status for ${r.atmId}`}>
                      <option value="">Select</option>
                      {HAMP_STATUS_OPTIONS.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </Select>
                  </span>
                ),
              },
            ]}
          />
        )}
        {filtered.length ? <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
      {adding ? <AddRowModal tab={tab} date={date} onClose={() => setAdding(false)} /> : null}
    </div>
  )
}

function AddRowModal({ tab, date, onClose }: { tab: HampViewType; date: string; onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ spoc: 'Harsh', atmId: '', franchiseeName: '', cbrDate: '02.11.2026', counterDate: '02.11.2026', status: '' })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))
  const submit = async () => {
    if (!f.atmId.trim()) return toast.error('Enter the ATM ID')
    const site = resolveSite(f.atmId)
    if (!site) return toast.error(`ATM / site "${f.atmId.trim()}" was not found in the Site Master`)
    setBusy(true)
    try {
      await addHampRowAsync({ siteId: site.siteId, type: tab, spoc: f.spoc, atmId: site.atmId, franchiseeName: f.franchiseeName.trim() || franchiseNameOf(site), cbrDate: f.cbrDate, counterDate: f.counterDate, status: f.status, date })
    } catch {
      setBusy(false)
      return // the data layer already showed the error
    }
    setBusy(false)
    toast.success(`Added a new ${tab} record`)
    onClose()
  }
  return (
    <Modal
      open
      title={`Add ${tab} record`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void submit()}>Save record</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="SPOC" required>
          <Input value={f.spoc} onChange={set('spoc')} placeholder="e.g. Harsh" />
        </Field>
        <Field label={`${tab} ID`} required>
          <Input
            className="font-mono uppercase"
            value={f.atmId}
            placeholder="Site Master ATM ID or site ID"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const v = e.target.value
              const site = resolveSite(v)
              setF((p) => ({ ...p, atmId: v, ...(site ? { franchiseeName: franchiseNameOf(site) } : {}) }))
            }}
          />
        </Field>
        <Field label="Franchisee name" required className="sm:col-span-2">
          <Input value={f.franchiseeName} onChange={set('franchiseeName')} placeholder="Filled from the Site Master" />
        </Field>
        <Field label={tab === 'ATM' ? 'CBR last update' : 'CBR email done'} hint="DD.MM.YYYY">
          <Input value={f.cbrDate} onChange={set('cbrDate')} placeholder="DD.MM.YYYY" />
        </Field>
        <Field label="Counter last update" hint="DD.MM.YYYY">
          <Input value={f.counterDate} onChange={set('counterDate')} placeholder="DD.MM.YYYY" />
        </Field>
        <Field label={tab === 'ATM' ? 'HAMP status' : 'Status / remark'} className="sm:col-span-2">
          <Select value={f.status} onChange={set('status')}>
            <option value="">Select status</option>
            {HAMP_STATUS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}
