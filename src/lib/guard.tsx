// Action-level permissions for every web module (Security Framework §12).
// Effective right = module rule for the role (editable in Governance › Roles & Permissions › Module rights)
//                   AND the role's global action right (`can`, same screen). The global right is the ceiling.
// Frontend gating only — the backend must enforce the same rules on every API call.
import { useSyncExternalStore } from 'react'
import { createStore } from './store'
import { ACTIONS, ROLES, can, currentRole, onServerRights, useRole, usePerms, type Action, type Role } from './rbac'
import { LEGACY_MODULE_KEY, accessCan } from './access'
import { toast } from './toast'
import { boxRight } from '@/shell/networkPages'

export type AppModule =
  'Legal' | 'Finance' | 'Onboarding' | 'Franchise' | 'Tasks' | 'Reports' | 'HRMS' | 'Email' | 'Broadcast' | 'Users' | 'Complaints' | 'Setup'
export const APP_MODULES: AppModule[] = [
  'Legal',
  'Finance',
  'Onboarding',
  'Franchise',
  'Tasks',
  'Reports',
  'HRMS',
  'Email',
  'Broadcast',
  'Users',
  'Complaints',
  'Setup',
]

type Rights = Record<AppModule, Record<Role, Action[]>>
const ALL = ACTIONS
const V: Action[] = ['View']
const VD: Action[] = ['View', 'Download']

function seedRights(): Rights {
  const r = {} as Rights
  const row = (over: Partial<Record<Role, Action[]>>, fallback: Action[] = V): Record<Role, Action[]> =>
    Object.fromEntries(ROLES.map((ro) => [ro, ro === 'Super Admin' || ro === 'Admin' ? ALL : (over[ro] ?? fallback)])) as Record<
      Role,
      Action[]
    >
  r.Legal = row({
    'Legal Team': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Export', 'Download', 'Print'],
    'Project Head': ['View', 'Approve', 'Reject', 'Export', 'Download'],
    'Sub-Admin': ['View', 'Create', 'Edit', 'Download'],
    'Project Team': VD,
    Franchisee: [],
  })
  r.Finance = row({
    'Finance Team': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Export', 'Import', 'Download', 'Print'],
    'Sub-Admin': ['View', 'Export', 'Download'],
    'MIS Team': ['View', 'Export', 'Download'],
    'Project Head': VD,
    Franchisee: [],
  })
  r.Onboarding = row({
    'Sub-Admin': ['View', 'Create', 'Edit', 'Assign', 'Export'],
    'Project Head': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Assign', 'Export'],
    'Project Team': ['View', 'Create', 'Edit'],
    'Legal Team': ['View', 'Approve', 'Reject'],
    'Finance Team': ['View', 'Approve', 'Reject'],
    Franchisee: [],
  })
  r.Franchise = row({
    'Sub-Admin': ['View', 'Create', 'Edit', 'Assign', 'Export'],
    'Project Head': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Assign', 'Export', 'Close'],
    'Project Team': ['View', 'Create', 'Edit'],
    Franchisee: [],
  })
  r.Tasks = row(
    {
      'Sub-Admin': ['View', 'Create', 'Edit', 'Assign', 'Close', 'Export'],
      'Project Head': ['View', 'Create', 'Edit', 'Assign', 'Close', 'Approve', 'Export'],
      'Operations Team': ['View', 'Create', 'Edit', 'Assign', 'Close'],
      'Field Officer / Team Leader': ['View', 'Create', 'Edit', 'Assign', 'Close'],
      Franchisee: [],
    },
    ['View', 'Create', 'Edit', 'Close'],
  )
  r.Reports = row({
    'MIS Team': ['View', 'Create', 'Export', 'Download', 'Print'],
    'Sub-Admin': ['View', 'Export', 'Download'],
    'Project Head': ['View', 'Export', 'Download'],
    'Finance Team': ['View', 'Export', 'Download'],
    Franchisee: [],
  })
  r.HRMS = row(
    {
      'Sub-Admin': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Export'],
      'Project Head': ['View', 'Create', 'Approve', 'Reject'],
      'Finance Team': ['View', 'Create', 'Approve', 'Reject', 'Export'],
      Franchisee: [],
    },
    ['View', 'Create'],
  ) // everyone may raise own leave / expense / attendance requests
  r.Email = row({ Franchisee: [] }, ['View', 'Create', 'Edit', 'Delete'])
  r.Broadcast = row({
    'Sub-Admin': ['View', 'Create', 'Edit'],
    'Project Head': ['View', 'Create', 'Edit', 'Approve'],
    'Operations Team': ['View', 'Create', 'Edit'],
    Franchisee: [],
  })
  r.Users = row({ 'Sub-Admin': ['View', 'Create', 'Edit'] }, V)
  r.Complaints = row({
    'Sub-Admin': ['View', 'Create', 'Edit', 'Assign', 'Close', 'Export'],
    'Operations Team': ['View', 'Create', 'Edit', 'Assign', 'Close', 'Export'],
    'Field Officer / Team Leader': ['View', 'Create', 'Edit', 'Close'],
    Engineer: ['View', 'Edit', 'Close'],
    'Project Head': ['View', 'Assign', 'Export'],
    'MIS Team': ['View', 'Export'],
    Franchisee: [],
  })
  r.Setup = row({ 'Sub-Admin': ['View', 'Edit'], 'Project Head': ['View', 'Edit'] }, V)
  return r
}

export const moduleRightsStore = createStore<Rights>('dexter.moduleRights.v1', seedRights)
export const useModuleRights = () => moduleRightsStore.use()

// ── API mode ────────────────────────────────────────────────────────────
/** The signed-in user's per-module rights (login / GET /rbac/me) replace their role's column. */
onServerRights((r) => {
  const role = r.role as Role
  moduleRightsStore.set((s) => {
    const next = { ...s }
    for (const m of APP_MODULES) next[m] = { ...(s[m] ?? {}), [role]: (r.modules?.[m] ?? []) as Action[] } as Record<Role, Action[]>
    return next
  })
})

/** Can the role do `action` in `module`? Module rule AND global action right. */
export function canIn(module: AppModule, action: Action, role: Role = currentRole()): boolean {
  // engine 'new': the module's canonical catalogue key decides (same mapping as the server's requireRight)
  return accessCan(
    boxRight(action) ?? LEGACY_MODULE_KEY[module],
    action,
    () => {
      if (role === 'Super Admin') return true
      const rule = moduleRightsStore.get()[module]?.[role] ?? []
      return rule.includes(action) && can(action, role)
    },
    role,
  )
}

/** Reactive checker for components: `const allow = useCanIn('Legal'); allow('Create')`. */
export function useCanIn(module: AppModule) {
  const role = useRole()
  usePerms()
  useSyncExternalStore(moduleRightsStore.subscribe, moduleRightsStore.get)
  return (action: Action) => canIn(module, action, role)
}

/** Use inside click / submit handlers: returns false (and tells the user why) when not allowed. */
export function guardAct(module: AppModule, action: Action, what?: string): boolean {
  if (canIn(module, action)) return true
  toast(`Your role (${currentRole()}) cannot ${(what ?? action).toLowerCase()} in ${module}.`, 'error')
  return false
}
