// /organisation: the team, roles and permissions of an SMF, MF or franchise (user hierarchy, step 3).
// `org` is given by Dexter staff only; a member always works on its own organisation.
import { get, patch, post, put } from '@/lib/api'

export type OrgBox = { key: string; section: string; label: string; actions: string[] }
export type OrgRole = {
  key: string
  name: string
  description?: string
  active: boolean
  users: number
  grants: Record<string, string[]>
}
export type OrgPerson = {
  userId: string
  name: string
  email: string
  mobile: string
  status: string
  designation?: string
  position: 'Super admin' | 'Backup super admin' | 'Team'
  orgTeam: boolean
  selfApprove: boolean
  roles: string[]
  lastLoginAt?: string
}
export type OrgTeamData = { org: { orgId: string; name: string; tier: string; status: string }; limit: number; items: OrgPerson[] }
export type PersonInput = { name: string; email: string; mobile: string; designation?: string; roles: string[]; selfApprove?: boolean }
export type RoleInput = { name?: string; description?: string; active?: boolean; grants?: Record<string, string[]> }

const at = (path: string, org?: string) => `/organisation${path}${org ? `?org=${encodeURIComponent(org)}` : ''}`
const id = encodeURIComponent
export const orgApi = (org?: string) => ({
  load: async () => {
    const [team, roles, max] = await Promise.all([
      get<OrgTeamData>(at('/team', org)),
      get<{ items: OrgRole[] }>(at('/roles', org)),
      get<{ boxes: OrgBox[] }>(at('/maximum', org)),
    ])
    return { ...team, roles: roles.items, boxes: max.boxes }
  },
  addPerson: (b: PersonInput) => post<{ user: { userId: string; name: string }; temporaryPassword: string }>(at('/team', org), b),
  editPerson: (userId: string, b: Partial<PersonInput>) => patch(at(`/team/${id(userId)}`, org), b),
  setStatus: (userId: string, status: 'Active' | 'Disabled', reason: string) =>
    post(at(`/team/${id(userId)}/status`, org), { status, reason }),
  resetPassword: (userId: string, reason: string) =>
    post<{ temporaryPassword: string }>(at(`/team/${id(userId)}/reset-password`, org), { reason }),
  setSuperAdmin: (userId: string, on: boolean, reason: string) => post(at(`/team/${id(userId)}/super-admin`, org), { on, reason }),
  addRole: (b: RoleInput) => post(at('/roles', org), b),
  editRole: (key: string, b: RoleInput) => patch(at(`/roles/${id(key)}`, org), b),
})
export type OrgData = Awaited<ReturnType<ReturnType<typeof orgApi>['load']>>

export type NetworkTier = 'Super Master' | 'Master' | 'Franchise'
export type NetworkPermissionsData = {
  types: { tier: NetworkTier; role: string; limit: number }[]
  boxes: (OrgBox & { allowed: Record<NetworkTier, string[]> })[]
}
export const loadNetworkPermissions = () => get<NetworkPermissionsData>('/organisation/network-permissions')
export const saveNetworkPermissions = (changes: { tier: NetworkTier; key: string; actions: string[] }[], reason: string) =>
  put<NetworkPermissionsData>('/organisation/network-permissions', { changes, reason })
