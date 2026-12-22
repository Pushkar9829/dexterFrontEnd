// People & communication (v2): HRMS (attendance, leave, expense claims), team tasks, email and announcements.
// Email, announcements, push notifications and tasks live under /communication-hub/…, like their breadcrumb; the old
// addresses forward there (lib/pathAlias), keeping ids and ?query.
import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { FOLDERS } from './email/mailTypes'
import { MovedRedirect } from '@/lib/MovedRedirect'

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

const HUB = '/communication-hub'
const T = `${HUB}/team-tasks`
const E = `${HUB}/email`
const B = `${HUB}/announcements`
/** Old addresses (each with everything under it) that forward to the ones above. */
const MOVED = ['/email', '/work-management/broadcast', '/broadcast', '/governance/push-notifications', '/push-notifications', '/tasks']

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
    <Route path={T} element={<TaskList key="open" preset="open" />} />
    <Route path={`${T}/my`} element={<TaskList key="mine" preset="mine" />} />
    <Route path={`${T}/today`} element={<TaskList key="today" preset="today" />} />
    <Route path={`${T}/overdue`} element={<TaskList key="overdue" preset="overdue" />} />
    <Route path={`${T}/blocked`} element={<TaskList key="blocked" preset="blocked" />} />
    <Route path={`${T}/approval-pending`} element={<TaskList key="approval" preset="approval" />} />
    <Route path={`${T}/daily`} element={<TaskList key="daily" preset="open" kind="Daily Routine" />} />
    <Route path={`${T}/monthly`} element={<TaskList key="monthly" preset="open" kind="Monthly" />} />
    <Route path={`${T}/command-center`} element={<CommandCenter />} />
    <Route path={`${T}/create`} element={<TaskCreate />} />
    <Route path={`${T}/my/:taskId`} element={<TaskRecord />} />

    {/* Email: the hub is replaced by the inbox; messages open as records. */}
    <Route path={HUB} element={<Navigate to="/section/communication-hub" replace />} />
    <Route path={E} element={<Navigate to={`${E}/inbox`} replace />} />
    {FOLDERS.map((f) => (
      <Route key={f.value} path={f.path} element={<Mailbox key={f.value} folder={f.value} />} />
    ))}
    <Route path={`${E}/inbox/compose`} element={<Mailbox key="compose" folder="inbox" compose />} />
    <Route path={`${E}/m/:mailId`} element={<MailRecord />} />
    <Route path={`${E}/case/:trackerId`} element={<CaseEmail />} />

    {/* Announcements: overview, all, scheduled, drafts, published and the approval queue become one list with tabs. */}
    <Route path={B} element={<BroadcastList key="all" />} />
    <Route path={`${B}/scheduled`} element={<BroadcastList key="scheduled" preset="Scheduled" />} />
    <Route path={`${B}/drafts`} element={<BroadcastList key="drafts" preset="Draft" />} />
    <Route path={`${B}/published`} element={<BroadcastList key="published" preset="Published" />} />
    <Route path={`${B}/approval-queue`} element={<BroadcastList key="approval" preset="Pending Approval" />} />
    <Route path={`${B}/create`} element={<BroadcastCompose key="new" />} />
    <Route path={`${B}/b/:id`} element={<BroadcastRecord />} />
    <Route path={`${B}/b/:id/edit`} element={<BroadcastCompose key="edit" />} />
    <Route path={`${B}/reports`} element={<BroadcastReports />} />
    <Route path={`${B}/notices`} element={<NoticesRoute />} />
    <Route path="/notices" element={<NoticesRoute />} />

    {/* Push notifications (dashboard campaigns). */}
    <Route path={`${HUB}/push-notifications`} element={<PushNotifications />} />

    <Route path="/work-management" element={<MovedRedirect />} />
    {MOVED.map((from) => (
      <Route key={from} path={`${from}/*`} element={<MovedRedirect />} />
    ))}
  </>
)

export const nav: { path: string; label: string; icon: string; group: string; keywords?: string }[] = [
  {
    path: '/communication-hub/team-tasks',
    label: 'Team tasks',
    icon: 'listChecks',
    group: 'Overview',
    keywords: 'tasks assign reassign overdue blocked approval create command centre center sla kpi matrix workload',
  },
  {
    path: '/communication-hub/announcements',
    label: 'Announcements',
    icon: 'megaphone',
    group: 'Overview',
    keywords: 'broadcast notices circular approval read acknowledgement',
  },
  { path: '/hrms/expenses', label: 'Expense claims', icon: 'receipt', group: 'People', keywords: 'claims reimbursement expenses approve' },
]
