// Work Management tasks (backend /tasks): types, labels and helpers shared by the list, record and form.
import { get } from '@/lib/api'

export type Priority = 'Critical' | 'High' | 'Medium' | 'Low'
export type TaskStatus = 'New' | 'Assigned' | 'In Progress' | 'Pending Approval' | 'Waiting/Blocked' | 'Closed'
export type Kind = 'Ad-hoc' | 'Daily Routine' | 'Monthly'
export type PersonRef = { employeeId?: string; name: string }
export type Sla = { elapsedMin: number; targetMin: number; remainingMin: number; pct: number; due: string; overdue: boolean; closed: boolean; tone: string }
export type Evidence = { evId: string; name: string; fileId?: string; type: string; size: number; label: string; by: string; at: string; verified: boolean; verifiedBy?: string }
export type Comment = { commentId: string; by: string; role: string; at: string; text: string }
export type AuditEntry = { at: string; kind: string; title: string; detail: string; by: string }
export type Task = {
  taskId: string
  title: string
  description?: string
  expectedOutcome?: string
  priority: Priority
  status: TaskStatus
  department: string
  region: string
  kind: Kind
  source?: string
  entityId?: string
  entityLabel?: string
  assignee?: PersonRef
  owner?: PersonRef & { userId?: string }
  reviewer?: PersonRef
  approver?: PersonRef
  tatHours: number
  dueAt: string
  closedAt?: string
  parentId?: string
  subtask?: boolean
  depLabel?: string
  blockedBy: string[]
  approved?: boolean
  evidence?: Evidence[]
  comments?: Comment[]
  audit?: AuditEntry[]
  createdAt: string
  sla: Sla
  /** Rule-based risk computed by the server (same formula as taskExtras riskOf). */
  risk?: number
}
export type TaskDetail = Task & {
  subtasks: { taskId: string; title: string; status: TaskStatus; assignee?: PersonRef; depLabel?: string }[]
  blockers: { taskId: string; title: string; status: TaskStatus; depLabel?: string }[]
  blocks: { taskId: string; title: string; status: TaskStatus }[]
}

export const PRIORITIES: Priority[] = ['Critical', 'High', 'Medium', 'Low']
export const STATUSES: TaskStatus[] = ['New', 'Assigned', 'In Progress', 'Pending Approval', 'Waiting/Blocked', 'Closed']
export const DEPTS = ['Sales', 'Franchise', 'Verification', 'Finance', 'Legal', 'Operations', 'Projects', 'Support']
export const REGIONS = ['West', 'North', 'South', 'East']
export const KINDS: Kind[] = ['Ad-hoc', 'Daily Routine', 'Monthly']
export const LIFECYCLE: TaskStatus[] = ['New', 'Assigned', 'In Progress', 'Pending Approval', 'Closed']

export const PRIORITY_TONE: Record<Priority, string> = { Critical: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }
export const STATUS_TONE: Record<TaskStatus, string> = { New: 'neutral', Assigned: 'sky', 'In Progress': 'info', 'Pending Approval': 'warning', 'Waiting/Blocked': 'danger', Closed: 'success' }
export const STATUS_LABEL: Record<TaskStatus, string> = { New: 'New', Assigned: 'Assigned', 'In Progress': 'In progress', 'Pending Approval': 'Awaiting approval', 'Waiting/Blocked': 'Waiting / blocked', Closed: 'Closed' }

export const fmtMins = (min: number) => {
  const m = Math.abs(Math.round(min))
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
}
/** "4h 10m left" / "2d 3h overdue" / "Closed within SLA". */
export function slaLine(s: Sla) {
  if (s.closed) return s.overdue ? 'Closed after SLA' : 'Closed within SLA'
  return s.overdue ? `${fmtMins(s.remainingMin)} overdue` : `${fmtMins(s.remainingMin)} left`
}
export const slaTone = (s: Sla) => (s.closed ? (s.overdue ? 'danger' : 'success') : s.overdue || s.remainingMin <= 240 ? 'danger' : s.remainingMin <= 720 ? 'warning' : 'info')

export type Employee = { employeeId: string; name: string; designation?: string; department?: string }
let people: Promise<Employee[]> | null = null
/** Active employees for people pickers (GET /employees/picker, open to every staff role). Cached per page load. */
export function loadPeople() {
  if (!people) people = get<{ items: Employee[] }>('/employees/picker', { limit: 500 }).then((r) => r.items ?? []).catch(() => ((people = null), []))
  return people
}
