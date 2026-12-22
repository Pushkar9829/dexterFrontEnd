// 18.12.2026: pages of Identity & Access and System Configuration live under their section's address
// (/identity-and-access/…, /system-configuration/…). The old addresses still work: they forward to the new ones,
// and access rules (catalogue paths on the server, role gates here) keep matching the old address, so who can
// open what is unchanged.
import { Navigate, useLocation } from 'react-router-dom'

/** [old address, new address] */
export const PATH_MOVES: [string, string][] = [
  ['/governance/users-access', '/identity-and-access/users-access'],
  ['/governance/devices', '/identity-and-access/devices'],
  ['/governance/live-sessions', '/identity-and-access/sessions'],
  ['/governance/alerts', '/identity-and-access/alerts'],
  ['/governance/access', '/identity-and-access/access-control'],
  ['/governance/security-audit', '/identity-and-access/audit-log'],
  ['/governance/atm-audit-trail', '/identity-and-access/atm-audit-trail'],
  ['/setup/masters', '/system-configuration/masters-dropdownlist'],
  ['/system-configuration/masters', '/system-configuration/masters-dropdownlist'], // renamed 21.12.2026 (client)
  // 21.12.2026: the settings pages without a box sit under System Configuration too, like their breadcrumb
  ['/setup/sla-rules', '/system-configuration/sla-rules'],
  ['/setup/complaint-types', '/system-configuration/complaint-types'],
  ['/setup/escalation-matrix/hierarchy', '/system-configuration/escalation-contacts'],
  ['/setup/business-settings/org-unit', '/system-configuration/organization-units'],
  ['/setup/business-settings', '/system-configuration/business-settings'],
  ['/setup/hierarchy', '/system-configuration/hierarchy'],
  ['/setup/notifications', '/system-configuration/notifications'],
  ['/setup/workflow-audit', '/system-configuration/workflow-audit'],
  ['/setup/address-master', '/system-configuration/address-master'],
  ['/governance/security-admin', '/system-configuration/security-policy'],
  ['/finance/company-settings', '/system-configuration/company-settings'],
]

const under = (p: string, prefix: string) =>
  p === prefix || p.startsWith(`${prefix}/`) || p.startsWith(`${prefix}?`) || p.startsWith(`${prefix}#`)
const swap = (p: string, from: string, to: string) => to + p.slice(from.length)

/** New address → the old one (what access rules are written against). Other addresses are returned as they are. */
export function oldPath(p: string): string {
  const hit = PATH_MOVES.find(([, to]) => under(p, to))
  return hit ? swap(p, hit[1], hit[0]) : p
}

/** Old address → the new one. Other addresses are returned as they are. */
export function newPath(p: string): string {
  const hit = PATH_MOVES.find(([from]) => under(p, from))
  return hit ? swap(p, hit[0], hit[1]) : p
}

/** Route element for an old address: forwards to the new one, keeping the rest of the path, ?query and #hash. */
export function Moved() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={newPath(pathname) + search + hash} replace />
}
