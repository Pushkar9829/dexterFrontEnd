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
  /** Limited to these members; empty = the whole network. */
  worksOn: { id: string; name: string }[]
  roles: string[]
  lastLoginAt?: string
}
export type Contact = { name: string; email: string; mobile: string }
export type OrgTeamData = {
  org: { orgId: string; name: string; tier: string; status: string }
  contact: Contact
  limit: number
  items: OrgPerson[]
}
export type PersonInput = Contact & { designation?: string; roles: string[]; selfApprove?: boolean; worksOn?: string[] }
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
  members: (q: string) => get<{ items: { frId: string; name: string; tier: string }[] }>('/organisation/members', { q, org }),
  createLogin: (b: Contact) => post<{ userId: string; temporaryPassword: string }>(at('/super-admin-login', org), b),
  readyRoles: () => post(at('/roles/ready', org)),
  addRole: (b: RoleInput) => post(at('/roles', org), b),
  devices: () => get<{ items: OrgDevice[] }>(at('/devices', org)),
  decideDevice: (deviceId: string, decision: DeviceDecision, note?: string) =>
    post<{ items: OrgDevice[] }>(at(`/devices/${id(deviceId)}/decision`, org), { decision, note }),
  editRole: (key: string, b: RoleInput) => patch(at(`/roles/${id(key)}`, org), b),
})
export type OrgDevice = {
  deviceId: string
  userId: string
  name: string
  /** false = a super admin of the organisation, whose devices Dexter decides. */
  orgTeam: boolean
  platform: string
  model: string
  status: string
  registeredAt: string
  lastSeenAt?: string
  approvedBy?: string
  note?: string
}
export type DeviceDecision = 'approve' | 'reject' | 'deactivate'
export type OrgData = Awaited<ReturnType<ReturnType<typeof orgApi>['load']>>

export type Member = { frId: string; name: string; tier: string; status: string }
export const loadMembers = (q: string, tier?: string) =>
  get<{ items: Member[]; counts: Record<string, number> }>('/organisation/members', { q, tier })

export type NetworkTier = 'Super Master' | 'Master' | 'Franchise'
export type NetworkPermissionsData = {
  types: { tier: NetworkTier; role: string; limit: number }[]
  boxes: (OrgBox & { allowed: Record<NetworkTier, string[]> })[]
}
export const loadNetworkPermissions = () => get<NetworkPermissionsData>('/organisation/network-permissions')
export const saveNetworkPermissions = (
  changes: { tier: NetworkTier; key: string; actions: string[] }[],
  reason: string,
  limits?: Partial<Record<NetworkTier, number>>,
) => put<NetworkPermissionsData>('/organisation/network-permissions', { changes, reason, limits })
