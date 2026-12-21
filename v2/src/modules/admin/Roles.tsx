// Roles & permissions: one place for every permission layer.
// Tabs: action rights (role × action), module rights, data scope, Master Data visibility, and Operations
// (the §17 matrix, user → role mapping and per-user overrides that used to live in Operations › Permissions).
// Same loads and saves as the current screens: /rbac/roles, /rbac/module-rights, /ops-permissions.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { ACTIONS, DATA_SCOPES, MASTER_ACCESS, ROLES, getRolePerms, loadRoles, resetRolesOnServer, saveRoleAccess, setRolePerms, usePerms, useRole, type Action, type DataScope, type Role } from '@/lib/rbac'
import { APP_MODULES, loadModuleRights, resetModuleRights, setModuleRight, useModuleRights, type AppModule } from '@/lib/guard'
import { logSecurity } from '@/data/security'
import { scopeStore } from '@/pages/governance/security/ops'
import { actor } from '@/pages/governance/security/util'
import { Alert, Badge, Button, Card, DataTable, EmptyState, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { ReasonDialog } from './shared'
import { OpsPermissionsPanel } from './opsPermissions'
import { loadAccessMe, useAccessMe } from './access/api'

const MASTER_LABEL = { full: 'Full (overview + database)', project: 'Project part only', finance: 'Account mapping only', legal: 'Legal tracking only', none: 'No access' }
const TABS = [
  { value: 'actions', label: 'Action rights' },
  { value: 'modules', label: 'Module rights' },
  { value: 'scope', label: 'Data scope' },
  { value: 'master', label: 'Master data' },
  { value: 'operations', label: 'Operations' },
]

export default function RolesPage() {
  const toast = useToast()
  const [params] = useSearchParams()
  const tab = params.get('tab') || 'actions'
  const perms = usePerms()
  // RBAC phase 1: editing is for the Super Admin / users granted Manage permissions; everyone else reads
  const accessMe = useAccessMe()
  const role = useRole()
  const canEdit = accessMe ? accessMe.canManagePermissions : role === 'Super Admin'
  useEffect(() => {
    loadAccessMe()
  }, [])
  const scopes = scopeStore.use()
  const [draft, setDraft] = useState<Record<Role, Action[]>>(() => getRolePerms())
  const [scopeDraft, setScopeDraft] = useState<Record<Role, DataScope>>(() => scopeStore.get())
  const [q, setQ] = useState('')
  const [actionFilter, setActionFilter] = useState<'' | Action>('')
  const [loading, setLoading] = useState(apiEnabled)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!apiEnabled) return
    let alive = true
    Promise.all([loadRoles(), loadModuleRights()])
      .then(([roles]) => {
        if (!alive) return
        setDraft(getRolePerms())
        const sc = { ...scopeStore.get() }
        for (const r of roles) if (r.dataScope) sc[r.role] = r.dataScope
        scopeStore.set(sc)
        setScopeDraft(sc)
      })
      .catch((e: Error) => alive && setLoadError(e.message || 'Could not load roles from the server'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  const roles = useMemo(() => ROLES.filter((r) => r.toLowerCase().includes(q.trim().toLowerCase()) && (!actionFilter || draft[r]?.includes(actionFilter))), [q, actionFilter, draft])
  // Master Data visibility: search + access-level filter + paging (as the current screen, 15 per page).
  const [accessFilter, setAccessFilter] = useState('')
  const [masterPage, setMasterPage] = useState(1)
  const [masterLimit, setMasterLimit] = useState(15)
  const masterRoles = useMemo(() => roles.filter((r) => !accessFilter || MASTER_LABEL[MASTER_ACCESS[r]] === accessFilter), [roles, accessFilter])
  const masterPages = Math.max(1, Math.ceil(masterRoles.length / masterLimit))
  const masterCur = Math.min(masterPage, masterPages)
  const masterRows = masterRoles.slice((masterCur - 1) * masterLimit, masterCur * masterLimit)
  const permChanges = ROLES.flatMap((r) => {
    const before = perms[r] ?? []
    const after = draft[r] ?? []
    const added = after.filter((a) => !before.includes(a))
    const removed = before.filter((a) => !after.includes(a))
    return added.length || removed.length ? [{ r, added, removed }] : []
  })
  const scopeChanges = ROLES.filter((r) => scopes[r] !== scopeDraft[r]).map((r) => ({ r, before: scopes[r], after: scopeDraft[r] }))

  const toggle = (r: Role, a: Action) =>
    setDraft((d) => {
      const has = d[r]?.includes(a)
      return { ...d, [r]: has ? d[r].filter((x) => x !== a) : ACTIONS.filter((x) => x === a || d[r]?.includes(x)) }
    })
  const savePerms = () => {
    if (!permChanges.length) return toast.info('No permission changes to save')
    const who = actor()
    for (const c of permChanges) {
      setRolePerms(c.r, draft[c.r])
      logSecurity({ actor: who, action: 'Role permissions changed', target: c.r, detail: [c.added.length ? `granted ${c.added.join(', ')}` : '', c.removed.length ? `revoked ${c.removed.join(', ')}` : ''].filter(Boolean).join('; ') })
    }
    toast.success(`Rights updated for ${permChanges.length} role(s)`, 'Recorded in the audit log.')
  }
  const saveScopes = () => {
    if (!scopeChanges.length) return toast.info('No scope changes to save')
    const who = actor()
    if (apiEnabled) {
      Promise.all(scopeChanges.map((c) => saveRoleAccess(c.r, { dataScope: c.after })))
        .then(() => {
          scopeStore.set(scopeDraft)
          toast.success(`Data scope updated for ${scopeChanges.length} role(s)`, 'Recorded in the audit log.')
        })
        .catch((e: Error) => toast.error('Could not save the data scope', e.message))
      return
    }
    scopeStore.set(scopeDraft)
    for (const c of scopeChanges) logSecurity({ actor: who, action: 'Data-access scope changed', target: c.r, detail: `${c.before} → ${c.after}` })
    toast.success(`Data scope updated for ${scopeChanges.length} role(s)`)
  }

  const download = () => {
    if (tab === 'scope') downloadCsv('role-data-scopes', ['Role', 'Data access scope'], roles.map((r) => [r, scopeDraft[r]]))
    else if (tab === 'master') downloadCsv('master-data-visibility', ['Role', 'Master Data access'], masterRoles.map((r) => [r, MASTER_LABEL[MASTER_ACCESS[r]]]))
    else downloadCsv('role-action-permissions', ['Role', ...ACTIONS], roles.map((r) => [r, ...ACTIONS.map((a) => (draft[r]?.includes(a) ? 'Yes' : 'No'))]))
    toast.success(`Exported ${tab === 'master' ? masterRoles.length : roles.length} role(s)`)
  }

  const toolbar = (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
      <SearchInput
        className="!min-w-44 !flex-[1.6]"
        value={q}
        onChange={(v: string) => {
          setQ(v)
          setMasterPage(1)
        }}
        placeholder="Search role"
        aria-label="Search role"
      />
      {tab === 'master' ? (
        <Select
          className="!min-w-48"
          value={accessFilter}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            setAccessFilter(e.target.value)
            setMasterPage(1)
          }}
          aria-label="Filter by access level"
        >
          <option value="">Any access level</option>
          {Object.values(MASTER_LABEL).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>
      ) : null}
      {tab === 'actions' ? (
        <Select className="!min-w-40" value={actionFilter} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setActionFilter(e.target.value as Action | '')} aria-label="Filter by right">
          <option value="">Any right</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              Roles with {a}
            </option>
          ))}
        </Select>
      ) : null}
      {tab !== 'modules' ? (
        <Button className="!min-w-0 !flex-none" variant="secondary" size="sm" icon="download" onClick={download}>
          Export CSV
        </Button>
      ) : null}
    </div>
  )
  const noRoles = <EmptyState icon="search" title="No roles match" description="Try another search." />

  return (
    // Matrix tabs fill the viewport so only the table rows scroll; the long Operations editor scrolls as a page.
    <div data-fill={tab === 'operations' ? undefined : ''} className={tab === 'operations' ? 'flex flex-col' : 'flex min-h-0 flex-1 flex-col'}>
      <PageHeader title="Roles & permissions" meta={<Badge>{ROLES.length} roles</Badge>} singleLine />
      {loadError ? <Alert tone="error" className="mb-3 shrink-0">{loadError}</Alert> : null}
      {!canEdit ? (
        <Alert tone="info" className="mb-3 shrink-0">
          View only. Roles and permissions are decided by the Super Admin (Identity &amp; Access › Access control); users granted “Manage permissions” can edit too.
        </Alert>
      ) : null}
      {loading ? <p className="mb-2 shrink-0 text-label text-muted">Loading roles from the server…</p> : null}
      <div className="shrink-0">
        <Tabs param="tab" tabs={TABS} />
      </div>

      {tab === 'actions' ? (
        <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
          {toolbar}
          <DataTable
            rows={roles}
            rowKey={(r: Role) => r}
            minWidth={1100}
            empty={noRoles}
            columns={[
              { key: 'role', header: 'Role', cell: (r: Role) => <span className="font-medium whitespace-nowrap text-ink">{r}</span> },
              ...ACTIONS.map((a) => ({
                key: a,
                header: <span className="block text-center">{a}</span>,
                cell: (r: Role) => {
                  const on = !!draft[r]?.includes(a)
                  const changed = on !== !!perms[r]?.includes(a)
                  return (
                    <span className={changed ? 'block rounded bg-warning-50 py-0.5 text-center' : 'block text-center'}>
                      <input type="checkbox" aria-label={`${r}: ${a}`} checked={on} disabled={!canEdit} onChange={() => toggle(r, a)} />
                    </span>
                  )
                },
              })),
            ]}
          />
          <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2">
            <p className="min-w-0 flex-1 truncate text-label text-muted">{permChanges.length ? `${permChanges.length} role(s) changed (highlighted).` : 'No unsaved changes.'}</p>
            <Button variant="danger-outline" icon="x" onClick={() => setDraft(getRolePerms())} disabled={!permChanges.length}>
              Discard changes
            </Button>
            <Button onClick={savePerms} disabled={!permChanges.length || !canEdit}>
              Save rights
            </Button>
          </div>
        </Card>
      ) : null}

      {tab === 'modules' ? <ModuleRights q={q} setQ={setQ} /> : null}

      {tab === 'scope' ? (
        <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
          {toolbar}
          <DataTable
            rows={roles}
            rowKey={(r: Role) => r}
            minWidth={720}
            empty={noRoles}
            columns={[
              { key: 'role', header: 'Role', cell: (r: Role) => <span className="font-medium whitespace-nowrap text-ink">{r}</span> },
              {
                key: 'scope',
                header: 'Data access scope',
                cell: (r: Role) => (
                  <Select className={scopes[r] !== scopeDraft[r] ? 'w-40 ring-2 ring-warning-600/30' : 'w-40'} disabled={!canEdit} value={scopeDraft[r]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setScopeDraft((d) => ({ ...d, [r]: e.target.value as DataScope }))} aria-label={`Scope for ${r}`}>
                    {DATA_SCOPES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                ),
              },
              { key: 'm', header: 'Meaning', cell: (r: Role) => <span className="whitespace-nowrap text-muted">Sees records of {scopeDraft[r] === 'Company' ? 'the whole company' : `their own ${scopeDraft[r]?.toLowerCase()}`} only.</span> },
            ]}
          />
          <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2">
            <p className="min-w-0 flex-1 truncate text-label text-muted">{scopeChanges.length ? `${scopeChanges.length} role(s) changed.` : 'No unsaved changes.'}</p>
            <Button variant="danger-outline" icon="x" onClick={() => setScopeDraft(scopeStore.get())} disabled={!scopeChanges.length}>
              Discard changes
            </Button>
            <Button onClick={saveScopes} disabled={!scopeChanges.length || !canEdit}>
              Save scopes
            </Button>
          </div>
        </Card>
      ) : null}

      {tab === 'master' ? (
        <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
          {toolbar}
          <p className="shrink-0 truncate border-b border-line px-4 py-1.5 text-label text-muted" title="Master Data is a confidential administrative database. Operations, MIS and franchise users never see it. Read-only.">
            Master Data is a confidential administrative database. Operations, MIS and franchise users never see it. Read-only.
          </p>
          <DataTable
            rows={masterRows}
            rowKey={(r: Role) => r}
            minWidth={600}
            empty={noRoles}
            columns={[
              { key: 'role', header: 'Role', cell: (r: Role) => <span className="font-medium whitespace-nowrap text-ink">{r}</span> },
              {
                key: 'acc',
                header: 'Master Data access',
                cell: (r: Role) => <Badge tone={MASTER_ACCESS[r] === 'full' ? 'success' : MASTER_ACCESS[r] === 'none' ? 'danger' : 'info'}>{MASTER_LABEL[MASTER_ACCESS[r]]}</Badge>,
              },
            ]}
          />
          {masterRoles.length ? (
            <Pagination
              page={masterCur}
              limit={masterLimit}
              limits={[15, 25, 50]}
              total={masterRoles.length}
              onPage={(n: number) => setMasterPage(n)}
              onLimit={(n: number) => {
                setMasterLimit(n)
                setMasterPage(1)
              }}
            />
          ) : null}
        </Card>
      ) : null}

      {tab === 'operations' ? <OpsPermissionsPanel /> : null}
    </div>
  )
}

/** Per-module rights (lib/guard). Effective right = module rule AND the role's global action right. */
function ModuleRights({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  const toast = useToast()
  const me = useRole()
  // RBAC phase 1: only the Super Admin (or a user granted Manage permissions) edits permissions; Admin reads
  const accessMe = useAccessMe()
  const editable = accessMe ? accessMe.canManagePermissions : me === 'Super Admin'
  const rights = useModuleRights()
  const perms = usePerms()
  const [mod, setMod] = useState<AppModule>(APP_MODULES[0])
  const [confirmReset, setConfirmReset] = useState(false)
  const roles = ROLES.filter((r) => r.toLowerCase().includes(q.trim().toLowerCase()))

  const toggle = (r: Role, a: Action, on: boolean) => {
    if (!editable) return
    setModuleRight(mod, r, a, on)
    logSecurity({ actor: actor(), action: 'Module rights changed', target: `${mod} · ${r}`, detail: `${on ? 'granted' : 'revoked'} ${a}` })
  }
  const download = () => {
    downloadCsv(
      `module-rights-${mod.toLowerCase()}`,
      ['Role', ...ACTIONS],
      roles.map((r) => [r, ...ACTIONS.map((a) => (rights[mod]?.[r]?.includes(a) ? (r === 'Super Admin' || perms[r]?.includes(a) ? 'Yes' : 'Yes (capped by global right)') : 'No'))]),
    )
    toast.success(`Exported ${mod} module rights`)
  }
  const reset = () => {
    setConfirmReset(false)
    if (apiEnabled) {
      resetRolesOnServer()
        .then(() => loadModuleRights())
        .then(() => toast.success('Roles and module rights reset to defaults', 'Recorded in the audit log.'))
        .catch((e: Error) => toast.error('Reset failed', e.message))
      return
    }
    resetModuleRights()
    logSecurity({ actor: actor(), action: 'Module rights reset to defaults', target: 'All modules' })
    toast.success('Module rights reset to defaults')
  }

  return (
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
        <Select className="!min-w-40" value={mod} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMod(e.target.value as AppModule)} aria-label="Module">
          {APP_MODULES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
        <SearchInput className="!min-w-44 !flex-[1.6]" value={q} onChange={setQ} placeholder="Search role" aria-label="Search role" />
        <Button className="!min-w-0 !flex-none" variant="secondary" size="sm" icon="download" onClick={download}>
          Export CSV
        </Button>
        {editable ? (
          <Button className="!min-w-0 !flex-none" variant="edit-outline" size="sm" icon="refresh" onClick={() => setConfirmReset(true)}>
            Reset to defaults
          </Button>
        ) : null}
      </div>
      <p className="shrink-0 truncate border-b border-line px-4 py-1.5 text-label text-muted" title={`Action rights (first tab) are the ceiling: a tick here works only when the role also has that right globally. Cells marked “capped” are ticked here but blocked by the global right. Super Admin always has every right. ${editable ? 'Changes save immediately and are audited.' : 'View only: only the Super Admin (or a user granted Manage permissions) can change module rights.'}`}>
        {editable ? null : <strong>View only: only the Super Admin (or a user granted Manage permissions) can change module rights. </strong>}
        Action rights (first tab) are the ceiling: a tick here works only when the role also has that right globally; “capped” cells are blocked by it. Super Admin always has every right.{editable ? ' Changes save immediately and are audited.' : ''}
      </p>
      <DataTable
        rows={roles}
        rowKey={(r: Role) => r}
        minWidth={1100}
        empty={<EmptyState icon="search" title="No roles match" description="Try another search." />}
        columns={[
          { key: 'role', header: `Role · ${mod}`, cell: (r: Role) => <span className="font-medium whitespace-nowrap text-ink">{r}</span> },
          ...ACTIONS.map((a) => ({
            key: a,
            header: <span className="block text-center">{a}</span>,
            cell: (r: Role) => {
              const on = !!rights[mod]?.[r]?.includes(a)
              const capped = on && r !== 'Super Admin' && !perms[r]?.includes(a)
              return (
                <span className={capped ? 'block rounded bg-warning-50 text-center' : 'block text-center'} title={capped ? `Ticked for ${mod}, but ${r} has no global ${a} right` : undefined}>
                  <input type="checkbox" aria-label={`${mod}: ${r}: ${a}`} checked={on} disabled={!editable} onChange={(e) => toggle(r, a, e.target.checked)} />
                  {capped ? <span className="block text-caption font-medium text-warning-700">capped</span> : null}
                </span>
              )
            },
          })),
        ]}
      />
      <ReasonDialog
        open={confirmReset}
        title="Reset module rights?"
        description={apiEnabled ? 'Roles and module rights go back to the defaults on the server. Recorded in the audit log.' : 'All modules go back to the default rules. Global action rights are not changed.'}
        confirmLabel="Reset"
        danger
        onClose={() => setConfirmReset(false)}
        onConfirm={reset}
      />
    </Card>
  )
}
