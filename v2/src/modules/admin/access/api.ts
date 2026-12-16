// Access control (RBAC phases 1-3) — client for the backend /access routes (unified permission catalogue + engine).
// The server is the source of truth; this module only loads, caches the signed-in user's effective access for menu
// gating, and calls the write routes (every write needs a reason and creates a version on the server).
import { useSyncExternalStore } from 'react'
import { apiEnabled, del, get, patch, post, put } from '@/lib/api'

export type CatalogModule = { key: string; label: string; description?: string; actions: string[]; group: string; paths: string[]; panels: string[]; legacy: string }
export type Catalog = { actions: string[]; panels: string[]; sections: { key: string; label: string; modules: CatalogModule[] }[]; size: { sections: number; modules: number; actions: number } }
export type AccessRole = {
  key: string
  name: string
  description?: string
  department?: string
  parentRole?: string
  level: number
  panels: string[]
  dataScope: string
  legacyDataScope?: string
  masterAccess?: string
  kind: 'login' | 'ops' | 'project' | 'custom'
  system: boolean
  active: boolean
  users?: number
  updatedBy?: string
  updatedAt?: string
}
export type Override = { id: string; key: string; action: string; effect: 'Grant' | 'Revoke'; reason: string; by: string; at: string; expiresAt?: string; legacyId?: string; expired?: boolean }
export type Effective = {
  userId: string | null
  role: string
  roles: string[]
  extraRoles: string[]
  replaceLoginRole: string[]
  overrides: Override[]
  superAdmin: boolean
  superAdminConflict: boolean
  engine: 'legacy' | 'shadow' | 'new'
  keys: Record<string, string[]>
  pages: string[]
}
export type AccessMe = Effective & { canManagePermissions: boolean; isSuperAdmin: boolean }
export type VersionChange = { type: 'grant' | 'role' | 'user' | 'settings'; ref: string; before?: unknown; after?: unknown }
export type Version = { version: number; at: string; by: { userId: string; name: string; role: string }; kind: string; reason: string; changes: VersionChange[]; changeCount: number; rolledBackTo?: number }
export type SuperAdminDetails = {
  superAdmin: { userId: string; name: string; email: string; mobile?: string; employeeId?: string; status?: string; lastLoginAt?: string } | null
  conflicts: { userId: string; name: string; email: string; flaggedAt?: string }[]
  pendingTransfer: { transferId: string; toUserId: string; expiresAt: string } | null
}
export type EngineSettings = { engine: 'legacy' | 'shadow' | 'new'; ceiling: boolean; migratedAt?: string; updatedBy?: string; updatedAt?: string; shadowMismatches7d?: number }
export type UserAccess = {
  user: { userId: string; name: string; email: string; role: string; status: string; employeeId?: string; franchiseId?: string; superAdminConflict?: boolean }
  access: { roles: string[]; replaceLoginRole: string[]; overrides: Override[]; stored: boolean }
  effective: Effective
}

// ── signed-in user's effective access (menu gating + read-only decisions) ──
let me: AccessMe | null = null
let inflight: Promise<AccessMe | null> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export function loadAccessMe(force = false): Promise<AccessMe | null> {
  if (!apiEnabled) return Promise.resolve(null)
  if (inflight) return inflight
  if (me && !force) return Promise.resolve(me)
  inflight = get<AccessMe>('/access/me')
    .then((r) => {
      me = r
      emit()
      return r
    })
    .catch(() => null)
    .finally(() => {
      inflight = null
    })
  return inflight
}
export const getAccessMe = () => me
export const clearAccessMe = () => {
  me = null
  emit()
}
export function useAccessMe() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => me,
  )
}

// ── reads ──
export const fetchCatalog = () => get<Catalog>('/access/catalog')
export const fetchRoles = () => get<{ items: AccessRole[]; meta: { dataScopes: string[]; panels: string[]; loginRoles: string[] } }>('/access/roles')
export const fetchGrants = () => get<{ grants: Record<string, Record<string, string[]>> }>('/access/grants')
export const fetchUserAccess = (userId: string) => get<UserAccess>(`/access/users/${encodeURIComponent(userId)}`)
export const fetchPreview = (userId: string) => get<Effective>(`/access/preview/${encodeURIComponent(userId)}`)
export const fetchVersions = (limit = 100) => get<{ items: Version[] }>('/access/versions', { limit })
export const fetchSuperAdmin = () => get<SuperAdminDetails>('/access/super-admin/details')
export const fetchSettings = () => get<EngineSettings>('/access/settings')
export const fetchUsers = (q = '') => get<{ items: { userId: string; name: string; email: string; role: string; status: string; employeeId?: string }[] }>('/users', { q, limit: 50 })

// ── writes (reason required; each creates a version) ──
export const saveGrants = (changes: { roleKey: string; key: string; actions: string[] }[], reason: string) => put<{ version: number | null; changes: number }>('/access/grants', { changes, reason })
export type RoleInput = { name: string; key?: string; description?: string; department?: string; parentRole?: string; level?: number; panels?: string[]; dataScope?: string; copyFrom?: string }
export const createRole = (input: RoleInput, reason: string) => post<{ role: AccessRole; version: number | null }>('/access/roles', { ...input, reason })
export const copyRole = (key: string, name: string, reason: string) => post<{ role: AccessRole }>(`/access/roles/${encodeURIComponent(key)}/copy`, { name, reason })
export const updateRole = (key: string, p: Partial<RoleInput>, reason: string) => patch<{ role: AccessRole }>(`/access/roles/${encodeURIComponent(key)}`, { ...p, reason })
export const setRoleActive = (key: string, active: boolean, reason: string) => post(`/access/roles/${encodeURIComponent(key)}/${active ? 'activate' : 'deactivate'}`, { reason })
export const setUserRoles = (userId: string, roles: string[], reason: string) => put(`/access/users/${encodeURIComponent(userId)}/roles`, { roles, reason })
export const addOverride = (userId: string, o: { key: string; action: string; effect: 'Grant' | 'Revoke'; reason: string; expiresAt?: string }) => post(`/access/users/${encodeURIComponent(userId)}/overrides`, o)
export const removeOverride = (userId: string, id: string, reason: string) => del(`/access/users/${encodeURIComponent(userId)}/overrides/${encodeURIComponent(id)}`, { reason })
export const rollback = (version: number, reason: string) => post<{ version: number; restored: number }>(`/access/versions/${version}/rollback`, { reason })
export const saveSettings = (p: { engine?: string; ceiling?: boolean }, reason: string) => put<EngineSettings>('/access/settings', { ...p, reason })
export const startTransfer = (toUserId: string, reason?: string) => post<{ transferId: string; toName: string; expiresAt: string; otp: { channel: string; sentTo: string; devOtp?: string } }>('/access/super-admin/transfer', { toUserId, reason })
export const confirmTransfer = (transferId: string, code: string) => post('/access/super-admin/transfer/confirm', { transferId, code })
export const cancelTransfer = (transferId: string) => post('/access/super-admin/transfer/cancel', { transferId })
export const resolveConflict = (userId: string, role: string, reason: string) => post(`/access/super-admin/conflicts/${encodeURIComponent(userId)}/resolve`, { role, reason })
