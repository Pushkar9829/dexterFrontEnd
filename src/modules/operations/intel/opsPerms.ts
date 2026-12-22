// Operations permission matrix (§17) and the checks built on it. Kept apart from opsData (complaint master, AI log):
// the app shell needs these checks at start-up, not the complaint data.
import { createStore } from '@/lib/store'
import { can, currentRole, type Action, type Role } from '@/lib/rbac'
import { LEGACY_OPS_KEY, accessCan } from '@/lib/access'
import { actorName, hierarchyStore, nowIso } from '@/data/workflow'
import { api, get, post, put } from '@/lib/api'
import { apiEnabled, apiCall, createLoader } from '@/data/opsApi'

// ── Operations permission matrix (§17) ───────────────────────────────────
export type OpsRole = 'Franchise' | 'CRM Executive' | 'Finance Executive' | 'Operations Executive' | 'Admin'
export const OPS_ROLES: OpsRole[] = ['Franchise', 'CRM Executive', 'Finance Executive', 'Operations Executive', 'Admin']
export type OpsModule =
  | 'CBR'
  | 'Cash Loading'
  | 'ALF'
  | 'Routine EOD'
  | 'Cash Audit EOD'
  | 'Monthly EOD'
  | 'WLA Statement'
  | 'TDS Letter'
  | 'Transaction Data'
  | 'Postal / Courier'
  | 'Field Transaction Dispute'
  | 'Chargeback Dispute'
  | 'Forecasting'
  | 'Complaint'
  | 'MIS & Reports'
  | 'AI Overview'
  | 'Calling'
  | 'DMS'
  | 'Penalty'
  | 'WLA Indent'
export const OPS_MODULES: OpsModule[] = [
  'CBR',
  'Cash Loading',
  'ALF',
  'Routine EOD',
  'Cash Audit EOD',
  'Monthly EOD',
  'WLA Statement',
  'TDS Letter',
  'Transaction Data',
  'Postal / Courier',
  'Field Transaction Dispute',
  'Chargeback Dispute',
  'Forecasting',
  'Complaint',
  'MIS & Reports',
  'AI Overview',
  'Calling',
  'DMS',
  'Penalty',
  'WLA Indent',
]
/** Display name of a matrix module (the key stays): 'WLA Indent' is shown as Axis Indent since the client's 17.12.2026 rename. */
export const opsModuleLabel = (m: OpsModule | string): string => (m === 'WLA Indent' ? 'Axis Indent' : m)
export type OpsAction =
  | 'View Own'
  | 'View'
  | 'Create'
  | 'Submit'
  | 'Upload'
  | 'Request'
  | 'Raise'
  | 'Respond'
  | 'Verify'
  | 'Assign'
  | 'Process'
  | 'Review'
  | 'Reconcile'
  | 'Analyze'
  | 'Approve'
  | 'Close'
  | 'Export'
  | 'Download'
  | 'Control'
export const OPS_ACTIONS: OpsAction[] = [
  'View Own',
  'View',
  'Create',
  'Submit',
  'Upload',
  'Request',
  'Raise',
  'Respond',
  'Verify',
  'Assign',
  'Process',
  'Review',
  'Reconcile',
  'Analyze',
  'Approve',
  'Close',
  'Export',
  'Download',
  'Control',
]
/** Spec wording per cell (§17) — shown next to the editable actions. */
export const SPEC_TEXT: Partial<Record<OpsModule, Record<OpsRole, string>>> = {
  CBR: {
    Franchise: 'Create / View Own',
    'CRM Executive': 'Verify / Authorized Entry',
    'Finance Executive': 'View as Authorized',
    'Operations Executive': 'View as Authorized',
    Admin: 'Approve / Control',
  },
  'Cash Loading': {
    Franchise: 'Create / View Own',
    'CRM Executive': 'Verify / Authorized Entry',
    'Finance Executive': 'View as Authorized',
    'Operations Executive': 'View as Authorized',
    Admin: 'Approve / Control',
  },
  ALF: {
    Franchise: 'Request / View Own',
    'CRM Executive': 'Verify',
    'Finance Executive': 'Financial Review',
    'Operations Executive': 'Operational Review',
    Admin: 'Approve',
  },
  'Routine EOD': {
    Franchise: 'Submit / View Own',
    'CRM Executive': 'Verify',
    'Finance Executive': 'View as Authorized',
    'Operations Executive': 'Verify',
    Admin: 'Approve as configured',
  },
  'Cash Audit EOD': {
    Franchise: 'Submit / View Own',
    'CRM Executive': 'Verify',
    'Finance Executive': 'View as Authorized',
    'Operations Executive': 'Verify',
    Admin: 'Approve as configured',
  },
  'Monthly EOD': {
    Franchise: 'View Own Status',
    'CRM Executive': 'Verify',
    'Finance Executive': 'Reconcile',
    'Operations Executive': 'Verify',
    Admin: 'Approve',
  },
  'WLA Statement': {
    Franchise: 'Upload / View Own',
    'CRM Executive': 'Verify',
    'Finance Executive': 'View / Process',
    'Operations Executive': 'No default access',
    Admin: 'Control',
  },
  'TDS Letter': {
    Franchise: 'View / Download Own',
    'CRM Executive': 'Upload',
    'Finance Executive': 'Upload / Review',
    'Operations Executive': 'No default access',
    Admin: 'Control',
  },
  'Transaction Data': {
    Franchise: 'Read Only Own',
    'CRM Executive': 'Create / Edit as authorized',
    'Finance Executive': 'View as authorized',
    'Operations Executive': 'View as authorized',
    Admin: 'Control',
  },
  'Postal / Courier': {
    Franchise: 'No default access',
    'CRM Executive': 'As authorized',
    'Finance Executive': 'As authorized',
    'Operations Executive': 'As authorized',
    Admin: 'Control',
  },
  'Field Transaction Dispute': {
    Franchise: 'Raise / View Own',
    'CRM Executive': 'Verify',
    'Finance Executive': 'View as authorized',
    'Operations Executive': 'Process',
    Admin: 'Approve',
  },
  'Chargeback Dispute': {
    Franchise: 'Respond / Evidence',
    'CRM Executive': 'Verify / Process',
    'Finance Executive': 'Financial Review',
    'Operations Executive': 'Process',
    Admin: 'Approve',
  },
  Forecasting: {
    Franchise: 'View own data as authorized',
    'CRM Executive': 'View',
    'Finance Executive': 'View / Analyze',
    'Operations Executive': 'View',
    Admin: 'Full Access',
  },
  Complaint: {
    Franchise: 'Raise / View Own',
    'CRM Executive': 'Verify / Assign',
    'Finance Executive': 'As authorized',
    'Operations Executive': 'Process',
    Admin: 'Control',
  },
  Calling: {
    Franchise: 'No default access',
    'CRM Executive': 'View / Create / Edit',
    'Finance Executive': 'View',
    'Operations Executive': 'View / Create / Edit',
    Admin: 'Control',
  },
  DMS: {
    Franchise: 'View Own (app)',
    'CRM Executive': 'View / Export',
    'Finance Executive': 'View / Export',
    'Operations Executive': 'View / Export',
    Admin: 'Control (edit: Super Admin / Admin login only)',
  },
  Penalty: {
    Franchise: 'No default access',
    'CRM Executive': 'View',
    'Finance Executive': 'View / Review',
    'Operations Executive': 'View / Enter amount & remarks',
    Admin: 'Approve / Control',
  },
  'WLA Indent': {
    Franchise: 'No default access',
    'CRM Executive': 'Create / View',
    'Finance Executive': 'View / Review',
    'Operations Executive': 'Create / View / Process (issue, withdraw)',
    Admin: 'Approve / Control',
  },
}
type Matrix = Record<OpsModule, Record<OpsRole, OpsAction[]>>
function seedMatrix(): Matrix {
  const m = {} as Matrix
  const row = (f: OpsAction[], crm: OpsAction[], fin: OpsAction[], ops: OpsAction[], adm: OpsAction[]) => ({
    Franchise: f,
    'CRM Executive': crm,
    'Finance Executive': fin,
    'Operations Executive': ops,
    Admin: adm,
  })
  m.CBR = row(['Create', 'Submit', 'View Own'], ['Verify', 'Create', 'View'], ['View'], ['View'], ['Approve', 'Control'])
  m['Cash Loading'] = row(['Create', 'Submit', 'View Own'], ['Verify', 'Create', 'View'], ['View'], ['View'], ['Approve', 'Control'])
  m.ALF = row(['Request', 'View Own'], ['Verify', 'View'], ['Review', 'View'], ['Review', 'View'], ['Approve', 'View'])
  m['Routine EOD'] = row(['Submit', 'View Own'], ['Verify', 'View'], ['View'], ['Verify', 'View'], ['Approve', 'View'])
  m['Cash Audit EOD'] = row(['Submit', 'View Own'], ['Verify', 'View'], ['View'], ['Verify', 'View'], ['Approve', 'View'])
  m['Monthly EOD'] = row(['View Own'], ['Verify', 'View'], ['Reconcile', 'View'], ['Verify', 'View'], ['Approve', 'View'])
  m['WLA Statement'] = row(['Upload', 'View Own'], ['Verify', 'View'], ['View', 'Process'], [], ['Control'])
  m['TDS Letter'] = row(['View Own', 'Download'], ['Upload', 'View'], ['Upload', 'Review', 'View'], [], ['Control'])
  m['Transaction Data'] = row(['View Own'], ['Create', 'View'], ['View'], ['View'], ['Control'])
  // dak desks (CRM / Operations) log and process inward / outward items; Finance views (same as the server matrix)
  m['Postal / Courier'] = row([], ['View', 'Create', 'Process'], ['View'], ['View', 'Create', 'Process'], ['Control'])
  m['Field Transaction Dispute'] = row(['Raise', 'View Own'], ['Verify', 'View'], ['View'], ['Process', 'View'], ['Approve', 'View'])
  m['Chargeback Dispute'] = row(
    ['Respond', 'View Own'],
    ['Verify', 'Process', 'View'],
    ['Review', 'View'],
    ['Process', 'View'],
    ['Approve', 'View'],
  )
  m.Forecasting = row(['View Own'], ['View'], ['View', 'Analyze'], ['View'], ['Control'])
  m.Complaint = row(['Raise', 'View Own'], ['Verify', 'Assign', 'View'], [], ['Process', 'View'], ['Control'])
  m['MIS & Reports'] = row([], ['View', 'Export'], ['View', 'Export'], ['View', 'Export'], ['Control'])
  m['AI Overview'] = row([], ['View'], ['View'], ['View'], ['Control'])
  // client UAT 16.12.2026 Calling Module (same as the server matrix): Create = add ATM, Process = inline edits
  m.Calling = row([], ['View', 'Create', 'Process'], ['View'], ['View', 'Create', 'Process'], ['Control'])
  // client UAT 16.12.2026 DMS Database (same as the server matrix); writes also need the Super Admin / Admin login role
  m.DMS = row(['View Own'], ['View', 'Export'], ['View', 'Export'], ['View', 'Export'], ['Control'])
  // client spec 14.11.2026 Non-TXN Sites & Penalty (same as the server matrix): Process = penalty amount / remarks, Approve = maker-checker approval
  m.Penalty = row([], ['View'], ['View', 'Review'], ['View', 'Process'], ['Approve', 'Control'])
  // client spec 14.11.2026 WLA Indent (same as the server matrix): Process = issue / withdraw, Review = Finance check, Approve = Admin
  m['WLA Indent'] = row([], ['View', 'Create'], ['View', 'Review'], ['View', 'Create', 'Process'], ['Approve', 'Control'])
  return m
}
export type PermOverride = {
  id: string
  employeeId: string
  module: OpsModule
  action: OpsAction
  effect: 'Grant' | 'Revoke'
  reason: string
  by: string
  at: string
}
export type PermState = {
  matrix: Matrix
  userRoles: Record<string, OpsRole[]> // explicit role mapping per employee (never derived from designation)
  overrides: PermOverride[]
  history: { at: string; by: string; text: string }[]
}
const seedPerms = (): PermState => ({
  matrix: seedMatrix(),
  userRoles: {
    'EMP-001': ['Admin'],
    'EMP-002': ['Admin'],
    'EMP-003': ['Operations Executive'],
    'EMP-004': ['Operations Executive'],
    'EMP-005': ['CRM Executive'],
    'EMP-006': ['Operations Executive'],
    'EMP-007': ['Finance Executive'],
    'EMP-008': ['Finance Executive'],
    'EMP-012': ['CRM Executive'],
  },
  overrides: [],
  history: [],
})
export const permStore = createStore<PermState>(apiEnabled ? 'dexter.api.ops.permissions.v1' : 'dexter.ops.permissions.v1', seedPerms)
// a matrix saved in this browser before a module existed (e.g. Calling) gets that module's default row
if (OPS_MODULES.some((m) => !permStore.get().matrix?.[m])) permStore.set((p) => ({ ...p, matrix: { ...seedMatrix(), ...p.matrix } }))
export const usePermState = () => permStore.use()

// ── Backend (/ops-permissions) ──────────────────────────────────────────
// The backend holds the authoritative matrix. Super Admin / Admin read and edit it (GET /ops-permissions);
// everyone else gets their own effective rights (GET /ops-permissions/me) and sees the §17 defaults read-only.
type ApiPermState = {
  matrix: Matrix
  userRoles: Record<string, OpsRole[]>
  overrides: (Omit<PermOverride, 'at'> & { at: string })[]
  updatedBy?: string
  updatedAt?: string
}
export const isPermAdmin = (role: Role = currentRole()) => role === 'Super Admin' || role === 'Admin'
const applyPerm = (r: ApiPermState) =>
  permStore.set((p) => ({
    ...p,
    matrix: { ...seedMatrix(), ...r.matrix },
    userRoles: r.userRoles ?? {},
    overrides: (r.overrides ?? []).map((o) => ({ ...o, at: String(o.at) })),
  }))
export const permLoader = createLoader('operations permissions', async () => {
  if (!isPermAdmin()) return
  applyPerm(await get<ApiPermState>('/ops-permissions'))
})

/** The signed-in user's effective rights from the backend (API mode). */
type OpsMe = { role: string; employeeId: string | null; opsRoles: OpsRole[]; modules: Record<string, OpsAction[]> }
export const opsMeStore = createStore<OpsMe | null>('dexter.api.ops.me.v1', () => null)
export const opsMeIntelLoader = createLoader('your operations rights', async () => {
  opsMeStore.set(await get<OpsMe>('/ops-permissions/me'))
})

const permWrite = async (fn: () => Promise<unknown>, log: string) => {
  await apiCall(fn, 'Permission change failed')
  logPerm(log)
  await permLoader.reload()
  void opsMeIntelLoader.reload()
}
export const apiSetMatrixCell = (module: OpsModule, r: OpsRole, actions: OpsAction[], log: string) =>
  permWrite(() => put(`/ops-permissions/matrix/${encodeURIComponent(module)}/${encodeURIComponent(r)}`, { actions }), log)
export const apiSetUserRoles = (employeeId: string, roles: OpsRole[], log: string) =>
  permWrite(() => put(`/ops-permissions/user-roles/${encodeURIComponent(employeeId)}`, { roles }), log)
export const apiAddOverrides = (rows: Pick<PermOverride, 'employeeId' | 'module' | 'action' | 'effect' | 'reason'>[], log: string) =>
  permWrite(async () => {
    for (const r of rows) await post('/ops-permissions/overrides', r)
  }, log)
export const apiRemoveOverride = (id: string, reason: string, log: string) =>
  permWrite(() => api(`/ops-permissions/overrides/${encodeURIComponent(id)}`, { method: 'DELETE', body: { reason } }), log)
export const apiResetPerms = (reason: string) =>
  permWrite(() => post('/ops-permissions/reset', { reason }), 'Matrix reset to the §17 proposed defaults')

/** ERP role (top-bar switcher) → Operations role. Roles not listed have no Operations access. */
export const RBAC_TO_OPS: Partial<Record<Role, OpsRole>> = {
  'Super Admin': 'Admin',
  Admin: 'Admin',
  'Sub-Admin': 'CRM Executive',
  'Operations Team': 'Operations Executive',
  'MIS Team': 'Operations Executive',
  'Field Officer / Team Leader': 'Operations Executive',
  'Finance Team': 'Finance Executive',
  Franchisee: 'Franchise',
}
const satisfies = (have: OpsAction[], want: OpsAction) =>
  have.includes('Control') || have.includes(want) || (want === 'View' && have.includes('View Own'))

/** Effective actions for a set of roles + per-user overrides. */
export function effectiveActions(s: PermState, roles: OpsRole[], module: OpsModule, employeeId?: string): OpsAction[] {
  const base = new Set<OpsAction>(roles.flatMap((r) => s.matrix[module]?.[r] ?? []))
  for (const o of s.overrides) {
    if (o.employeeId !== employeeId || o.module !== module) continue
    if (o.effect === 'Grant') base.add(o.action)
    else base.delete(o.action)
  }
  return [...base]
}
export const employeeByName = (name: string) => hierarchyStore.get().employees.find((e) => e.name === name && e.status === 'Active')
/** Permission check for the signed-in session: demo ERP role → Operations role, plus that person's explicit overrides. */
export function opsCan(module: OpsModule, action: OpsAction, s: PermState = permStore.get(), role: Role = currentRole()): boolean {
  // engine 'new': the Operations module's catalogue key decides (same mapping as the server's opsDecision)
  return accessCan(LEGACY_OPS_KEY[module], action, () => legacyOpsCan(module, action, s, role), role)
}
function legacyOpsCan(module: OpsModule, action: OpsAction, s: PermState, role: Role): boolean {
  if (apiEnabled) {
    // backend effective rights are authoritative; the local rule below applies only until they arrive
    void opsMeIntelLoader.load()
    const me = opsMeStore.get()
    if (me && me.role === role) return me.role === 'Super Admin' || satisfies(me.modules[module] ?? [], action)
  }
  const opsRole = RBAC_TO_OPS[role]
  const emp = employeeByName(actorName())
  if (!satisfies(effectiveActions(s, opsRole ? [opsRole] : [], module, emp?.id), action)) return false
  // One permission system: the global action right (Governance › Roles & Permissions) is the ceiling.
  return role === 'Super Admin' || action === 'Control' || can(OPS_TO_GLOBAL[action], role)
}
/** Operations action → global ERP action used as the ceiling. */
export const OPS_TO_GLOBAL: Record<OpsAction, Action> = {
  'View Own': 'View',
  View: 'View',
  Create: 'Create',
  Submit: 'Create',
  Upload: 'Create',
  Request: 'Create',
  Raise: 'Create',
  Respond: 'Create',
  Verify: 'Edit',
  Process: 'Edit',
  Review: 'Edit',
  Reconcile: 'Edit',
  Analyze: 'View',
  Assign: 'Assign',
  Approve: 'Approve',
  Close: 'Close',
  Export: 'Export',
  Download: 'Download',
  Control: 'Approve',
}
/** Permission check for a named employee (explicit role mapping + overrides). */
export function employeeCan(employeeId: string, module: OpsModule, action: OpsAction, s: PermState = permStore.get()): boolean {
  return satisfies(effectiveActions(s, s.userRoles[employeeId] ?? [], module, employeeId), action)
}
export function logPerm(text: string) {
  permStore.set((s) => ({ ...s, history: [{ at: nowIso(), by: actorName(), text }, ...s.history].slice(0, 500) }))
}
