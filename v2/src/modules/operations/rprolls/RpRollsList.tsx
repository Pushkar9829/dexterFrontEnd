// RP rolls register (`/operations/rp-rolls`): receipt-paper roll dispatches with courier and delivery details.
// Same data as the current page: API mode reads /ops-intel/rp-rolls (rpLoader → rpStore) and soft-deletes with a
// reason (Super Admin / Admin); mock mode keeps the browser sheet (getStoredRpRolls / saveStoredRpRolls) with
// "Restore initial template data". Search, state, delivery status, courier, PIN, dispatch-date range, sort and page
// live in the URL. Email report never reached the server in the current app: kept, marked demo only. Bulk upload saves rows (client 13.12.2026).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { readTable } from '@/pages/payout/monthly/parse'
import {
  DELIVERY_STATUSES, RP_API_STATUSES, STATES_LIST, bulkUploadRpRollsAsync, updateRpRollAsync, deleteRpRollAsync, getStoredRpRolls, resetStoredRpRolls, rpDateToIso, rpLoader, rpStore, saveStoredRpRolls, type RpBulkResult, type RpRollRecord,
} from '@/data/rpRolls'
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, DetailList, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { Icon } from '~/ds/icons'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { DropZone, fmtSize, onSelect } from '../shared'

type SortField = 'sn' | 'atmId' | 'franchiseeName' | 'hubLocations' | 'frName' | 'state' | 'despatchChallanNo' | 'dispatchedViaCourierName' | 'dispatchDate' | 'deliveryStatusDate' | 'remarks'
const SORTABLE: SortField[] = ['sn', 'atmId', 'franchiseeName', 'hubLocations', 'frName', 'state', 'despatchChallanNo', 'dispatchedViaCourierName', 'dispatchDate', 'deliveryStatusDate', 'remarks']
// the current page's "Add filter option" courier list (a subset of the form's couriers)
const FILTER_COURIERS = ['DTDC', 'Blue Dart', 'Delhivery', 'Speed Post', 'Professional Couriers']

const statusOf = (r: RpRollRecord) => r.remarks || r.status || ''
function DeliveryBadge({ status }: { status: string }) {
  const s = status.toLowerCase()
  if (s.includes('deliver')) return <Badge tone="success" dot>Delivered</Badge>
  if (s.includes('transit')) return <Badge tone="info" dot>In transit</Badge>
  if (s.includes('out')) return <Badge tone="violet" dot>Out for delivery</Badge>
  if (s.includes('dispatch')) return <Badge tone="warning" dot>Dispatched</Badge>
  return <Badge dot>{status || 'Pending'}</Badge>
}

export default function RpRollsList() {
  const navigate = useNavigate()
  const role = useRole()
  const toast = useToast()
  const [localRecords, setLocalRecords] = useState<RpRollRecord[]>(() => getStoredRpRolls())
  const liveRecords = rpStore.use()
  const load = rpLoader.use()
  const records = apiEnabled ? liveRecords : localRecords

  const { values, page, update } = useUrlFilters(['q', 'state', 'status', 'courier', 'pin', 'from', 'to', 'sort', 'dir'] as const)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const sortField: SortField = (SORTABLE as string[]).includes(values.sort) ? (values.sort as SortField) : 'sn'
  const sortDir = values.dir === 'desc' ? 'desc' : 'asc'

  const [viewing, setViewing] = useState<RpRollRecord | null>(null)
  const [filling, setFilling] = useState<RpRollRecord | null>(null)
  const pendingRequests = records.filter((r) => r.source === 'Franchise App' && (r.status || 'Pending') === 'Pending').length
  const [emailOpen, setEmailOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [delFor, setDelFor] = useState<RpRollRecord | null>(null)
  const [restoreOpen, setRestoreOpen] = useState(false)

  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    const res = records.filter((r) => {
      if (!r.atmId && !r.franchiseeName && !r.despatchChallanNo) return false // empty sheet rows
      if (q && ![r.atmId, r.franchiseeName, r.frName, r.despatchChallanNo, r.docketNo].some((v) => (v || '').toLowerCase().includes(q))) return false
      if (values.state && r.state.toUpperCase() !== values.state.toUpperCase()) return false
      if (values.status && statusOf(r).toLowerCase() !== values.status.toLowerCase()) return false
      if (values.courier && r.dispatchedViaCourierName !== values.courier) return false
      if (values.pin.trim() && !r.pinCode.includes(values.pin.trim())) return false
      if (values.from || values.to) {
        const d = rpDateToIso(r.dispatchDate)
        if (!d) return false
        if (values.from && d < values.from) return false
        if (values.to && d > values.to) return false
      }
      return true
    })
    res.sort((a, b) => {
      const va = a[sortField] ?? ''
      const vb = b[sortField] ?? ''
      if (typeof va === 'number' && typeof vb === 'number') return sortDir === 'asc' ? va - vb : vb - va
      const sa = String(va).toLowerCase()
      const sb = String(vb).toLowerCase()
      return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa)
    })
    return res
  }, [records, values.q, values.state, values.status, values.courier, values.pin, values.from, values.to, sortField, sortDir])

  const total = filtered.length
  const sheetRows = records.filter((r) => r.atmId || r.franchiseeName || r.despatchChallanNo)
  const statusCount = (s: string) => (s === 'All Status' ? sheetRows.length : sheetRows.filter((r) => statusOf(r).toLowerCase() === s.toLowerCase()).length)
  const rows = filtered.slice((page - 1) * limit, page * limit)
  const hasFilter = Boolean(values.q || values.state || values.status || values.courier || values.pin || values.from || values.to)
  const extraCount = (values.courier ? 1 : 0) + (values.pin ? 1 : 0)

  const sortBy = (f: SortField) => {
    const dir = sortField === f && sortDir === 'asc' ? 'desc' : 'asc'
    update({ sort: f === 'sn' && dir === 'asc' ? '' : f, dir: dir === 'desc' ? 'desc' : '' }, { replace: true })
  }
  const head = (label: string, f?: SortField) =>
    f ? (
      <button type="button" className="inline-flex items-center gap-1 hover:text-brand-600" onClick={() => sortBy(f)} title={`Sort by ${label}`}>
        {label}
        <Icon name={sortField === f ? 'chevronDown' : 'chevronsUpDown'} size={11} className={sortField === f && sortDir === 'asc' ? 'rotate-180' : ''} />
      </button>
    ) : (
      label
    )

  const exportCsv = (type: 'csv' | 'excel') => {
    downloadCsv(
      `RP_Rolls_Consolidated_${type === 'excel' ? 'Excel' : 'Data'}`,
      ['S.N.', 'ATM ID', 'Franchisee Name', 'Hub Locations', 'FR Name', 'FR Address with PIN Code', 'FR Number', 'State', 'Pin Code', 'Despatch Challan No', 'Dispatched Via Courier Name', 'Docket No', 'Dispatch Date', 'Delivery Status (Date)', 'Status / Remarks'],
      filtered.map((r, i) => [String(i + 1), r.atmId, r.franchiseeName, r.hubLocations, r.frName, r.frAddressWithPin, r.frNumber, r.state, r.pinCode, r.despatchChallanNo, r.dispatchedViaCourierName, r.docketNo, r.dispatchDate, r.deliveryStatusDate, statusOf(r)]),
    )
    toast.success(`RP rolls report downloaded as ${type === 'excel' ? 'Excel-ready CSV' : 'CSV'}`)
  }

  const askDelete = (r: RpRollRecord) => {
    if (apiEnabled && role !== 'Super Admin' && role !== 'Admin') return toast.error('Only a Super Admin / Admin can delete a dispatch record')
    setDelFor(r)
  }
  const deleteLocal = (r: RpRollRecord) => {
    const next = localRecords.filter((x) => x.id !== r.id)
    setLocalRecords(next)
    saveStoredRpRolls(next)
    toast.info(`Record for ATM ${r.atmId} deleted`)
    setDelFor(null)
  }
  const restore = () => {
    if (apiEnabled) {
      void rpLoader.reload()
      update({ page: 1 }, { replace: true })
      toast.info('Reloaded from the server')
      return
    }
    setRestoreOpen(true)
  }
  const clearAll = () => {
    search.reset()
    update({ q: '', state: '', status: '', courier: '', pin: '', from: '', to: '' })
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="RP rolls"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'RP rolls' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>{total} records</Badge>
            {!apiEnabled ? <Badge tone="warning">Sample data</Badge> : null}
            {pendingRequests ? <Badge tone="info" dot title="Franchise app requests waiting for a dispatch (use the edit button on the row)">{pendingRequests} franchise request{pendingRequests === 1 ? '' : 's'} to dispatch</Badge> : null}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="download" disabled={!total} onClick={() => exportCsv('csv')}>
              CSV
            </Button>
            <Button variant="secondary" size="sm" icon="file" disabled={!total} onClick={() => exportCsv('excel')}>
              For Excel
            </Button>
            <Button variant="secondary" size="sm" icon="mail" onClick={() => setEmailOpen(true)}>
              Email
            </Button>
            <Button variant="secondary" size="sm" icon="layers" onClick={() => setUploadOpen(true)}>
              Bulk upload
            </Button>
            <Button size="sm" icon="plus" onClick={() => navigate('/operations/rp-rolls/entry')}>
              RP roll request
            </Button>
          </>
        }
      />
      {(() => {
        const note = `Manage RP roll dispatch, courier and delivery details.${!apiEnabled ? ' Sample data — not saved to the server: without a server connection this register is a demo sheet kept in this browser only.' : ''}`
        return (
          <div className="-mt-1 mb-2 flex shrink-0 items-center gap-3 text-[12px]">
            <p className={`min-w-0 flex-1 truncate ${apiEnabled ? 'text-muted' : 'text-warning-700'}`} title={note}>
              {note}
            </p>
            <button type="button" className="shrink-0 whitespace-nowrap text-muted underline hover:text-brand-700" onClick={restore}>
              {apiEnabled ? 'Reload from the server' : 'Restore initial template data'}
            </button>
          </div>
        )
      })()}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Delivery Status" title="Delivery Status">
            {DELIVERY_STATUSES.map((s) => (
              <option key={s} value={s === 'All Status' ? '' : s}>
                {s === 'All Status' ? 'All statuses' : s} ({statusCount(s)})
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="ATM ID, franchisee, FR, challan, docket…" aria-label="Search" />
          <Select value={values.state} onChange={onSelect((state) => update({ state }))} aria-label="State">
            {STATES_LIST.map((s) => (
              <option key={s} value={s === 'All States' ? '' : s}>
                {s === 'All States' ? 'All states' : s}
              </option>
            ))}
          </Select>
          <Input type="date" className="!min-w-0 !flex-none w-36!" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }, { replace: true }))} aria-label="Dispatch date from" title="Dispatched from" />
          <Input type="date" className="!min-w-0 !flex-none w-36!" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }, { replace: true }))} aria-label="Dispatch date to" title="Dispatched to" />
          <Button className="!min-w-0 !flex-none" variant={extraCount ? 'secondary' : 'ghost'} size="sm" icon="filter" onClick={() => setMoreOpen(true)}>
            More{extraCount ? ` (${extraCount})` : ''}
          </Button>
          {hasFilter ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
        {apiEnabled && load.error && records.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void rpLoader.reload()}>Retry</Button>}>
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !records.length ? (
          <ErrorState message={load.error} onRetry={() => void rpLoader.reload()} />
        ) : (
          <DataTable
            loading={apiEnabled && load.loading && !records.length}
            rows={rows}
            rowKey={(r: RpRollRecord) => r.id}
            minWidth={1800}
            onRowClick={(r: RpRollRecord) => setViewing(r)}
            empty={<EmptyState icon="search" title="No RP rolls records" description={hasFilter ? 'No records match the current filters.' : 'No dispatches recorded yet.'} action={hasFilter ? <Button size="sm" variant="secondary" onClick={clearAll}>Clear filters</Button> : undefined} />}
            columns={[
              { key: 'sn', header: head('S.N.', 'sn'), cell: (r: RpRollRecord) => <span className="tabular-nums">{(page - 1) * limit + rows.indexOf(r) + 1}</span> },
              { key: 'atm', header: head('ATM ID', 'atmId'), cell: (r: RpRollRecord) => (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="font-mono font-medium text-brand-700">{r.atmId}</span>
                  {r.source === 'Franchise App' ? <Badge tone="info" title={`Requested by the franchise${r.requestedDate ? ` on ${r.requestedDate}` : ''}${r.rolls ? ` · ${r.rolls} roll(s)` : ''}${r.requestNote ? ` · ${r.requestNote}` : ''}`}>FR request</Badge> : null}
                </span>
              ) },
              { key: 'fr', header: head('Franchisee Name', 'franchiseeName'), cell: (r: RpRollRecord) => <span className="block max-w-52 truncate font-medium" title={r.franchiseeName}>{r.franchiseeName}</span> },
              { key: 'hub', header: head('Hub Locations', 'hubLocations'), cell: (r: RpRollRecord) => <span className="block max-w-40 truncate" title={r.hubLocations}>{r.hubLocations}</span> },
              { key: 'frName', header: head('FR Name', 'frName'), cell: (r: RpRollRecord) => <span className="block max-w-40 truncate" title={r.frName}>{r.frName}</span> },
              { key: 'addr', header: 'FR Address with PIN Code', cell: (r: RpRollRecord) => <span className="block max-w-64 truncate" title={r.frAddressWithPin}>{r.frAddressWithPin}</span> },
              { key: 'num', header: 'FR Number', cell: (r: RpRollRecord) => <span className="font-mono whitespace-nowrap">{r.frNumber}</span> },
              { key: 'state', header: head('State', 'state'), cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.state}</span> },
              { key: 'pin', header: 'Pin Code', cell: (r: RpRollRecord) => <span className="font-mono">{r.pinCode}</span> },
              { key: 'challan', header: head('Despatch Challan', 'despatchChallanNo'), cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.despatchChallanNo}</span> },
              { key: 'courier', header: head('Courier Name', 'dispatchedViaCourierName'), cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.dispatchedViaCourierName}</span> },
              { key: 'docket', header: 'Docket No', cell: (r: RpRollRecord) => <span className="font-mono text-[12px] whitespace-nowrap">{r.docketNo}</span> },
              { key: 'disp', header: head('Dispatch Date', 'dispatchDate'), cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.dispatchDate}</span> },
              { key: 'del', header: head('Delivery Date', 'deliveryStatusDate'), cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.deliveryStatusDate}</span> },
              { key: 'status', header: head('Status / Remarks', 'remarks'), cell: (r: RpRollRecord) => <DeliveryBadge status={statusOf(r)} /> },
              {
                key: 'act',
                header: 'Action',
                align: 'right',
                cell: (r: RpRollRecord) => (
                  <span className="inline-flex gap-1 whitespace-nowrap">
                    <Button size="sm" variant="ghost" icon="eye" aria-label={`View ${r.atmId}`} title="View dispatch details" onClick={() => setViewing(r)} />
                    {apiEnabled ? (
                      <Button size="sm" variant="ghost" icon="edit" aria-label={`Fill dispatch ${r.atmId}`} title={r.source === 'Franchise App' && !r.despatchChallanNo ? 'Fill the dispatch for this franchise request' : 'Edit dispatch details'} onClick={() => setFilling(r)} />
                    ) : (
                      <Button size="sm" variant="ghost" icon="edit" aria-label="New entry" title="Open the entry form" onClick={() => navigate('/operations/rp-rolls/entry')} />
                    )}
                    <Button size="sm" variant="ghost" icon="trash" aria-label={`Delete ${r.atmId}`} title="Delete record" onClick={() => askDelete(r)} />
                  </span>
                ),
              },
            ]}
          />
        )}
        {total ? <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {filling ? <FillDispatchModal record={filling} onClose={() => setFilling(null)} onSaved={() => (setFilling(null), toast.success(`${filling.atmId} dispatch saved`))} /> : null}
      {viewing ? <ViewModal record={viewing} onClose={() => setViewing(null)} onEdit={() => navigate('/operations/rp-rolls/entry')} /> : null}
      {emailOpen ? <EmailModal onClose={() => setEmailOpen(false)} /> : null}
      {uploadOpen ? <UploadModal onClose={() => setUploadOpen(false)} onSample={() => exportCsv('csv')} /> : null}
      {moreOpen ? (
        <MoreFiltersModal
          courier={values.courier}
          pin={values.pin}
          onApply={(courier, pin) => {
            update({ courier, pin })
            setMoreOpen(false)
            toast.info('Additional filters applied')
          }}
          onClose={() => setMoreOpen(false)}
        />
      ) : null}
      {delFor && apiEnabled ? <DeleteModal record={delFor} onClose={() => setDelFor(null)} /> : null}
      <ConfirmDialog
        open={Boolean(delFor && !apiEnabled)}
        title="Delete dispatch record"
        description={`Remove the dispatch record for ${delFor?.atmId || 'this ATM'}?`}
        confirmLabel="Delete"
        onConfirm={() => delFor && deleteLocal(delFor)}
        onClose={() => setDelFor(null)}
      />
      <ConfirmDialog
        open={restoreOpen}
        title="Restore initial template data"
        description="Replaces the sheet kept in this browser with the original sample rows."
        confirmLabel="Restore"
        tone="primary"
        onConfirm={() => {
          setLocalRecords(resetStoredRpRolls())
          update({ page: 1 }, { replace: true })
          setRestoreOpen(false)
          toast.info('Data restored to the initial template')
        }}
        onClose={() => setRestoreOpen(false)}
      />
    </div>
  )
}

function ViewModal({ record: r, onClose, onEdit }: { record: RpRollRecord; onClose: () => void; onEdit: () => void }) {
  return (
    <Modal
      open
      title={`RP roll dispatch: ${r.atmId}`}
      description={`${r.franchiseeName} · ${r.hubLocations}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" icon="edit" onClick={onEdit}>
            Entry form
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <DetailList
        className="-mx-4"
        items={[
          { label: 'Challan no.', value: r.despatchChallanNo },
          { label: 'Courier and docket', value: `${r.dispatchedViaCourierName} (${r.docketNo})` },
          { label: 'Dispatch date', value: r.dispatchDate },
          { label: 'Delivery date', value: r.deliveryStatusDate || undefined },
          { label: 'Delivery status', value: <DeliveryBadge status={statusOf(r)} /> },
          { label: 'FR name', value: r.frName },
          { label: 'FR delivery address', value: r.frAddressWithPin },
          { label: 'State', value: r.state },
          { label: 'PIN code', value: r.pinCode },
          { label: 'FR contact', value: r.frNumber },
          r.documentName ? { label: 'Document', value: r.documentName } : null,
        ]}
      />
    </Modal>
  )
}

function EmailModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [to, setTo] = useState('')
  const [notes, setNotes] = useState('')
  const send = () => {
    if (!to.trim()) return toast.error('Please enter a recipient email address')
    toast.success(`Consolidated RP rolls report dispatched to ${to.trim()} (demo: no email is sent)`)
    onClose()
  }
  return (
    <Modal
      open
      title="Email RP rolls report"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button icon="send" onClick={send}>Send report</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert tone="warning" title="Demo only">This dialog does not send an email or reach the server, as in the current app.</Alert>
        <Field label="Recipient email address" required>
          <Input type="email" value={to} onChange={onSelect(setTo)} placeholder="e.g. operations@dexter.com, logistics@dtdc.com" />
        </Field>
        <Field label="Additional notes / remarks">
          <Textarea rows={3} value={notes} onChange={onSelect(setNotes)} placeholder="Dispatch notes, recipient instructions or references…" />
        </Field>
        <p className="text-[12px] text-muted">The consolidated RP rolls CSV and active dispatches would be attached to this email.</p>
      </div>
    </Modal>
  )
}

/** client 13.12.2026: real bulk upload (CSV / Excel, the export layout); every row is saved as a dispatch, bad rows are listed. */
function UploadModal({ onClose, onSample }: { onClose: () => void; onSample: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RpBulkResult | null>(null)
  const submit = async () => {
    if (!file) return toast.error('Please choose a valid CSV or Excel file')
    setBusy(true)
    try {
      const res = await bulkUploadRpRollsAsync(file.name, await readTable(file))
      setResult(res)
      if (res.created.length) toast.success(`${res.created.length} of ${res.total} dispatch row(s) saved`)
      else toast.error('No rows were saved. See the row errors.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title="Bulk upload RP rolls"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{result ? 'Close' : 'Cancel'}</Button>
          {!result ? <Button icon="layers" loading={busy} disabled={!apiEnabled} onClick={() => void submit()}>Upload and import</Button> : null}
        </>
      }
    >
      <div className="space-y-3">
        {!apiEnabled ? <Alert tone="warning" title="Server connection needed">Bulk upload saves rows on the server; sign in to the live system to use it.</Alert> : null}
        {result ? (
          <>
            <Alert tone={result.errors.length ? 'warning' : 'success'}>
              {result.created.length} of {result.total} row(s) saved{result.errors.length ? `, ${result.errors.length} with errors (not saved)` : ''}.
            </Alert>
            {result.errors.length ? (
              <ul className="max-h-56 space-y-1 overflow-auto rounded-lg border border-line p-2 text-[12px]">
                {result.errors.map((e) => (
                  <li key={e.line}>
                    <b className="tabular-nums">Row {e.line}</b>: {e.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <>
            <DropZone
              label={file ? `${file.name} (${fmtSize(file.size)})` : 'Upload a CSV or Excel sheet (.csv, .xlsx)'}
              hint="Max file size 10 MB · one row per dispatch · columns as in the sample CSV"
              onFile={(f) => {
                if (!/\.(csv|xlsx)$/i.test(f.name)) return toast.error('Choose a .csv or .xlsx file')
                if (f.size > 10 * 1024 * 1024) return toast.error('The file is larger than 10 MB')
                setFile(f)
              }}
            />
            <p className="text-[12px] text-muted">Required per row: ATM ID, Despatch Challan No, Courier Name, Docket No and Dispatch Date. Franchise, state and PIN come from the Site Master.</p>
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>Need the standard template?</span>
              <Button size="sm" variant="ghost" icon="download" onClick={onSample}>Download sample CSV</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function MoreFiltersModal({ courier, pin, onApply, onClose }: { courier: string; pin: string; onApply: (courier: string, pin: string) => void; onClose: () => void }) {
  const [c, setC] = useState(courier)
  const [p, setP] = useState(pin)
  const couriers = FILTER_COURIERS.includes(courier) || !courier ? FILTER_COURIERS : [...FILTER_COURIERS, courier]
  return (
    <Modal
      open
      size="sm"
      title="More filters"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={() => onApply('', '')}>Clear extra filters</Button>
          <Button onClick={() => onApply(c, p.trim())}>Apply filters</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Filter by Courier Name">
          <Select value={c} onChange={onSelect(setC)}>
            <option value="">All couriers</option>
            {couriers.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field label="PIN code">
          <Input value={p} onChange={onSelect(setP)} placeholder="e.g. 205001" inputMode="numeric" />
        </Field>
      </div>
    </Modal>
  )
}

function DeleteModal({ record, onClose }: { record: RpRollRecord; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (reason.trim().length < 3) return setError('A reason is required (at least 3 characters).')
    setBusy(true)
    setError('')
    try {
      await deleteRpRollAsync(record.id, reason)
      toast.info(`Dispatch record for ${record.atmId || record.id} deleted`)
      onClose()
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Not deleted')
    }
  }
  return (
    <Modal
      open
      title={`Delete dispatch record — ${record.atmId || record.id}`}
      description="Soft delete: the record is hidden from the list but kept on the server and audited."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void submit()}>Delete</Button>
        </>
      }
    >
      <Field label="Reason" required error={error || undefined} hint="Stored in the audit trail.">
        <Textarea rows={3} maxLength={300} value={reason} onChange={onSelect((v) => { setReason(v); setError('') })} autoFocus />
      </Field>
    </Modal>
  )
}

/** client UAT 15.12.2026: the dak desk fills the dispatch of a franchise app request (or corrects a dispatch). */
function FillDispatchModal({ record, onClose, onSaved }: { record: RpRollRecord; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    despatchChallanNo: record.despatchChallanNo || '',
    courierName: record.dispatchedViaCourierName || '',
    docketNo: record.docketNo || '',
    dispatchDate: rpDateToIso(record.dispatchDate) || new Date().toISOString().slice(0, 10),
    deliveryStatus: record.status || 'Dispatched',
    deliveryStatusDate: rpDateToIso(record.deliveryStatusDate),
    remarks: record.status && record.remarks === record.status ? '' : record.remarks || '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))
  const save = async () => {
    if (f.deliveryStatus !== 'Pending' && (!f.despatchChallanNo.trim() || !f.courierName.trim() || !f.dispatchDate)) return void toast.error('Challan no., courier and dispatch date are needed to dispatch')
    setBusy(true)
    try {
      await updateRpRollAsync(record.id, { ...f, deliveryStatusDate: f.deliveryStatusDate || undefined })
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title={`Dispatch — ${record.atmId}`}
      description={record.source === 'Franchise App' ? `Franchise request${record.requestedDate ? ` of ${record.requestedDate}` : ''}${record.rolls ? ` · ${record.rolls} roll(s)` : ''}${record.requestNote ? ` · “${record.requestNote}”` : ''}` : record.franchiseeName}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button icon="send" loading={busy} onClick={() => void save()}>Save dispatch</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Despatch Challan No" required><Input value={f.despatchChallanNo} onChange={set('despatchChallanNo')} /></Field>
        <Field label="Courier Name" required><Input value={f.courierName} onChange={set('courierName')} /></Field>
        <Field label="Docket No"><Input value={f.docketNo} onChange={set('docketNo')} /></Field>
        <Field label="Dispatch Date" required><Input type="date" value={f.dispatchDate} onChange={set('dispatchDate')} /></Field>
        <Field label="Delivery Status">
          <Select value={f.deliveryStatus} onChange={set('deliveryStatus')}>
            {RP_API_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Delivery Status Date"><Input type="date" value={f.deliveryStatusDate} onChange={set('deliveryStatusDate')} /></Field>
        <div className="sm:col-span-2"><Field label="Remarks"><Textarea rows={2} value={f.remarks} onChange={set('remarks')} /></Field></div>
      </div>
    </Modal>
  )
}
