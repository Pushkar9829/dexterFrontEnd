// RBAC phase 4: menus, hub tiles and the page guard follow the Super Admin's permissions (GET /access/me) when the
// server engine is 'new'; otherwise today's rules (routeBlock + serverBlock + opsAllows) decide, unchanged.
//
// A path is governed by the catalogue module whose `paths` match it (longest prefix). A page is open when the user has
// View or View Own on that module. Paths no catalogue module covers (profile, settings, support, …) keep the legacy rule.
// The same function filters the real menu (AppShell) and the "View as this user" preview (Access control), so the
// preview equals the menu that user gets.
import { oldPath } from './pathMoves'
import { toAccessPath } from '@/lib/pathAlias'
import { routeBlock, type Role } from '@/lib/rbac'
import {
  allows,
  engineActive,
  getAccessCatalog,
  modulesForPath,
  type AccessCatalogModule,
  type AccessEffective,
  type AccessOrganisation,
} from '@/lib/access'
import type { NavGroup, NavLink } from './nav'
import { networkBlock } from './networkPages'
import { serverBlock } from './serverGates'
import { opsAllows } from './opsGates'

/** Whose access decides: the signed-in user's (/access/me) or a previewed user's (/access/preview/:id). */
export type AccessSubject = Pick<AccessEffective, 'role' | 'superAdmin' | 'keys'> & {
  canManagePermissions?: boolean
  organisation?: AccessOrganisation
}

const VIEW = ['View', 'View Own']
const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`)
// 18.12.2026: rules are written against the old addresses; a moved page is checked under its old address.
const clean = (p: string) => oldPath(p.split(/[?#]/)[0])
const MANAGED_BY = 'Permissions are set by the Super Admin in Identity & Access › Access control.'
/** Franchise users work in the mobile app; on the web portal they keep only these (panel rule, not a permission). */
const FRANCHISEE_WEB = ['/user', '/dashboard', '/governance/privacy/my']

/**
 * Decision of the new engine for a path: null = open, a string = why it is closed, undefined = the catalogue does not
 * govern this path (the caller uses the legacy rule).
 */
export function engineBlock(
  path: string,
  s: AccessSubject,
  mods: AccessCatalogModule[] | null = getAccessCatalog(),
): string | null | undefined {
  const p = toAccessPath(clean(path))
  if (s.superAdmin) return null
  if (s.organisation) return networkBlock(p, s) // an SMF, MF or franchise working in the CRM
  if (s.role === 'Franchisee' && p !== '/' && !FRANCHISEE_WEB.some((x) => under(p, x)))
    return 'Franchise users use the mobile application. Only your profile, dashboard and privacy requests are available on the web portal.'
  if (under(p, '/identity-and-access/network-permissions'))
    return s.canManagePermissions ? null : `Network permissions are limited to the Super Admin. ${MANAGED_BY}`
  if (under(p, '/governance/access'))
    return s.canManagePermissions || allows(s, 'identity.roles', 'View')
      ? null
      : `Access control is limited to the Super Admin and administrators. ${MANAGED_BY}`
  if (under(p, '/franchise/transfers') && p.endsWith('/approve'))
    return allows(s, 'franchise.transfer-final-approval', 'Approve')
      ? null
      : `The final transfer approval needs "Transfer final approval". ${MANAGED_BY}`
  const ms = modulesForPath(p, mods)
  if (!ms.length) return undefined
  if (ms.some((m) => VIEW.some((a) => allows(s, m.key, a)))) return null
  return `Your access does not include ${ms[0].label}. ${MANAGED_BY}`
}

/** Engine decision for the signed-in user, or undefined when the legacy rules decide. */
function mine(path: string, role: Role): string | null | undefined {
  const m = engineActive(role)
  return m ? engineBlock(path, m) : undefined
}

/** Replaces `routeBlock(path, role)` in hub tiles / tab lists: same answer in legacy mode. */
export function routeGate(path: string, role: Role): string | null {
  path = oldPath(path)
  const e = mine(path, role)
  return e !== undefined ? e : routeBlock(path, role)
}

/** Page guard (AppShell): `routeBlock || serverBlock` in legacy mode, the Super Admin's permissions in 'new' mode. */
export function pageGate(path: string, role: Role): string | null {
  path = oldPath(path)
  const e = mine(path, role)
  return e !== undefined ? e : routeBlock(path, role) || serverBlock(path, role)
}

/** Replaces `!routeBlock(to) && !serverBlock(to) && opsAllows(to)` (sub-page switchers). */
export function linkGate(path: string, role: Role): boolean {
  path = oldPath(path)
  const e = mine(path, role)
  return e !== undefined ? e === null : !routeBlock(path, role) && !serverBlock(path, role) && opsAllows(path, role)
}

/** Legacy menu rule (unchanged from AppShell before phase 4). */
const legacyLink = (l: NavLink, role: Role) =>
  (!l.classic || !(routeBlock(oldPath(l.classic), role) || serverBlock(oldPath(l.classic), role))) && opsAllows(oldPath(l.to), role)

/** Engine rule for a menu link: open when its page (or one of its `also` sub-pages) is open; undefined = not governed. */
function engineLink(l: NavLink, s: AccessSubject, mods: AccessCatalogModule[] | null): boolean | undefined {
  const paths = [l.to, ...(l.also ?? [])]
  const ds = paths.map((p) => engineBlock(p, s, mods))
  if (ds.some((d) => d === null)) return true
  if (ds.some((d) => typeof d === 'string')) return false
  if (l.classic && l.classic !== l.to) {
    const d = engineBlock(l.classic, s, mods)
    if (d !== undefined) return d === null
  }
  return undefined
}

/**
 * THE menu filter. Without `subject`: the signed-in user (engine 'new' → permissions, else legacy rules).
 * With `subject` (Access control › View as): always the permissions of that subject; links the catalogue does not
 * govern fall back to the legacy rule for the subject's role.
 */
export function filterNav(
  groups: NavGroup[],
  role: Role,
  subject?: AccessSubject,
  mods: AccessCatalogModule[] | null = getAccessCatalog(),
): NavGroup[] {
  const s: AccessSubject | null = subject ?? engineActive(role)
  const ok = (l: NavLink) => {
    if (!s) return legacyLink(l, role)
    const e = engineLink(l, s, mods)
    return e !== undefined ? e : legacyLink(l, (subject?.role as Role) ?? role)
  }
  return groups.map((g) => ({ ...g, links: g.links.filter(ok) })).filter((g) => g.links.length > 0)
}
