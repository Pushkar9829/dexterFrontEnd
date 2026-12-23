// Module 10 · Access control, privacy, settings and reports (key `admin`). See modules/10-admin.md.
import { Moved } from '@/shell/pathMoves'
import { accessCan } from '@/lib/access'
import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useAccessMe } from './access/api'
import { KeyedBy } from '@/modules/common/KeyedBy'

const UsersList = lazy(() => import('./Users').then((m) => ({ default: m.UsersList })))
const UserRecord = lazy(() => import('./Users').then((m) => ({ default: m.UserRecord })))
const NetworkPermissionsPage = lazy(() => import('@/modules/organisation/NetworkPermissions'))
const AccessControlPage = lazy(() => import('./AccessControl'))
const SecurityPolicy = lazy(() => import('./SecurityPolicy'))
const DevicesPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.DevicesPage })))
const SessionsAndLoginsPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.SessionsAndLoginsPage })))
const AlertsPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.AlertsPage })))
const AtmAuditTrail = lazy(() => import('./AtmAuditTrail'))
const AuditPage = lazy(() => import('./SecurityLogs').then((m) => ({ default: m.AuditPage })))
const GrievancesPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.GrievancesPage })))
const BreachesPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.BreachesPage })))
const RightsPage = lazy(() => import('./PrivacyLists').then((m) => ({ default: m.RightsPage })))
const ReportsCatalogue = lazy(() => import('./Reports').then((m) => ({ default: m.ReportsCatalogue })))
const ReportView = lazy(() => import('./Reports').then((m) => ({ default: m.ReportView })))
// The current Operations › Permissions screen, kept for roles that may only view it.
const ClassicOpsPermissions = lazy(() => import('@/modules/operations/intel/Permissions'))

/** Operations permissions now live in Roles & permissions › Operations (Admin only, routeBlock). Others keep the view-only screen. */
function OpsPermissions() {
  const role = useRole()
  const me = useAccessMe()
  return accessCan('identity.roles', 'View', role === 'Super Admin' || role === 'Admin', role) || me?.canManagePermissions ? (
    <Navigate to="/identity-and-access/access-control?tab=permissions" replace />
  ) : (
    <ClassicOpsPermissions />
  )
}

export const routes = (
  <>
    <Route path="/governance" element={<Navigate to="/identity-and-access/users-access" replace />} />
    <Route path="/identity-and-access" element={<Navigate to="/identity-and-access/users-access" replace />} />
    <Route path="/identity-and-access/users-access" element={<UsersList />} />
    <Route path="/governance/users-access" element={<Moved />} />
    <Route
      path="/identity-and-access/users-access/:id"
      element={
        <KeyedBy param="id">
          <UserRecord />
        </KeyedBy>
      }
    />
    <Route path="/governance/users-access/:id" element={<Moved />} />
    {/* 17.12.2026: Roles & permissions retired — rights are set in Access control. */}
    <Route path="/governance/roles" element={<Navigate to="/identity-and-access/access-control" replace />} />
    <Route path="/identity-and-access/access-control" element={<AccessControlPage />} />
    <Route path="/governance/access" element={<Moved />} />
    <Route path="/identity-and-access/network-permissions" element={<NetworkPermissionsPage />} />
    <Route path="/operations/permissions" element={<OpsPermissions />} />
    <Route path="/identity-and-access/devices" element={<DevicesPage />} />
    <Route path="/governance/devices" element={<Moved />} />
    {/* 17.12.2026: Sessions and Login history are one page (switch at the top right). */}
    <Route path="/identity-and-access/sessions" element={<SessionsAndLoginsPage />} />
    <Route path="/governance/live-sessions" element={<Moved />} />
    <Route path="/governance/login-history" element={<Navigate to="/identity-and-access/sessions?view=history" replace />} />
    <Route path="/identity-and-access/alerts" element={<AlertsPage />} />
    <Route path="/governance/alerts" element={<Moved />} />
    <Route path="/identity-and-access/audit-log" element={<AuditPage />} />
    <Route path="/governance/security-audit" element={<Moved />} />
    <Route path="/identity-and-access/atm-audit-trail" element={<AtmAuditTrail />} />
    <Route path="/governance/atm-audit-trail" element={<Moved />} />
    <Route path="/system-configuration/security-policy" element={<SecurityPolicy />} />
    <Route path="/governance/security-admin" element={<Moved />} />
    {/* The old "Security policies" view showed hard-coded demo data; the real policy page replaces it. */}
    <Route path="/governance/security" element={<Navigate to="/system-configuration/security-policy" replace />} />
    <Route path="/governance/privacy/grievances" element={<GrievancesPage />} />
    <Route path="/governance/privacy/breaches" element={<BreachesPage />} />
    <Route path="/governance/privacy/rights" element={<RightsPage />} />
    <Route path="/reports" element={<ReportsCatalogue />} />
    <Route
      path="/reports/view/:id"
      element={
        <KeyedBy param="id">
          <ReportView />
        </KeyedBy>
      }
    />
  </>
)

export const nav = [
  {
    path: '/identity-and-access/users-access',
    label: 'Users & access',
    icon: 'userPlus',
    group: 'Access control',
    keywords: 'users accounts block unlock disable reset password mfa force sign out devices sessions overrides',
  },
  {
    path: '/identity-and-access/access-control',
    label: 'Access control',
    icon: 'shield',
    group: 'Access control',
    keywords:
      'super admin roles permissions grid hierarchy custom role user access overrides expiry view as history version rollback transfer engine catalogue',
  },
  {
    path: '/identity-and-access/network-permissions',
    label: 'Network permissions',
    icon: 'layers',
    group: 'Access control',
    keywords: 'smf mf franchise super master maximum limit boxes actions approve logins network',
  },
  {
    path: '/governance/privacy/grievances',
    label: 'Privacy grievances',
    icon: 'message',
    group: 'Privacy',
    keywords: 'dpdp complaints grievance sla escalation',
  },
  {
    path: '/governance/privacy/breaches',
    label: 'Data breaches',
    icon: 'alertTriangle',
    group: 'Privacy',
    keywords: 'dpdp breach incident board report 72 hours',
  },
  {
    path: '/governance/privacy/rights',
    label: 'Rights requests',
    icon: 'listChecks',
    group: 'Privacy',
    keywords: 'dpdp access correction erasure nomination withdraw consent',
  },
  { path: '/reports', label: 'Reports', icon: 'chart', group: 'Reports', keywords: 'mis export schedules saved views data reports' },
]
