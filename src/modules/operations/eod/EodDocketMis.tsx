// MIS & Reports › CRM EOD docket report, client 23.12.2026: every CRM EOD request of every stage with everything recorded
// on it. View only: nothing is raised, cleared or returned here; a row opens the request read-only.
// The vault one-time code itself is never shown: only who asked for it, when and why.
import { useNavigate } from 'react-router-dom'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge } from '@/ds/ui'
import { EOD_DATA_COLS, eodAmountOf, eodLoader, purposeOf, useEod, type EodRecord } from '@/data/eodStore'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, addUp, at, count, joined, money, onDay, type MisColumn } from '@/modules/reports/MisReport'
import { NoAccess } from '../shared'
import { useEodRights } from './common'

const last = <T,>(xs?: T[]) => (xs?.length ? xs[xs.length - 1] : undefined)
const siteType = (r: EodRecord) => (r.funding === 'Full Funding' ? 'FFM' : 'SF')
const slip = (r: EodRecord) => (r.counterSlip.file ? 'Uploaded' : 'Pending')
const rule = (r: EodRecord) => (r.rule.skipped ? 'Not checked' : r.rule.passed ? 'Passed' : 'Exception')
const slipAmount = (r: EodRecord) => (r.counterSlip.file || r.counterSlip.amount ? r.counterSlip.amount : null)

/** The docket report's own columns first (client UAT 16.12.2026, Table 05), then the rest of the request. */
const COLUMNS: MisColumn<EodRecord>[] = [
  { header: 'Date', text: (r) => onDay(r.eodDate) },
  { header: 'ATM ID', text: (r) => r.atmId },
  { header: 'FR Name', text: (r) => r.franchiseName, wide: true },
  { header: 'Mobile', text: (r) => r.mobileNo ?? '' },
  { header: 'Docket No.', text: (r) => r.docket?.no ?? '' },
  { header: 'EOD Type', text: purposeOf, cell: (r) => <Badge tone={r.type === 'Routine' ? 'sky' : 'warning'}>{purposeOf(r)}</Badge> },
  { header: 'EOD Amount', align: 'right', text: (r) => money(eodAmountOf(r)) },
  { header: 'Remark', text: (r) => r.remark ?? '', wide: true },
  { header: 'Stage', text: (r) => r.stage, cell: (r) => <StatusBadge value={r.stage} /> },
  { header: 'EOD ID', text: (r) => r.id },
  { header: 'Site ID', text: (r) => r.siteId },
  { header: 'Franchise ID', text: (r) => r.frId },
  { header: 'Site type', text: siteType },
  { header: 'Machine type', text: (r) => r.machineType },
  { header: 'Request type', text: (r) => r.type },
  { header: 'Category', text: (r) => r.category ?? '' },
  { header: 'Audit reason', text: (r) => r.auditReasonOther || r.auditReason || '', wide: true },
  { header: 'Raised through', text: (r) => r.channel },
  { header: 'Why CRM raised it', text: (r) => r.exceptionalReason ?? '', wide: true },
  { header: 'Declared cash', align: 'right', text: (r) => money(r.declaredCash) },
  { header: 'Counter slip', text: (r) => r.counterSlip.file, wide: true },
  { header: 'Slip no.', text: (r) => r.counterSlip.slipNo },
  { header: 'Slip date', text: (r) => onDay(r.counterSlip.slipDate) },
  { header: 'Slip amount', align: 'right', text: (r) => money(slipAmount(r)) },
  { header: 'Counter 1 file', text: (r) => r.counterFile?.name ?? '', wide: true },
  { header: 'Counter 2 file', text: (r) => r.counter2File?.name ?? '', wide: true },
  { header: 'EOD data time', text: (r) => at(r.eodData?.at) },
  ...EOD_DATA_COLS.map((c): MisColumn<EodRecord> => ({ header: c.label, align: 'right', text: (r) => money(r.eodData?.totals[c.key]) })),
  { header: 'CBR physical cash', align: 'right', text: (r) => money(r.cbrSummary?.physicalTotal) },
  { header: 'CBR replenishment', align: 'right', text: (r) => money(r.cbrSummary?.replenishTotal) },
  { header: 'CBR dispensed', align: 'right', text: (r) => money(r.cbrSummary?.dispensedTotal) },
  { header: 'CBR closing', align: 'right', text: (r) => money(r.cbrSummary?.closingTotal) },
  { header: 'Cash register entry', text: (r) => (r.cbrRecord ? `${r.cbrRecord.ledger} ${r.cbrRecord.recordId}` : '') },
  { header: 'Counter slip rule', text: rule },
  { header: 'Rule result', text: (r) => r.rule.message, wide: true },
  { header: 'Exception decision', text: (r) => r.rule.decision ?? '' },
  { header: 'Decided by', text: (r) => r.rule.reviewedBy ?? '' },
  { header: 'Decided on', text: (r) => at(r.rule.reviewedAt) },
  { header: 'Decision remark', text: (r) => r.rule.remark ?? '', wide: true },
  { header: 'Docket made on', text: (r) => at(r.docket?.at) },
  { header: 'Docket made by', text: (r) => r.docket?.by ?? '' },
  { header: 'One-time code asked by', text: (r) => r.otc?.generatedBy ?? '' },
  { header: 'One-time code asked on', text: (r) => at(r.otc?.generatedAt) },
  { header: 'One-time code reason', text: (r) => r.otc?.purpose ?? '', wide: true },
  { header: 'Vault openings', align: 'right', text: (r) => count(r.events.length) },
  { header: 'Last vault opening', text: (r) => at(last(r.events)?.at) },
  { header: 'Opened / closed', text: (r) => [last(r.events)?.boltOpenedAt, last(r.events)?.boltClosedAt].filter(Boolean).join(' to ') },
  { header: 'Authorised by', text: (r) => last(r.events)?.authorizedBy ?? '' },
  { header: 'Counted by', text: (r) => last(r.events)?.countedBy ?? '' },
  { header: 'Expected cash', align: 'right', text: (r) => money(last(r.events)?.expectedCash) },
  { header: 'Counted cash', align: 'right', text: (r) => money(last(r.events)?.actualCash) },
  { header: 'Difference', align: 'right', text: (r) => money(last(r.events)?.difference) },
  { header: 'Cash step', text: (r) => r.cash?.mode ?? '' },
  { header: 'Cash acknowledged', align: 'right', text: (r) => money(r.cash?.amount) },
  { header: 'Acknowledged by', text: (r) => r.cash?.by ?? '' },
  { header: 'Acknowledged on', text: (r) => at(r.cash?.at) },
  { header: 'Acknowledgement remarks', text: (r) => r.cash?.remarks ?? '', wide: true },
  { header: 'Submitted by', text: (r) => r.trail.submittedBy ?? '' },
  { header: 'Submitted on', text: (r) => at(r.trail.submittedAt) },
  { header: 'Verified by', text: (r) => r.trail.verifiedBy ?? '' },
  { header: 'Verified on', text: (r) => at(r.trail.verifiedAt) },
  { header: 'Approved by', text: (r) => r.trail.approvedBy ?? '' },
  { header: 'Approved on', text: (r) => at(r.trail.approvedAt) },
  { header: 'Returned by', text: (r) => r.trail.returnedBy ?? '' },
  { header: 'Return reason', text: (r) => r.trail.returnReason ?? '', wide: true },
  { header: 'Corrections', align: 'right', text: (r) => count(r.corrections?.length) },
  { header: 'Corrected', text: (r) => joined(r.corrections?.map((c) => `${c.label}: ${c.oldValue} → ${c.newValue}`)), wide: true },
  { header: 'Last activity', text: (r) => last(r.log)?.text ?? '', wide: true },
]

export function EodDocketMis() {
  const navigate = useNavigate()
  const { records } = useEod()
  const load = eodLoader.use()
  const rights = useEodRights()
  if (!rights.view) return <NoAccess what="EOD" />
  return (
    <MisReport<EodRecord>
      title="CRM EOD docket report"
      info="Every CRM EOD request with its docket, counter slip, EOD data, vault openings, cash acknowledgement and approval. The vault one-time code is never shown. View only."
      file="crm-eod-docket-report"
      noun={['request', 'requests']}
      load={{
        data:
          load.loading && !records.length
            ? null
            : [...records].sort((a, b) => b.eodDate.localeCompare(a.eodDate) || b.id.localeCompare(a.id)),
        error: records.length ? null : load.error,
        loading: load.loading,
        reload: () => void eodLoader.reload(),
      }}
      columns={COLUMNS}
      canExport={rights.export}
      rowKey={(r) => r.id}
      onOpen={(r) => navigate(`/operations/crm-eod-request/record/${encodeURIComponent(r.id)}?source=report`)}
      date={(r) => r.eodDate}
      dateLabel="EOD date"
      sum={(r) => eodAmountOf(r)}
      trend="EOD amount"
      search={(r) => [r.id, r.atmId, r.siteId, r.franchiseName, r.docket?.no, r.mobileNo, r.remark]}
      searchHint="Search EOD ID, ATM, docket"
      filters={[
        { key: 'stage', label: 'Stage', any: 'All stages', of: (r) => r.stage, bar: true },
        { key: 'purpose', label: 'EOD type', any: 'All types', of: purposeOf },
        { key: 'type', label: 'Request type', any: 'All', of: (r) => r.type },
        { key: 'funding', label: 'Site type', any: 'All site types', of: siteType },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'franchise', label: 'Franchise', any: 'All franchises', of: (r) => r.franchiseName },
        { key: 'slip', label: 'Counter slip', any: 'All', of: slip },
        { key: 'rule', label: 'Counter slip rule', any: 'All', of: rule },
        { key: 'channel', label: 'Raised through', any: 'Any', of: (r) => r.channel },
      ]}
      facts={(rows) => [
        { label: 'EOD requests', value: count(rows.length), icon: 'inbox' },
        { label: 'EOD amount', value: totalOf(rows, eodAmountOf), icon: 'banknote' },
        { label: 'Counter slip amount', value: totalOf(rows, (r) => r.counterSlip.amount), icon: 'receipt' },
        { label: 'With a docket', value: countOf(rows, (r) => r.docket), icon: 'fileText' },
        { label: 'Approved', value: countOf(rows, (r) => r.stage === 'Approved'), icon: 'checkCircle' },
        { label: 'Rule exceptions', value: countOf(rows, (r) => rule(r) === 'Exception'), icon: 'alertTriangle', tone: 'warning' },
        { label: 'Vault openings', value: count(addUp(rows, (r) => r.events.length)), icon: 'lock' },
        { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
      ]}
      groups={[
        { title: 'By stage', icon: 'listChecks', by: (r) => r.stage, pick: 'stage' },
        { title: 'By EOD type', icon: 'layers', by: purposeOf, pick: 'purpose' },
        { title: 'By site type', icon: 'wallet', by: siteType, pick: 'funding' },
        { title: 'Raised through', icon: 'phone', by: (r) => r.channel, pick: 'channel' },
        { title: 'EOD amount by ATM', icon: 'atm', by: (r) => r.atmId, sum: eodAmountOf, pick: 'atm' },
        { title: 'EOD amount by franchisee', icon: 'users', by: (r) => r.franchiseName, sum: eodAmountOf, pick: 'franchise' },
      ]}
    />
  )
}
