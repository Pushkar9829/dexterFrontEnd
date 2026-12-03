// Transaction data (`/operations/txn-data`): records and import batches with the same filters, KPI shortcuts,
// bulk verify (maker-checker), edit with reason, return, audit history and CSV export as the current page.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName } from '@/data/workflow'
import { TXN_VERIFICATION, editTxnAsync, exportTxnCsv, fetchTxnDetail, returnTxnAsync, txnLoader, useTxnStore, verifyTxnAsync, type ImportBatch, type TxnInput, type TxnRecord } from '@/data/txnData'
import { Alert, Badge, Button, Card, DataTable, DetailList, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Stat, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { MiniTable, NoAccess, contains, day, inr, onSelect, when } from '../shared'
import { Timeline } from '../kit'
import { RolesModal, useEodRights } from '../eod/common'

const FILTERS = ['tab', 'q', 'ver', 'mode', 'batch', 'from', 'to'] as const
const verTone = (v: string) => (v === 'Verified' ? 'success' : v === 'Returned for Correction' ? 'danger' : 'warning')

export default function TxnList() {
  const { records, batches } = useTxnStore()
  const load = txnLoader.use()
  const role = useRole()
  const rights = useEodRights('Transaction Data')
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [sel, setSel] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [roles, setRoles] = useState(false)
  const [dialog, setDialog] = useState<{ kind: 'edit' | 'return' | 'history'; r: TxnRecord } | null>(null)
  const tab = values.tab === 'batches' ? 'batches' : 'records'
  const rows = useMemo(
    () =>
      records.filter(
        (r) =>
          (!values.ver || r.verification === values.ver) &&
          (!values.mode || r.entryMode === values.mode) &&
          (!values.batch || r.importBatch === values.batch) &&
          (!values.from || r.txnDate >= values.from) &&
          (!values.to || r.txnDate <= values.to) &&
          contains(values.q, r.id, r.atmId, r.siteId, r.franchiseName, r.sourceRef),
      ),
    [records, values.ver, values.mode, values.batch, values.from, values.to, values.q],
  )
  const paged = rows.slice((page - 1) * limit, page * limit)
  // selection belongs to the visible page and filters; it clears when they change
  const viewKey = `${values.ver}|${values.mode}|${values.batch}|${values.from}|${values.to}|${values.q}|${page}|${limit}|${tab}`
  useEffect(() => setSel([]), [viewKey])

  if (!rights.view) return <NoAccess what="transaction data" />
  const pendingOnPage = paged.filter((r) => r.verification === 'Pending Verification').map((r) => r.id)
  const filtered = Boolean(values.q || values.ver || values.mode || values.batch || values.from || values.to)
  const clearAll = () => {
    search.reset()
    update({ q: '', ver: '', mode: '', batch: '', from: '', to: '' })
  }
  const bulkVerify = async () => {
    setBusy(true)
    const res = await verifyTxnAsync(sel).catch(() => null)
    setBusy(false)
    if (!res) return
    // keep only the ids that were not verified, so a retry resends just those
    setSel(res.blocked.filter((id) => sel.includes(id)))
    if (res.blocked.length) toast.info(`${res.done} verified · ${res.blocked.length} blocked by maker-checker (you created or edited them)`)
    else toast.success(`${res.done} record(s) verified`)
  }
  const sum = rows.reduce((s, r) => s + r.amount, 0)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Transaction data"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Transaction data' }]}
        meta={<Badge>{records.length} records</Badge>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportTxnCsv(rows)}>
                Export CSV
              </Button>
            ) : null}
            {rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/txn-data/new')}>
                New entry / import
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">
        Entered, imported or updated only by CRM executives or authorised users. Franchises see their own mapped sites read-only in the mobile app.
      </p>
      {!rights.create && !rights.edit ? (
        <Alert tone="info" className="mb-3 shrink-0">
          View and analyse access only for your role ({role}).
        </Alert>
      ) : null}

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Records (filtered)" value={rows.length.toLocaleString('en-IN')} />
        <Stat label="Transactions" value={rows.reduce((s, r) => s + r.txnCount, 0).toLocaleString('en-IN')} />
        <Stat label="Amount" value={inr(sum)} />
        {(['Pending Verification', 'Returned for Correction'] as const).map((v) => (
          <button key={v} type="button" className="rounded-lg text-left hover:shadow-card" aria-pressed={values.ver === v} onClick={() => update({ tab: '', ver: v })}>
            <Stat label={v === 'Pending Verification' ? 'Pending verification' : 'Returned'} value={records.filter((r) => r.verification === v).length} className={values.ver === v ? 'border-brand-500' : ''} />
          </button>
        ))}
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={tab}
            onChange={(v: string) => update({ tab: v === 'records' ? '' : v })}
            tabs={[
              { value: 'records', label: 'Transaction records', count: rows.length },
              { value: 'batches', label: 'Import batches', count: batches.length },
            ]}
          />
        </div>
        {load.error ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void txnLoader.reload()}>Retry</Button>}>
            Could not load transaction data: {load.error}
          </Alert>
        ) : null}

        {tab === 'records' ? (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Record ID, ATM, site, franchise, source" aria-label="Search records" />
              <Select className="w-48!" value={values.ver} onChange={onSelect((ver) => update({ ver }))} aria-label="Verification">
                <option value="">All verification</option>
                {TXN_VERIFICATION.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
              <Select className="w-36!" value={values.mode} onChange={onSelect((mode) => update({ mode }))} aria-label="Entry mode">
                <option value="">All entry modes</option>
                <option>Manual</option>
                <option>Import</option>
              </Select>
              <Select className="w-40!" value={values.batch} onChange={onSelect((batch) => update({ batch }))} aria-label="Import batch">
                <option value="">All batches</option>
                {batches.map((b) => (
                  <option key={b.id}>{b.id}</option>
                ))}
              </Select>
              <span className="flex flex-wrap items-center gap-1.5">
                <Input type="date" className="w-36!" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="From date" />
                <span className="text-muted">–</span>
                <Input type="date" className="w-36!" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="To date" />
              </span>
              {filtered ? (
                <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
                  Clear
                </Button>
              ) : null}
              {rights.verify ? (
                <Button size="sm" className="ml-auto" icon="check" loading={busy} disabled={!sel.length} onClick={() => void bulkVerify()}>
                  Verify selected ({sel.length})
                </Button>
              ) : null}
            </div>
            {load.error && !records.length ? (
              <ErrorState message={load.error} onRetry={() => void txnLoader.reload()} />
            ) : (
              <DataTable
                loading={load.loading && !records.length}
                rows={paged}
                rowKey={(r: TxnRecord) => r.id}
                minWidth={1300}
                empty={<EmptyState icon={filtered ? 'search' : 'database'} title={filtered ? 'No matching records' : 'No transaction data'} description={filtered ? 'Try another search or filter.' : 'Entered and imported records show up here.'} />}
                columns={[
                  ...(rights.verify
                    ? [
                        {
                          key: 'sel',
                          header: (
                            <input
                              type="checkbox"
                              aria-label="Select page"
                              checked={pendingOnPage.length > 0 && pendingOnPage.every((id) => sel.includes(id))}
                              onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...pendingOnPage])] : sel.filter((id) => !pendingOnPage.includes(id)))}
                            />
                          ),
                          cell: (r: TxnRecord) =>
                            r.verification === 'Pending Verification' ? (
                              <input type="checkbox" aria-label={`Select ${r.id}`} checked={sel.includes(r.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} />
                            ) : null,
                        },
                      ]
                    : []),
                  { key: 'id', header: 'Record', cell: (r: TxnRecord) => <span className="font-medium text-ink">{r.id}</span> },
                  { key: 'date', header: 'Date', cell: (r: TxnRecord) => <span className="whitespace-nowrap">{day(r.txnDate)}</span> },
                  { key: 'atm', header: 'ATM / site', cell: (r: TxnRecord) => <span className="block"><span className="block">{r.atmId}</span><span className="block text-[11px] text-muted">{r.siteId}</span></span> },
                  { key: 'fr', header: 'Franchise', cell: (r: TxnRecord) => <span className="block max-w-[12rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
                  { key: 'cnt', header: 'Txn count', align: 'right', cell: (r: TxnRecord) => <span className="tabular-nums">{r.txnCount.toLocaleString('en-IN')}</span> },
                  { key: 'wd', header: 'W / D', align: 'right', cell: (r: TxnRecord) => <span className="tabular-nums">{r.withdrawalCount} / {r.depositCount}</span> },
                  { key: 'amt', header: 'Amount', align: 'right', cell: (r: TxnRecord) => <span className="tabular-nums">{inr(r.amount)}</span> },
                  { key: 'src', header: 'Source / batch', cell: (r: TxnRecord) => <span className="block max-w-[200px]"><span className="block truncate" title={r.sourceRef}>{r.sourceRef}</span><span className="block text-[11px] text-muted">{r.importBatch ?? r.entryMode}</span></span> },
                  { key: 'ver', header: 'Verification', cell: (r: TxnRecord) => <span className="block"><Badge tone={verTone(r.verification)} dot>{r.verification}</Badge>{r.verifiedBy ? <span className="block text-[11px] text-muted">{r.verifiedBy}</span> : null}</span> },
                  { key: 'cr', header: 'Created', cell: (r: TxnRecord) => <span className="block"><span className="block">{r.trail.createdBy}</span><span className="block text-[11px] whitespace-nowrap text-muted">{when(r.trail.createdAt)}</span></span> },
                  {
                    key: 'act',
                    header: '',
                    cell: (r: TxnRecord) => (
                      <span className="flex justify-end gap-1">
                        {rights.edit ? <Button size="sm" variant="secondary" icon="edit" onClick={() => setDialog({ kind: 'edit', r })}>Edit</Button> : null}
                        {rights.verify && r.verification === 'Pending Verification' ? (
                          <Button size="sm" variant="ghost" disabled={r.trail.createdBy === actorName()} title={r.trail.createdBy === actorName() ? 'You created this record' : undefined} onClick={() => setDialog({ kind: 'return', r })}>
                            Return
                          </Button>
                        ) : null}
                        <Button size="sm" variant="ghost" icon="history" aria-label="Audit history" onClick={() => setDialog({ kind: 'history', r })} />
                      </span>
                    ),
                  },
                ]}
              />
            )}
            {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
          </>
        ) : (
          <DataTable
            rows={batches}
            rowKey={(b: ImportBatch) => b.id}
            minWidth={1000}
            empty={<EmptyState icon="file" title="No import batches" description="Each imported file becomes a batch with its accepted and rejected rows." />}
            columns={[
              { key: 'id', header: 'Batch', cell: (b: ImportBatch) => <span className="font-medium">{b.id}</span> },
              { key: 'file', header: 'File', cell: (b: ImportBatch) => b.fileName },
              { key: 'by', header: 'Imported', cell: (b: ImportBatch) => <span className="block"><span className="block">{b.by}</span><span className="block text-[11px] text-muted">{when(b.at)}</span></span> },
              { key: 'tot', header: 'Rows', align: 'right', cell: (b: ImportBatch) => b.total },
              { key: 'acc', header: 'Accepted', align: 'right', cell: (b: ImportBatch) => <span className="text-success-700">{b.accepted}</span> },
              { key: 'rej', header: 'Rejected', align: 'right', cell: (b: ImportBatch) => <span className={b.rejected ? 'text-danger-700' : ''}>{b.rejected}</span> },
              { key: 'err', header: 'Errors', cell: (b: ImportBatch) => <span className="block max-w-[340px] text-[11px] whitespace-normal text-muted">{b.errors.join(' · ') || '—'}</span> },
              { key: 'act', header: '', cell: (b: ImportBatch) => <Button size="sm" variant="secondary" onClick={() => update({ tab: '', batch: b.id })}>View rows</Button> },
            ]}
          />
        )}
      </Card>

      <RolesModal open={roles} modules={['Transaction Data']} onClose={() => setRoles(false)} />
      {dialog?.kind === 'edit' ? <EditModal key={`e-${dialog.r.id}`} r={dialog.r} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'return' ? <ReturnModal key={`r-${dialog.r.id}`} r={dialog.r} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'history' ? <HistoryModal key={`h-${dialog.r.id}`} r={dialog.r} onClose={() => setDialog(null)} /> : null}
    </div>
  )
}

function EditModal({ r, onClose }: { r: TxnRecord; onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<TxnInput>({ atmOrSite: r.atmId, txnDate: r.txnDate, txnCount: String(r.txnCount), amount: String(r.amount), withdrawalCount: String(r.withdrawalCount), depositCount: String(r.depositCount), sourceRef: r.sourceRef })
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof TxnInput) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))
  const save = async () => {
    setBusy(true)
    const res = await editTxnAsync(r.id, f, reason)
    setBusy(false)
    if (res.error) return setErrors(res.error)
    toast.success(`${r.id} updated${r.verification === 'Verified' ? '. It goes back for verification.' : ''}`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title={`Edit ${r.id}`}
      description={`${r.atmId} · ${r.franchiseName}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Save changes</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Transaction date" error={errors.txnDate}>
          <Input type="date" value={f.txnDate} onChange={set('txnDate')} invalid={!!errors.txnDate} />
        </Field>
        <Field label="Transaction count" error={errors.txnCount}>
          <Input type="number" value={f.txnCount} onChange={set('txnCount')} invalid={!!errors.txnCount} />
        </Field>
        <Field label="Withdrawal count" error={errors.withdrawalCount}>
          <Input type="number" value={f.withdrawalCount} onChange={set('withdrawalCount')} invalid={!!errors.withdrawalCount} />
        </Field>
        <Field label="Deposit count" error={errors.depositCount}>
          <Input type="number" value={f.depositCount} onChange={set('depositCount')} invalid={!!errors.depositCount} />
        </Field>
        <Field label="Amount (₹)" error={errors.amount}>
          <Input type="number" value={f.amount} onChange={set('amount')} invalid={!!errors.amount} />
        </Field>
        <Field label="Source file / reference" error={errors.sourceRef}>
          <Input value={f.sourceRef} onChange={set('sourceRef')} invalid={!!errors.sourceRef} />
        </Field>
        <Field label="Modification reason" required error={errors.reason} className="sm:col-span-2">
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} invalid={!!errors.reason} />
        </Field>
      </div>
      {r.verification === 'Verified' ? <Alert tone="warning" className="mt-3">This record is verified. Editing keeps the old value in the audit history and sends it back for verification.</Alert> : null}
      {errors.form ? <Alert tone="error" className="mt-3">{errors.form}</Alert> : null}
    </Modal>
  )
}

function ReturnModal({ r, onClose }: { r: TxnRecord; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e = await returnTxnAsync(r.id, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${r.id} returned for correction`)
    onClose()
  }
  return (
    <Modal
      open
      title={`Return ${r.id}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Return</Button>
        </>
      }
    >
      <Field label="Reason" required>
        <Textarea rows={3} value={reason} onChange={onSelect(setReason)} autoFocus />
      </Field>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}

function HistoryModal({ r: initial, onClose }: { r: TxnRecord; onClose: () => void }) {
  // API mode: list rows omit history / versions, so fetch the full record
  const [r, setR] = useState(initial)
  useEffect(() => {
    if (apiEnabled) void fetchTxnDetail(initial.id).then((x) => x && setR(x)).catch(() => undefined)
  }, [initial.id])
  return (
    <Modal open size="xl" title={`Audit history · ${r.id}`} description={`${r.atmId} · ${day(r.txnDate)}`} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Created by', value: `${r.trail.createdBy} · ${when(r.trail.createdAt)}` },
              { label: 'Mode', value: r.entryMode },
              { label: 'Import batch', value: r.importBatch ?? '—' },
              { label: 'Verification', value: r.verification },
              { label: 'Verified by', value: r.verifiedBy ? `${r.verifiedBy} · ${when(r.verifiedAt)}` : '—' },
              { label: 'Return reason', value: r.returnReason ?? '—' },
            ]}
          />
        </div>
        {r.trail.modifications.length ? (
          <div className="overflow-hidden rounded-lg border border-line">
            <p className="border-b border-line px-4 py-2 text-[13px] font-medium">Modifications (old → new)</p>
            <MiniTable heads={['When', 'By', 'Field', 'Old', 'New', 'Reason']} rows={r.trail.modifications.map((m) => [when(m.at), m.by, m.field, m.oldValue, m.newValue, m.reason])} empty="" />
          </div>
        ) : null}
        <Timeline items={r.history} />
      </div>
    </Modal>
  )
}
