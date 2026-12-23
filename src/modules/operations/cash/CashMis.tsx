import { clBalance, type CashKind, type CashRecord } from '@/data/cbr'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { Select } from '@/ds/ui'
import { MisReport, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { masterOf } from '../cbr/cashRows'
import { StatusPill, statusLabel } from '../shared'
import { BOX_TYPES, rowTotalOrNull, useCashExtras } from './extras'

// The three cash reports of MIS & Reports (client 23.12.2026): CBR HAMP and Cash replenishment (CBR) read the CBR master,
// Cash loading register the Cash Loading master. Every entry with its cash details, upper box, documents, checks and
// approval. View only; a row opens the entry's own record. Money figures of Analytics leave out drafts and rejected
// entries: no cash was loaded for those.

const real = (r: CashRecord) => r.status !== 'Draft' && r.status !== 'Rejected'

export default function CashMis({
  kind,
  title,
  info,
  file,
  onOpen,
  onKind,
}: {
  kind: CashKind
  title: string
  info: string
  file: string
  onOpen: (id: string) => void
  /** set when the report can switch between the two masters */
  onKind?: (kind: CashKind) => void
}) {
  const master = masterOf(kind)
  const list = master.store.use()
  const state = master.loader.use()
  const extras = useCashExtras(kind)
  const isCl = kind === 'Cash Loading'
  const x = (r: CashRecord) => extras[r.id]
  const grid = (r: CashRecord, key: string) => rowTotalOrNull(x(r)?.cashDetails, key)
  const opening = (r: CashRecord) => grid(r, 'opening') ?? x(r)?.boxOpeningBalance ?? (isCl ? r.openingBalance : null)
  const closing = (r: CashRecord) => grid(r, 'closing') ?? x(r)?.closingBalance ?? null
  const loaded = (r: CashRecord) => grid(r, isCl ? 'loading' : 'replenishment') ?? r.amount
  const only = (f: (r: CashRecord) => number | null) => (r: CashRecord) => (real(r) ? f(r) : null)
  const cash = (header: string, f: (r: CashRecord) => number | null | undefined): MisColumn<CashRecord> => ({
    header,
    align: 'right',
    text: (r) => money(f(r)),
  })
  const status = (r: CashRecord) => statusLabel(r.status)
  const difference = (r: CashRecord) =>
    grid(r, 'shortage') ? 'Shortage' : grid(r, 'overage') ? 'Overage' : x(r)?.cashDetails ? 'No difference' : null

  /** The register's columns first, under their own names and order, then the rest of the entry. */
  const columns: MisColumn<CashRecord>[] = [
    { header: 'Date', text: (r) => onDay(r.date) },
    { header: 'ATM ID', text: (r) => r.atmId },
    { header: isCl ? 'Franchise' : 'MF Name', text: (r) => r.franchiseName, wide: true },
    ...(isCl
      ? [{ header: 'Vault Open', text: (r: CashRecord) => x(r)?.eodTime ?? '' }]
      : [
          { header: 'Indent No', text: (r: CashRecord) => x(r)?.withdrawalIndent ?? '' },
          { header: 'EOD Time', text: (r: CashRecord) => x(r)?.eodTime ?? '' },
        ]),
    cash('Opening Balance', opening),
    cash(isCl ? 'Dispensed' : 'Dispense', (r) => grid(r, 'dispensed')),
    cash('Purge Bin', (r) => grid(r, 'purge')),
    cash('Overage', (r) => grid(r, 'overage')),
    cash('Shortage', (r) => grid(r, 'shortage')),
    cash('Physical Cash', (r) => grid(r, 'physical')),
    cash('Loading', loaded),
    cash('Closing Balance', closing),
    ...(isCl
      ? [cash('Counter', (r) => grid(r, 'switch')), { header: 'Remarks', text: (r: CashRecord) => r.remarks, wide: true }]
      : [{ header: 'Remarks', text: (r: CashRecord) => r.remarks, wide: true }, cash('Switch Balance', (r) => grid(r, 'switch'))]),
    { header: 'Status', text: status, cell: (r) => <StatusPill status={r.status} locked={r.locked} /> },
    { header: 'Record ID', text: (r) => r.id },
    { header: 'Site ID', text: (r) => r.siteId },
    { header: 'Franchise ID', text: (r) => r.frId },
    { header: 'ATM location', text: (r) => r.atmLocation, wide: true },
    { header: 'Bank', text: (r) => r.bank, wide: true },
    { header: 'WLA account', text: (r) => r.wlaAccount, wide: true },
    { header: 'Settlement', text: (r) => r.settlementExercise, wide: true },
    { header: 'Site type', text: (r) => r.siteType },
    { header: 'Funding model', text: (r) => r.fundingModel },
    { header: 'Form', text: (r) => r.formName, wide: true },
    { header: 'Last date', text: (r) => onDay(r.lastDate) },
    { header: 'CRA name', text: (r) => x(r)?.craName ?? '' },
    ...(isCl ? [{ header: 'Withdrawal indent', text: (r: CashRecord) => x(r)?.withdrawalIndent ?? '' }] : []),
    cash('Daily indent', (r) => r.dailyIndent),
    cash('Cash withdrawal', (r) => r.cashWithdrawal),
    ...(isCl ? [cash('Balance (provisional)', (r) => clBalance(r))] : []),
    cash('Cash in cassettes', (r) => grid(r, 'cassettes')),
    {
      header: 'Last day TXN count',
      align: 'right',
      text: (r) => {
        const n = x(r)?.lastDayTxnCount
        return n == null ? '' : count(n)
      },
    },
    cash('Last day TXN amount', (r) => x(r)?.lastDayTxnAmount),
    { header: 'Upper box type', text: (r) => BOX_TYPES.find((b) => b.value === x(r)?.boxType)?.label ?? '' },
    cash('Upper box opening', (r) => x(r)?.boxOpeningBalance),
    cash('Given settlement', (r) => x(r)?.givenSettlement),
    cash('Upper box closing', (r) => x(r)?.closingBalance),
    { header: 'Documents', text: (r) => r.documents.map((d) => d.name).join(', '), wide: true },
    { header: 'Channel', text: (r) => r.channel },
    { header: 'Created by', text: (r) => r.trail.createdBy },
    { header: 'Created on', text: (r) => at(r.trail.createdAt) },
    { header: 'Submitted by', text: (r) => r.trail.submittedBy ?? '' },
    { header: 'Submitted on', text: (r) => at(r.trail.submittedAt) },
    { header: 'Acknowledged by', text: (r) => r.trail.acknowledgement?.by ?? '' },
    { header: 'Acknowledged on', text: (r) => at(r.trail.acknowledgement?.at) },
    { header: 'Indent confirmed by', text: (r) => r.indentConfirmation?.by ?? '' },
    { header: 'Indent confirmed on', text: (r) => at(r.indentConfirmation?.at) },
    cash('Indent confirmed', (r) => r.indentConfirmation?.amount),
    { header: 'Verified by', text: (r) => r.trail.verifiedBy ?? '' },
    { header: 'Verified on', text: (r) => at(r.trail.verifiedAt) },
    { header: 'Approved by', text: (r) => r.trail.approvedBy ?? '' },
    { header: 'Approved on', text: (r) => at(r.trail.approvedAt) },
    { header: 'Returned by', text: (r) => r.trail.returnedBy ?? '' },
    { header: 'Return reason', text: (r) => r.trail.returnReason ?? '', wide: true },
    { header: 'Reject reason', text: (r) => r.rejectReason ?? '', wide: true },
    { header: 'Corrections', align: 'right', text: (r) => count(r.trail.modifications.length) },
  ]
  return (
    <MisReport
      title={title}
      info={info}
      file={file}
      noun={['entry', 'entries']}
      load={{
        data: state.loading && !list.length ? null : [...list].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
        error: list.length ? null : state.error,
        loading: state.loading,
        reload: () => void master.loader.reload(),
      }}
      view={
        onKind ? (
          <Select
            className="w-48! shrink-0"
            value={kind}
            onChange={(e: { target: { value: string } }) => onKind(e.target.value as CashKind)}
            aria-label="Data"
          >
            <option value="CBR">CBR (Full Funding)</option>
            <option value="Cash Loading">Cash loading (Self Funding)</option>
          </Select>
        ) : null
      }
      columns={columns}
      canExport
      rowKey={(r) => r.id}
      onOpen={(r) => onOpen(r.id)}
      date={(r) => r.date}
      dateLabel="Date"
      sum={only(loaded)}
      trend="Cash loaded"
      search={(r) => [r.id, r.atmId, r.siteId, r.franchiseName, r.frId, r.date]}
      searchHint="Search ATM, site, franchise or record"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: status, bar: true },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'mf', label: isCl ? 'Franchise' : 'MF Name', any: 'All', of: (r) => r.franchiseName },
        { key: 'difference', label: 'Cash difference', any: 'All', of: difference },
        { key: 'cra', label: 'CRA name', any: 'Any CRA', of: (r) => x(r)?.craName },
        { key: 'bank', label: 'Bank', any: 'Any bank', of: (r) => r.bank },
        { key: 'channel', label: 'Channel', any: 'Any channel', of: (r) => r.channel },
      ]}
      facts={(rows) => {
        const done = rows.filter((r) => r.locked).length
        return [
          { label: 'Entries', value: count(rows.length), icon: 'listChecks' },
          { label: 'Cash loaded', value: totalOf(rows, only(loaded)), icon: 'banknote', hint: 'Without drafts and rejected' },
          {
            label: 'Dispensed',
            value: totalOf(
              rows,
              only((r) => grid(r, 'dispensed')),
            ),
            icon: 'wallet',
          },
          {
            label: 'Shortage',
            value: totalOf(
              rows,
              only((r) => grid(r, 'shortage')),
            ),
            icon: 'alertTriangle',
            tone: 'warning',
          },
          {
            label: 'Overage',
            value: totalOf(
              rows,
              only((r) => grid(r, 'overage')),
            ),
            icon: 'trendingUp',
          },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
          { label: 'Approved', value: `${percent(done, rows.length)}%`, icon: 'checkCircle', hint: `${count(done)} approved and locked` },
          {
            label: 'Awaiting check',
            value: countOf(rows, (r) => r.status === 'Pending Verification' || r.status === 'Pending Approval'),
            icon: 'clock',
          },
          { label: 'Without documents', value: countOf(rows, (r) => !r.documents.length), icon: 'file' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: status, pick: 'status' },
        { title: 'By cash difference', icon: 'alertCircle', by: difference, pick: 'difference' },
        { title: 'Cash loaded by ATM', icon: 'atm', by: (r) => r.atmId, sum: only(loaded), pick: 'atm' },
        { title: `Cash loaded by ${isCl ? 'franchise' : 'MF'}`, icon: 'users', by: (r) => r.franchiseName, sum: only(loaded), pick: 'mf' },
        { title: 'Shortage by ATM', icon: 'alertTriangle', by: (r) => r.atmId, sum: only((r) => grid(r, 'shortage')), pick: 'atm' },
        { title: 'Overage by ATM', icon: 'trendingUp', by: (r) => r.atmId, sum: only((r) => grid(r, 'overage')), pick: 'atm' },
        { title: 'Cash loaded by bank', icon: 'building', by: (r) => r.bank, sum: only(loaded), pick: 'bank' },
        { title: 'By CRA', icon: 'truck', by: (r) => x(r)?.craName, pick: 'cra' },
      ]}
    />
  )
}
