// CBR register (Full Funding) and Cash loading register (Self Funding): one list per master. Record links (?record=ID)
// open the record (verification workflow). Client UAT 15.12.2026:
// · CBR (/cbr/replenishment): Sumit's "Consolidated CBR Report" page same to same (frontend-main
//   pages/cbr/CashReplenishment.tsx): From / To date, ATM ID, MF Name, Franchise Firm Name, Search + Reset, a
//   "Consolidated report for ATM …" card with Total Records and Export, his columns. UAT 16.12.2026: no Action column
//   ("Action will done in History page") — the ATM ID opens that ATM's CBR history (AtmHistoryModal) with View /
//   Edit / Delete per entry; a row click still opens the record.
// · Cash loading (/operations/cash-loading/register): Sumit's page frame (pages/operations/CashLoadingRegister.tsx)
//   with the client's own columns; the ATM ID is the "click to edit" link to the record's entry form.
// The amounts are the row totals of the record's Type 1-4 cash grid (note count × denomination).
import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { accessCanAny } from '@/lib/access'
import { KIND_META, canCreateRole, canVerifyRole, cbrMaster, type CashKind, type CashRecord } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { isOwnRecord, type OpsStatus } from '@/data/workflow'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { MiniTable, StatusPill, contains, inr, onSelect, statusLabel, todayIso } from '../shared'
import { DownloadMenu } from '@/modules/reports/shared'
import { isReportView } from '@/lib/reportView'
import CashMis from './CashMis'
import { cbrBaseOf, registerOf, type RegisterKey } from './kinds'
import CashRecordPage from './CashRecord'
import { deleteCashRecord, rowTotalOrNull, useCashExtras, type CashExtras } from './extras'
import { fmtSheetDay } from '@/lib/format'

const FILTERS = ['q', 'from', 'to', 'atm', 'mf', 'fr'] as const
const EMPTY = { from: '', to: '', atm: '', mf: '', fr: '' }

/** yyyy-mm-dd → dd-mm-yyyy (Sumit's date format). */
const dmy = (iso: string) => fmtSheetDay(iso)

export default function CashRegister({ register: key }: { register: RegisterKey }) {
  const [params] = useSearchParams()
  const recordId = params.get('record')
  const { pathname } = useLocation()
  const reg = registerOf(key, cbrBaseOf(pathname))
  if (recordId) return <CashRecordPage key={recordId} reg={reg} id={recordId} />
  return isReportView() ? <RegisterMis key={key} kind={reg.kind} /> : <RegisterList key={key} reg={reg} />
}

/** MIS & Reports › Cash replenishment (CBR) and Cash loading register: every entry with all its fields. */
function RegisterMis({ kind }: { kind: CashKind }) {
  const [params, setParams] = useSearchParams()
  const cl = kind === 'Cash Loading'
  return (
    <CashMis
      kind={kind}
      title={cl ? 'Cash loading register' : 'Cash replenishment (CBR)'}
      info={`Every ${cl ? 'cash loading' : 'cash replenishment'} entry with its cash details, upper box, documents, checks and approval. View only.`}
      file={cl ? 'cash-loading-register' : 'cash-replenishment-cbr'}
      onOpen={(id) => {
        const q = new URLSearchParams(params)
        q.set('record', id)
        setParams(q)
      }}
    />
  )
}

type Col = {
  key: string
  header: string
  csv: (r: CashRecord, i: number) => string
  cell: (r: CashRecord, i: number) => React.ReactNode
  align?: 'left' | 'right' | 'center'
}

function RegisterList({ reg }: { reg: ReturnType<typeof registerOf> }) {
  const { master, kind } = reg
  const m = master.meta
  const isCl = kind === 'Cash Loading'
  const list = master.store.use()
  const load = master.loader.use()
  const role = useRole()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update, params } = useUrlFilters(FILTERS)
  const [, setParams] = useSearchParams()
  const [limit, setLimit] = usePageSize(25)
  const [summary, setSummary] = useState(false)
  const [about, setAbout] = useState(false)
  const canEdit = canCreateRole(role)
  // client 15.12.2026: Delete (Draft / Returned / Rejected only — the server enforces it too)
  // server: DELETE /records/:id needs the module's ops key · Control (or Approve)
  const canDelete = accessCanAny(
    isCl ? 'ops.cash-loading' : 'ops.cbr',
    ['Control', 'Approve'],
    role === 'Super Admin' || role === 'Admin',
    role,
  )
  const deletable = (r: CashRecord) => ['Draft', 'Returned for Correction', 'Rejected'].includes(String(r.status)) && !r.locked
  const [delRec, setDelRec] = useState<CashRecord | null>(null)
  const [delReason, setDelReason] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [historyAtm, setHistoryAtm] = useState<string | null>(null)
  // UAT 16.12.2026: editable from the history = Draft / Returned, or a franchise-submitted record the CRM checker may correct
  const editable = (r: CashRecord) =>
    canEdit &&
    !r.locked &&
    (r.status === 'Draft' ||
      r.status === 'Returned for Correction' ||
      (r.status === 'Pending Verification' && canVerifyRole(role) && !isOwnRecord(r.trail)))
  const extras = useCashExtras(kind)
  const xOf = (r: CashRecord): CashExtras | undefined => extras[r.id]
  const grid = (r: CashRecord, key: string) => rowTotalOrNull(xOf(r)?.cashDetails, key)
  // grid row first; then the upper-box balances of the 15.12 form (Axis Indent / WLA Account based), when saved
  const opening = (r: CashRecord) => grid(r, 'opening') ?? xOf(r)?.boxOpeningBalance ?? (isCl ? r.openingBalance : null)
  const closing = (r: CashRecord) => grid(r, 'closing') ?? xOf(r)?.closingBalance ?? null
  const loading = (r: CashRecord) => grid(r, isCl ? 'loading' : 'replenishment') ?? r.amount

  // Filter options and the default date range come from the master itself (From / To are required: they start at
  // the first and last entry date, so the full register shows until the user narrows it).
  const opts = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b))
    const dates = list
      .map((r) => r.date)
      .filter(Boolean)
      .sort()
    return {
      atms: uniq(list.map((r) => r.atmId)),
      mfs: uniq(list.map((r) => r.franchiseName)),
      firms: [...new Map(list.map((r) => [r.frId, r.franchiseName])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
      min: dates[0] ?? '',
      max: dates[dates.length - 1] ?? '',
    }
  }, [list])
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const set = (k: keyof typeof EMPTY) => onSelect((v) => update({ [k]: v }))
  const dateErr = values.from && values.to && values.from > values.to ? 'From Date must be on or before To Date.' : ''

  const rows = useMemo(
    () =>
      list
        .filter((r) => (!values.from || r.date >= values.from) && (!values.to || r.date <= values.to))
        .filter((r) => !values.atm || r.atmId === values.atm)
        .filter((r) => !values.mf || r.franchiseName === values.mf)
        .filter((r) => !values.fr || r.frId === values.fr)
        .filter((r) => contains(values.q, r.id, r.atmId, r.franchiseName, r.frId))
        .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date))),
    [list, values.from, values.to, values.atm, values.mf, values.fr, values.q],
  )
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => values[k])

  const reset = () => {
    search.reset()
    update({ ...EMPTY, q: '' })
  }
  const open = (id: string) => {
    const q = new URLSearchParams(params)
    q.set('record', id)
    setParams(q)
  }
  const editPath = (id: string) =>
    isCl ? `/operations/cash-loading-register/edit/${encodeURIComponent(id)}` : `${reg.formPath}?edit=${encodeURIComponent(id)}`
  // Workflow status of the whole master (not filtered)
  const kpis = useMemo(() => {
    const by = (s: OpsStatus) => list.filter((r) => r.status === s).length
    return {
      pending: by('Pending Verification') + by('Pending Approval'),
      ret: by('Returned for Correction'),
      locked: list.filter((r) => r.locked).length,
    }
  }, [list])

  const money = (key: string, header: string, f: (r: CashRecord) => number | null): Col => ({
    key,
    header,
    align: 'right',
    csv: (r) => {
      const n = f(r)
      return n == null ? '' : String(n)
    },
    cell: (r) => <span className="whitespace-nowrap tabular-nums">{inr(f(r))}</span>,
  })
  const sn: Col = {
    key: 'no',
    header: 'S.N.',
    align: 'center',
    csv: (_r, i) => String(i + 1),
    cell: (_r, i) => <span className="font-semibold tabular-nums text-ink">{i + 1}</span>,
  }
  const date: Col = {
    key: 'date',
    header: 'Date',
    align: 'center',
    csv: (r) => dmy(r.date),
    cell: (r) => <span className="whitespace-nowrap">{dmy(r.date)}</span>,
  }
  const remarks: Col = {
    key: 'rmk',
    header: 'Remarks',
    csv: (r) => r.remarks,
    cell: (r) => (
      <span className="block max-w-[12rem] truncate text-xs" title={r.remarks}>
        {r.remarks || '—'}
      </span>
    ),
  }
  const columns: Col[] = isCl
    ? [
        // client 15.12.2026: S.N. | Date | ATM ID | Franchise | Vault Open | Opening Balance | Dispensed | Purge Bin | Overage |
        // Shortage | Physical Cash | Loading | Closing Balance | Counter | Remarks — "click to edit" on the ATM ID
        sn,
        date,
        {
          key: 'atm',
          header: 'ATM ID',
          csv: (r) => r.atmId,
          cell: (r) =>
            canEdit ? (
              <Link
                to={editPath(r.id)}
                onClick={(e) => e.stopPropagation()}
                title={`Click to edit ${r.id}`}
                className="font-medium whitespace-nowrap text-brand-700 hover:underline"
              >
                {r.atmId}
              </Link>
            ) : (
              <span className="font-medium whitespace-nowrap text-brand-700" title={`Open ${r.id}`}>
                {r.atmId}
              </span>
            ),
        },
        {
          key: 'fr',
          header: 'Franchise',
          csv: (r) => r.franchiseName,
          cell: (r) => (
            <span className="block max-w-[14rem] truncate" title={r.franchiseName}>
              {r.franchiseName}
            </span>
          ),
        },
        {
          key: 'vault',
          header: 'Vault Open',
          align: 'center',
          csv: (r) => xOf(r)?.eodTime ?? '',
          cell: (r) => <span className="whitespace-nowrap tabular-nums">{xOf(r)?.eodTime || <span className="text-muted">—</span>}</span>,
        },
        money('ob', 'Opening Balance', opening),
        money('disp', 'Dispensed', (r) => grid(r, 'dispensed')),
        money('pb', 'Purge Bin', (r) => grid(r, 'purge')),
        money('ov', 'Overage', (r) => grid(r, 'overage')),
        money('sh', 'Shortage', (r) => grid(r, 'shortage')),
        money('pc', 'Physical Cash', (r) => grid(r, 'physical')),
        money('ld', 'Loading', loading),
        money('cb', 'Closing Balance', closing),
        money('ctr', 'Counter', (r) => grid(r, 'switch')),
        remarks,
      ]
    : [
        // Sumit's Consolidated CBR Report columns, same order
        sn,
        date,
        {
          key: 'atm',
          header: 'ATM ID',
          csv: (r) => r.atmId,
          cell: (r) => (
            <button
              type="button"
              title={`CBR history of ATM ${r.atmId}`}
              className="font-medium whitespace-nowrap text-brand-700 hover:underline"
              onClick={(e) => (e.stopPropagation(), setHistoryAtm(r.atmId))}
            >
              {r.atmId}
            </button>
          ),
        },
        {
          key: 'mf',
          header: 'MF Name',
          csv: (r) => r.franchiseName,
          cell: (r) => (
            <span className="block max-w-[14rem] truncate font-medium" title={r.franchiseName}>
              {r.franchiseName}
            </span>
          ),
        },
        {
          key: 'ind',
          header: 'Indent No',
          align: 'center',
          csv: (r) => xOf(r)?.withdrawalIndent ?? '',
          cell: (r) => (
            <span className="whitespace-nowrap tabular-nums">{xOf(r)?.withdrawalIndent || <span className="text-muted">—</span>}</span>
          ),
        },
        {
          key: 'eod',
          header: 'EOD Time',
          align: 'center',
          csv: (r) => xOf(r)?.eodTime ?? '',
          cell: (r) => <span className="whitespace-nowrap tabular-nums">{xOf(r)?.eodTime || <span className="text-muted">—</span>}</span>,
        },
        money('ob', 'Opening Balance', opening),
        money('disp', 'Dispense', (r) => grid(r, 'dispensed')),
        money('pb', 'Purge Bin', (r) => grid(r, 'purge')),
        money('ov', 'Overage', (r) => grid(r, 'overage')),
        money('sh', 'Shortage', (r) => grid(r, 'shortage')),
        money('pc', 'Physical Cash', (r) => grid(r, 'physical')),
        money('ld', 'Loading', loading),
        money('cb', 'Closing Balance', closing),
        remarks,
        money('sw', 'Switch Balance', (r) => grid(r, 'switch')),
      ]

  const atmLabel = values.atm || 'all ATMs'
  const exportFile = (format: 'csv' | 'xlsx') => {
    downloadCsv(
      isCl ? `cash-loading-register-${values.atm || 'all'}-${todayIso()}` : `consolidated-cbr-report-${values.atm || 'all'}-${todayIso()}`,
      [...columns.map((c) => c.header), 'Record ID', 'Status'],
      rows.map((r, i) => [...columns.map((c) => c.csv(r, i)), r.id, r.locked ? 'Approved & locked' : statusLabel(r.status)]),
    )
    toast.success(
      `${isCl ? 'Cash loading register' : 'Consolidated CBR report'} exported (${format === 'xlsx' ? 'Excel-compatible CSV' : 'CSV'}, ${rows.length} records)`,
    )
  }
  const title = isCl ? 'Cash Loading Register' : 'Consolidated CBR Report'

  const tableCols = [
    ...columns.map((c) => ({ key: c.key, header: c.header, align: c.align, cell: (r: CashRecord) => c.cell(r, rows.indexOf(r)) })),
  ]

  const dateField = (k: 'from' | 'to', label: string) => (
    <FilterField label={label}>
      <Input
        type="date"
        value={values[k] || (k === 'from' ? opts.min : opts.max)}
        min={k === 'to' ? values.from || undefined : undefined}
        max={k === 'from' ? values.to || undefined : undefined}
        invalid={!!dateErr}
        onChange={set(k)}
        aria-label={label}
      />
    </FilterField>
  )

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        singleLine
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge tone={isCl ? 'warning' : 'violet'}>{m.funding} only</Badge>
            {kpis.pending ? <Badge tone="warning">{kpis.pending} pending</Badge> : null}
            {kpis.ret ? <Badge tone="danger">{kpis.ret} returned</Badge> : null}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void master.loader.reload()}>
              Refresh
            </Button>
            {isCl ? (
              <>
                <LinkButton to={'/operations/cash-loading-overview'} variant="secondary" size="sm" icon="chart">
                  Overview
                </LinkButton>
                <LinkButton to={'/operations/alf'} variant="secondary" size="sm" icon="wallet">
                  ALF register
                </LinkButton>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="info"
                  title="About this register"
                  aria-label="About this register"
                  onClick={() => setAbout(true)}
                >
                  About
                </Button>
                <Button variant="secondary" size="sm" icon="chart" onClick={() => setSummary(true)}>
                  Summary
                </Button>
              </>
            ) : null}
            {canEdit ? (
              <Button size="sm" icon="plus" onClick={() => navigate(reg.formPath)}>
                {isCl ? 'New Cash Loading' : 'New CBR'}
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['record', 'records']}
          note={
            <>
              {isCl
                ? `Cash loading register for ${values.atm ? `ATM ${values.atm}` : 'all ATMs'}`
                : `Consolidated report for ${values.atm ? `ATM ${atmLabel}` : atmLabel}`}
            </>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search record ID, ATM, MF name',
            label: 'Search records',
          }}
        >
          <FiltersButton
            cols={2}
            count={[values.from, values.to, values.atm, values.mf, values.fr].filter(Boolean).length}
            onReset={() => update(EMPTY)}
          >
            {dateField('from', 'From Date')}
            {dateField('to', 'To Date')}
            {dateErr ? <p className="text-label text-danger-700 sm:col-span-2">{dateErr}</p> : null}
            <FilterField label="ATM ID">
              <Select value={values.atm} onChange={set('atm')} aria-label="ATM ID">
                <option value="">All ATMs</option>
                {opts.atms.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="MF Name">
              <Select value={values.mf} onChange={set('mf')} aria-label="MF Name">
                <option value="">All MF names</option>
                {opts.mfs.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchise Firm Name">
              <Select value={values.fr} onChange={set('fr')} aria-label="Franchise Firm Name">
                <option value="">All franchises</option>
                {opts.firms.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name === id ? id : `${name} (${id})`}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {rows.length ? (
            <DownloadMenu
              items={[
                { label: 'Export as CSV', icon: 'fileText', onClick: () => exportFile('csv') },
                { label: 'Export as Excel', icon: 'file', onClick: () => exportFile('xlsx') },
              ]}
            />
          ) : null}
        </ListBar>

        {load.error && list.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void master.loader.reload()}>
                Retry
              </Button>
            }
          >
            Could not refresh the {m.master}: {load.error}. Showing the last loaded records.
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load the ${m.master}: ${load.error}`} onRetry={() => void master.loader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !list.length}
            rows={pageRows}
            rowKey={(r: CashRecord) => r.id}
            onRowClick={(r: CashRecord) => open(r.id)}
            minWidth={isCl ? 1700 : 1800}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'banknote'}
                title={filtered ? 'No records found matching filters.' : 'No records'}
                description={
                  filtered
                    ? 'Try another date range, ATM ID or franchise.'
                    : `Records of the ${m.master} show up here once they are entered.`
                }
                action={
                  filtered ? (
                    <Button icon="refresh" variant="edit-outline" size="sm" onClick={reset}>
                      Reset filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={tableCols}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {summary ? <SummaryModal open initial={kind} onClose={() => setSummary(false)} /> : null}
      <SeparationModal open={about} onClose={() => setAbout(false)} />
      {historyAtm ? (
        <AtmHistoryModal
          atmId={historyAtm}
          records={list
            .filter((r) => r.atmId === historyAtm)
            .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date)))}
          loadingOf={loading}
          openingOf={opening}
          closingOf={closing}
          physicalOf={(r) => grid(r, 'physical')}
          canEditRec={editable}
          canDeleteRec={(r) => canDelete && deletable(r)}
          onView={(id) => (setHistoryAtm(null), open(id))}
          onEdit={(id) => navigate(editPath(id))}
          onDelete={(r) => (setDelRec(r), setDelReason(''))}
          onClose={() => setHistoryAtm(null)}
        />
      ) : null}
      {delRec ? (
        <Modal
          open
          title={`Delete ${delRec.id}`}
          description={`${delRec.atmId} · ${delRec.date} · ${statusLabel(delRec.status)}. The record is removed from the register; it stays in the audit log.`}
          onClose={() => setDelRec(null)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setDelRec(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                icon="trash"
                disabled={delBusy || delReason.trim().length < 3}
                onClick={async () => {
                  setDelBusy(true)
                  const r = await deleteCashRecord(kind, delRec.id, delReason.trim())
                  setDelBusy(false)
                  if (!r.ok) return void toast.error(r.error)
                  toast.success(`${delRec.id} deleted`)
                  setDelRec(null)
                  void master.loader.reload()
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <Field label="Reason" required>
            <Textarea
              rows={3}
              value={delReason}
              onChange={(e: { target: { value: string } }) => setDelReason(e.target.value)}
              placeholder="Why is this entry being deleted?"
            />
          </Field>
        </Modal>
      ) : null}
    </div>
  )
}

/** UAT 16.12.2026 ("Action will done in History page"): all entries of one ATM, newest first, with the row actions. */
function AtmHistoryModal(props: {
  atmId: string
  records: CashRecord[]
  loadingOf: (r: CashRecord) => number | null
  openingOf: (r: CashRecord) => number | null
  closingOf: (r: CashRecord) => number | null
  physicalOf: (r: CashRecord) => number | null
  canEditRec: (r: CashRecord) => boolean
  canDeleteRec: (r: CashRecord) => boolean
  onView: (id: string) => void
  onEdit: (id: string) => void
  onDelete: (r: CashRecord) => void
  onClose: () => void
}) {
  const { atmId, records: rs } = props
  const first = rs[0]
  const money = (n: number | null) => <span className="whitespace-nowrap tabular-nums">{inr(n)}</span>
  return (
    <Modal
      open
      size="2xl"
      title={`CBR history · ATM ${atmId}`}
      description={
        first
          ? `${first.franchiseName} · ${first.atmLocation} · ${rs.length} entr${rs.length === 1 ? 'y' : 'ies'}, newest first`
          : 'No entries'
      }
      onClose={props.onClose}
      footer={
        <Button icon="check" variant="secondary" onClick={props.onClose}>
          Done
        </Button>
      }
    >
      <div className="-mx-1 overflow-hidden rounded-lg border border-line">
        <MiniTable
          heads={['Date', 'Record', 'Status', 'Opening', 'Physical Cash', 'Loading', 'Closing', 'Actions']}
          empty="No CBR entries for this ATM."
          rows={rs.map((r) => [
            <span key="d" className="whitespace-nowrap">
              {dmy(r.date)}
            </span>,
            <span key="i" className="font-medium whitespace-nowrap text-ink">
              {r.id}
            </span>,
            <StatusPill key="s" status={r.status} locked={r.locked} />,
            money(props.openingOf(r)),
            money(props.physicalOf(r)),
            money(props.loadingOf(r)),
            money(props.closingOf(r)),
            <span key="a" className="flex items-center gap-1 whitespace-nowrap">
              <Button size="sm" variant="brand-outline" icon="eye" title={`View ${r.id}`} onClick={() => props.onView(r.id)}>
                View
              </Button>
              {props.canEditRec(r) ? (
                <Button size="sm" variant="edit-outline" icon="edit" title={`Edit ${r.id}`} onClick={() => props.onEdit(r.id)}>
                  Edit
                </Button>
              ) : null}
              {props.canDeleteRec(r) ? (
                <Button size="sm" variant="danger-outline" icon="trash" title={`Delete ${r.id}`} onClick={() => props.onDelete(r)}>
                  Delete
                </Button>
              ) : null}
            </span>,
          ])}
        />
      </div>
    </Modal>
  )
}

const SEPARATION: [string, string][] = [
  ['CBR (cash balance report)', 'Cash loading register'],
  ['CBR master', 'Cash loading master'],
  ['Full Funding EOD', 'Self Funding EOD'],
  ['Monthly CBR reconciliation', 'Monthly cash loading reconciliation'],
  ['Detailed CBR register', 'Detailed cash loading register'],
]

/** Data separation rule, Full Funding vs Self Funding (§3.2 / §19.1). */
export function SeparationModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      size="lg"
      title="About this register"
      description="Data separation: Full Funding vs Self Funding"
      onClose={onClose}
      footer={
        <Button icon="check" variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <MiniTable heads={['Full Funding model (FFM)', 'Self Funding model (SF)']} rows={SEPARATION.map(([a, b]) => [a, b])} empty="" />
        </div>
        <ul className="list-disc space-y-1 pl-5 text-body text-ink-soft">
          <li>
            The funding model comes from the Site Master (type of site: FFM / SF). A Full Funding ATM can only be used in CBR; a Self
            Funding ATM only in the cash loading register.
          </li>
          <li>
            CBR and cash loading have separate masters, record IDs (CBR-… / CL-…), validations, approvals and reports. Their financial data
            never mixes.
          </li>
          <li>Reports always need a funding model; there is no combined CBR + cash loading total.</li>
        </ul>
      </div>
    </Modal>
  )
}

function summarise(list: CashRecord[]) {
  const by = (s: OpsStatus) => list.filter((r) => r.status === s).length
  const approved = list.filter((r) => r.locked)
  return {
    total: list.length,
    pv: by('Pending Verification'),
    pa: by('Pending Approval'),
    returned: by('Returned for Correction'),
    approved: approved.length,
    rejected: by('Rejected'),
    drafts: by('Draft'),
    approvedAmount: approved.reduce((s, r) => s + r.amount, 0),
    approvedWithdrawal: approved.reduce((s, r) => s + r.cashWithdrawal, 0),
  }
}

/** MIS summary by funding model (§19.1): a model must be chosen — figures are never combined. */
function SummaryModal({ open, initial, onClose }: { open: boolean; initial: CashKind; onClose: () => void }) {
  const [kind, setKind] = useState<CashKind>(initial)
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const s = summarise(kind === 'CBR' ? cbr : cl)
  const m = KIND_META[kind]
  const exportIt = () =>
    downloadCsv(
      `${m.master.toLowerCase().replace(/\s+/g, '-')}-summary-${todayIso()}`,
      [
        'Funding Model',
        'Master',
        'Total Records',
        'Pending Verification',
        'Pending Approval',
        'Returned',
        'Approved & Locked',
        'Rejected',
        `Approved ${m.amountLabel}`,
        'Approved Cash Withdrawal',
      ],
      [
        [
          m.funding,
          m.master,
          String(s.total),
          String(s.pv),
          String(s.pa),
          String(s.returned),
          String(s.approved),
          String(s.rejected),
          String(s.approvedAmount),
          String(s.approvedWithdrawal),
        ],
      ],
    )
  return (
    <Modal
      open={open}
      size="lg"
      title="Summary by funding model"
      description={`Source: ${m.master} only (${m.register}).`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" icon="download" onClick={exportIt}>
            Export CSV
          </Button>
          <Button icon="check" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Funding model" required>
          <Select value={kind} onChange={onSelect((v) => setKind(v as CashKind))}>
            <option value="CBR">Full Funding (CBR master)</option>
            <option value="Cash Loading">Self Funding (cash loading master)</option>
          </Select>
        </Field>
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Total records', value: s.total },
              { label: 'Pending verification / approval', value: `${s.pv} / ${s.pa}` },
              { label: 'Approved and locked', value: s.approved },
              { label: 'Returned / rejected', value: `${s.returned} / ${s.rejected}` },
              { label: `Approved ${m.amountLabel.toLowerCase()}`, value: inr(s.approvedAmount) },
              { label: 'Approved cash withdrawal', value: inr(s.approvedWithdrawal) },
              { label: 'Drafts', value: s.drafts },
            ]}
          />
        </div>
        <Alert tone="info" title="Full Funding and Self Funding never mix">
          The Site Master decides the model (FFM / SF). A Full Funding ATM can only be used in CBR; a Self Funding ATM only in the cash
          loading register. Each has its own master, record IDs (CBR-… / CL-…), approvals, EOD history, monthly reconciliation and reports.
          There is no combined total.
        </Alert>
      </div>
    </Modal>
  )
}
