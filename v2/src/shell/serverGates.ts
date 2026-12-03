// Pages the server limits to fewer roles than the shared client rule (routeBlock in @/lib/rbac) allows. Without this,
// those roles saw the link in the menu and then got "This action is limited to Super Admin / Admin" on the page.
// This only hides or blocks more for the client; the server check stays the real gate. Keep in step with the backend:
//   governance security pages -> requireSecurityAdmin (backend/src/middleware/rbac.ts)
//   franchise uploads         -> UPLOAD_REVIEWERS (backend/src/modules/franuploads/routes.ts); Franchisee is already
//                                blocked from the web portal by routeBlock.
import type { Role } from '@/lib/rbac'

const SECURITY_ADMINS: Role[] = ['Super Admin', 'Admin']
const UPLOAD_REVIEWERS: Role[] = ['Super Admin', 'Admin', 'Sub-Admin', 'Operations Team']
/** Roles the server lets read /payout/* (PAYOUT_VIEW in backend/src/modules/payout/common.ts). */
export const PAYOUT_READERS: Role[] = ['Super Admin', 'Admin', 'Sub-Admin', 'Finance Team', 'MIS Team']

/** True when the server will answer /payout/* reads for this role. Pages shown to other roles skip those calls. */
export const canReadPayout = (role: Role | null | undefined): boolean => !!role && PAYOUT_READERS.includes(role)

/** Neutral note shown where payout-only figures are left out for the signed-in role. */
export const PAYOUT_HIDDEN_NOTE = 'Payout figures are visible to Finance, MIS and admins.'

const GATES: { prefix: string; roles: Role[]; why: string }[] = [
  ...['users-access', 'devices', 'live-sessions', 'login-history', 'alerts', 'security-audit'].map((p) => ({
    prefix: `/governance/${p}`,
    roles: SECURITY_ADMINS,
    why: 'This security page is limited to Super Admin and Admin.',
  })),
  { prefix: '/operations/site-expenses', roles: PAYOUT_READERS, why: 'Site expenses use payout data, which the server limits to Super Admin, Admin, Sub-Admin, Finance Team and MIS Team.' },
  { prefix: '/operations/franchise-uploads', roles: UPLOAD_REVIEWERS, why: 'Franchise uploads are reviewed by Super Admin, Admin, Sub-Admin and the Operations Team.' },
]

/** Reason the server will refuse this page for the role, or null. */
export function serverBlock(pathname: string, role: Role): string | null {
  const g = GATES.find((x) => pathname === x.prefix || pathname.startsWith(`${x.prefix}/`))
  return g && !g.roles.includes(role) ? g.why : null
}
