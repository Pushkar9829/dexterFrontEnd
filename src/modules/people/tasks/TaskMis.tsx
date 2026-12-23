import { useNavigate } from 'react-router-dom'
import { fetchAll } from '@/data/opsApi'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge } from '@/ds/ui'
import { countOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, TwoLines, at, count, joined, percent, type MisColumn } from '@/modules/reports/MisReport'
import { riskOf } from './taskExtras'
import { PRIORITY_TONE, STATUS_LABEL, slaLine, slaTone, type Task } from './taskTypes'

// MIS & Reports › Task report (client 23.12.2026): every task with all its recorded fields. View only; a task opens its
// own record, where evidence, comments and history are.

const closed = (t: Task) => t.status === 'Closed'
const risk = (t: Task) => (closed(t) ? '' : riskOf(t) >= 70 ? 'High' : riskOf(t) >= 40 ? 'Medium' : 'Low')
const sla = (t: Task) => (t.sla.overdue ? (closed(t) ? 'Closed after SLA' : 'Overdue') : closed(t) ? 'Closed within SLA' : 'Within SLA')

/** The register's columns first, under their own names, then the rest of the task. */
const COLUMNS: MisColumn<Task>[] = [
  { header: 'Task', text: (t) => `${t.title} (${t.taskId})`, cell: (t) => <TwoLines top={t.title} sub={t.taskId} /> },
  { header: 'Assignee', text: (t) => t.assignee?.name ?? 'Unassigned' },
  { header: 'Priority', text: (t) => t.priority, cell: (t) => <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge> },
  { header: 'SLA', text: (t) => slaLine(t.sla), cell: (t) => <Badge tone={slaTone(t.sla)}>{slaLine(t.sla)}</Badge> },
  { header: 'Risk', align: 'right', text: (t) => (closed(t) ? '' : String(riskOf(t))) },
  { header: 'Status', text: (t) => STATUS_LABEL[t.status], cell: (t) => <StatusBadge value={t.status} label={STATUS_LABEL[t.status]} /> },
  { header: 'Kind', text: (t) => t.kind },
  { header: 'Department', text: (t) => t.department },
  { header: 'Region', text: (t) => t.region },
  { header: 'Description', text: (t) => t.description ?? '', wide: true },
  { header: 'Expected outcome', text: (t) => t.expectedOutcome ?? '', wide: true },
  { header: 'Linked record', text: (t) => t.entityLabel || t.entityId || '', wide: true },
  { header: 'Source', text: (t) => t.source ?? '' },
  { header: 'Accountable owner', text: (t) => t.owner?.name ?? '' },
  { header: 'Reviewer', text: (t) => t.reviewer?.name ?? '' },
  { header: 'Approver', text: (t) => t.approver?.name ?? '' },
  { header: 'Approved', text: (t) => (t.approved ? 'Yes' : 'No') },
  { header: 'Created on', text: (t) => at(t.createdAt) },
  { header: 'Target hours', align: 'right', text: (t) => count(t.tatHours) },
  { header: 'Due on', text: (t) => at(t.dueAt) },
  { header: 'Closed on', text: (t) => at(t.closedAt) },
  { header: 'Parent task', text: (t) => t.parentId ?? '' },
  { header: 'Waiting on', text: (t) => joined(t.blockedBy) },
  {
    header: 'Evidence',
    align: 'right',
    text: (t) => (t.evidence?.length ? `${t.evidence.length} (${t.evidence.filter((e) => e.verified).length} verified)` : '0'),
  },
]

export default function TaskMis() {
  const navigate = useNavigate()
  const allow = useCanIn('Tasks')
  const load = useApi(() => fetchAll<Task>('/tasks', { sort: '-createdAt' }), [])
  return (
    <MisReport
      title="Task report"
      info="Every task with its people, dates, SLA, risk, evidence and closing details. View only. Risk is rule-based: share of SLA used, priority and status."
      file="task-report"
      noun={['task', 'tasks']}
      load={load}
      columns={COLUMNS}
      canExport={allow('Export')}
      rowKey={(t) => t.taskId}
      onOpen={(t) => navigate(`/communication-hub/team-tasks/my/${encodeURIComponent(t.taskId)}`)}
      date={(t) => t.createdAt}
      dateLabel="Created"
      search={(t) => [t.taskId, t.title, t.description, t.entityId, t.entityLabel, t.assignee?.name, t.owner?.name]}
      searchHint="Search task ID, title, entity or assignee"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: (t) => STATUS_LABEL[t.status], bar: true },
        { key: 'priority', label: 'Priority', any: 'Any priority', of: (t) => t.priority },
        { key: 'department', label: 'Department', any: 'Any department', of: (t) => t.department },
        { key: 'region', label: 'Region', any: 'Any region', of: (t) => t.region },
        { key: 'kind', label: 'Kind', any: 'Any kind', of: (t) => t.kind },
        { key: 'assignee', label: 'Assignee', any: 'Anyone', of: (t) => t.assignee?.name ?? 'Unassigned' },
        { key: 'owner', label: 'Accountable owner', any: 'Anyone', of: (t) => t.owner?.name },
        { key: 'sla', label: 'SLA', any: 'All', of: sla },
        { key: 'risk', label: 'Risk', any: 'Any risk', of: risk },
      ]}
      facts={(rows) => {
        const done = rows.filter(closed)
        const inTime = done.filter((t) => !t.sla.overdue).length
        const days = done.flatMap((t) => (t.closedAt ? [(Date.parse(t.closedAt) - Date.parse(t.createdAt)) / 86_400_000] : []))
        return [
          { label: 'Tasks', value: count(rows.length), icon: 'listChecks' },
          { label: 'Open', value: count(rows.length - done.length), icon: 'clock' },
          { label: 'Overdue', value: countOf(rows, (t) => !closed(t) && t.sla.overdue), icon: 'alertTriangle', tone: 'danger' },
          { label: 'Awaiting approval', value: countOf(rows, (t) => t.status === 'Pending Approval'), icon: 'shield', tone: 'warning' },
          { label: 'Waiting / blocked', value: countOf(rows, (t) => t.status === 'Waiting/Blocked'), icon: 'lock' },
          { label: 'Unassigned', value: countOf(rows, (t) => !t.assignee), icon: 'userPlus' },
          { label: 'Closed', value: count(done.length), icon: 'checkCircle' },
          {
            label: 'Closed within SLA',
            value: done.length ? `${percent(inTime, done.length)}%` : '—',
            icon: 'trendingUp',
            hint: `${count(inTime)} of ${count(done.length)} closed`,
          },
          {
            label: 'Average time to close',
            value: days.length ? `${(days.reduce((s, d) => s + d, 0) / days.length).toFixed(1)} days` : '—',
            icon: 'history',
          },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (t) => STATUS_LABEL[t.status], pick: 'status' },
        { title: 'By SLA', icon: 'clock', by: sla, pick: 'sla' },
        { title: 'By priority', icon: 'alertCircle', by: (t) => t.priority, pick: 'priority' },
        { title: 'By risk (open tasks)', icon: 'alertTriangle', by: risk, pick: 'risk' },
        { title: 'By department', icon: 'building', by: (t) => t.department, pick: 'department' },
        { title: 'By region', icon: 'mapPin', by: (t) => t.region, pick: 'region' },
        { title: 'By assignee', icon: 'users', by: (t) => t.assignee?.name ?? 'Unassigned', pick: 'assignee' },
        { title: 'By owner', icon: 'user', by: (t) => t.owner?.name, pick: 'owner' },
        { title: 'By kind', icon: 'layers', by: (t) => t.kind, pick: 'kind' },
      ]}
    />
  )
}
