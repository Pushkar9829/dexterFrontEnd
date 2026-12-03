// People & communication (v2): HRMS (attendance, leave, expense claims), team tasks, email and announcements.
// Same paths as the current app, so links and bookmarks keep working. Also rebuilt: case email (/email/case/:trackerId),
// announcement reports (/work-management/broadcast/reports), push notifications (/governance/push-notifications and
// /push-notifications). Notices (/notices, /work-management/broadcast/notices) open the v2 Notifications page.
import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'

const Attendance = lazy(() => import('./hrms/Attendance'))
const Leave = lazy(() => import('./hrms/Leave'))
const Expenses = lazy(() => import('./hrms/Expenses'))
const ExpenseRecord = lazy(() => import('./hrms/ExpenseRecord'))
const ExpenseForm = lazy(() => import('./hrms/ExpenseForm'))
const TaskList = lazy(() => import('./tasks/TaskList'))
const TaskRecord = lazy(() => import('./tasks/TaskRecord'))
const TaskCreate = lazy(() => import('./tasks/TaskCreate'))
const CommandCenter = lazy(() => import('./tasks/CommandCenter'))
const Mailbox = lazy(() => import('./email/Mailbox'))
const MailRecord = lazy(() => import('./email/MailRecord'))
const BroadcastList = lazy(() => import('./broadcast/BroadcastList'))
const BroadcastRecord = lazy(() => import('./broadcast/BroadcastRecord'))
const BroadcastCompose = lazy(() => import('./broadcast/BroadcastCompose'))
const BroadcastReports = lazy(() => import('./broadcast/BroadcastReports'))
const CaseEmail = lazy(() => import('./caseEmail/CaseEmail'))
const NoticesRoute = lazy(() => import('./notices/NoticesRoute'))
const PushNotifications = lazy(() => import('./push/PushNotifications'))

const B = '/work-management/broadcast'

export const routes = (
  <>
    {/* HRMS: the hub of tiles is replaced by the attendance list. */}
    <Route path="/hrms" element={<Navigate to="/hrms/attendance" replace />} />
    <Route path="/hrms/attendance" element={<Attendance />} />
    <Route path="/hrms/leave" element={<Leave />} />
    <Route path="/hrms/expenses" element={<Expenses />} />
    <Route path="/hrms/expenses/new" element={<ExpenseForm />} />
    <Route path="/hrms/expenses/:claimNo" element={<ExpenseRecord />} />
    <Route path="/hrms/expenses/:claimNo/edit" element={<ExpenseForm />} />

    {/* Tasks: one list with tabs replaces the hub and the workspace views; old view paths open the matching tab. */}
    <Route path="/tasks" element={<TaskList key="open" preset="open" />} />
    <Route path="/tasks/my" element={<TaskList key="mine" preset="mine" />} />
    <Route path="/tasks/today" element={<TaskList key="today" preset="today" />} />
    <Route path="/tasks/overdue" element={<TaskList key="overdue" preset="overdue" />} />
    <Route path="/tasks/blocked" element={<TaskList key="blocked" preset="blocked" />} />
    <Route path="/tasks/approval-pending" element={<TaskList key="approval" preset="approval" />} />
    <Route path="/tasks/daily" element={<TaskList key="daily" preset="open" kind="Daily Routine" />} />
    <Route path="/tasks/monthly" element={<TaskList key="monthly" preset="open" kind="Monthly" />} />
    <Route path="/tasks/command-center" element={<CommandCenter />} />
    <Route path="/tasks/create" element={<TaskCreate />} />
    <Route path="/tasks/new" element={<TaskCreate />} />
    <Route path="/tasks/my/:taskId" element={<TaskRecord />} />
    <Route path="/work-management" element={<Navigate to="/tasks" replace />} />

    {/* Email: the hub is replaced by the inbox; messages open as records. */}
    <Route path="/email" element={<Navigate to="/email/inbox" replace />} />
    <Route path="/email/inbox" element={<Mailbox key="inbox" folder="inbox" />} />
    <Route path="/email/inbox/compose" element={<Mailbox key="compose" folder="inbox" compose />} />
    <Route path="/email/sent" element={<Mailbox key="sent" folder="sent" />} />
    <Route path="/email/drafts" element={<Mailbox key="drafts" folder="drafts" />} />
    <Route path="/email/m/:mailId" element={<MailRecord />} />
    <Route path="/email/case/:trackerId" element={<CaseEmail />} />

    {/* Announcements: overview, all, scheduled, drafts, published and the approval queue become one list with tabs. */}
    {/* Index child (not a plain path): the current app mounts a layout with an index here, which outranks a plain route. */}
    <Route path={B}>
      <Route index element={<BroadcastList key="all" />} />
    </Route>
    <Route path="/broadcast">
      <Route index element={<Navigate to={B} replace />} />
    </Route>
    <Route path={`${B}/overview`} element={<BroadcastList key="all" />} />
    <Route path={`${B}/all`} element={<BroadcastList key="all" />} />
    <Route path={`${B}/scheduled`} element={<BroadcastList key="scheduled" preset="Scheduled" />} />
    <Route path={`${B}/drafts`} element={<BroadcastList key="drafts" preset="Draft" />} />
    <Route path={`${B}/published`} element={<BroadcastList key="published" preset="Published" />} />
    <Route path={`${B}/approval-queue`} element={<BroadcastList key="approval" preset="Pending Approval" />} />
    <Route path={`${B}/create`} element={<BroadcastCompose key="new" />} />
    <Route path={`${B}/assistant`} element={<BroadcastCompose key="new" />} />
    <Route path={`${B}/b/:id`} element={<BroadcastRecord />} />
    <Route path={`${B}/b/:id/edit`} element={<BroadcastCompose key="edit" />} />
    <Route path={`${B}/reports`} element={<BroadcastReports />} />
    <Route path={`${B}/notices`} element={<NoticesRoute />} />
    <Route path="/notices" element={<NoticesRoute />} />

    {/* Push notifications (dashboard campaigns). */}
    <Route path="/governance/push-notifications" element={<PushNotifications />} />
    <Route path="/push-notifications" element={<PushNotifications />} />
  </>
)

export const nav: { path: string; label: string; icon: string; group: string; keywords?: string }[] = [
  { path: '/tasks', label: 'Team tasks', icon: 'listChecks', group: 'Communication', keywords: 'tasks assign reassign overdue blocked approval create' },
  { path: '/tasks/command-center', label: 'Task command centre', icon: 'chart', group: 'Communication', keywords: 'task command center sla kpi matrix' },
  { path: '/work-management/broadcast', label: 'Announcements', icon: 'megaphone', group: 'Communication', keywords: 'broadcast notices circular approval read acknowledgement' },
  { path: '/hrms/expenses', label: 'Expense claims', icon: 'receipt', group: 'People', keywords: 'claims reimbursement expenses approve' },
]
