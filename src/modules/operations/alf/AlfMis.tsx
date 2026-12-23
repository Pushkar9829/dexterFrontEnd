import { useSearchParams } from 'react-router-dom'
import { StatusBadge } from '@/ds/StatusBadge'
import { countOf, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, addUp, at, count, joined, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { alfLoader, outstandingOf, overdueDays, recoveredOf, useAlf, type AlfRecord } from './alfData'

// MIS & Reports › Additional cash loading fund (client 23.12.2026): every request with its approval, disbursement, cash
// loading mapping, recoveries and closing details. View only; a row opens the request's own record.

const recovery = (r: AlfRecord) =>
  r.approvedAmount == null ? 'Not disbursed' : overdueDays(r) > 0 ? 'Overdue' : outstandingOf(r) > 0 ? 'Outstanding' : 'Fully recovered'
/** money asked for by requests that were really sent (drafts and rejected ones left out) */
const asked = (r: AlfRecord) => (r.status === 'Draft' || r.status === 'Rejected' ? null : r.requestedAmount)
const owed = (r: AlfRecord) => (r.status === 'Approved' ? outstandingOf(r) : 0)

/** The register's columns first, under their own names, then the rest of the request. */
const COLUMNS: MisColumn<AlfRecord>[] = [
  { header: 'ALF ID', text: (r) => r.id },
  { header: 'Request date', text: (r) => onDay(r.requestDate) },
  { header: 'ATM / site', text: (r) => `${r.atmId} · ${r.siteId}` },
  { header: 'Franchise', text: (r) => r.franchiseName, wide: true },
  { header: 'Requested', align: 'right', text: (r) => money(r.requestedAmount) },
  { header: 'Approved', align: 'right', text: (r) => money(r.approvedAmount) },
  { header: 'Purpose', text: (r) => r.purpose, wide: true },
  { header: 'Outstanding', align: 'right', text: (r) => (r.approvedAmount == null ? '' : money(outstandingOf(r))) },
  { header: 'CL mapping', text: (r) => joined(r.clRefs), wide: true },
  { header: 'Status', text: (r) => r.status, cell: (r) => <StatusBadge value={r.status} map={{ Verified: 'info' }} /> },
  { header: 'Recovered', align: 'right', text: (r) => (r.approvedAmount == null ? '' : money(recoveredOf(r))) },
  { header: 'Recovery', text: recovery },
  { header: 'Overdue days', align: 'right', text: (r) => (overdueDays(r) ? String(overdueDays(r)) : '') },
  { header: 'Disbursed on', text: (r) => onDay(r.disbursementDate) },
  { header: 'Disbursement reference', text: (r) => r.disbursementRef ?? '' },
  { header: 'Expected recovery', text: (r) => onDay(r.expectedRecoveryDate) },
  { header: 'Actual recovery', text: (r) => onDay(r.actualRecoveryDate) },
  {
    header: 'Recovery entries',
    text: (r) => r.recoveries.map((x) => `${onDay(x.date)}: ${money(x.amount)} (${x.mode})`).join('; '),
    wide: true,
  },
  { header: 'Franchise ID', text: (r) => r.frId },
  { header: 'ATM location', text: (r) => r.atmLocation, wide: true },
  { header: 'Bank', text: (r) => r.bank, wide: true },
  { header: 'WLA account', text: (r) => r.wlaAccount, wide: true },
  { header: 'Settlement', text: (r) => r.settlementExercise, wide: true },
  { header: 'Site type', text: (r) => r.siteType },
  { header: 'Funding model', text: (r) => r.fundingModel },
  { header: 'Channel', text: (r) => r.channel ?? '' },
  { header: 'On behalf reason', text: (r) => r.onBehalfReason ?? '', wide: true },
  { header: 'Remarks', text: (r) => r.remarks, wide: true },
  { header: 'Created by', text: (r) => r.trail.createdBy },
  { header: 'Created on', text: (r) => at(r.trail.createdAt) },
  { header: 'Submitted by', text: (r) => r.trail.submittedBy ?? '' },
  { header: 'Submitted on', text: (r) => at(r.trail.submittedAt) },
  { header: 'Verified by', text: (r) => r.trail.verifiedBy ?? '' },
  { header: 'Verified on', text: (r) => at(r.trail.verifiedAt) },
  { header: 'Approved by', text: (r) => r.trail.approvedBy ?? '' },
  { header: 'Approved on', text: (r) => at(r.trail.approvedAt) },
  { header: 'Email sent on', text: (r) => at(r.emailSubmittedAt) },
  { header: 'Email reference', text: (r) => r.emailRef ?? '' },
  { header: 'Reject reason', text: (r) => r.rejectReason ?? '', wide: true },
  { header: 'Closed by', text: (r) => r.closedBy ?? '' },
  { header: 'Closed on', text: (r) => at(r.closedAt) },
]

export default function AlfMis() {
  const list = useAlf()
  const state = alfLoader.use()
  const [params, setParams] = useSearchParams()
  const open = (id: string) => {
    const q = new URLSearchParams(params)
    q.set('record', id)
    setParams(q)
  }
  return (
    <MisReport
      title="Additional cash loading fund"
      info="Every additional loading fund request with its approval, disbursement, cash loading mapping, recoveries and closing details. Self Funding sites only. View only."
      file="additional-cash-loading-fund"
      noun={['request', 'requests']}
      load={{
        data: state.loading && !list.length ? null : list,
        error: list.length ? null : state.error,
        loading: state.loading,
        reload: () => void alfLoader.reload(),
      }}
      columns={COLUMNS}
      canExport
      rowKey={(r) => r.id}
      onOpen={(r) => open(r.id)}
      date={(r) => r.requestDate}
      dateLabel="Requested"
      sum={asked}
      trend="Amount requested"
      search={(r) => [r.id, r.atmId, r.siteId, r.franchiseName, r.frId, joined(r.clRefs)]}
      searchHint="Search ALF ID, ATM ID, site ID, franchise"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: (r) => r.status, bar: true },
        { key: 'recovery', label: 'Recovery', any: 'All', of: recovery },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchiseName },
        { key: 'atm', label: 'ATM ID', any: 'Any ATM', of: (r) => r.atmId },
        { key: 'purpose', label: 'Purpose', any: 'Any purpose', of: (r) => r.purpose },
        { key: 'channel', label: 'Channel', any: 'Any channel', of: (r) => r.channel },
      ]}
      facts={(rows) => {
        const given = addUp(rows, (r) => r.approvedAmount)
        const back = addUp(rows, recoveredOf)
        return [
          { label: 'Requests', value: count(rows.length), icon: 'wallet' },
          { label: 'Amount requested', value: totalOf(rows, asked), icon: 'banknote', hint: 'Without drafts and rejected' },
          { label: 'Disbursed', value: totalOf(rows, (r) => r.approvedAmount), icon: 'send' },
          { label: 'Recovered', value: totalOf(rows, recoveredOf), icon: 'checkCircle', hint: `${percent(back, given)}% of the disbursed` },
          { label: 'Outstanding', value: totalOf(rows, owed), icon: 'clock', tone: 'warning' },
          { label: 'Recovery overdue', value: countOf(rows, (r) => overdueDays(r) > 0), icon: 'alertTriangle', tone: 'danger' },
          { label: 'Awaiting decision', value: countOf(rows, (r) => r.status === 'Submitted' || r.status === 'Verified'), icon: 'shield' },
          { label: 'Rejected', value: countOf(rows, (r) => r.status === 'Rejected'), icon: 'alertCircle' },
          {
            label: 'Not mapped to cash loading',
            value: countOf(rows, (r) => r.approvedAmount != null && !r.clRefs.length),
            icon: 'layers',
          },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (r) => r.status, pick: 'status' },
        { title: 'By recovery', icon: 'clock', by: recovery, pick: 'recovery' },
        { title: 'Outstanding by franchisee', icon: 'alertTriangle', by: (r) => r.franchiseName, sum: owed, pick: 'fr' },
        { title: 'Requested by franchisee', icon: 'store', by: (r) => r.franchiseName, sum: asked, pick: 'fr' },
        { title: 'Requested by ATM', icon: 'atm', by: (r) => r.atmId, sum: asked, pick: 'atm' },
        { title: 'Requested by purpose', icon: 'fileText', by: (r) => r.purpose, sum: asked, pick: 'purpose' },
      ]}
    />
  )
}
