// Transaction data (`/operations/transaction-data`): records and import batches with the same filters, KPI shortcuts,
// bulk verify (maker-checker), edit with reason, return, audit history and CSV export as the current page.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName } from '@/data/workflow'
import {
  TXN_SPLIT,
  TXN_VERIFICATION,
  editTxnAsync,
  hasSplitInput,
  splitTotals,
  exportTxnCsv,
  fetchTxnDetail,
  returnTxnAsync,
  txnLoader,
  useTxnStore,
  verifyTxnAsync,
  type ImportBatch,
  type TxnInput,
  type TxnRecord,
} from '@/data/txnData'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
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
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { MiniTable, NoAccess, contains, day, inr, onSelect, when } from '../shared'
import { RolesModal, useEodRights } from '../eod/common'
import TxnWeekly from './TxnWeekly'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'

const FILTERS = ['tab', 'q', 'ver', 'mode', 'batch', 'from', 'to', 'ws', 'we'] as const
/** Week end = week start + 6 days (the weekly TXNs report, Sumit 8d8afe2). */
const plus6 = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 6 * 86400_000).toISOString().slice(0, 10)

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
  // client 13.12.2026: Sumit's weekly report is the first view
  const tab = values.tab === 'batches' ? 'batches' : values.tab === 'records' ? 'records' : 'weekly'
  const rows = useMemo(
    () =>
      records.filter(
        (r) =>
          (!values.ver || r.verification === values.ver) &&
          (!values.mode || r.entryMode === values.mode) &&
          (!values.batch || r.importBatch === values.batch) &&
          (!values.from || r.txnDate >= values.from) &&
          (!values.to || r.txnDate <= values.to) &&
          (!values.ws || r.txnDate >= values.ws) &&
          (!values.we || r.txnDate <= values.we) &&
          contains(values.q, r.id, r.atmId, r.siteId, r.franchiseName, r.sourceRef),
      ),
    [records, values.ver, values.mode, values.batch, values.from, values.to, values.ws, values.we, values.q],
  )
  const paged = rows.slice((page - 1) * limit, page * limit)
  // selection belongs to the visible page and filters; it clears when they change
  const viewKey = `${values.ver}|${values.mode}|${values.batch}|${values.from}|${values.to}|${values.ws}|${values.we}|${values.q}|${page}|${limit}|${tab}`
  useEffect(() => setSel([]), [viewKey])

  if (!rights.view) return <NoAccess what="transaction data" />
  const pendingOnPage = paged.filter((r) => r.verification === 'Pending Verification').map((r) => r.id)
  const filtered = Boolean(values.q || values.ver || values.mode || values.batch || values.from || values.to || values.ws || values.we)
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
  const pendingAll = records.filter((r) => r.verification === 'Pending Verification').length
  const returnedAll = records.filter((r) => r.verification === 'Returned for Correction').length
  const moreActive = [values.batch, values.from || values.to, values.ws || values.we].filter(Boolean).length

  const viewSelect = (
    <Select className="w-48! shrink-0" value={tab} onChange={onSelect((v) => update({ tab: v === 'weekly' ? '' : v }))} aria-label="View">
      <option value="weekly">Weekly report</option>
      <option value="records">Transaction records ({rows.length})</option>
      <option value="batches">Import batches ({batches.length})</option>
    </Select>
  )
  const exportButton = rights.export ? (
    <Button variant="secondary" size="sm" className="shrink-0" icon="download" disabled={!rows.length} onClick={() => exportTxnCsv(rows)}>
      Export CSV
    </Button>
  ) : null

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info={`Daily TXN data is entered by the franchise in the mobile app (own sites) or by a CRM executive; imports, edits and verification by CRM executives or authorised users.${!rights.create && !rights.edit ? ` View and analyse access only for your role (${role}).` : ''}`}
        title="Transaction data"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Transaction data' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span
              title={`Filtered: ${rows.length.toLocaleString('en-IN')} records · ${rows.reduce((s, r) => s + r.txnCount, 0).toLocaleString('en-IN')} transactions · ${inr(sum)}`}
            >
              <Badge tone="brand">
                {rows.reduce((s, r) => s + r.txnCount, 0).toLocaleString('en-IN')} txns · {inr(sum)}
              </Badge>
            </span>
            {pendingAll ? <Badge tone="warning">{pendingAll} pending verification</Badge> : null}
            {returnedAll ? <Badge tone="danger">{returnedAll} returned</Badge> : null}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void txnLoader.reload()}>
              Refresh
            </Button>
            {rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/transaction-data/new')}>
                New entry / import
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        {tab === 'weekly' ? null : (
          <ListBar
            count={tab === 'records' ? rows.length : tab === 'batches' ? batches.length : undefined}
            noun={tab === 'records' ? ['record', 'records'] : ['batch', 'batches']}
            view={viewSelect}
            search={
              tab === 'records'
                ? {
                    value: search.draft,
                    onChange: search.onChange,
                    placeholder: 'Search record ID, ATM, site, franchise, source',
                    label: 'Search records',
                  }
                : undefined
            }
          >
            {tab === 'records' ? (
              <>
                <FiltersButton
                  count={moreActive + (values.mode ? 1 : 0) + (values.ver ? 1 : 0)}
                  onReset={() => update({ ver: '', mode: '', batch: '', from: '', to: '', ws: '', we: '' })}
                >
                  <FilterField label="Verification">
                    <Select value={values.ver} onChange={onSelect((ver) => update({ ver }))} aria-label="Verification">
                      <option value="">All verification ({records.length})</option>
                      {TXN_VERIFICATION.map((v) => (
                        <option key={v} value={v}>
                          {v} ({records.filter((r) => r.verification === v).length})
                        </option>
                      ))}
                    </Select>
                  </FilterField>
                  <FilterField label="Entry mode">
                    <Select value={values.mode} onChange={onSelect((mode) => update({ mode }))} aria-label="Entry mode">
                      <option value="">All entry modes</option>
                      <option>Manual</option>
                      <option>Import</option>
                    </Select>
                  </FilterField>
                  <FilterField label="Import batch">
                    <Select value={values.batch} onChange={onSelect((batch) => update({ batch }))} aria-label="Import batch">
                      <option value="">All batches</option>
                      {batches.map((b) => (
                        <option key={b.id}>{b.id}</option>
                      ))}
                    </Select>
                  </FilterField>
                  <FilterField label="Week Start Date">
                    <Input
                      type="date"
                      value={values.ws}
                      max={values.we || undefined}
                      onChange={onSelect((ws) => update(ws ? { ws, we: values.we && values.we >= ws ? values.we : plus6(ws) } : { ws }))}
                      aria-label="Week Start Date"
                    />
                  </FilterField>
                  <FilterField label="Week End Date">
                    <Input
                      type="date"
                      value={values.we}
                      min={values.ws || undefined}
                      onChange={onSelect((we) => update({ we }))}
                      aria-label="Week End Date"
                    />
                  </FilterField>
                  <FilterField label="Transaction date">
                    <span className="flex items-center gap-1.5">
                      <Input
                        type="date"
                        className="min-w-0 flex-1"
                        value={values.from}
                        max={values.to || undefined}
                        onChange={onSelect((from) => update({ from }))}
                        aria-label="From date"
                      />
                      <span className="text-muted">–</span>
                      <Input
                        type="date"
                        className="min-w-0 flex-1"
                        value={values.to}
                        min={values.from || undefined}
                        onChange={onSelect((to) => update({ to }))}
                        aria-label="To date"
                      />
                    </span>
                  </FilterField>
                </FiltersButton>
                {rights.verify ? (
                  <Button
                    size="sm"
                    variant="success-outline"
                    className="shrink-0"
                    icon="check"
                    loading={busy}
                    disabled={!sel.length}
                    onClick={() => void bulkVerify()}
                  >
                    Verify selected ({sel.length})
                  </Button>
                ) : null}
              </>
            ) : null}
            {exportButton}
          </ListBar>
        )}
        {load.error ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void txnLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load transaction data: {load.error}
          </Alert>
        ) : null}

        {tab === 'weekly' ? (
          <TxnWeekly records={records} view={viewSelect} exportButton={exportButton} />
        ) : tab === 'records' ? (
          <>
            {load.error && !records.length ? (
              <ErrorState message={load.error} onRetry={() => void txnLoader.reload()} />
            ) : (
              <DataTable
                numberFrom={(page - 1) * limit}
                loading={load.loading && !records.length}
                rows={paged}
                rowKey={(r: TxnRecord) => r.id}
                minWidth={1500}
                empty={
                  <EmptyState
                    icon={filtered ? 'search' : 'database'}
                    title={filtered ? 'No matching records' : 'No transaction data'}
                    description={filtered ? 'Try another search or filter.' : 'Entered and imported records show up here.'}
                  />
                }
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
                              onChange={(e) =>
                                setSel(
                                  e.target.checked
                                    ? [...new Set([...sel, ...pendingOnPage])]
                                    : sel.filter((id) => !pendingOnPage.includes(id)),
                                )
                              }
                            />
                          ),
                          cell: (r: TxnRecord) =>
                            r.verification === 'Pending Verification' ? (
                              <input
                                type="checkbox"
                                aria-label={`Select ${r.id}`}
                                checked={sel.includes(r.id)}
                                onChange={(e) => setSel((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                              />
                            ) : null,
                        },
                      ]
                    : []),
                  {
                    key: 'id',
                    header: 'Record',
                    cell: (r: TxnRecord) => <span className="font-medium whitespace-nowrap text-ink">{r.id}</span>,
                  },
                  { key: 'date', header: 'Date', cell: (r: TxnRecord) => <span className="whitespace-nowrap">{day(r.txnDate)}</span> },
                  {
                    key: 'atm',
                    header: 'ATM / site',
                    cell: (r: TxnRecord) => (
                      <span className="block whitespace-nowrap">
                        <span className="block">{r.atmId}</span>
                        <span className="block text-caption text-muted">{r.siteId}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'fr',
                    header: 'Franchise',
                    cell: (r: TxnRecord) => (
                      <span className="block max-w-[12rem] truncate" title={r.franchiseName}>
                        {r.franchiseName}
                      </span>
                    ),
                  },
                  {
                    key: 'cnt',
                    header: 'Txn count',
                    align: 'right',
                    cell: (r: TxnRecord) => <span className="whitespace-nowrap tabular-nums">{r.txnCount.toLocaleString('en-IN')}</span>,
                  },
                  {
                    key: 'wd',
                    header: 'W / D',
                    align: 'right',
                    cell: (r: TxnRecord) => (
                      <span className="whitespace-nowrap tabular-nums">
                        {r.withdrawalCount} / {r.depositCount}
                      </span>
                    ),
                  },
                  {
                    key: 'amt',
                    header: 'Amt dispensed',
                    align: 'right',
                    cell: (r: TxnRecord) => <span className="whitespace-nowrap tabular-nums">{inr(r.amount)}</span>,
                  },
                  {
                    key: 'damt',
                    header: 'Amt deposit',
                    align: 'right',
                    cell: (r: TxnRecord) => (
                      <span className="whitespace-nowrap tabular-nums">{r.depositAmount == null ? '—' : inr(r.depositAmount)}</span>
                    ),
                  },
                  {
                    key: 'split',
                    header: 'Card / UPI (W · D)',
                    cell: (r: TxnRecord) =>
                      r.cardWithdrawalCount == null && r.upiWithdrawalCount == null ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <span
                          className="block text-caption whitespace-nowrap tabular-nums"
                          title={`Card: ${r.cardWithdrawalCount ?? 0} withdrawals ${inr(r.cardWithdrawalAmount ?? 0)} · ${r.cardDepositCount ?? 0} deposits ${inr(r.cardDepositAmount ?? 0)}\nUPI: ${r.upiWithdrawalCount ?? 0} withdrawals ${inr(r.upiWithdrawalAmount ?? 0)} · ${r.upiDepositCount ?? 0} deposits ${inr(r.upiDepositAmount ?? 0)}`}
                        >
                          <span className="block">
                            Card {r.cardWithdrawalCount ?? 0} · {r.cardDepositCount ?? 0}
                          </span>
                          <span className="block text-muted">
                            UPI {r.upiWithdrawalCount ?? 0} · {r.upiDepositCount ?? 0}
                          </span>
                        </span>
                      ),
                  },
                  {
                    key: 'src',
                    header: 'Source / batch',
                    cell: (r: TxnRecord) => (
                      <span className="block max-w-[200px]">
                        <span className="block truncate" title={r.sourceRef}>
                          {r.sourceRef}
                        </span>
                        <span className="block text-caption whitespace-nowrap text-muted">{r.importBatch ?? r.entryMode}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'ver',
                    header: 'Verification',
                    cell: (r: TxnRecord) => (
                      <span className="block whitespace-nowrap">
                        <StatusBadge value={r.verification} />
                        {r.verifiedBy ? <span className="block text-caption text-muted">{r.verifiedBy}</span> : null}
                      </span>
                    ),
                  },
                  {
                    key: 'cr',
                    header: 'Created',
                    cell: (r: TxnRecord) => (
                      <span className="block">
                        <span className="block whitespace-nowrap">{r.trail.createdBy}</span>
                        <span className="block text-caption whitespace-nowrap text-muted">{when(r.trail.createdAt)}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'act',
                    header: 'Actions',
                    ...PIN_ACTIONS,
                    cell: (r: TxnRecord) => (
                      <span className="flex gap-1 whitespace-nowrap">
                        {rights.edit ? (
                          <Button size="sm" icon="edit" onClick={() => setDialog({ kind: 'edit', r })} variant="edit-outline">
                            Edit
                          </Button>
                        ) : null}
                        {rights.verify && r.verification === 'Pending Verification' ? (
                          <Button
                            size="sm"
                            icon="arrowLeft"
                            disabled={r.trail.createdBy === actorName()}
                            title={r.trail.createdBy === actorName() ? 'You created this record' : undefined}
                            onClick={() => setDialog({ kind: 'return', r })}
                            variant="edit-outline"
                          >
                            Return
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="brand-outline"
                          icon="history"
                          aria-label="Audit history"
                          onClick={() => setDialog({ kind: 'history', r })}
                        >
                          History
                        </Button>
                      </span>
                    ),
                  },
                ]}
              />
            )}
            {rows.length ? (
              <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </>
        ) : (
          <DataTable
            rows={batches}
            rowKey={(b: ImportBatch) => b.id}
            minWidth={1000}
            empty={
              <EmptyState
                icon="file"
                title="No import batches"
                description="Each imported file becomes a batch with its accepted and rejected rows."
              />
            }
            columns={[
              { key: 'id', header: 'Batch', cell: (b: ImportBatch) => <span className="font-medium whitespace-nowrap">{b.id}</span> },
              {
                key: 'file',
                header: 'File',
                cell: (b: ImportBatch) => (
                  <span className="block max-w-56 truncate" title={b.fileName}>
                    {b.fileName}
                  </span>
                ),
              },
              {
                key: 'by',
                header: 'Imported',
                cell: (b: ImportBatch) => (
                  <span className="block">
                    <span className="block">{b.by}</span>
                    <span className="block text-caption whitespace-nowrap text-muted">{when(b.at)}</span>
                  </span>
                ),
              },
              { key: 'tot', header: 'Rows', align: 'right', cell: (b: ImportBatch) => b.total },
              {
                key: 'acc',
                header: 'Accepted',
                align: 'right',
                cell: (b: ImportBatch) => <span className="text-success-700">{b.accepted}</span>,
              },
              {
                key: 'rej',
                header: 'Rejected',
                align: 'right',
                cell: (b: ImportBatch) => <span className={b.rejected ? 'text-danger-700' : ''}>{b.rejected}</span>,
              },
              {
                key: 'err',
                header: 'Errors',
                cell: (b: ImportBatch) => (
                  <span className="block max-w-[340px] truncate text-caption text-muted" title={b.errors.join(' · ') || undefined}>
                    {b.errors.join(' · ') || '—'}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (b: ImportBatch) => (
                  <Button size="sm" variant="brand-outline" icon="eye" onClick={() => update({ tab: 'records', batch: b.id })}>
                    View rows
                  </Button>
                ),
              },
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
  const [f, setF] = useState<TxnInput>({
    atmOrSite: r.atmId,
    txnDate: r.txnDate,
    txnCount: String(r.txnCount),
    amount: String(r.amount),
    withdrawalCount: String(r.withdrawalCount),
    depositCount: String(r.depositCount),
    sourceRef: r.sourceRef,
    nonFinancialCount: String(r.nonFinancialCount ?? Math.max(0, r.txnCount - r.withdrawalCount - r.depositCount)),
    ...Object.fromEntries(TXN_SPLIT.filter((x) => r[x.key] != null).map((x) => [x.key, String(r[x.key])])),
  })
  // client UAT 15.12.2026: with a card / UPI breakdown the totals are worked out from it (read-only)
  const split = hasSplitInput(f)
  const t = splitTotals(f)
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
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Transaction date" error={errors.txnDate}>
          <Input type="date" value={f.txnDate} onChange={set('txnDate')} invalid={!!errors.txnDate} />
        </Field>
        <Field label="Total TXNs" error={errors.txnCount} hint={split ? 'Cash + deposit + non-cash count' : undefined}>
          <Input
            type="number"
            value={split ? String(t.txnCount) : f.txnCount}
            disabled={split}
            onChange={set('txnCount')}
            invalid={!!errors.txnCount}
          />
        </Field>
        <Field label="Total Card & UPI Cash Count" error={errors.withdrawalCount}>
          <Input
            type="number"
            value={split ? String(t.withdrawalCount) : f.withdrawalCount}
            disabled={split}
            onChange={set('withdrawalCount')}
            invalid={!!errors.withdrawalCount}
          />
        </Field>
        <Field label="Total Card & UPI Deposit Count" error={errors.depositCount}>
          <Input
            type="number"
            value={split ? String(t.depositCount) : f.depositCount}
            disabled={split}
            onChange={set('depositCount')}
            invalid={!!errors.depositCount}
          />
        </Field>
        <Field label="Total Card & UPI Amt Dispensed (₹)" error={errors.amount}>
          <Input
            type="number"
            value={split ? String(t.amount) : f.amount}
            disabled={split}
            onChange={set('amount')}
            invalid={!!errors.amount}
          />
        </Field>
        <Field label="Total Card & UPI Non Cash Count" error={errors.nonFinancialCount}>
          <Input
            type="number"
            min={0}
            value={f.nonFinancialCount ?? ''}
            onChange={set('nonFinancialCount')}
            invalid={!!errors.nonFinancialCount}
          />
        </Field>
        {split ? (
          <Field label="Total Card & UPI Amt Deposit (₹)">
            <Input type="number" value={String(t.depositAmount)} disabled />
          </Field>
        ) : (
          <span className="hidden sm:block" />
        )}
        <p className="text-label font-semibold text-ink sm:col-span-2">
          Card / UPI breakdown{split ? '' : ' (optional for older records: filling it replaces the totals above)'}
        </p>
        {TXN_SPLIT.map((x) => (
          <Field key={x.key} label={x.money ? `${x.label} (₹)` : x.label} error={errors[x.key]}>
            <Input
              type="number"
              min={0}
              step={x.money ? '0.01' : '1'}
              value={f[x.key] ?? ''}
              onChange={set(x.key)}
              invalid={!!errors[x.key]}
            />
          </Field>
        ))}
        <Field label="Source file / reference" error={errors.sourceRef}>
          <Input value={f.sourceRef} onChange={set('sourceRef')} invalid={!!errors.sourceRef} />
        </Field>
        <Field label="Modification reason" required error={errors.reason} className="sm:col-span-2">
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} invalid={!!errors.reason} />
        </Field>
      </div>
      {r.verification === 'Verified' ? (
        <Alert tone="warning" className="mt-3">
          This record is verified. Editing keeps the old value in the audit history and sends it back for verification.
        </Alert>
      ) : null}
      {errors.form ? (
        <Alert tone="error" className="mt-3">
          {errors.form}
        </Alert>
      ) : null}
    </Modal>
  )
}

function ReturnModal({ r, onClose }: { r: TxnRecord; onClose: () => void }) {
  const toast = useToast()
  return (
    <ReasonDialog
      title={`Return ${r.id}`}
      confirmLabel="Return"
      icon="arrowLeft"
      closeOnSuccess
      onClose={onClose}
      onConfirm={async (reason) => {
        const e = await returnTxnAsync(r.id, reason)
        if (e) throw new Error(e)
        toast.success(`${r.id} returned for correction`)
      }}
    />
  )
}

function HistoryModal({ r: initial, onClose }: { r: TxnRecord; onClose: () => void }) {
  // API mode: list rows omit history / versions, so fetch the full record
  const [r, setR] = useState(initial)
  useEffect(() => {
    if (apiEnabled)
      void fetchTxnDetail(initial.id)
        .then((x) => x && setR(x))
        .catch(() => undefined)
  }, [initial.id])
  return (
    <Modal
      open
      size="xl"
      title={`Audit history · ${r.id}`}
      description={`${r.atmId} · ${day(r.txnDate)}`}
      onClose={onClose}
      footer={
        <Button icon="check" variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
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
            <p className="border-b border-line px-4 py-2 text-body font-medium">Modifications (old → new)</p>
            <MiniTable
              heads={['When', 'By', 'Field', 'Old', 'New', 'Reason']}
              rows={r.trail.modifications.map((m) => [when(m.at), m.by, m.field, m.oldValue, m.newValue, m.reason])}
              empty=""
            />
          </div>
        ) : null}
        <Timeline oldestFirst items={r.history} />
      </div>
    </Modal>
  )
}
