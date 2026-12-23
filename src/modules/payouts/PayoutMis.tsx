// MIS & Reports › Payout report, client 23.12.2026: every payout run and every payment line inside the runs, with the
// amounts, deductions, adjustments, release and bank UTR. View only: nothing is approved or released here.
import { useNavigate, useSearchParams } from 'react-router-dom'
import { StatusBadge } from '@/ds/StatusBadge'
import { Select } from '@/ds/ui'
import { DEDUCTION_LABELS, usePayout, type PayoutBatch, type PayoutLine } from '@/data/payout'
import { monthlyLoader } from '@/data/payoutApi'
import { useCanIn } from '@/lib/guard'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, addUp, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { approvedLike, batchAdj, batchNet, effNet, isLocked, releaseOf, useExt, type MonthlyExt } from './monthly/lib'
import { DED_KEYS } from './overview/compute'
import { monthName } from './shared'

type Set = 'payments' | 'runs'
type Pay = { l: PayoutLine; b?: PayoutBatch; net: number; pay: string; utr: string; utrState: string; paidOn: string; why: string }
/** paise → rupees */
const rs = (p?: number | null) => (p == null ? null : p / 100)
/** counts of the month's transactions, under the run record's names */
const TXN = [
  ['cash', 'Cash TXNs'],
  ['nonCash', 'Non-cash TXNs'],
  ['postCash', 'Post cash TXNs'],
  ['postNonCash', 'Post non-cash TXNs'],
  ['deposit', 'Deposit TXNs'],
] as const

function payOf(l: PayoutLine, b: PayoutBatch | undefined, ext: MonthlyExt): Pay {
  // before approval a line has no release state: the app's "Ready" / "Pending" there is only a default
  const r = b && isLocked(b) ? releaseOf(l, b, ext) : undefined
  return {
    l,
    b,
    net: effNet(l, ext.adjustments),
    pay: r?.pay ?? 'Not approved yet',
    utr: r?.utr ?? l.utr ?? '',
    utrState: r?.pay === 'Released' ? r.utrStatus : '',
    paidOn: r?.paidDate ?? l.paidDate ?? '',
    why: r?.failReason ?? r?.holdReason ?? '',
  }
}

const PAYMENTS: MisColumn<Pay>[] = [
  { header: 'Month', text: (r) => monthName(r.l.month) },
  { header: 'ATM ID', text: (r) => r.l.atmId, id: true },
  { header: 'Franchise', text: (r) => r.l.frName, wide: true },
  { header: 'Payout run', text: (r) => r.b?.name ?? r.l.batchId },
  { header: 'Gross', align: 'right', text: (r) => money(rs(r.l.gross)) },
  { header: 'TDS', align: 'right', text: (r) => money(rs(r.l.taxAmt)) },
  { header: 'Net payout', align: 'right', text: (r) => money(rs(r.net)) },
  { header: 'Payment', text: (r) => r.pay, cell: (r) => <StatusBadge value={r.pay} /> },
  { header: 'UTR', text: (r) => r.utr },
  { header: 'UTR status', text: (r) => r.utrState },
  { header: 'Paid on', text: (r) => onDay(r.paidOn) },
  { header: 'Run status', text: (r) => r.b?.status ?? '', cell: (r) => <StatusBadge value={r.b?.status ?? ''} /> },
  { header: 'Site ID', text: (r) => r.l.siteId },
  { header: 'Franchise ID', text: (r) => r.l.frId },
  { header: 'Master franchise', text: (r) => r.l.mfName, wide: true },
  { header: 'Super master franchise', text: (r) => r.l.smfName, wide: true },
  { header: 'MF code', text: (r) => r.l.mfCode },
  { header: 'Model', text: (r) => r.l.model },
  { header: 'City', text: (r) => r.l.city },
  { header: 'State', text: (r) => r.l.state },
  { header: 'Cash live date', text: (r) => onDay(r.l.cashLiveDate) },
  { header: 'Data source', text: (r) => r.l.source },
  { header: 'Plan', text: (r) => r.l.planCode ?? '' },
  ...TXN.map(([k, header]): MisColumn<Pay> => ({ header, align: 'right', text: (r) => count(r.l.txn[k]) })),
  { header: 'MF revenue', align: 'right', text: (r) => money(rs(r.l.mfRevenue)) },
  ...DED_KEYS.map((k): MisColumn<Pay> => ({ header: DEDUCTION_LABELS[k], align: 'right', text: (r) => money(rs(r.l.ded[k])) })),
  { header: 'Before TDS', align: 'right', text: (r) => money(rs(r.l.withoutTds)) },
  { header: 'TDS %', align: 'right', text: (r) => `${r.l.taxPct}%` },
  { header: 'Adjustment', align: 'right', text: (r) => money(rs(r.net - r.l.net)) },
  { header: 'PAN', text: (r) => r.l.pan },
  { header: 'Hold / failure reason', text: (r) => r.why, wide: true },
  { header: 'Remarks', text: (r) => r.l.remarks ?? '', wide: true },
  { header: 'Figures changed by', text: (r) => r.l.overriddenBy ?? '' },
]

export function PayoutMis() {
  const [params, setParams] = useSearchParams()
  const set: Set = params.get('set') === 'runs' ? 'runs' : 'payments'
  const navigate = useNavigate()
  const allow = useCanIn('Reports')
  const state = monthlyLoader.use()
  const { batches, lines } = usePayout()
  const ext = useExt()
  const load = <T,>(data: T[]) => ({
    data: state.loading && !batches.length ? null : data,
    error: batches.length ? null : state.error,
    loading: state.loading,
    reload: () => void monthlyLoader.reload(),
  })
  const open = (id: string) => navigate(`/finance/payouts/monthly/${encodeURIComponent(id)}?source=report`)
  const view = (
    <Select
      className="w-40! shrink-0"
      value={set}
      // a new data set starts without the other one's filters
      onChange={(e: { target: { value: string } }) => {
        const next = new URLSearchParams()
        for (const k of ['source', 'show']) if (params.get(k)) next.set(k, params.get(k)!)
        if (e.target.value === 'runs') next.set('set', 'runs')
        setParams(next)
      }}
      aria-label="Data"
    >
      <option value="payments">Payments</option>
      <option value="runs">Payout runs</option>
    </Select>
  )
  const common = {
    title: 'Payout report',
    info: 'Every payment line of every payout run with its amounts, deductions, adjustments, release and bank UTR; switch to Payout runs for one row per run. View only.',
    canExport: allow('Export'),
    view,
  }

  if (set === 'runs') {
    const net = (b: PayoutBatch) => rs(batchNet(b, ext.adjustments)) ?? 0
    const linesOf = new Map<string, number>()
    for (const l of lines) linesOf.set(l.batchId, (linesOf.get(l.batchId) ?? 0) + 1)
    const columns: MisColumn<PayoutBatch>[] = [
      { header: 'Payout run', text: (b) => b.name, id: true },
      { header: 'Month', text: (b) => monthName(b.month) },
      { header: 'Type', text: (b) => b.type },
      { header: 'Status', text: (b) => b.status, cell: (b) => <StatusBadge value={b.status} /> },
      { header: 'Payments', align: 'right', text: (b) => count(linesOf.get(b.id) ?? b.records) },
      { header: 'Gross', align: 'right', text: (b) => money(rs(b.gross)) },
      { header: 'TDS', align: 'right', text: (b) => money(rs(b.tds)) },
      { header: 'Adjustments', align: 'right', text: (b) => money(rs(batchAdj(b.id, ext.adjustments))) },
      { header: 'Net payout', align: 'right', text: (b) => money(net(b)) },
      { header: 'Run ID', text: (b) => b.id },
      { header: 'Financial year', text: (b) => b.fy },
      { header: 'Business', text: (b) => b.vertical },
      { header: 'Site category', text: (b) => ext.meta[b.id]?.siteCategory ?? '' },
      { header: 'Beneficiary', text: (b) => ext.meta[b.id]?.beneficiary ?? '' },
      { header: 'File', text: (b) => b.fileName ?? '', wide: true },
      { header: 'Payment date', text: (b) => onDay(b.paymentDate) },
      { header: 'Payment mode', text: (b) => b.paymentMode ?? '' },
      { header: 'Paid from account', text: (b) => b.bankAccount ?? '' },
      { header: 'Made by', text: (b) => b.maker },
      { header: 'Made on', text: (b) => at(b.createdAt) },
      { header: 'Checked by', text: (b) => b.checker ?? '' },
      { header: 'Remarks', text: (b) => b.remarks ?? '', wide: true },
    ]
    return (
      <MisReport<PayoutBatch>
        key="runs"
        {...common}
        file="payout-runs-report"
        noun={['payout run', 'payout runs']}
        load={load([...batches].sort((a, b) => b.month.localeCompare(a.month) || b.createdAt.localeCompare(a.createdAt)))}
        columns={columns}
        rowKey={(b) => b.id}
        onOpen={(b) => open(b.id)}
        date={(b) => `${b.month}-01`}
        dateLabel="Month"
        sum={(b) => (approvedLike(b.status) ? net(b) : null)}
        trend="Approved net payout"
        search={(b) => [b.name, b.id, b.maker, b.checker, b.fileName]}
        searchHint="Search run, maker, file"
        filters={[
          { key: 'status', label: 'Status', any: 'All statuses', of: (b) => b.status, bar: true },
          { key: 'month', label: 'Month', any: 'All months', of: (b) => monthName(b.month) },
          { key: 'type', label: 'Type', any: 'All types', of: (b) => b.type },
          { key: 'business', label: 'Business', any: 'All', of: (b) => b.vertical },
          { key: 'maker', label: 'Made by', any: 'Anyone', of: (b) => b.maker },
        ]}
        facts={(rows) => {
          const ok = rows.filter((b) => approvedLike(b.status))
          return [
            { label: 'Payout runs', value: count(rows.length), icon: 'wallet' },
            { label: 'Net payout, approved runs', value: totalOf(ok, net), icon: 'banknote', hint: 'Approved, released and completed' },
            { label: 'TDS, approved runs', value: totalOf(ok, (b) => rs(b.tds) ?? 0), icon: 'receipt' },
            { label: 'Ready to release', value: countOf(rows, (b) => b.status === 'Approved'), icon: 'send' },
            { label: 'Waiting for approval', value: countOf(rows, (b) => b.status === 'Pending Approval'), icon: 'clock', tone: 'warning' },
            { label: 'Completed', value: countOf(rows, (b) => b.status === 'Completed'), icon: 'checkCircle' },
          ]
        }}
        groups={[
          { title: 'By status', icon: 'listChecks', by: (b) => b.status, pick: 'status' },
          { title: 'By type', icon: 'layers', by: (b) => b.type, pick: 'type' },
          {
            title: 'Approved net payout by month',
            icon: 'calendar',
            by: (b) => (approvedLike(b.status) ? monthName(b.month) : null),
            sum: net,
            pick: 'month',
          },
          { title: 'By business', icon: 'building', by: (b) => b.vertical, pick: 'business' },
        ]}
      />
    )
  }

  const runOf = new Map(batches.map((b) => [b.id, b]))
  const rows = lines
    .map((l) => payOf(l, runOf.get(l.batchId), ext))
    .sort((a, b) => b.l.month.localeCompare(a.l.month) || a.l.atmId.localeCompare(b.l.atmId))
  // money adds up only the runs that were approved, as on the Payouts page
  const paid = (r: Pay) => (r.b && approvedLike(r.b.status) ? r.net / 100 : 0)
  return (
    <MisReport<Pay>
      key="payments"
      {...common}
      file="payout-payments-report"
      noun={['payment', 'payments']}
      load={load(rows)}
      columns={PAYMENTS}
      rowKey={(r) => r.l.id}
      onOpen={(r) => open(r.l.batchId)}
      date={(r) => `${r.l.month}-01`}
      dateLabel="Month"
      sum={paid}
      trend="Approved net payout"
      search={(r) => [r.l.atmId, r.l.siteId, r.l.frName, r.l.mfName, r.utr, r.b?.name]}
      searchHint="Search ATM, franchise, UTR"
      filters={[
        { key: 'pay', label: 'Payment', any: 'All payments', of: (r) => r.pay, bar: true },
        { key: 'month', label: 'Month', any: 'All months', of: (r) => monthName(r.l.month) },
        { key: 'run', label: 'Payout run', any: 'All runs', of: (r) => r.b?.name },
        { key: 'status', label: 'Run status', any: 'All statuses', of: (r) => r.b?.status },
        { key: 'utr', label: 'UTR status', any: 'All', of: (r) => r.utrState },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.l.atmId },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.l.frName },
        { key: 'mf', label: 'Master franchise', any: 'Any', of: (r) => r.l.mfName },
        { key: 'model', label: 'Model', any: 'All models', of: (r) => r.l.model },
        { key: 'state', label: 'State', any: 'All states', of: (r) => r.l.state },
      ]}
      facts={(list) => {
        const released = list.filter((r) => r.pay === 'Released')
        const withUtr = released.filter((r) => r.utr).length
        return [
          { label: 'Payments', value: count(list.length), icon: 'inbox' },
          { label: 'Net payout, approved runs', value: totalOf(list, paid), icon: 'banknote' },
          { label: 'Released', value: totalOf(released, paid), icon: 'send', hint: `${count(released.length)} payments` },
          {
            label: 'With a bank UTR',
            value: `${percent(withUtr, released.length)}%`,
            icon: 'checkCircle',
            hint: `${count(withUtr)} of ${count(released.length)} released`,
          },
          { label: 'Failed', value: countOf(list, (r) => r.pay === 'Failed'), icon: 'alertTriangle', tone: 'danger' },
          { label: 'TDS, approved runs', value: totalOf(list, (r) => (paid(r) ? r.l.taxAmt / 100 : 0)), icon: 'receipt' },
          { label: 'Transactions', value: count(addUp(list, (r) => TXN.reduce((s, [k]) => s + r.l.txn[k], 0))), icon: 'chart' },
          { label: 'ATMs', value: distinct(list, (r) => r.l.atmId), icon: 'atm' },
        ]
      }}
      groups={[
        { title: 'By payment', icon: 'listChecks', by: (r) => r.pay, pick: 'pay' },
        { title: 'Net payout by month', icon: 'calendar', by: (r) => (paid(r) ? monthName(r.l.month) : null), sum: paid, pick: 'month' },
        { title: 'Net payout by franchisee', icon: 'users', by: (r) => (paid(r) ? r.l.frName : null), sum: paid, pick: 'fr' },
        { title: 'Net payout by master franchise', icon: 'users', by: (r) => (paid(r) ? r.l.mfName : null), sum: paid, pick: 'mf' },
        { title: 'Net payout by ATM', icon: 'atm', by: (r) => (paid(r) ? r.l.atmId : null), sum: paid, pick: 'atm' },
        { title: 'Net payout by state', icon: 'mapPin', by: (r) => (paid(r) ? r.l.state : null), sum: paid, pick: 'state' },
      ]}
    />
  )
}
