// Unified access (RBAC phase 4, frontend enforcement). One store for the signed-in user's effective permissions from
// GET /access/me plus the catalogue paths (GET /access/catalog), and ONE decision helper for every UI check:
//
//   accessCan(key, action, legacy)   — key/action are catalogue entries (backend src/modules/access/catalog.ts)
//
// The server flag decides who answers (access_settings.engine, set by the Super Admin):
//   'legacy' (default) / 'shadow'  → the legacy answer passed in by the caller (today's rule, unchanged), because the
//                                     server also still decides with the legacy checks in those modes;
//   'new'                           → the Super Admin's grants (me.keys), exactly what the server enforces then.
// When /access/me is not loaded (demo mode, network error, another user's stale copy) the legacy answer is used, so
// behaviour is identical to before this phase until the Super Admin switches the engine to 'new'.
//
// This file lives in the shared lib (no imports from rbac.ts / guard.tsx, which import it) so the legacy helpers
// (can, canIn, opsCan, rightsFor) can route through it too. See rbac-fe/docs/access-ui-inventory.md.
import { toAccessPath } from './pathAlias'
import { isReportView, reportActions, reportAllows } from './reportView'
import { useSyncExternalStore } from 'react'
import { apiEnabled, get } from './api'
import { getSession } from './auth'
import { getShowing, onPhoneApp } from './panel'

export type AccessEngine = 'legacy' | 'shadow' | 'new'
export type AccessOverride = {
  id: string
  key: string
  action: string
  effect: 'Grant' | 'Revoke'
  reason: string
  by: string
  at: string
  expiresAt?: string
  legacyId?: string
  expired?: boolean
}
export type AccessEffective = {
  userId: string | null
  role: string
  roles: string[]
  extraRoles: string[]
  replaceLoginRole: string[]
  overrides: AccessOverride[]
  superAdmin: boolean
  superAdminConflict: boolean
  engine: AccessEngine
  keys: Record<string, string[]>
  pages: string[]
  /**
   * RBAC phase 6: approval-chain transitions the user may act on, per chain key (backend chainCatalog.ts):
   * { 'ops.alf.request': { Verify: true, Approve: false }, … }. Computed by the server for the current flag mode.
   */
  chains?: Record<string, Record<string, boolean>>
}
/** The organisation of an SMF / MF / franchise login in the CRM; not sent for Dexter's own users. */
export type AccessOrganisation = { orgId: string; name: string; tier: string; superAdmin: boolean; members: number }
export type AccessMeData = AccessEffective & {
  canManagePermissions: boolean
  isSuperAdmin: boolean
  organisation?: AccessOrganisation
  /** May approve entries this person made. */
  selfApprove?: boolean
  /** Approval chains where a second person is not needed. */
  approvalOff?: string[]
}
/** "The maker cannot approve" does not apply to the signed-in user (or to this workflow). The server decides the same. */
export const ownEntryOk = (chain?: string) => !!me?.selfApprove || (!!chain && !!me?.approvalOff?.includes(chain))
/** Catalogue module as far as menu gating needs it (GET /access/catalog). */
export type AccessCatalogModule = { key: string; label: string; actions: string[]; paths: string[]; panels?: string[] }

/** Canonical catalogue key per legacy source — same table as the backend (catalog.ts LEGACY_MODULE_KEY / LEGACY_OPS_KEY). */
export const LEGACY_MODULE_KEY: Record<string, string> = {
  Legal: 'legal.documents',
  Finance: 'finance.sd',
  Onboarding: 'franchise.registrations',
  Franchise: 'franchise.master',
  Tasks: 'comm.tasks',
  Reports: 'mis.reports',
  HRMS: 'hr.attendance',
  Email: 'comm.email',
  Broadcast: 'comm.announcements',
  Users: 'hr.employees',
  Complaints: 'ops.complaints-dashboard',
  Setup: 'system.setup',
}
export const LEGACY_OPS_KEY: Record<string, string> = {
  CBR: 'ops.cbr',
  'Cash Loading': 'ops.cash-loading',
  ALF: 'ops.alf',
  'Routine EOD': 'ops.routine-eod',
  'Cash Audit EOD': 'ops.cash-audit-eod',
  'Monthly EOD': 'ops.monthly-eod',
  'WLA Statement': 'ops.wla-statement',
  'TDS Letter': 'ops.tds-letter',
  'Transaction Data': 'ops.txn-data',
  'Postal / Courier': 'ops.postal',
  'Field Transaction Dispute': 'ops.field-dispute',
  'Chargeback Dispute': 'ops.chargeback',
  Forecasting: 'ops.forecasting',
  Complaint: 'ops.complaints',
  'MIS & Reports': 'mis.ops-mis',
  'AI Overview': 'mis.ai-overview',
  Calling: 'ops.calling',
  DMS: 'ops.dms',
  'WLA Indent': 'ops.wla-indent',
  Penalty: 'ops.penalty',
}
/** Grants on this key are the old global action rights (lib/rbac `can`). */
export const BASELINE_KEY = 'identity.baseline-actions'

// ── store ──
let me: AccessMeData | null = null
let catalog: AccessCatalogModule[] | null = null
let failed = false
let inflight: Promise<AccessMeData | null> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const subscribeAccess = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))

type CatalogResponse = { sections: { modules: AccessCatalogModule[] }[] }
function loadCatalog() {
  if (catalog) return Promise.resolve(catalog)
  return get<CatalogResponse>('/access/catalog')
    .then(
      (c) =>
        (catalog = c.sections.flatMap((s) =>
          s.modules.map((m) => ({ key: m.key, label: m.label, actions: m.actions, paths: m.paths ?? [], panels: m.panels })),
        )),
    )
    .catch(() => null)
}

/** Load (or refresh with force) the signed-in user's effective access. Call on sign-in, user / role change and after access edits. */
export function loadAccessMe(force = false): Promise<AccessMeData | null> {
  if (!apiEnabled) return Promise.resolve(null)
  if (inflight) return inflight
  if (me && !force) return Promise.resolve(me)
  inflight = Promise.all([get<AccessMeData>('/access/me'), loadCatalog()])
    .then(([r]) => {
      me = r
      failed = false
      emit()
      return r
    })
    .catch(() => {
      failed = true
      emit()
      return null
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}
export const getAccessMe = () => me
/**
 * Phone app of a team member, or with a member picked in "Showing": payouts, bank accounts, legal papers, PVC and
 * installations are closed there, so their data is not asked for.
 */
export async function ownPapersClosed(): Promise<boolean> {
  if (!onPhoneApp()) return false
  if (getShowing()) return true
  const org = (await loadAccessMe().catch(() => null))?.organisation
  return !!org && !org.superAdmin
}
export const getAccessCatalog = () => catalog
/** The access data could not be read (no answer from the server). */
export const accessFailed = () => failed
/** Forget the cached access (sign-out, Super Admin transfer). Falls back to the legacy rules until reloaded. */
export function clearAccessMe() {
  me = null
  failed = false
  emit()
}
/** Access data when it belongs to the signed-in user (a copy left from a previous user is ignored). */
function current(role?: string): AccessMeData | null {
  if (!me) return null
  const s = getSession()
  if (!s) return null
  if (s.userId && me.userId && s.userId !== me.userId) return null
  if (s.role && me.role !== s.role) return null
  if (role && role !== me.role) return null
  return me
}
/** The new engine answers when the server runs ACCESS_ENGINE = 'new' and the loaded access is the signed-in user's. */
export function engineActive(role?: string): AccessMeData | null {
  const m = current(role)
  return m && m.engine === 'new' ? m : null
}

/** True when an access record (the user's own or a "View as" preview) allows key · action. */
export function allows(subject: Pick<AccessEffective, 'superAdmin' | 'keys'>, key: string, action: string): boolean {
  if (subject.superAdmin) return true
  return !!subject.keys[key]?.includes(action)
}

export type Legacy = boolean | (() => boolean)
const legacyOf = (l: Legacy) => (typeof l === 'function' ? l() : l)

/**
 * THE check for every UI decision: key · action from the catalogue, plus today's rule as `legacy`.
 * `role` (optional) — the role the legacy rule was evaluated for; when it is not the signed-in user's role the
 * legacy answer is used (e.g. the demo role switcher).
 */
export function accessCan(key: string, action: string, legacy: Legacy, role?: string): boolean {
  if (!reportAllows(action)) return false // MIS & Reports is view-only
  const m = engineActive(role)
  if (m) return allows(m, key, action)
  return legacyOf(legacy)
}
/** Any of the actions (e.g. View or View Own). */
export function accessCanAny(key: string, actions: string[], legacy: Legacy, role?: string): boolean {
  actions = reportActions(actions)
  if (!actions.length) return false
  const m = engineActive(role)
  if (m) return actions.some((a) => allows(m, key, a))
  return legacyOf(legacy)
}
/**
 * Approval-chain button check (RBAC phase 6). `transition` = the chain step the button runs (Verify, Approve, …; an
 * array = any of, e.g. a reject that the verifier or the approver may do). Engine 'new' → the server's answer for the
 * Super Admin's chain (role lists ∪ "alternatively" permissions, own-franchise / assigned-only rules) from
 * /access/me `chains`; otherwise (legacy / shadow / not loaded / older server without `chains`) → `legacy`, today's rule.
 * Record-level rules (maker-checker, thresholds, sign-offs already given) stay on the server.
 */
export function accessCanChain(chainKey: string, transition: string | string[], legacy: Legacy, role?: string): boolean {
  if (isReportView()) return false // approval steps are never taken from MIS & Reports
  const m = engineActive(role)
  if (!m || !m.chains) return legacyOf(legacy)
  const row = m.chains[chainKey]
  // the server's row is exact for the Super Admin too (who is NOT bypassed on the Finance approval chain / PVC policy
  // chains — only when listed, as today); without a row the Super Admin passes as before
  if (!row) return m.superAdmin ? true : legacyOf(legacy)
  return (Array.isArray(transition) ? transition : [transition]).some((t) => !!row[t])
}
/** Actions granted on a key by the new engine, or null when the legacy rules decide. */
export function engineActions(key: string, role?: string): string[] | null {
  const m = engineActive(role)
  if (!m) return null
  return reportActions(m.superAdmin ? ['*'] : (m.keys[key] ?? []))
}

// ── path → catalogue module (menu, hub tiles, page guard) ──
const strip = (p: string) => p.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
/** Catalogue module(s) governing a path: longest matching catalogue path ('/' matches only itself). */
export function modulesForPath(path: string, mods: AccessCatalogModule[] | null = catalog): AccessCatalogModule[] {
  if (!mods) return []
  const p = toAccessPath(strip(path))
  let best = -1
  let out: AccessCatalogModule[] = []
  for (const m of mods)
    for (const cp of m.paths) {
      const hit = cp === '/' ? p === '/' : p === cp || p.startsWith(`${cp}/`)
      if (!hit) continue
      if (cp.length > best) ((best = cp.length), (out = [m]))
      else if (cp.length === best && !out.includes(m)) out.push(m)
    }
  return out
}

/** Hook: `const { can, loading, perms, engine } = useAccess(); can('ops.dms', 'Edit', legacyRule)`. Re-renders on access changes. */
export function useAccess() {
  const perms = useSyncExternalStore(subscribeAccess, () => me)
  const loading = apiEnabled && !!getSession() && !perms && !failed
  return {
    can: (key: string, action: string, legacy: Legacy, role?: string) => accessCan(key, action, legacy, role),
    canAny: (key: string, actions: string[], legacy: Legacy, role?: string) => accessCanAny(key, actions, legacy, role),
    /** Approval-chain step button: canChain('ops.alf.request', 'Approve', legacyRule). */
    canChain: (chainKey: string, transition: string | string[], legacy: Legacy, role?: string) =>
      accessCanChain(chainKey, transition, legacy, role),
    loading,
    perms,
    engine: (perms?.engine ?? 'legacy') as AccessEngine,
    /** True when the Super Admin's grants decide (engine 'new'); false = legacy rules. */
    enforced: !!engineActive(),
  }
}
