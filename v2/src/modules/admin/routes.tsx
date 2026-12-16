// Module 10 · Access control, privacy, settings and reports (key `admin`). See modules/10-admin.md.
import { accessCan } from '@/lib/access'
import { Fragment, lazy, type ReactNode } from 'react'
import { Navigate, Route, useParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useAccessMe } from './access/api'

/** Remounts a record page when its URL id changes: no previous user / report (data, dialogs, employee link) is shown. */
function KeyedBy({ param, children }: { param: string; children: ReactNode }) {
  const p = useParams()
  return <Fragment key={p[param] ?? ''}>{children}</Fragment>
}

const UsersList = lazy(() => import('./Users').then((m) => ({ default: m.UsersList })))
const UserRecord = lazy(() => import('./Users').then((m) => ({ default: m.UserRecord })))
const RolesPage = lazy(() => import('./Roles'))
const AccessControlPage = lazy(() => import('./AccessControl'))
const SecurityPolicy = lazy(() => import('./SecurityPolicy'))
const BackupPage = lazy(() => import('./Backup'))
const DevicesPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.DevicesPage })))
const SessionsPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.SessionsPage })))
const LoginHistoryPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.LoginHistoryPage })))
const AlertsPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.AlertsPage })))
const AtmAuditTrail = lazy(() => import('./AtmAuditTrail'))
const AuditPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.AuditPage })))
const GrievancesPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.GrievancesPage })))
const BreachesPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.BreachesPage })))
const RightsPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.RightsPage })))
const ReportsCatalogue = lazy(() => import('./Reports').then((m) => ({ default: m.ReportsCatalogue })))
const ReportView = lazy(() => import('./Reports').then((m) => ({ default: m.ReportView })))
// The current Operations › Permissions screen, kept for roles that may only view it.
const ClassicOpsPermissions = lazy(() => import('@/pages/operations/intel/Permissions'))

/** Operations permissions now live in Roles & permissions › Operations (Admin only, routeBlock). Others keep the view-only screen. */
function OpsPermissions() {
  const role = useRole()
  const me = useAccessMe()
  return accessCan('identity.roles', 'View', role === 'Super Admin' || role === 'Admin', role) || me?.canManagePermissions ? <Navigate to="/governance/roles?tab=operations" replace /> : <ClassicOpsPermissions />
}

export const routes = (
  <>
    <Route path="/governance" element={<Navigate to="/governance/users-access" replace />} />
    <Route path="/governance/users-access" element={<UsersList />} />
    <Route path="/governance/users-access/:id" element={<KeyedBy param="id"><UserRecord /></KeyedBy>} />
    <Route path="/governance/roles" element={<RolesPage />} />
    <Route path="/governance/access" element={<AccessControlPage />} />
    <Route path="/operations/permissions" element={<OpsPermissions />} />
    <Route path="/governance/devices" element={<DevicesPage />} />
    <Route path="/governance/live-sessions" element={<SessionsPage />} />
    <Route path="/governance/login-history" element={<LoginHistoryPage />} />
    <Route path="/governance/alerts" element={<AlertsPage />} />
    <Route path="/governance/security-audit" element={<AuditPage />} />
    <Route path="/governance/atm-audit-trail" element={<AtmAuditTrail />} />
    <Route path="/governance/security-admin" element={<SecurityPolicy />} />
    {/* The old "Security policies" view showed hard-coded demo data; the real policy page replaces it. */}
    <Route path="/governance/security" element={<Navigate to="/governance/security-admin" replace />} />
    <Route path="/governance/backup" element={<BackupPage />} />
    <Route path="/governance/privacy/grievances" element={<GrievancesPage />} />
    <Route path="/governance/privacy/breaches" element={<BreachesPage />} />
    <Route path="/governance/privacy/rights" element={<RightsPage />} />
    <Route path="/reports" element={<ReportsCatalogue />} />
    <Route path="/reports/view/:id" element={<KeyedBy param="id"><ReportView /></KeyedBy>} />
  </>
)

export const nav = [
  { path: '/governance/users-access', label: 'Users & access', icon: 'userPlus', group: 'Access control', keywords: 'users accounts block unlock disable reset password mfa force sign out devices sessions overrides' },
  { path: '/governance/access', label: 'Access control', icon: 'shield', group: 'Access control', keywords: 'super admin roles permissions grid hierarchy custom role user access overrides expiry view as history version rollback transfer engine catalogue' },
  { path: '/governance/roles', label: 'Roles & permissions', icon: 'key', group: 'Access control', keywords: 'rights matrix module rights data scope master data operations permissions overrides legacy' },
  { path: '/governance/privacy/grievances', label: 'Privacy grievances', icon: 'message', group: 'Privacy', keywords: 'dpdp complaints grievance sla escalation' },
  { path: '/governance/privacy/breaches', label: 'Data breaches', icon: 'alertTriangle', group: 'Privacy', keywords: 'dpdp breach incident board report 72 hours' },
  { path: '/governance/privacy/rights', label: 'Rights requests', icon: 'listChecks', group: 'Privacy', keywords: 'dpdp access correction erasure nomination withdraw consent' },
  { path: '/governance/atm-audit-trail', label: 'Audit trail', icon: 'history', group: 'Sites & franchises', keywords: 'atm audit trail pdf download esign activity ip device history' },
  { path: '/reports', label: 'Reports', icon: 'chart', group: 'Reports', keywords: 'mis export schedules saved views data reports' },
]
