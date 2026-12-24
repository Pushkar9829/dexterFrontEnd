// Pages the server limits to fewer roles than the shared client rule (routeBlock in @/lib/rbac) allows. Without this,
// those roles saw the link in the menu and then got "This action is limited to Super Admin / Admin" on the page.
// This only hides or blocks more for the client; the server check stays the real gate. Keep in step with the backend:
//   governance security pages -> requireSecurityAdmin (backend/src/middleware/rbac.ts)
//   franchise uploads         -> UPLOAD_REVIEWERS (backend/src/modules/franuploads/routes.ts); Franchisee is already
//                                blocked from the web portal by routeBlock.
import { isNetworkCrm } from '@/lib/auth'
import { accessCan } from '@/lib/access'
import { toAccessPath } from '@/lib/pathAlias'
import { getServerRights, type Role } from '@/lib/rbac'
import { getAccessMe } from '@/modules/admin/access/api'

const SECURITY_ADMINS: Role[] = ['Super Admin', 'Admin']
/** Privacy officers run the DPDP registers (officer guard in backend/src/modules/privacy/routes.ts). */
const PRIVACY_OFFICERS: Role[] = ['Super Admin', 'Admin', 'Legal Team']
const UPLOAD_REVIEWERS: Role[] = ['Super Admin', 'Admin', 'Sub-Admin', 'Operations Team']
/** Roles the server lets read /payout/* (PAYOUT_VIEW in backend/src/modules/payout/common.ts). */
export const PAYOUT_READERS: Role[] = ['Super Admin', 'Admin', 'Sub-Admin', 'Finance Team', 'MIS Team']

/** True when the server will answer /payout/* reads for this role (organisations see released payouts only, elsewhere). Pages shown to other roles skip those calls. */
export const canReadPayout = (role: Role | null | undefined): boolean =>
  !!role && !isNetworkCrm() && accessCan('finance.payouts', 'View', PAYOUT_READERS.includes(role), role)

/** Neutral note shown where payout-only figures are left out for the signed-in role. */
export const PAYOUT_HIDDEN_NOTE = 'Payout figures are visible to Finance, MIS and admins.'

const GATES: { prefix: string; roles: Role[]; why: string; exact?: boolean }[] = [
  ...['users-access', 'devices', 'live-sessions', 'login-history', 'alerts', 'security-audit'].map((p) => ({
    prefix: `/governance/${p}`,
    roles: SECURITY_ADMINS,
    why: 'This security page is limited to Super Admin and Admin.',
  })),
  {
    prefix: '/operations/site-expenses',
    roles: PAYOUT_READERS,
    why: 'Site expenses use payout data, which the server limits to Super Admin, Admin, Sub-Admin, Finance Team and MIS Team.',
  },
  {
    prefix: '/operations/franchise-uploads',
    roles: UPLOAD_REVIEWERS,
    why: 'Franchise uploads are reviewed by Super Admin, Admin, Sub-Admin and the Operations Team.',
  },
  // DPDP registers: everyone keeps My privacy (/governance/privacy/my); the rest is for privacy officers.
  ...[
    '/governance/compliance',
    '/governance/privacy/consent',
    '/governance/privacy/retention',
    '/governance/privacy/vendors',
    '/governance/privacy/grievances',
    '/governance/privacy/breaches',
    '/governance/privacy/rights',
  ].map((prefix) => ({
    prefix,
    roles: PRIVACY_OFFICERS,
    why: 'The privacy registers are run by the privacy officers (Super Admin, Admin and the Legal Team). Your own requests are under My privacy.',
  })),
  {
    prefix: '/governance/privacy',
    exact: true,
    roles: PRIVACY_OFFICERS,
    why: 'DPDP compliance is run by the privacy officers (Super Admin, Admin and the Legal Team). Your own requests are under My privacy.',
  },
]

// Module rights (Identity & Access › Roles & permissions): a page whose module the role cannot View is hidden from
// the menu and blocked, so the menu follows the rights the server enforces (backend/src/modules/rbac/defaults.ts).
const MODULE_PAGES: { prefix: string; module: string }[] = [
  { prefix: '/finance', module: 'Finance' },
  { prefix: '/operations/site-expenses', module: 'Finance' },
  { prefix: '/legal', module: 'Legal' },
  { prefix: '/onboarding/applications', module: 'Onboarding' },
  { prefix: '/kyc', module: 'Onboarding' },
  { prefix: '/franchise', module: 'Franchise' },
  { prefix: '/tasks', module: 'Tasks' },
  { prefix: '/reports', module: 'Reports' },
  { prefix: '/hrms', module: 'HRMS' },
  { prefix: '/email', module: 'Email' },
  { prefix: '/work-management/broadcast', module: 'Broadcast' },
  // complaints themselves follow the Operations matrix (opsGates); only the Operations dashboard reads /ops-dash
  { prefix: '/operations/complaints/operations', module: 'Complaints' },
  { prefix: '/setup', module: 'Setup' },
]
const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

/** Reason the server will refuse this page for the role, or null. */
export function serverBlock(pathname: string, role: Role): string | null {
  pathname = toAccessPath(pathname) // the lists above name the old addresses
  // Access control (RBAC phases 1-3): readers are the Super Admin, holders of identity.roles View (Admin by default) and
  // users granted Manage permissions (GET /access/me); the page itself is read-only for everyone but them.
  if (under(pathname, '/governance/access')) {
    const me = getAccessMe()
    if (role === 'Super Admin' || role === 'Admin' || me?.canManagePermissions || me?.keys['identity.roles']?.includes('View')) return null
    return 'Access control is limited to the Super Admin and administrators.'
  }
  const g = GATES.find((x) => (x.exact ? pathname === x.prefix : under(pathname, x.prefix)))
  if (g && !g.roles.includes(role)) return g.why
  const rights = getServerRights()
  const m = rights && rights.role === role ? MODULE_PAGES.find((x) => under(pathname, x.prefix)) : undefined
  if (m && !(rights!.modules[m.module] ?? []).includes('View'))
    return `Your role does not have View rights on ${m.module}. Rights are set in Identity & Access › Access control.`
  return null
}
