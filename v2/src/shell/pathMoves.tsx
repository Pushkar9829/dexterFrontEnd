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
  ['/setup/masters', '/system-configuration/masters'],
  ['/setup/address-master', '/system-configuration/address-master'],
  ['/governance/security-admin', '/system-configuration/security-policy'],
  ['/governance/backup', '/system-configuration/backup'],
  ['/finance/company-settings', '/system-configuration/company-settings'],
]

const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`) || p.startsWith(`${prefix}?`) || p.startsWith(`${prefix}#`)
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
