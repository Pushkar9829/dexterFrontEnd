// MIS & Reports › Complaints queue, client 23.12.2026: every complaint of every status with everything recorded on it.
// View only: nothing is assigned, resolved, closed or re-opened here; a row opens the complaint read-only.
import { useNavigate } from 'react-router-dom'
import { StatusBadge } from '@/ds/StatusBadge'
import { useApi } from '@/lib/useApi'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, TwoLines, at, count, joined, percent, type MisColumn } from '@/modules/reports/MisReport'
import { BASE, contactText, fetchPages, slaOf, type ApiComplaint } from '../lib'
import { statusLabel } from './list-data'

const last = <T,>(xs?: T[]) => (xs?.length ? xs[xs.length - 1] : undefined)
const yes = (v?: boolean | null) => (v == null ? '' : v ? 'Yes' : 'No')
const sla = (c: ApiComplaint) => slaOf(c)

/** The queue's own columns first, under their own names, then the rest of the complaint. */
const COLUMNS: MisColumn<ApiComplaint>[] = [
  { header: 'Complaint ID', text: (c) => c.complaintId, cell: (c) => <TwoLines top={c.complaintId} sub={c.title} />, id: true },
  { header: 'Received', text: (c) => at(c.receivedAt) },
  { header: 'ATM ID', text: (c) => c.atmId },
  { header: 'Site', text: (c) => c.siteId ?? '' },
  { header: 'State', text: (c) => c.state ?? '' },
  { header: 'Category', text: (c) => c.category },
  { header: 'Subcategory', text: (c) => c.subcategory },
  { header: 'Priority', text: (c) => c.priority, cell: (c) => <StatusBadge value={c.priority} /> },
  { header: 'Owner', text: (c) => c.ownerName ?? 'Unassigned' },
  { header: 'SLA', text: (c) => `${sla(c).state} · ${sla(c).text}` },
  { header: 'Escalation', text: (c) => `L${c.escalationLevel}` },
  { header: 'Status', text: statusLabel, cell: (c) => <StatusBadge value={statusLabel(c)} /> },
  { header: 'Docket', text: (c) => c.docket ?? '' },
  { header: 'Title', text: (c) => c.title, wide: true },
  { header: 'Details', text: (c) => c.details, wide: true },
  { header: 'Sub status', text: (c) => c.subStatus ?? '' },
  { header: 'Department', text: (c) => c.department },
  { header: 'Component', text: (c) => c.component },
  { header: 'Impact', text: (c) => c.impact },
  { header: 'Franchise', text: (c) => c.franchiseName, wide: true },
  { header: 'Franchise ID', text: (c) => c.frId },
  { header: 'Franchise mobile', text: (c) => c.frMobile ?? '' },
  { header: 'Franchise e-mail', text: (c) => c.frEmail ?? '' },
  { header: 'Project', text: (c) => c.project ?? '' },
  { header: 'Machine type', text: (c) => c.machineType ?? '' },
  { header: 'Reported by', text: (c) => c.reportingAuthority },
  { header: 'Channel', text: (c) => c.channel },
  { header: 'Raised through', text: (c) => c.raisedVia ?? '' },
  { header: 'Raised by', text: (c) => c.raisedByName ?? '' },
  { header: 'Ticket no.', text: (c) => c.ticketNo ?? '' },
  { header: 'FLM', text: (c) => c.flm ?? '' },
  { header: 'CRM check', text: (c) => c.crmCheck ?? '' },
  { header: 'Submitted by', text: (c) => c.submittedByName ?? '' },
  { header: 'Submitted on', text: (c) => at(c.submittedAt) },
  { header: 'Assigned on', text: (c) => at(c.assignedAt) },
  { header: 'Regional head', text: (c) => contactText(c.contacts?.rh) ?? '' },
  { header: 'SSM', text: (c) => contactText(c.contacts?.ssm) ?? '' },
  { header: 'RM', text: (c) => contactText(c.contacts?.rm) ?? '' },
  { header: 'Engineer', text: (c) => contactText(c.contacts?.engineer) ?? '' },
  { header: 'SLA hours', align: 'right', text: (c) => count(c.slaHours) },
  { header: 'Response due', text: (c) => at(c.responseDueAt) },
  { header: 'Responded on', text: (c) => at(c.respondedAt) },
  { header: 'SLA due', text: (c) => at(c.slaDueAt) },
  { header: 'Proposed fix', text: (c) => c.proposedFix ?? '', wide: true },
  { header: 'Outcome', text: (c) => c.resolution?.outcome ?? '' },
  { header: 'Resolution note', text: (c) => c.resolution?.note ?? '', wide: true },
  { header: 'Resolved on', text: (c) => at(c.resolution?.at) },
  { header: 'Replacement', text: (c) => c.resolution?.replacement ?? '' },
  { header: 'Downtime (hours)', align: 'right', text: (c) => (c.resolution?.downtimeH == null ? '' : String(c.resolution.downtimeH)) },
  { header: 'Franchise sign-off', text: (c) => yes(c.frSignOff) },
  { header: 'Helpdesk validation', text: (c) => yes(c.hdValidation) },
  { header: 'Closed on', text: (c) => at(c.closedAt) },
  { header: 'Escalations', align: 'right', text: (c) => count(c.escalations?.length) },
  { header: 'Last escalation', text: (c) => last(c.escalations)?.note ?? '', wide: true },
  { header: 'Re-opened', align: 'right', text: (c) => count(c.reopens?.length) },
  { header: 'Re-open reason', text: (c) => last(c.reopens)?.reason ?? '', wide: true },
  { header: 'Updates', align: 'right', text: (c) => count(c.updates?.length) },
  { header: 'Last update', text: (c) => last(c.updates)?.text ?? '', wide: true },
  { header: 'Last update on', text: (c) => at(last(c.updates)?.at) },
  { header: 'Attachments', align: 'right', text: (c) => count(c.attachments?.length) },
  { header: 'Photo / video locations', text: (c) => joined(c.evidenceGeo?.map((g) => `${g.lat}, ${g.lng}`)), wide: true },
]

export function ComplaintsMis() {
  const navigate = useNavigate()
  const load = useApi(async () => (await fetchPages<ApiComplaint>('/complaints', { sort: '-receivedAt' }, 20_000)).items, [])
  return (
    <MisReport<ApiComplaint>
      title="Complaints queue"
      info="Every complaint, open, awaiting closure and closed, with its SLA, contacts, escalations, resolution and last update. View only."
      file="complaints-report"
      noun={['complaint', 'complaints']}
      load={load}
      columns={COLUMNS}
      canExport
      rowKey={(c) => c.complaintId}
      onOpen={(c) => navigate(`${BASE}/${encodeURIComponent(c.complaintId)}?source=report`)}
      date={(c) => c.receivedAt}
      dateLabel="Received"
      search={(c) => [c.complaintId, c.title, c.details, c.atmId, c.siteId, c.franchiseName, c.docket, c.ticketNo, c.ownerName]}
      searchHint="Search ID, ATM, docket, title"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: statusLabel, bar: true },
        { key: 'priority', label: 'Priority', any: 'Any priority', of: (c) => c.priority },
        { key: 'category', label: 'Category', any: 'All categories', of: (c) => c.category },
        { key: 'sub', label: 'Subcategory', any: 'All subcategories', of: (c) => c.subcategory },
        { key: 'department', label: 'Department', any: 'All departments', of: (c) => c.department },
        { key: 'sla', label: 'SLA', any: 'Any', of: (c) => sla(c).state },
        { key: 'state', label: 'State', any: 'All states', of: (c) => c.state },
        { key: 'project', label: 'Project', any: 'All projects', of: (c) => c.project },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (c) => c.atmId },
        { key: 'owner', label: 'Owner', any: 'Any owner', of: (c) => c.ownerName ?? 'Unassigned' },
        { key: 'via', label: 'Raised through', any: 'Any', of: (c) => c.raisedVia },
      ]}
      facts={(rows) => {
        const done = rows.filter((c) => c.status !== 'Open')
        const met = done.filter((c) => sla(c).state === 'Met').length
        return [
          { label: 'Complaints', value: count(rows.length), icon: 'inbox' },
          { label: 'Open', value: count(rows.length - done.length), icon: 'clock', tone: 'warning' },
          { label: 'Resolved or closed', value: count(done.length), icon: 'checkCircle' },
          { label: 'Past the SLA', value: countOf(rows, (c) => sla(c).state === 'Breached'), icon: 'alertTriangle', tone: 'danger' },
          { label: 'Resolved in SLA', value: `${percent(met, done.length)}%`, icon: 'shield', hint: `${count(met)} complaints` },
          { label: 'Escalated', value: countOf(rows, (c) => c.escalations?.length), icon: 'trendingUp' },
          { label: 'Re-opened', value: countOf(rows, (c) => c.reopens?.length), icon: 'refresh' },
          { label: 'ATMs', value: distinct(rows, (c) => c.atmId), icon: 'atm' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: statusLabel, pick: 'status' },
        { title: 'By category', icon: 'layers', by: (c) => c.category, pick: 'category' },
        { title: 'By priority', icon: 'alertCircle', by: (c) => c.priority, pick: 'priority' },
        { title: 'By SLA', icon: 'clock', by: (c) => sla(c).state, pick: 'sla' },
        { title: 'By state', icon: 'mapPin', by: (c) => c.state, pick: 'state' },
        { title: 'By ATM', icon: 'atm', by: (c) => c.atmId, pick: 'atm' },
        { title: 'By department', icon: 'building', by: (c) => c.department, pick: 'department' },
        { title: 'By owner', icon: 'users', by: (c) => c.ownerName ?? 'Unassigned', pick: 'owner' },
      ]}
    />
  )
}
