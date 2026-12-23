// Operations pages whose access comes from the operations permission matrix (per role and per user), not from the
// route rule (routeBlock) the menu uses. Without this the menu showed these boxes to roles that then got "No access"
// on the page. Each check is the same one the page itself makes, so menu and page always agree.
import { isFranchiseSession } from '@/lib/auth'
import type { Role } from '@/lib/rbac'
import { toAccessPath } from '@/lib/pathAlias'
import { rightsFor } from '@/modules/operations/eod/access'
import { opsCan } from '@/modules/operations/intel/opsPerms'

const GATES: { prefix: string; can: (role: Role) => boolean }[] = [
  // most specific first: /operations/eod/monthly before /operations/eod
  { prefix: '/operations/eod/monthly', can: (r) => rightsFor('Monthly EOD', r).view },
  { prefix: '/operations/eod', can: (r) => rightsFor('Routine EOD', r).view },
  { prefix: '/operations/txn-data', can: (r) => rightsFor('Transaction Data', r).view },
  // cash registers and forecasts: the server answers only with operations View rights (requireOps in the backend)
  { prefix: '/operations/cbr', can: (r) => opsCan('CBR', 'View', undefined, r) },
  { prefix: '/cbr', can: (r) => opsCan('CBR', 'View', undefined, r) },
  { prefix: '/operations/cash-loading', can: (r) => opsCan('Cash Loading', 'View', undefined, r) },
  { prefix: '/operations/alf-forecast', can: (r) => opsCan('Forecasting', 'View', undefined, r) },
  { prefix: '/operations/alf', can: (r) => opsCan('ALF', 'View', undefined, r) },
  { prefix: '/operations/bm-cash-forecast', can: (r) => opsCan('Forecasting', 'View', undefined, r) },
  { prefix: '/operations/wla-statement', can: (r) => rightsFor('WLA Statement', r).view },
  { prefix: '/operations/tds', can: (r) => !isFranchiseSession() && rightsFor('TDS Letter', r).view },
  { prefix: '/operations/calling', can: (r) => opsCan('Calling', 'View', undefined, r) },
  { prefix: '/operations/wla-indent', can: (r) => r !== 'Franchisee' && opsCan('WLA Indent', 'View', undefined, r) },
  { prefix: '/operations/non-txn', can: (r) => r !== 'Franchisee' && opsCan('Penalty', 'View', undefined, r) },
  { prefix: '/operations/dms', can: (r) => r !== 'Franchisee' && opsCan('DMS', 'View', undefined, r) },
  { prefix: '/operations/mis', can: (r) => opsCan('MIS & Reports', 'View', undefined, r) },
  { prefix: '/operations/ai-overview', can: (r) => opsCan('AI Overview', 'View', undefined, r) },
  // Complaints follow the Operations matrix (module Complaint) on the server, plus Engineers on their assigned work.
  // The Operations dashboard sub-page reads /ops-dash (ERP Complaints rights, serverGates) — not gated here.
  { prefix: '/operations/complaints/operations', can: () => true },
  { prefix: '/operations/complaints', can: (r) => r === 'Engineer' || opsCan('Complaint', 'View', undefined, r) },
  // Postal & courier: any dak role may view; the server refuses writes without Postal / Courier Create / Process
  { prefix: '/operations/daak', can: (r) => opsCan('Postal / Courier', 'View', undefined, r) },
]

/** False when the operations permissions do not let this role open the page (menu boxes are hidden then). */
export function opsAllows(path: string, role: Role): boolean {
  const pathname = toAccessPath(path) // 21.12.2026: moved pages keep their old gate
  const g = GATES.find((x) => pathname === x.prefix || pathname.startsWith(`${x.prefix}/`))
  return !g || g.can(role)
}
