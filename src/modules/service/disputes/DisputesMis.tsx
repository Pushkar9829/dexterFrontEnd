// MIS & Reports › Dispute / failed TXNs and Charge-back dispute, client 23.12.2026: every dispute with everything
// recorded on it. View only: nothing is added, verified, answered or closed here; a row opens the record read-only.
import { useNavigate } from 'react-router-dom'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge } from '@/ds/ui'
import {
  cbLoader,
  cbStage,
  cbStatus,
  isCbOverdue,
  useCbLoad,
  useChargebacks,
  type ChargeBackDisputeRecord,
} from '@/data/chargeBackDisputes'
import { ftdLoader, useFailedTxnDisputes, useFtdLoad, type FailedTxnDisputeRecord } from '@/data/failedTxnDisputes'
import { apiEnabled } from '@/lib/api'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, joined, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { ftdEmailStatus } from './shared'

const last = <T,>(xs?: T[]) => (xs?.length ? xs[xs.length - 1] : undefined)
const DONE = ['Closed', 'Rejected', 'Resolved']

type Ftd = FailedTxnDisputeRecord
const FTD: MisColumn<Ftd>[] = [
  { header: 'ATM ID', text: (r) => r.atmId },
  { header: 'Ticket Number', text: (r) => r.id },
  { header: 'TXN Type', text: (r) => r.txnType ?? '' },
  { header: 'TXN ID', text: (r) => r.txnId ?? '' },
  { header: 'UTR', text: (r) => r.utr ?? '' },
  { header: 'TXN Date', text: (r) => onDay(r.txnDate) },
  { header: 'TXN Time', text: (r) => r.txnTime ?? '' },
  { header: 'RRN', text: (r) => r.rrn ?? '' },
  { header: 'Amount (₹)', align: 'right', text: (r) => money(r.amount) },
  { header: 'Status', text: (r) => r.status, cell: (r) => <StatusBadge value={r.status} map={{ Verified: 'info' }} /> },
  {
    header: 'Email Status',
    text: (r) => ftdEmailStatus(r).label,
    cell: (r) => <Badge tone={ftdEmailStatus(r).tone}>{ftdEmailStatus(r).label}</Badge>,
  },
  { header: 'TXN Slip', text: (r) => r.txnSlipName ?? '', wide: true },
  { header: 'Remarks', text: (r) => r.remarks ?? '', wide: true },
  { header: 'Site ID', text: (r) => r.siteId },
  { header: 'Franchise', text: (r) => r.franchiseName, wide: true },
  { header: 'Funding type', text: (r) => r.fundingModel },
  { header: 'Machine type', text: (r) => r.machineType ?? '' },
  { header: 'Raised through', text: (r) => r.raisedVia },
  { header: 'Raised by', text: (r) => r.raisedBy },
  { header: 'Raised on', text: (r) => at(r.createdAt) },
  { header: 'Customer name', text: (r) => r.customerName ?? '' },
  { header: 'Customer mobile', text: (r) => r.customerMobile ?? '' },
  { header: 'Customer bank', text: (r) => r.bankName ?? '' },
  { header: 'Branch', text: (r) => r.branch ?? '' },
  { header: 'Account no.', text: (r) => r.accountNo ?? '' },
  { header: 'IFSC', text: (r) => r.ifscCode ?? '' },
  { header: 'Card details', text: (r) => r.cardDetails ?? '' },
  { header: 'Sent to', text: (r) => [r.recipient?.name, r.recipient?.email].filter(Boolean).join(' · '), wide: true },
  { header: 'E-mails sent', align: 'right', text: (r) => count(r.emailsSent?.length) },
  { header: 'Last e-mail on', text: (r) => at(last(r.emailsSent)?.at) },
  { header: 'Cash record', text: (r) => (r.cashSource ? `${r.cashSource.kind} ${r.cashSource.refId}` : '') },
  { header: 'Verified by', text: (r) => r.trail.verifiedBy ?? '' },
  { header: 'Verified on', text: (r) => at(r.trail.verifiedAt) },
  { header: 'Processed by', text: (r) => r.processed?.by ?? '' },
  { header: 'Processing note', text: (r) => r.processed?.note ?? '', wide: true },
  { header: 'Approved by', text: (r) => r.trail.approvedBy ?? '' },
  { header: 'Approved on', text: (r) => at(r.trail.approvedAt) },
  { header: 'Replies', align: 'right', text: (r) => count(r.responses?.length) },
  { header: 'Last reply', text: (r) => last(r.responses)?.text ?? '', wide: true },
  { header: 'Last reply from', text: (r) => last(r.responses)?.from ?? '' },
  { header: 'Follow-ups', align: 'right', text: (r) => count(r.followUps?.length) },
  { header: 'Last follow-up', text: (r) => last(r.followUps)?.note ?? '', wide: true },
  { header: 'Outcome', text: (r) => r.resolution?.outcome ?? '', wide: true },
  { header: 'Outcome note', text: (r) => r.resolution?.note ?? '', wide: true },
  { header: 'Resolved by', text: (r) => r.resolution?.by ?? '' },
  { header: 'Resolved on', text: (r) => at(r.resolution?.at) },
  { header: 'Last activity', text: (r) => last(r.history)?.text ?? '', wide: true },
]

export function FailedTxnMis() {
  const navigate = useNavigate()
  const list = useFailedTxnDisputes()
  const load = useFtdLoad()
  const ready = !apiEnabled || load.loaded
  return (
    <MisReport<Ftd>
      title="Dispute / failed TXNs"
      info="Every failed-transaction dispute with its transaction, customer, bank e-mails, replies, follow-ups and outcome. View only."
      file="failed-txn-disputes-report"
      noun={['dispute', 'disputes']}
      load={{ data: ready ? list : null, error: ready ? null : load.error, loading: !ready, reload: () => void ftdLoader.reload() }}
      columns={FTD}
      canExport
      rowKey={(r) => r.id}
      onOpen={(r) => navigate(`/operations/failed-txns-dispute/${encodeURIComponent(r.id)}?source=report`)}
      date={(r) => r.txnDate}
      dateLabel="TXN date"
      sum={(r) => r.amount}
      trend="Disputed amount"
      search={(r) => [r.id, r.atmId, r.siteId, r.rrn, r.txnId, r.utr, r.customerName, r.franchiseName, r.bankName]}
      searchHint="Search ID, ATM, RRN, customer"
      filters={[
        { key: 'status', label: 'Status', any: 'Any status', of: (r) => r.status, bar: true },
        { key: 'funding', label: 'Funding', any: 'Any funding', of: (r) => r.fundingModel },
        { key: 'via', label: 'Raised through', any: 'Any', of: (r) => r.raisedVia },
        { key: 'type', label: 'TXN type', any: 'All types', of: (r) => r.txnType },
        { key: 'bank', label: 'Customer bank', any: 'All banks', of: (r) => r.bankName },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchiseName },
        { key: 'mail', label: 'Email status', any: 'Any', of: (r) => ftdEmailStatus(r).label },
      ]}
      facts={(rows) => {
        const done = rows.filter((r) => ['Closed', 'Resolved'].includes(r.status)).length
        const open = rows.filter((r) => !DONE.includes(r.status))
        return [
          { label: 'Disputes', value: count(rows.length), icon: 'inbox' },
          { label: 'Disputed amount', value: totalOf(rows, (r) => r.amount), icon: 'banknote' },
          { label: 'Open', value: count(open.length), icon: 'clock', tone: 'warning' },
          { label: 'Open amount', value: totalOf(open, (r) => r.amount), icon: 'wallet', tone: 'warning' },
          { label: 'Closed or resolved', value: `${percent(done, rows.length)}%`, icon: 'checkCircle', hint: `${count(done)} disputes` },
          { label: 'Rejected', value: countOf(rows, (r) => r.status === 'Rejected'), icon: 'alertTriangle' },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
          { label: 'Franchisees', value: distinct(rows, (r) => r.franchiseName), icon: 'users' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (r) => r.status, pick: 'status' },
        { title: 'By TXN type', icon: 'layers', by: (r) => r.txnType, pick: 'type' },
        { title: 'Raised through', icon: 'phone', by: (r) => r.raisedVia, pick: 'via' },
        { title: 'By funding', icon: 'wallet', by: (r) => r.fundingModel, pick: 'funding' },
        { title: 'Amount by ATM', icon: 'atm', by: (r) => r.atmId, sum: (r) => r.amount, pick: 'atm' },
        { title: 'Amount by customer bank', icon: 'building', by: (r) => r.bankName, sum: (r) => r.amount, pick: 'bank' },
        { title: 'Outcomes', icon: 'checkCircle', by: (r) => r.resolution?.outcome },
      ]}
    />
  )
}

type Cb = ChargeBackDisputeRecord
const CB: MisColumn<Cb>[] = [
  { header: 'Funding Type', text: (r) => r.fundingModel },
  { header: 'ATM ID', text: (r) => r.atmId },
  { header: 'Ticket Number', text: (r) => r.id },
  { header: 'TXN Type', text: (r) => r.txnType ?? '' },
  { header: 'TXN ID', text: (r) => r.txnId ?? '' },
  { header: 'UTR', text: (r) => r.utr ?? '' },
  { header: 'TXN Date', text: (r) => onDay(r.txnDate) },
  { header: 'TXN Time', text: (r) => r.txnTime ?? '' },
  { header: 'RRN', text: (r) => r.rrn ?? '' },
  { header: 'Amount (₹)', align: 'right', text: (r) => money(r.txnAmount) },
  { header: 'Dispute Amt (₹)', align: 'right', text: (r) => money(r.disputeAmount) },
  { header: 'Status', text: (r) => cbStatus(r), cell: (r) => <StatusBadge value={cbStatus(r)} map={{ Verified: 'info' }} /> },
  { header: 'Stage', text: (r) => cbStage(r) },
  { header: 'Case reference', text: (r) => r.caseRef ?? '' },
  { header: 'Received from', text: (r) => r.source },
  { header: 'Received on', text: (r) => at(r.receivedAt) },
  { header: 'Reply due', text: (r) => at(r.dueAt) },
  { header: 'Site ID', text: (r) => r.siteId },
  { header: 'Franchise', text: (r) => r.franchiseName, wide: true },
  { header: 'Card number', text: (r) => r.cardNumber ?? '' },
  { header: 'Reason', text: (r) => r.reason ?? '', wide: true },
  { header: 'Nature of incident', text: (r) => r.natureOfIncident ?? '', wide: true },
  { header: 'Adjusted amount', align: 'right', text: (r) => money(r.adjustedAmount) },
  { header: 'Hitachi e-mail date', text: (r) => onDay(r.hitachiEmailDate) },
  { header: 'E-mail response date', text: (r) => onDay(r.emailResponseDate) },
  { header: 'Franchise remark', text: (r) => r.frRemark ?? '', wide: true },
  { header: 'WLAO remark', text: (r) => r.wlaoRemark ?? '', wide: true },
  { header: 'Send status', text: (r) => r.sendStatus ?? '' },
  { header: 'Documents', text: (r) => joined(r.documents?.map((d) => d.name)), wide: true },
  { header: 'Added through', text: (r) => r.intake?.kind ?? '' },
  { header: 'Added by', text: (r) => r.intake?.importedBy ?? '' },
  { header: 'Data verified by', text: (r) => r.dataVerified?.by ?? '' },
  { header: 'Data verified on', text: (r) => at(r.dataVerified?.at) },
  { header: 'Franchise told on', text: (r) => at(r.franchiseNotifiedAt) },
  { header: 'Franchise answer', text: (r) => r.evidence?.txnConfirmation ?? '', wide: true },
  { header: 'Franchise evidence remarks', text: (r) => r.evidence?.remarks ?? '', wide: true },
  { header: 'Evidence files', align: 'right', text: (r) => (r.evidence ? count(r.evidence.files?.length) : '') },
  { header: 'Evidence sent on', text: (r) => at(r.evidence?.submittedAt) },
  { header: 'Evidence check', text: (r) => r.evidenceCheck?.result ?? '' },
  { header: 'Evidence check note', text: (r) => r.evidenceCheck?.note ?? '', wide: true },
  { header: 'Evidence checked by', text: (r) => r.evidenceCheck?.by ?? '' },
  { header: 'Decision', text: (r) => r.report?.decision ?? '' },
  { header: 'Report summary', text: (r) => r.report?.summary ?? '', wide: true },
  { header: 'Report prepared by', text: (r) => r.report?.preparedBy ?? '' },
  { header: 'Report approved by', text: (r) => r.report?.approvedBy ?? '' },
  { header: 'Report sent on', text: (r) => at(r.report?.submittedAt) },
  { header: 'Sent in time', text: (r) => (r.report?.withinSla == null ? '' : r.report.withinSla ? 'Yes' : 'No') },
  { header: 'Submission reference', text: (r) => r.submission?.reference ?? '' },
  { header: 'Recovery amount', align: 'right', text: (r) => money(r.recovery) },
  { header: 'Escalation', text: (r) => (r.escalation ? `L${r.escalation.level} · ${r.escalation.note}` : ''), wide: true },
  { header: 'Reminders sent', align: 'right', text: (r) => count(r.reminders?.length) },
  { header: 'Follow-ups', align: 'right', text: (r) => count(r.followUps?.length) },
  { header: 'Last follow-up', text: (r) => last(r.followUps)?.note ?? '', wide: true },
  { header: 'Outcome', text: (r) => r.closure?.outcome ?? '', wide: true },
  { header: 'Outcome note', text: (r) => r.closure?.note ?? '', wide: true },
  { header: 'Closed by', text: (r) => r.closure?.by ?? '' },
  { header: 'Closed on', text: (r) => at(r.closure?.at) },
  { header: 'Last activity', text: (r) => last(r.history)?.text ?? '', wide: true },
]

export function ChargebackMis() {
  const navigate = useNavigate()
  const list = useChargebacks()
  const load = useCbLoad()
  const ready = !apiEnabled || load.loaded
  return (
    <MisReport<Cb>
      title="Charge-back dispute"
      info="Every charge-back with its notice, transaction, franchise evidence, checks, report to the bank, reminders and closure. View only."
      file="charge-backs-report"
      noun={['charge-back', 'charge-backs']}
      load={{ data: ready ? list : null, error: ready ? null : load.error, loading: !ready, reload: () => void cbLoader.reload() }}
      columns={CB}
      canExport
      rowKey={(r) => r.id}
      onOpen={(r) => navigate(`/operations/charge-back-dispute/${encodeURIComponent(r.id)}?source=report`)}
      date={(r) => r.receivedAt}
      dateLabel="Received"
      sum={(r) => r.disputeAmount}
      trend="Disputed amount"
      search={(r) => [r.id, r.caseRef, r.atmId, r.siteId, r.rrn, r.utr, r.txnId, r.cardNumber, r.franchiseName, r.reason]}
      searchHint="Search ID, case, ATM, RRN"
      filters={[
        { key: 'status', label: 'Stage', any: 'Any stage', of: (r) => cbStage(r), bar: true },
        { key: 'now', label: 'Status', any: 'Any status', of: (r) => cbStatus(r) },
        { key: 'funding', label: 'Funding', any: 'Any funding', of: (r) => r.fundingModel },
        { key: 'overdue', label: 'Overdue', any: 'All', of: (r) => (isCbOverdue(r) ? 'Overdue' : 'Not overdue') },
        { key: 'sender', label: 'Received from', any: 'Any', of: (r) => r.source },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchiseName },
        { key: 'reason', label: 'Reason', any: 'All reasons', of: (r) => r.reason },
      ]}
      facts={(rows) => {
        const sent = rows.filter((r) => r.report?.submittedAt)
        const inTime = sent.filter((r) => r.report?.withinSla).length
        return [
          { label: 'Charge-backs', value: count(rows.length), icon: 'inbox' },
          { label: 'Disputed amount', value: totalOf(rows, (r) => r.disputeAmount), icon: 'banknote' },
          { label: 'Open', value: countOf(rows, (r) => !r.closure), icon: 'clock', tone: 'warning' },
          { label: 'Overdue', value: countOf(rows, (r) => isCbOverdue(r)), icon: 'alertTriangle', tone: 'danger' },
          { label: 'Closed', value: countOf(rows, (r) => r.closure), icon: 'checkCircle' },
          {
            label: 'Reports sent in time',
            value: `${percent(inTime, sent.length)}%`,
            icon: 'shield',
            hint: `${count(inTime)} of ${count(sent.length)}`,
          },
          { label: 'Recovery amount', value: totalOf(rows, (r) => r.recovery ?? 0), icon: 'wallet' },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
        ]
      }}
      groups={[
        { title: 'By stage', icon: 'listChecks', by: (r) => cbStage(r), pick: 'status' },
        { title: 'By reason', icon: 'alertTriangle', by: (r) => r.reason, pick: 'reason' },
        { title: 'By source', icon: 'building', by: (r) => r.source, pick: 'sender' },
        { title: 'By funding', icon: 'wallet', by: (r) => r.fundingModel, pick: 'funding' },
        { title: 'Amount by ATM', icon: 'atm', by: (r) => r.atmId, sum: (r) => r.disputeAmount, pick: 'atm' },
        { title: 'Amount by franchisee', icon: 'users', by: (r) => r.franchiseName, sum: (r) => r.disputeAmount, pick: 'fr' },
        { title: 'Outcomes', icon: 'checkCircle', by: (r) => r.closure?.outcome },
      ]}
    />
  )
}
