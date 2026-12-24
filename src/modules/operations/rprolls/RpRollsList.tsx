// RP rolls register (`/operations/rp-rolls`): receipt-paper roll dispatches with courier and delivery details.
// Same data as the current page: API mode reads /ops-intel/rp-rolls (rpLoader → rpStore) and soft-deletes with a
// reason (Super Admin / Admin); mock mode keeps the browser sheet (getStoredRpRolls / saveStoredRpRolls) with
// "Restore initial template data". Search, state, delivery status, courier, PIN, dispatch-date range, sort and page
// live in the URL. Email report never reached the server in the current app: kept, marked demo only. Bulk upload saves rows (client 13.12.2026).
// Client UAT 16.12.2026: default columns S.N. | ATM ID | Machine Type | Franchise Name | Mobile | Delivery Address | Dispatch
// Date | Logistic Name | Docket No. | Delivery Date | Current Status (other fields stay in the record / view dialog); the
// ATM ID opens the record in the entry form for editing; CSV / Excel export use the same columns.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { accessCan } from '@/lib/access'
import { isNetworkCrm } from '@/lib/auth'
import { downloadCsv } from '@/lib/export'
import { readTable } from '@/modules/payouts/monthly/parse'
import {
  COURIER_LIST,
  DELIVERY_STATUSES,
  RP_API_STATUSES,
  RP_MACHINE_TYPES,
  STATES_LIST,
  rpMachineOf,
  bulkUploadRpRollsAsync,
  updateRpRollAsync,
  deleteRpRollAsync,
  getStoredRpRolls,
  resetStoredRpRolls,
  rpDateToIso,
  rpLoader,
  rpStore,
  saveStoredRpRolls,
  type RpBulkResult,
  type RpRollRecord,
} from '@/data/rpRolls'
import { FileDrop } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { useMasterLabel, useMasterOptions } from '@/lib/masters'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { resolveSite } from '@/lib/siteRef'
import { fmtSize, onSelect } from '../shared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { fmtDay, todayIso } from '@/lib/format'
import { SortHeader } from '@/ds/SortHeader'

type SortField =
  | 'sn'
  | 'atmId'
  | 'machineType'
  | 'franchiseeName'
  | 'mobile'
  | 'frAddressWithPin'
  | 'dispatchedViaCourierName'
  | 'docketNo'
  | 'dispatchDate'
  | 'deliveryStatusDate'
  | 'status'
const SORTABLE: SortField[] = [
  'sn',
  'atmId',
  'machineType',
  'franchiseeName',
  'mobile',
  'frAddressWithPin',
  'dispatchedViaCourierName',
  'docketNo',
  'dispatchDate',
  'deliveryStatusDate',
  'status',
]
// "More filters" courier list: the entry form's logistics companies
/** Logistics companies: the dak 'couriers' master (admin-editable); COURIER_LIST = offline fallback. */
const useCourierValues = () => useMasterOptions('couriers', { fallback: COURIER_LIST }).options.map((o) => o.value)

/** Current status: the delivery status (older sheet rows kept it in Remarks). */
const statusOf = (r: RpRollRecord) => r.status || r.remarks || ''
const mobileOf = (r: RpRollRecord) => r.mobile || r.frNumber || ''
/** Stored machine type, else the Site Master machine (older records). */
const machineOf = (r: RpRollRecord) => r.machineType || rpMachineOf(resolveSite(r.siteId || r.atmId)?.machineType)
const sortVal = (r: RpRollRecord, f: SortField): string | number =>
  f === 'status'
    ? statusOf(r)
    : f === 'mobile'
      ? mobileOf(r)
      : f === 'machineType'
        ? machineOf(r)
        : f === 'dispatchDate' || f === 'deliveryStatusDate'
          ? rpDateToIso(r[f]) || r[f]
          : (r[f] ?? '')
const editPath = (r: RpRollRecord) => `/operations/rp-rolls/entry?id=${encodeURIComponent(r.id)}`
/** The courier's wording varies, so it is matched to one of four states first. */
function DeliveryBadge({ status }: { status: string }) {
  const s = status.toLowerCase()
  const state =
    s.includes('deliver') && !s.includes('out')
      ? 'Delivered'
      : s.includes('transit')
        ? 'In transit'
        : s.includes('out')
          ? 'Out for delivery'
          : s.includes('dispatch')
            ? 'Dispatched'
            : status || 'Pending'
  return <StatusBadge value={state} />
}

export default function RpRollsList() {
  const net = isNetworkCrm() // an SMF, MF or franchise follows its dispatches; Dexter enters them
  const machineLabel = useMasterLabel('rpMachineTypes')
  const navigate = useNavigate()
  const role = useRole()
  const toast = useToast()
  const [localRecords, setLocalRecords] = useState<RpRollRecord[]>(() => getStoredRpRolls())
  const liveRecords = rpStore.use()
  const load = rpLoader.use()
  const records = apiEnabled ? liveRecords : localRecords

  const { values, page, update } = useUrlFilters([
    'q',
    'state',
    'status',
    'courier',
    'pin',
    'machine',
    'from',
    'to',
    'sort',
    'dir',
  ] as const)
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
      if (
        q &&
        ![r.atmId, r.franchiseeName, r.frName, r.despatchChallanNo, r.docketNo, mobileOf(r), r.dispatchedViaCourierName].some((v) =>
          (v || '').toLowerCase().includes(q),
        )
      )
        return false
      if (values.machine && machineOf(r) !== values.machine) return false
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
      const va = sortVal(a, sortField)
      const vb = sortVal(b, sortField)
      if (typeof va === 'number' && typeof vb === 'number') return sortDir === 'asc' ? va - vb : vb - va
      const sa = String(va).toLowerCase()
      const sb = String(vb).toLowerCase()
      return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa)
    })
    return res
  }, [
    records,
    values.q,
    values.state,
    values.status,
    values.courier,
    values.pin,
    values.machine,
    values.from,
    values.to,
    sortField,
    sortDir,
  ])

  const total = filtered.length
  const sheetRows = records.filter((r) => r.atmId || r.franchiseeName || r.despatchChallanNo)
  const statusCount = (s: string) =>
    s === 'All Status' ? sheetRows.length : sheetRows.filter((r) => statusOf(r).toLowerCase() === s.toLowerCase()).length
  const rows = filtered.slice((page - 1) * limit, page * limit)
  const hasFilter = Boolean(
    values.q || values.state || values.status || values.courier || values.pin || values.machine || values.from || values.to,
  )
  const extraCount = (values.courier ? 1 : 0) + (values.pin ? 1 : 0) + (values.machine ? 1 : 0)

  const sortBy = (f: SortField) => {
    const dir = sortField === f && sortDir === 'asc' ? 'desc' : 'asc'
    update({ sort: f === 'sn' && dir === 'asc' ? '' : f, dir: dir === 'desc' ? 'desc' : '' }, { replace: true })
  }
  const head = (label: string, f?: SortField) =>
    f ? <SortHeader label={label} dir={sortField === f ? (sortDir === 'desc' ? 'desc' : 'asc') : null} onSort={() => sortBy(f)} /> : label

  const exportCsv = (type: 'csv' | 'excel') => {
    downloadCsv(
      `RP_Rolls_Consolidated_${type === 'excel' ? 'Excel' : 'Data'}`,
      [
        'S.N.',
        'ATM ID',
        'Machine Type',
        'Franchise Name',
        'Mobile',
        'Delivery Address',
        'Dispatch Date',
        'Logistic Name',
        'Docket No.',
        'Delivery Date',
        'Current Status',
      ],
      filtered.map((r, i) => [
        String(i + 1),
        r.atmId,
        machineOf(r),
        r.franchiseeName,
        mobileOf(r),
        r.frAddressWithPin,
        r.dispatchDate,
        r.dispatchedViaCourierName,
        r.docketNo,
        r.deliveryStatusDate,
        statusOf(r),
      ]),
    )
    toast.success(`RP rolls report downloaded as ${type === 'excel' ? 'Excel-ready CSV' : 'CSV'}`)
  }

  const askDelete = (r: RpRollRecord) => {
    if (apiEnabled && !accessCan('ops.rp-rolls', 'Control', role === 'Super Admin' || role === 'Admin', role))
      return toast.error('Only a Super Admin / Admin can delete a dispatch record')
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
    update({ q: '', state: '', status: '', courier: '', pin: '', machine: '', from: '', to: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="RP rolls"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'RP rolls' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {!apiEnabled ? <Badge tone="warning">Sample data</Badge> : null}
            {pendingRequests ? (
              <Badge tone="info" dot title="Franchise app requests waiting for a dispatch (use the edit button on the row)">
                {pendingRequests} franchise request{pendingRequests === 1 ? '' : 's'} to dispatch
              </Badge>
            ) : null}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={restore}>
              {apiEnabled ? 'Refresh' : 'Restore template data'}
            </Button>
            <Button variant="secondary" size="sm" icon="file" disabled={!total} onClick={() => exportCsv('excel')}>
              For Excel
            </Button>
            {net ? null : (
              <>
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
            )}
          </>
        }
      />
      {(() => {
        const note = net
          ? 'RP roll dispatches to your sites, with courier and delivery details.'
          : `Manage RP roll dispatch, courier and delivery details.${!apiEnabled ? ' Sample data — not saved to the server: without a server connection this register is a demo sheet kept in this browser only.' : ''}`
        return (
          <div className="-mt-1 mb-2 flex shrink-0 items-center gap-3 text-label">
            <p className={`min-w-0 flex-1 truncate ${apiEnabled ? 'text-muted' : 'text-warning-700'}`} title={note}>
              {note}
            </p>
          </div>
        )
      })()}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total}
          noun={['record', 'records']}
          view={
            <Select
              className="w-48! shrink-0"
              value={values.status}
              onChange={onSelect((status) => update({ status }))}
              aria-label="Delivery Status"
              title="Delivery Status"
            >
              {DELIVERY_STATUSES.map((s) => (
                <option key={s} value={s === 'All Status' ? '' : s}>
                  {s === 'All Status' ? 'All statuses' : s} ({statusCount(s)})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM ID, franchise, mobile, POD, docket, logistics…',
            label: 'Search',
          }}
        >
          <FiltersButton
            count={[values.state, values.from || values.to].filter(Boolean).length + extraCount}
            onReset={() => update({ state: '', from: '', to: '', courier: '', pin: '', machine: '' })}
          >
            <FilterField label="State">
              <Select value={values.state} onChange={onSelect((state) => update({ state }))} aria-label="State">
                {STATES_LIST.map((s) => (
                  <option key={s} value={s === 'All States' ? '' : s}>
                    {s === 'All States' ? 'All states' : s}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Dispatch date">
              <span className="flex items-center gap-1.5">
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={onSelect((from) => update({ from }, { replace: true }))}
                  aria-label="Dispatch date from"
                  title="Dispatched from"
                />
                <span className="text-muted">–</span>
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={onSelect((to) => update({ to }, { replace: true }))}
                  aria-label="Dispatch date to"
                  title="Dispatched to"
                />
              </span>
            </FilterField>
            <Button variant="secondary" size="sm" icon="filter" onClick={() => setMoreOpen(true)}>
              More filters{extraCount ? ` (${extraCount})` : ''}
            </Button>
          </FiltersButton>
          <Button className="shrink-0" variant="secondary" size="sm" icon="download" disabled={!total} onClick={() => exportCsv('csv')}>
            Export CSV
          </Button>
        </ListBar>
        {apiEnabled && load.error && records.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void rpLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load from the server: {load.error}
          </Alert>
        ) : null}
        {apiEnabled && load.error && !records.length ? (
          <ErrorState message={load.error} onRetry={() => void rpLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={apiEnabled && load.loading && !records.length}
            rows={rows}
            rowKey={(r: RpRollRecord) => r.id}
            minWidth={1500}
            onRowClick={(r: RpRollRecord) => setViewing(r)}
            empty={
              <EmptyState
                icon="search"
                title="No RP rolls records"
                description={hasFilter ? 'No records match the current filters.' : 'No dispatches recorded yet.'}
                action={
                  hasFilter ? (
                    <Button icon="x" size="sm" variant="secondary" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
            columns={[
              {
                key: 'sn',
                header: head('S.N.', 'sn'),
                cell: (r: RpRollRecord) => <span className="tabular-nums">{(page - 1) * limit + rows.indexOf(r) + 1}</span>,
              },
              {
                key: 'atm',
                header: head('ATM ID', 'atmId'),
                cell: (r: RpRollRecord) => (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Link
                      to={editPath(r)}
                      onClick={(e) => e.stopPropagation()}
                      className="font-mono font-medium text-brand-700 underline-offset-2 hover:underline"
                      title="Open this record in the entry form to edit"
                    >
                      {r.atmId}
                    </Link>
                    {r.source === 'Franchise App' ? (
                      <Badge
                        tone="info"
                        title={`Requested by the franchise${r.requestedDate ? ` on ${r.requestedDate}` : ''}${r.rolls ? ` · ${r.rolls} roll(s)` : ''}${r.requestNote ? ` · ${r.requestNote}` : ''}`}
                      >
                        FR request
                      </Badge>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'machine',
                header: head('Machine Type', 'machineType'),
                cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{machineLabel(machineOf(r)) || '—'}</span>,
              },
              {
                key: 'fr',
                header: head('Franchise Name', 'franchiseeName'),
                cell: (r: RpRollRecord) => (
                  <span className="block max-w-52 truncate font-medium" title={r.franchiseeName}>
                    {r.franchiseeName}
                  </span>
                ),
              },
              {
                key: 'mobile',
                header: head('Mobile', 'mobile'),
                cell: (r: RpRollRecord) => <span className="font-mono whitespace-nowrap">{mobileOf(r) || '—'}</span>,
              },
              {
                key: 'addr',
                header: head('Delivery Address', 'frAddressWithPin'),
                cell: (r: RpRollRecord) => (
                  <span className="block max-w-64 truncate" title={r.frAddressWithPin}>
                    {r.frAddressWithPin}
                  </span>
                ),
              },
              {
                key: 'disp',
                header: head('Dispatch Date', 'dispatchDate'),
                cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{fmtDay(r.dispatchDate)}</span>,
              },
              {
                key: 'courier',
                header: head('Logistic Name', 'dispatchedViaCourierName'),
                cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{r.dispatchedViaCourierName}</span>,
              },
              {
                key: 'docket',
                header: head('Docket No.', 'docketNo'),
                cell: (r: RpRollRecord) => <span className="font-mono text-label whitespace-nowrap">{r.docketNo}</span>,
              },
              {
                key: 'del',
                header: head('Delivery Date', 'deliveryStatusDate'),
                cell: (r: RpRollRecord) => <span className="whitespace-nowrap">{fmtDay(r.deliveryStatusDate)}</span>,
              },
              {
                key: 'status',
                header: head('Current Status', 'status'),
                cell: (r: RpRollRecord) => <DeliveryBadge status={statusOf(r)} />,
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: RpRollRecord) => (
                  <span className="inline-flex gap-1 whitespace-nowrap">
                    <Button
                      size="sm"
                      icon="eye"
                      aria-label={`View ${r.atmId}`}
                      title="View dispatch details"
                      onClick={(e: React.MouseEvent) => (e.stopPropagation(), setViewing(r))}
                      variant="brand-outline"
                    >
                      View
                    </Button>
                    {net ? null : apiEnabled ? (
                      <Button
                        size="sm"
                        icon="edit"
                        aria-label={`Fill dispatch ${r.atmId}`}
                        title={
                          r.source === 'Franchise App' && !r.docketNo
                            ? 'Fill the dispatch for this franchise request'
                            : 'Edit dispatch details'
                        }
                        onClick={(e: React.MouseEvent) => (e.stopPropagation(), setFilling(r))}
                        variant="edit-outline"
                      >
                        Edit
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        icon="edit"
                        aria-label={`Edit ${r.atmId}`}
                        title="Edit in the entry form"
                        onClick={(e: React.MouseEvent) => (e.stopPropagation(), navigate(editPath(r)))}
                        variant="edit-outline"
                      >
                        Edit
                      </Button>
                    )}
                    {net ? null : (
                      <Button
                        size="sm"
                        icon="trash"
                        aria-label={`Delete ${r.atmId}`}
                        title="Delete record"
                        onClick={(e: React.MouseEvent) => (e.stopPropagation(), askDelete(r))}
                        variant="danger-outline"
                      >
                        Delete
                      </Button>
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
      </Card>

      {filling ? (
        <FillDispatchModal
          record={filling}
          onClose={() => setFilling(null)}
          onSaved={() => (setFilling(null), toast.success(`${filling.atmId} dispatch saved`))}
        />
      ) : null}
      {viewing ? <ViewModal record={viewing} onClose={() => setViewing(null)} onEdit={() => navigate(editPath(viewing))} /> : null}
      {emailOpen ? <EmailModal onClose={() => setEmailOpen(false)} /> : null}
      {uploadOpen ? <UploadModal onClose={() => setUploadOpen(false)} onSample={() => exportCsv('csv')} /> : null}
      {moreOpen ? (
        <MoreFiltersModal
          courier={values.courier}
          pin={values.pin}
          machine={values.machine}
          onApply={(courier, pin, machine) => {
            update({ courier, pin, machine })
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
          {isNetworkCrm() ? null : (
            <Button variant="edit-outline" icon="edit" onClick={onEdit}>
              Edit in entry form
            </Button>
          )}
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <DetailList
        className="-mx-4"
        items={[
          { label: 'Machine type', value: machineOf(r) || undefined },
          { label: 'POD number', value: r.despatchChallanNo || undefined },
          { label: 'Logistics company and docket', value: `${r.dispatchedViaCourierName} (${r.docketNo})` },
          { label: 'Dispatch date', value: r.dispatchDate },
          { label: 'Delivery date', value: r.deliveryStatusDate || undefined },
          { label: 'Delivery status', value: <DeliveryBadge status={statusOf(r)} /> },
          { label: 'FR name', value: r.frName },
          { label: 'FR delivery address', value: r.frAddressWithPin },
          { label: 'State', value: r.state },
          { label: 'PIN code', value: r.pinCode },
          { label: 'Mobile', value: mobileOf(r) || undefined },
          r.remarks && r.remarks !== statusOf(r) ? { label: 'Remark', value: r.remarks } : null,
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
      size="lg"
      title="Email RP rolls report"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="send" onClick={send}>
            Send report
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert tone="warning" title="Demo only">
          This dialog does not send an email or reach the server, as in the current app.
        </Alert>
        <Field label="Recipient email address" required>
          <Input type="email" value={to} onChange={onSelect(setTo)} placeholder="e.g. operations@dexter.com, logistics@dtdc.com" />
        </Field>
        <Field label="Additional notes / remarks">
          <Textarea
            rows={3}
            value={notes}
            onChange={onSelect(setNotes)}
            placeholder="Dispatch notes, recipient instructions or references…"
          />
        </Field>
        <p className="text-label text-muted">The consolidated RP rolls CSV and active dispatches would be attached to this email.</p>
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
          <Button icon="x" variant={result ? 'secondary' : 'danger-outline'} onClick={onClose}>
            {result ? 'Close' : 'Cancel'}
          </Button>
          {!result ? (
            <Button icon="layers" loading={busy} disabled={!apiEnabled} onClick={() => void submit()}>
              Upload and import
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-3">
        {!apiEnabled ? (
          <Alert tone="warning" title="Server connection needed">
            Bulk upload saves rows on the server; sign in to the live system to use it.
          </Alert>
        ) : null}
        {result ? (
          <>
            <Alert tone={result.errors.length ? 'warning' : 'success'}>
              {result.created.length} of {result.total} row(s) saved
              {result.errors.length ? `, ${result.errors.length} with errors (not saved)` : ''}.
            </Alert>
            {result.errors.length ? (
              <ul className="max-h-56 space-y-1 overflow-auto rounded-lg border border-line p-2 text-label">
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
            <FileDrop
              label={file ? `${file.name} (${fmtSize(file.size)})` : 'Upload a CSV or Excel sheet (.csv, .xlsx)'}
              hint="Max file size 10 MB · one row per dispatch · columns as in the sample CSV"
              onFiles={([f]) => {
                if (!/\.(csv|xlsx)$/i.test(f.name)) return toast.error('Choose a .csv or .xlsx file')
                if (f.size > 10 * 1024 * 1024) return toast.error('The file is larger than 10 MB')
                setFile(f)
              }}
            />
            <p className="text-label text-muted">
              Required per row: ATM ID, Logistic Name, Docket No. and Dispatch Date (POD Number and Machine Type optional; machine type
              defaults from the Site Master). Franchise, state and PIN come from the Site Master.
            </p>
            <div className="flex items-center justify-between text-label text-muted">
              <span>Need the standard template?</span>
              <Button size="sm" variant="secondary" icon="download" onClick={onSample}>
                Download sample CSV
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function MoreFiltersModal({
  courier,
  pin,
  machine,
  onApply,
  onClose,
}: {
  courier: string
  pin: string
  machine: string
  onApply: (courier: string, pin: string, machine: string) => void
  onClose: () => void
}) {
  const [c, setC] = useState(courier)
  const [p, setP] = useState(pin)
  const [m, setM] = useState(machine)
  const machines = useMasterOptions('rpMachineTypes', { fallback: RP_MACHINE_TYPES }).options // Masters: fixed codes, admin-renamed labels
  const list = useCourierValues()
  const couriers = list.includes(courier) || !courier ? list : [...list, courier]
  return (
    <Modal
      open
      size="lg"
      title="More filters"
      onClose={onClose}
      footer={
        <>
          <Button icon="x" variant="secondary" onClick={() => onApply('', '', '')}>
            Clear extra filters
          </Button>
          <Button icon="search" onClick={() => onApply(c, p.trim(), m)}>
            Apply filters
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Machine Type">
          <Select value={m} onChange={onSelect(setM)}>
            <option value="">All machine types</option>
            {machines.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Filter by Logistics Company">
          <Select value={c} onChange={onSelect(setC)}>
            <option value="">All logistics companies</option>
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
  return (
    <ReasonDialog
      title={`Delete dispatch record — ${record.atmId || record.id}`}
      description="Soft delete: the record is hidden from the list but kept on the server and audited."
      confirmLabel="Delete"
      tone="danger"
      minLength={3}
      maxLength={300}
      hint="Stored in the audit trail."
      closeOnSuccess
      onClose={onClose}
      onConfirm={async (reason) => {
        await deleteRpRollAsync(record.id, reason)
        toast.info(`Dispatch record for ${record.atmId || record.id} deleted`)
      }}
    />
  )
}

/** client UAT 15.12.2026: the dak desk fills the dispatch of a franchise app request (or corrects a dispatch). */
function FillDispatchModal({ record, onClose, onSaved }: { record: RpRollRecord; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const courierList = useCourierValues()
  const machines = useMasterOptions('rpMachineTypes', { fallback: RP_MACHINE_TYPES }).options // Masters: fixed codes, admin-renamed labels
  const [f, setF] = useState({
    despatchChallanNo: record.despatchChallanNo || '',
    courierName: record.dispatchedViaCourierName || '',
    docketNo: record.docketNo || '',
    dispatchDate: rpDateToIso(record.dispatchDate) || todayIso(),
    deliveryStatus: record.status || 'Dispatched',
    deliveryStatusDate: rpDateToIso(record.deliveryStatusDate),
    remarks: record.status && record.remarks === record.status ? '' : record.remarks || '',
    machineType: record.machineType || '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))
  const save = async () => {
    if (f.deliveryStatus !== 'Pending' && (!f.courierName.trim() || !f.docketNo.trim() || !f.dispatchDate))
      return void toast.error('Logistics company, docket number and dispatch date are needed to dispatch')
    setBusy(true)
    try {
      const { despatchChallanNo, ...rest } = f
      await updateRpRollAsync(record.id, {
        ...rest,
        podNumber: despatchChallanNo,
        machineType: f.machineType || undefined,
        deliveryStatusDate: f.deliveryStatusDate || undefined,
      })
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
      description={
        record.source === 'Franchise App'
          ? `Franchise request${record.requestedDate ? ` of ${record.requestedDate}` : ''}${record.rolls ? ` · ${record.rolls} roll(s)` : ''}${record.requestNote ? ` · “${record.requestNote}”` : ''}`
          : record.franchiseeName
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={() => void save()}>
            Save dispatch
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Dispatch Date" required>
          <Input type="date" value={f.dispatchDate} onChange={set('dispatchDate')} />
        </Field>
        <Field label="Docket Number" required>
          <Input value={f.docketNo} onChange={set('docketNo')} />
        </Field>
        <Field label="Logistics Company" required hint="Search the list or type a new name">
          <Input list="rp-fill-couriers" value={f.courierName} onChange={set('courierName')} autoComplete="off" />
          <datalist id="rp-fill-couriers">
            {courierList.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Delivery Date">
          <Input type="date" value={f.deliveryStatusDate} onChange={set('deliveryStatusDate')} />
        </Field>
        <Field label="Status">
          <Select value={f.deliveryStatus} onChange={set('deliveryStatus')}>
            {RP_API_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Machine Type">
          <Select value={f.machineType} onChange={set('machineType')}>
            <option value="">From the Site Master</option>
            {machines.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="POD Number">
          <Input value={f.despatchChallanNo} onChange={set('despatchChallanNo')} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Remark">
            <Textarea rows={2} value={f.remarks} onChange={set('remarks')} />
          </Field>
        </div>
      </div>
    </Modal>
  )
}
