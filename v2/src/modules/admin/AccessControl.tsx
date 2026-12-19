// Identity & Access › Access control (RBAC phases 1-3): ONE Super Admin decides every role and permission.
// Tabs: Roles (list + hierarchy) · Permissions (role × section → module × action grid) · User access (extra roles,
// overrides, "view as") · Approval chains (phase 5, Super Admin edits) · History (versions, diff, rollback) · Super Admin (the single Super Admin, transfer, engine).
// Everyone who may read it sees it read-only; edits need the Super Admin or "Access Control › Manage permissions".
// Server: /access/* (backend docs/access-control-design.md).
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { CardHeader, CrispSection, Alert, Badge, Button, CRISP_SCOPE, PIN_ACTIONS, Card, DataTable, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, Switch, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { cx } from '~/ds/cx'
import { useToast } from '~/ds/useToast'
import { NAV } from '~/shell/nav'
import { filterNav } from '~/shell/access'
import type { Role } from '@/lib/rbac'
import { ReasonDialog, fmtDT } from './shared'
import { FilterField, FiltersButton } from '../setup/workflow/shared'
import * as A from './access/api'
import { ChainsTab } from './access/ChainsTab'

const TABS = [
  { value: 'roles', label: 'Roles' },
  { value: 'permissions', label: 'Permissions' },
  { value: 'users', label: 'User access' },
  { value: 'chains', label: 'Approval chains' },
  { value: 'history', label: 'History' },
  { value: 'super-admin', label: 'Super Admin' },
]
const KIND_LABEL: Record<string, string> = { login: 'Login role', ops: 'Operations role', project: 'Functional role', custom: 'Custom role' }
const KIND_TONE: Record<string, string> = { login: 'info', ops: 'warning', project: 'success', custom: 'neutral' }
const PANEL_LABEL: Record<string, string> = { web: 'Web', franchiseApp: 'Franchise app', fieldApp: 'Field app' }
const errMsg = (e: unknown) => (e as Error)?.message || 'Something went wrong'

type Data = { catalog: A.Catalog; roles: A.AccessRole[]; grants: Record<string, Record<string, string[]>>; meta: { dataScopes: string[]; panels: string[]; loginRoles: string[] } }

export default function AccessControlPage() {
  const [params] = useSearchParams()
  const tab = params.get('tab') || 'roles'
  const me = A.useAccessMe()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = () => setTick((t) => t + 1)

  useEffect(() => {
    if (!apiEnabled) return
    let alive = true
    A.loadAccessMe(true)
    Promise.all([A.fetchCatalog(), A.fetchRoles(), A.fetchGrants()])
      .then(([catalog, roles, grants]) => alive && (setData({ catalog, roles: roles.items, grants: grants.grants, meta: roles.meta }), setError(null)))
      .catch((e) => alive && setError(errMsg(e)))
    return () => {
      alive = false
    }
  }, [tick])

  if (!apiEnabled) return <EmptyState icon="shield" title="Access control needs the server" description="Roles and permissions are managed on the backend (VITE_API_URL)." />
  const canEdit = !!me?.canManagePermissions
  const isSA = !!me?.isSuperAdmin
  const mode = isSA ? 'Super Admin' : canEdit ? 'Permission manager' : 'Read only'

  return (
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Access control"
        meta={
          <span className="flex items-center gap-1.5">
            <Badge tone={isSA ? 'success' : canEdit ? 'info' : 'neutral'}>{mode}</Badge>
            {data ? <Badge>{data.catalog.size.modules} modules · {data.roles.length} roles</Badge> : null}
            {me ? <Badge tone={me.engine === 'new' ? 'success' : me.engine === 'shadow' ? 'warning' : 'neutral'}>Engine: {me.engine}</Badge> : null}
          </span>
        }
        singleLine
      />
      {error ? <Alert tone="error" className="mb-3">{error}</Alert> : null}
      {!canEdit && me ? <Alert tone="info" className="mb-3">You can view the access configuration. Only the Super Admin (or a user granted “Manage permissions”) can change it.</Alert> : null}
      <div className="shrink-0">
        <Tabs chips param="tab" tabs={TABS} />
      </div>
      {/* 18.12.2026: crisp cards and grey table headers on every tab; one-table tabs fill the page so only rows scroll */}
      <div className={cx('scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto pb-1 [&>section:only-child]:min-h-0 [&>section:only-child]:flex-1', CRISP_SCOPE)}>
      {!data ? (
        <p className="py-6 text-[13px] text-muted">{error ? '' : 'Loading the access configuration…'}</p>
      ) : tab === 'roles' ? (
        <RolesTab data={data} canEdit={canEdit} onChanged={reload} />
      ) : tab === 'permissions' ? (
        <PermissionsTab data={data} canEdit={canEdit} isSA={isSA} onChanged={reload} />
      ) : tab === 'users' ? (
        <UsersTab data={data} canEdit={canEdit} isSA={isSA} myId={me?.userId ?? null} />
      ) : tab === 'chains' ? (
        <ChainsTab isSA={isSA} roles={data.roles} catalog={data.catalog} engine={me?.engine} />
      ) : tab === 'history' ? (
        <HistoryTab isSA={isSA} onChanged={reload} />
      ) : (
        <SuperAdminTab isSA={isSA} loginRoles={data.meta.loginRoles} />
      )}
      </div>
    </div>
  )
}

// ── Roles ──────────────────────────────────────────────────────────────
function RolesTab({ data, canEdit, onChanged }: { data: Data; canEdit: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [view, setView] = useState<'list' | 'tree'>('list')
  const [kind, setKind] = useState('')
  const [edit, setEdit] = useState<A.AccessRole | 'new' | null>(null)
  const [copyOf, setCopyOf] = useState<A.AccessRole | null>(null)
  const [toggle, setToggle] = useState<A.AccessRole | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = data.roles.filter((r) => (!kind || r.kind === kind) && `${r.name} ${r.key} ${r.department ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  const byKey = new Map(data.roles.map((r) => [r.key, r]))

  const doToggle = (reason: string) => {
    if (!toggle) return
    setBusy(true)
    A.setRoleActive(toggle.key, !toggle.active, reason)
      .then(() => (toast.success(`${toggle.name} ${toggle.active ? 'deactivated' : 'activated'}`, 'Saved as a new version.'), setToggle(null), onChanged()))
      .catch((e) => toast.error('Could not change the role', errMsg(e)))
      .finally(() => setBusy(false))
  }

  return (
    <Card className="flex min-h-72 flex-col overflow-hidden">
      {/* 18.12.2026: same toolbar as the other lists — count on the left; search, Filters, view and New role on the right */}
      <div className="flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar">
        <p className="text-[13px] text-muted">
          <span className="font-semibold text-ink tabular-nums">{rows.length === data.roles.length ? rows.length : `${rows.length} of ${data.roles.length}`}</span> {data.roles.length === 1 ? 'role' : 'roles'}
        </p>
        <span className="flex-1" />
        <SearchInput className="w-full sm:w-60" value={q} onChange={setQ} placeholder="Search role, key or department" aria-label="Search role" />
        <FiltersButton count={kind ? 1 : 0} onReset={() => setKind('')}>
          <FilterField label="Role type">
            <Select value={kind} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setKind(e.target.value)} aria-label="Role type">
              <option value="">All role types</option>
              {Object.entries(KIND_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </FilterField>
        </FiltersButton>
        <Tabs chips className="!mb-0" value={view} onChange={(v: 'list' | 'tree') => setView(v)} tabs={[{ value: 'list', label: 'List' }, { value: 'tree', label: 'Hierarchy' }]} />
        {canEdit ? (
          <Button size="sm" icon="plus" onClick={() => setEdit('new')}>
            New role
          </Button>
        ) : null}
      </div>
      {view === 'list' ? (
        <DataTable
          rows={rows}
          rowKey={(r: A.AccessRole) => r.key}
          minWidth={1100}
          empty={<EmptyState icon="search" title="No roles match" description="Try another search." />}
          columns={[
            {
              key: 'name',
              header: 'Role',
              cell: (r: A.AccessRole) => (
                <span className="block">
                  <span className={r.active ? 'font-medium text-ink' : 'font-medium text-muted line-through'}>{r.name}</span>
                  <span className="block text-[11px] text-muted">{r.key}</span>
                </span>
              ),
            },
            { key: 'kind', header: 'Type', cell: (r: A.AccessRole) => <Badge tone={KIND_TONE[r.kind]}>{KIND_LABEL[r.kind]}</Badge> },
            { key: 'dept', header: 'Department', cell: (r: A.AccessRole) => r.department || '—' },
            { key: 'parent', header: 'Reports to', cell: (r: A.AccessRole) => (r.parentRole ? (byKey.get(r.parentRole)?.name ?? r.parentRole) : '—') },
            { key: 'level', header: 'Level', cell: (r: A.AccessRole) => r.level },
            { key: 'panels', header: 'Panels', cell: (r: A.AccessRole) => r.panels.map((p) => PANEL_LABEL[p] ?? p).join(', ') },
            { key: 'scope', header: 'Data scope', cell: (r: A.AccessRole) => r.dataScope },
            { key: 'users', header: 'Users', cell: (r: A.AccessRole) => r.users ?? 0 },
            ...(canEdit ? [
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: A.AccessRole) =>
                  canEdit && r.key !== 'Super Admin' ? (
                    <span className="flex justify-end gap-1">
                      <Button size="sm" variant="secondary" icon="edit" onClick={() => setEdit(r)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="secondary" icon="copy" onClick={() => setCopyOf(r)}>
                        Copy
                      </Button>
                      {!r.system ? (
                        <Button size="sm" variant={r.active ? 'danger-outline' : 'secondary'} icon="power" onClick={() => setToggle(r)}>
                          {r.active ? 'Deactivate' : 'Activate'}
                        </Button>
                      ) : null}
                    </span>
                  ) : null,
              },
            ] : []),
          ]}
        />
      ) : (
        <RoleTree roles={rows} all={data.roles} />
      )}
      {edit ? <RoleDialog role={edit === 'new' ? null : edit} data={data} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), onChanged())} /> : null}
      {copyOf ? <CopyDialog role={copyOf} onClose={() => setCopyOf(null)} onSaved={() => (setCopyOf(null), onChanged())} /> : null}
      <ReasonDialog
        open={!!toggle}
        title={toggle?.active ? `Deactivate ${toggle?.name}?` : `Activate ${toggle?.name}?`}
        description={toggle?.active ? 'Users keep the assignment, but the role grants nothing while it is inactive.' : 'The role grants its permissions again.'}
        confirmLabel={toggle?.active ? 'Deactivate' : 'Activate'}
        danger={!!toggle?.active}
        reasonLabel="Reason"
        minReason={3}
        busy={busy}
        onClose={() => setToggle(null)}
        onConfirm={doToggle}
      />
    </Card>
  )
}

function RoleTree({ roles, all }: { roles: A.AccessRole[]; all: A.AccessRole[] }) {
  const keys = new Set(all.map((r) => r.key))
  const children = new Map<string, A.AccessRole[]>()
  for (const r of roles) {
    const p = r.parentRole && keys.has(r.parentRole) ? r.parentRole : ''
    children.set(p, [...(children.get(p) ?? []), r])
  }
  const shown = new Set(roles.map((r) => r.key))
  // roles whose parent is filtered out start their own branch
  const roots = roles.filter((r) => !r.parentRole || !shown.has(r.parentRole))
  const node = (r: A.AccessRole, depth: number, seen: Set<string>): ReactNode => {
    if (seen.has(r.key)) return null
    const next = new Set(seen).add(r.key)
    return (
      <Fragment key={`${r.key}-${depth}`}>
        <li className="flex items-center gap-2 py-1" style={{ paddingLeft: depth * 20 }}>
          <span className="text-muted">{depth ? '└' : '•'}</span>
          <span className={r.active ? 'font-medium text-ink' : 'text-muted line-through'}>{r.name}</span>
          <Badge tone={KIND_TONE[r.kind]}>{KIND_LABEL[r.kind]}</Badge>
          <span className="text-[11px] text-muted">L{r.level} · {r.dataScope}</span>
        </li>
        {(children.get(r.key) ?? []).sort((a, b) => a.level - b.level).map((c) => node(c, depth + 1, next))}
      </Fragment>
    )
  }
  return <ul className="overflow-auto px-4 py-3 text-[13px]">{roots.sort((a, b) => a.level - b.level).map((r) => node(r, 0, new Set()))}</ul>
}

function RoleDialog({ role, data, onClose, onSaved }: { role: A.AccessRole | null; data: Data; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    name: role?.name ?? '',
    description: role?.description ?? '',
    department: role?.department ?? '',
    parentRole: role?.parentRole ?? '',
    level: String(role?.level ?? 5),
    panels: role?.panels ?? ['web'],
    dataScope: role?.dataScope ?? 'Company',
    copyFrom: '',
    reason: '',
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }))
  const save = () => {
    if (f.name.trim().length < 2) return setErr('Enter a role name')
    if (f.reason.trim().length < 3) return setErr('Give a reason (at least 3 characters)')
    setBusy(true)
    const body = { name: f.name.trim(), description: f.description || undefined, department: f.department || undefined, parentRole: f.parentRole || undefined, level: Number(f.level) || 5, panels: f.panels, dataScope: f.dataScope }
    const p = role ? A.updateRole(role.key, body, f.reason.trim()) : A.createRole({ ...body, copyFrom: f.copyFrom || undefined }, f.reason.trim())
    p.then(() => (toast.success(role ? 'Role updated' : 'Role created', 'Saved as a new version.'), onSaved()))
      .catch((e) => setErr(errMsg(e)))
      .finally(() => setBusy(false))
  }
  return (
    <Modal
      open
      title={role ? `Edit ${role.name}` : 'New role'}
      description={role?.system ? 'System role: name, metadata and hierarchy can be edited; its key stays.' : 'Custom roles are given to users as additional roles (Users › User access).'}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            {role ? 'Save role' : 'Create role'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {err ? <Alert tone="error" className="sm:col-span-2">{err}</Alert> : null}
        <Field label="Name" required>
          <Input value={f.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('name', e.target.value)} />
        </Field>
        <Field label="Department">
          <Input value={f.department} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('department', e.target.value)} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Input value={f.description} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('description', e.target.value)} />
        </Field>
        <Field label="Reports to (parent role)">
          <Select value={f.parentRole} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('parentRole', e.target.value)}>
            <option value="">— none —</option>
            {data.roles.filter((r) => r.key !== role?.key).map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Level (1 = top)">
          <Input type="number" min={1} max={20} value={f.level} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('level', e.target.value)} />
        </Field>
        <Field label="Data scope">
          <Select value={f.dataScope} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('dataScope', e.target.value)}>
            {data.meta.dataScopes.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Panels">
          <span className="flex flex-wrap gap-3 pt-1 text-[13px]">
            {data.meta.panels.map((p) => (
              <label key={p} className="flex items-center gap-1.5">
                <input type="checkbox" checked={f.panels.includes(p)} onChange={(e) => set('panels', e.target.checked ? [...f.panels, p] : f.panels.filter((x) => x !== p))} />
                {PANEL_LABEL[p] ?? p}
              </label>
            ))}
          </span>
        </Field>
        {!role ? (
          <Field label="Copy permissions from" hint="Optional: start with another role's permissions." className="sm:col-span-2">
            <Select value={f.copyFrom} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('copyFrom', e.target.value)}>
              <option value="">— start empty —</option>
              {data.roles.filter((r) => r.key !== 'Super Admin').map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Reason" required className="sm:col-span-2">
          <Textarea rows={2} value={f.reason} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('reason', e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

function CopyDialog({ role, onClose, onSaved }: { role: A.AccessRole; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(`${role.name} (copy)`)
  const [busy, setBusy] = useState(false)
  return (
    <ReasonDialog
      open
      title={`Copy ${role.name}`}
      description="Creates a custom role with the same permissions and hierarchy."
      confirmLabel="Create copy"
      reasonLabel="Reason"
      minReason={3}
      busy={busy}
      onClose={onClose}
      onConfirm={(reason) => {
        setBusy(true)
        A.copyRole(role.key, name.trim(), reason)
          .then(() => (toast.success('Role copied', 'Saved as a new version.'), onSaved()))
          .catch((e) => toast.error('Could not copy the role', errMsg(e)))
          .finally(() => setBusy(false))
      }}
    >
      <Field label="New role name" required>
        <Input value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} />
      </Field>
    </ReasonDialog>
  )
}

// ── Permissions grid ───────────────────────────────────────────────────
function PermissionsTab({ data, canEdit, isSA, onChanged }: { data: Data; canEdit: boolean; isSA: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const roleKey = params.get('role') || data.roles.find((r) => r.key === 'Admin')?.key || data.roles[0]!.key
  const setRole = (k: string) => {
    const p = new URLSearchParams(params)
    p.set('role', k)
    setParams(p, { replace: true })
  }
  const [q, setQ] = useState('')
  const [section, setSection] = useState('')
  const saved = data.grants[roleKey] ?? {}
  const [draft, setDraft] = useState<Record<string, string[]>>(saved)
  const [copyFrom, setCopyFrom] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => setDraft(data.grants[roleKey] ?? {}), [roleKey, data.grants])

  const locked = roleKey === 'Super Admin' || !canEdit
  const sections = data.catalog.sections
    .filter((s) => !section || s.key === section)
    .map((s) => ({ ...s, modules: s.modules.filter((m) => `${m.label} ${m.key} ${s.label}`.toLowerCase().includes(q.trim().toLowerCase())) }))
    .filter((s) => s.modules.length)
  const visible = sections.flatMap((s) => s.modules)
  const actions = data.catalog.actions.filter((a) => visible.some((m) => m.actions.includes(a)))
  const has = (k: string, a: string) => (draft[k] ?? []).includes(a)
  const setCell = (k: string, a: string, on: boolean) => setDraft((d) => ({ ...d, [k]: on ? [...new Set([...(d[k] ?? []), a])] : (d[k] ?? []).filter((x) => x !== a) }))
  const rowAll = (m: A.CatalogModule) => m.actions.every((a) => has(m.key, a))
  const colAll = (a: string) => visible.filter((m) => m.actions.includes(a)).every((m) => has(m.key, a))
  const blockedKey = (k: string) => k === 'identity.manage-permissions' && !isSA
  const changes = useMemo(() => {
    const keys = new Set([...Object.keys(saved), ...Object.keys(draft)])
    return [...keys].filter((k) => [...(saved[k] ?? [])].sort().join() !== [...(draft[k] ?? [])].sort().join()).map((k) => ({ roleKey, key: k, actions: draft[k] ?? [] }))
  }, [saved, draft, roleKey])
  const role = data.roles.find((r) => r.key === roleKey)

  const save = (reason: string) => {
    setBusy(true)
    A.saveGrants(changes, reason)
      .then((r) => (toast.success(`Permissions saved (${r.changes} change${r.changes === 1 ? '' : 's'})`, r.version ? `Version ${r.version}` : undefined), setConfirm(false), onChanged()))
      .catch((e) => toast.error('Could not save the permissions', errMsg(e)))
      .finally(() => setBusy(false))
  }

  return (
    <Card className="flex min-h-72 flex-col overflow-hidden">
      <div className="flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar">
        <p className="text-[13px] text-muted"><span className="font-semibold text-ink tabular-nums">{visible.length}</span> {visible.length === 1 ? 'module' : 'modules'}</p>
        <Select className="w-64" value={roleKey} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRole(e.target.value)} aria-label="Role">
          {data.roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
              {r.active ? '' : ' (inactive)'}
            </option>
          ))}
        </Select>
        <Select className="w-48" value={section} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSection(e.target.value)} aria-label="Section">
          <option value="">All sections</option>
          {data.catalog.sections.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
        <SearchInput className="w-60" value={q} onChange={setQ} placeholder="Search module" aria-label="Search module" />
        {!locked ? (
          <>
            <Select className="w-52" value={copyFrom} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCopyFrom(e.target.value)} aria-label="Copy from role">
              <option value="">Copy from role…</option>
              {data.roles.filter((r) => r.key !== roleKey).map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!copyFrom}
              onClick={() => {
                const src = data.grants[copyFrom] ?? {}
                setDraft(Object.fromEntries(Object.entries(src).filter(([k]) => !blockedKey(k))))
                toast.info(`Copied from ${data.roles.find((r) => r.key === copyFrom)?.name}`, 'Review and save with a reason.')
              }}
            >
              Copy
            </Button>
          </>
        ) : null}
      </div>
      <p className="shrink-0 border-b border-line px-4 py-1.5 text-[12px] text-muted">
        {roleKey === 'Super Admin'
          ? 'The Super Admin always has every permission; this role cannot be edited.'
          : `${role?.name ?? roleKey}: tick the actions this role may perform. Click a module name to select / clear its row, an action header to select / clear its column. Greyed cells do not exist for that module.${role?.kind === 'login' ? ' Operations and Installation modules are still capped by the role’s Baseline action rights (Identity & Access).' : ''}`}
      </p>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-max min-w-0 border-separate border-spacing-0 text-[12px]">
          <thead className="sticky top-0 z-10 bg-paper">
            <tr>
              <th className="sticky left-0 z-20 w-72 min-w-64 border-b border-line bg-paper px-3 py-2 text-left font-semibold">Module</th>
              {actions.map((a) => (
                <th key={a} className="border-b border-line px-1 py-2 text-center font-medium whitespace-nowrap">
                  <button
                    type="button"
                    disabled={locked}
                    className="rounded px-1 hover:bg-sunken disabled:cursor-default disabled:hover:bg-transparent"
                    title={locked ? a : `Select / clear ${a} for every module shown`}
                    onClick={() => {
                      const on = !colAll(a)
                      for (const m of visible) if (m.actions.includes(a) && !blockedKey(m.key)) setCell(m.key, a, on)
                    }}
                  >
                    {a}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sections.map((s) => (
              <Fragment key={s.key}>
                <tr>
                  <td colSpan={actions.length + 1} className="sticky left-0 bg-sunken px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
                    {s.label}
                  </td>
                </tr>
                {s.modules.map((m) => {
                  const dirty = changes.some((c) => c.key === m.key)
                  return (
                    <tr key={m.key} className={dirty ? 'bg-warning-50' : undefined}>
                      <td className="sticky left-0 z-[1] border-b border-line bg-paper px-3 py-1.5">
                        <button type="button" disabled={locked || blockedKey(m.key)} className="text-left disabled:cursor-default" title={`${m.key} · legacy source: ${m.legacy}`} onClick={() => m.actions.forEach((a) => setCell(m.key, a, !rowAll(m)))}>
                          <span className="font-medium text-ink">{m.label}</span>
                          <span className="block text-[10px] text-muted">{m.key}</span>
                        </button>
                      </td>
                      {actions.map((a) => (
                        <td key={a} className="border-b border-line text-center">
                          {m.actions.includes(a) ? (
                            <input type="checkbox" aria-label={`${m.label}: ${a}`} checked={roleKey === 'Super Admin' || has(m.key, a)} disabled={locked || blockedKey(m.key)} onChange={(e) => setCell(m.key, a, e.target.checked)} />
                          ) : (
                            <span className="text-line-strong">·</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {!locked ? (
        <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2">
          <p className="min-w-0 flex-1 truncate text-[12px] text-muted">{changes.length ? `${changes.length} module(s) changed (highlighted).` : 'No unsaved changes.'}</p>
          <Button variant="ghost" onClick={() => setDraft(saved)} disabled={!changes.length}>
            Discard
          </Button>
          <Button onClick={() => setConfirm(true)} disabled={!changes.length}>
            Save permissions
          </Button>
        </div>
      ) : null}
      <ReasonDialog
        open={confirm}
        title={`Save ${changes.length} change(s) for ${role?.name ?? roleKey}?`}
        description="A new version is recorded with your reason; it can be rolled back from History."
        confirmLabel="Save"
        reasonLabel="Reason"
        minReason={3}
        busy={busy}
        onClose={() => setConfirm(false)}
        onConfirm={save}
      />
    </Card>
  )
}

// ── User access ────────────────────────────────────────────────────────
function UsersTab({ data, canEdit, isSA, myId }: { data: Data; canEdit: boolean; isSA: boolean; myId: string | null }) {
  const toast = useToast()
  const [urlParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [list, setList] = useState<{ userId: string; name: string; email: string; role: string; status: string }[]>([])
  // 18.12.2026: ?user=<id> from a user record opens that user straight away.
  const [sel, setSel] = useState<string | null>(urlParams.get('user'))
  const [ua, setUa] = useState<A.UserAccess | null>(null)
  const [extra, setExtra] = useState<string[]>([])
  const [rolesConfirm, setRolesConfirm] = useState(false)
  const [ovr, setOvr] = useState({ key: '', action: '', effect: 'Grant' as 'Grant' | 'Revoke', reason: '', expiresAt: '' })
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => {
      A.fetchUsers(q.trim())
        .then((r) => setList(r.items ?? []))
        .catch(() => setList([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  const load = (id: string) =>
    A.fetchUserAccess(id)
      .then((r) => (setUa(r), setExtra(r.access.roles)))
      .catch((e) => toast.error('Could not load the user', errMsg(e)))
  useEffect(() => {
    if (sel) load(sel)
  }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps

  const modules = data.catalog.sections.flatMap((s) => s.modules.map((m) => ({ ...m, section: s.label })))
  const mod = modules.find((m) => m.key === ovr.key)
  const editable = canEdit && !!ua && ua.user.role !== 'Super Admin' && ua.user.userId !== myId
  const assignable = data.roles.filter((r) => r.kind !== 'login' && r.active)
  const menu = useMemo(() => {
    if (!ua) return []
    // Same filter as the real sidebar (shell/access filterNav), fed with this user's effective permissions, so the
    // preview equals the menu they get once the engine is 'new'.
    const mods = data.catalog.sections.flatMap((s) => s.modules)
    return filterNav(NAV, ua.user.role as Role, { role: ua.effective.role, superAdmin: ua.effective.superAdmin, keys: ua.effective.keys, canManagePermissions: !!ua.effective.keys['identity.manage-permissions']?.includes('Control') }, mods)
  }, [ua, data.catalog])

  const saveRoles = (reason: string) => {
    if (!ua) return
    setBusy(true)
    A.setUserRoles(ua.user.userId, extra, reason)
      .then(() => (toast.success('Roles saved', 'Saved as a new version.'), setRolesConfirm(false), load(ua.user.userId)))
      .catch((e) => toast.error('Could not save the roles', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const addOvr = () => {
    if (!ua || !ovr.key || !ovr.action || ovr.reason.trim().length < 3) return toast.error('Choose a module, an action and give a reason (3+ characters)')
    setBusy(true)
    A.addOverride(ua.user.userId, { key: ovr.key, action: ovr.action, effect: ovr.effect, reason: ovr.reason.trim(), expiresAt: ovr.expiresAt ? new Date(`${ovr.expiresAt}T23:59:59+05:30`).toISOString() : undefined })
      .then(() => (toast.success(`${ovr.effect} added`, 'Saved as a new version.'), setOvr({ key: '', action: '', effect: 'Grant', reason: '', expiresAt: '' }), load(ua.user.userId)))
      .catch((e) => toast.error('Could not add the override', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const removeOvr = (reason: string) => {
    if (!ua || !removeId) return
    setBusy(true)
    A.removeOverride(ua.user.userId, removeId, reason)
      .then(() => (toast.success('Override removed'), setRemoveId(null), load(ua.user.userId)))
      .catch((e) => toast.error('Could not remove the override', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const label = (k: string) => modules.find((m) => m.key === k)?.label ?? k

  return (
    // 18.12.2026: split view like Masters — the list and the details fill the page and scroll on their own
    <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_1fr]">
      <Card className="flex max-h-[60vh] flex-col overflow-hidden lg:max-h-none lg:min-h-0">
        <div className="shrink-0 border-b border-[#e5e9f0] p-2.5">
          <SearchInput value={q} onChange={setQ} placeholder="Search user" aria-label="Search user" />
        </div>
        <ul className="scrollbar-thin min-h-0 flex-1 overflow-auto text-[13px]">
          {list.map((u) => (
            <li key={u.userId}>
              <button type="button" onClick={() => setSel(u.userId)} className={`block w-full border-b border-line-soft px-3 py-2.5 text-left transition-colors ${sel === u.userId ? 'bg-brand-50 text-brand-800 shadow-[inset_3px_0_0_var(--color-brand-600)]' : 'hover:bg-[#f8fafd]'}`}>
                <span className="font-medium text-ink">{u.name}</span>
                <span className="block text-[11px] text-muted">
                  {u.userId} · {u.role}
                </span>
              </button>
            </li>
          ))}
          {!list.length ? <li className="px-3 py-4 text-muted">No users found.</li> : null}
        </ul>
      </Card>
      {!ua ? (
        <Card className="grid place-items-center lg:min-h-0">
          <EmptyState icon="user" title="Pick a user" description="See their roles, overrides and exactly what they can open." />
        </Card>
      ) : (
        <div className="scrollbar-thin space-y-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {/* 18.12.2026 (UI cleanup): person header, then one card per part with an icon header; same fields and actions */}
          <Card className="px-4 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-[13px] font-bold text-brand-700">
                {ua.user.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
              </span>
              <div className="min-w-0">
                <h3 className="text-[16px] font-bold text-ink">{ua.user.name}</h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <Badge>{ua.user.userId}</Badge>
                  <Badge tone="info">Login role: {ua.user.role}</Badge>
                  {ua.user.superAdminConflict ? <Badge tone="danger">Duplicate Super Admin (conflict)</Badge> : null}
                  {!ua.access.stored ? <Badge tone="neutral">Derived from legacy mappings</Badge> : null}
                </div>
              </div>
            </div>
            {ua.user.role === 'Super Admin' || ua.user.userId === myId ? (
              <div className="mt-3 rounded-lg border border-[#e5e9f0] bg-[#f6f8fb] px-3 py-2 text-[12.5px] text-ink-soft">
                {ua.user.role === 'Super Admin' ? <p>The Super Admin always has every permission. Roles and overrides do not apply.</p> : null}
                {ua.user.userId === myId ? <p>You cannot change your own access.</p> : null}
              </div>
            ) : null}
          </Card>

          <CrispSection tone="#7c3aed" icon="layers">
            <Card>
              <CardHeader
                title="Additional roles"
                description={ua.access.replaceLoginRole.includes('ops') ? 'An Operations role is mapped: it replaces the login role’s Operations permissions (explicit mapping wins).' : undefined}
              />
              <div className="flex flex-wrap gap-2 px-4 py-3.5">
                {assignable.map((r) => {
                  const on = extra.includes(r.key)
                  return (
                    <label
                      key={r.key}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px] transition-colors ${on ? 'border-brand-300 bg-brand-50 font-medium text-brand-800' : 'border-line bg-paper text-ink'} ${editable ? 'cursor-pointer hover:border-brand-300' : 'opacity-80'}`}
                    >
                      <input type="checkbox" className="accent-brand-600" disabled={!editable} checked={on} onChange={(e) => setExtra((x) => (e.target.checked ? [...x, r.key] : x.filter((k) => k !== r.key)))} />
                      {r.name}
                    </label>
                  )
                })}
              </div>
              {editable ? (
                <div className="flex justify-end border-t border-[#e5e9f0] bg-[#f6f8fb] px-4 py-2.5">
                  <Button size="sm" icon="check" disabled={[...extra].sort().join() === [...ua.access.roles].sort().join()} onClick={() => setRolesConfirm(true)}>
                    Save roles
                  </Button>
                </div>
              ) : null}
            </Card>
          </CrispSection>

          <CrispSection tone="#d97706" icon="shield">
            <Card className="overflow-hidden">
              <CardHeader title="Overrides" description="Applied in order, after the roles." />
              <DataTable
                rows={ua.access.overrides}
                rowKey={(o: A.Override) => o.id}
                minWidth={800}
                empty={<p className="px-4 py-4 text-[13px] text-muted">No overrides.</p>}
                columns={[
                  { key: 'effect', header: 'Effect', cell: (o: A.Override) => <Badge tone={o.effect === 'Grant' ? 'success' : 'danger'}>{o.effect}</Badge> },
                  { key: 'key', header: 'Module · action', cell: (o: A.Override) => `${label(o.key)} · ${o.action}` },
                  { key: 'reason', header: 'Reason', cell: (o: A.Override) => o.reason },
                  { key: 'by', header: 'By / when', cell: (o: A.Override) => `${o.by} · ${fmtDT(o.at)}` },
                  { key: 'exp', header: 'Expires', cell: (o: A.Override) => (o.expiresAt ? <span className={new Date(o.expiresAt).getTime() < Date.now() ? 'text-muted line-through' : ''}>{fmtDT(o.expiresAt)}</span> : 'Never') },
                  ...(editable ? [{ key: 'x', header: 'Actions', ...PIN_ACTIONS, cell: (o: A.Override) => (editable && (isSA || o.key !== 'identity.manage-permissions') ? <Button size="sm" variant="danger-outline" icon="trash" onClick={() => setRemoveId(o.id)}>Remove</Button> : null) }] : []),
                ]}
              />
              {editable ? (
                <div className="border-t border-[#e5e9f0] bg-[#f6f8fb] px-4 py-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wider text-ink-soft uppercase">Add an override</p>
                  <div className="grid items-end gap-2.5 sm:grid-cols-2 xl:grid-cols-[2fr_1.2fr_1fr_1.2fr_1.6fr_auto]">
                    <Field label="Module">
                      <Select value={ovr.key} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setOvr((x) => ({ ...x, key: e.target.value, action: '' }))} aria-label="Module">
                        <option value="">Module…</option>
                        {modules.filter((m) => isSA || m.key !== 'identity.manage-permissions').map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.section} › {m.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Action">
                      <Select value={ovr.action} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setOvr((x) => ({ ...x, action: e.target.value }))} aria-label="Action">
                        <option value="">Action…</option>
                        {(mod?.actions ?? []).map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Effect">
                      <Select value={ovr.effect} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setOvr((x) => ({ ...x, effect: e.target.value as 'Grant' | 'Revoke' }))} aria-label="Effect">
                        <option>Grant</option>
                        <option>Revoke</option>
                      </Select>
                    </Field>
                    <Field label="Expires on (optional)">
                      <Input type="date" value={ovr.expiresAt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOvr((x) => ({ ...x, expiresAt: e.target.value }))} aria-label="Expires on (optional)" title="Expires on (optional)" />
                    </Field>
                    <Field label="Reason">
                      <Input placeholder="Reason" value={ovr.reason} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOvr((x) => ({ ...x, reason: e.target.value }))} aria-label="Reason" />
                    </Field>
                    <Button className="h-9" size="sm" icon="plus" loading={busy} onClick={addOvr}>
                      Add override
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>
          </CrispSection>

          <CrispSection tone="#0d9488" icon="eye">
            <Card>
              <CardHeader title={`View as ${ua.user.name}`} description={`Roles in effect: ${ua.effective.roles.join(', ') || '—'} · engine mode ${ua.effective.engine}`} />
              <div className="grid gap-4 px-4 py-3.5 lg:grid-cols-2">
                <div className="min-w-0 overflow-hidden rounded-lg border border-[#e5e9f0]">
                  <h5 className="border-b border-[#e5e9f0] bg-[#f4f6fa] px-3 py-2 text-[11px] font-bold tracking-wider text-ink-soft uppercase">Menu they would see</h5>
                  {menu.length ? (
                    menu.map((g) => (
                      <div key={g.title} className="border-b border-line-soft px-3 py-2 text-[13px] last:border-b-0">
                        <span className="font-semibold text-ink">{g.title}</span>
                        <span className="block text-[12px] text-muted">{g.links.map((l) => l.label).join(' · ')}</span>
                      </div>
                    ))
                  ) : (
                    <p className="px-3 py-3 text-[13px] text-muted">No pages.</p>
                  )}
                </div>
                <div className="min-w-0 overflow-hidden rounded-lg border border-[#e5e9f0]">
                  <h5 className="border-b border-[#e5e9f0] bg-[#f4f6fa] px-3 py-2 text-[11px] font-bold tracking-wider text-ink-soft uppercase">Effective permissions</h5>
                  <table className="w-full text-[12.5px]">
                    <tbody>
                      {Object.entries(ua.effective.keys).map(([k, acts]) => (
                        <tr key={k} className="border-b border-line-soft last:border-b-0">
                          <td className="px-3 py-1.5 text-ink">{label(k)}</td>
                          <td className="px-3 py-1.5 text-muted">{acts.join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          </CrispSection>
        </div>
      )}
      <ReasonDialog open={rolesConfirm} title="Save additional roles?" confirmLabel="Save" reasonLabel="Reason" minReason={3} busy={busy} onClose={() => setRolesConfirm(false)} onConfirm={saveRoles} />
      <ReasonDialog open={!!removeId} title="Remove this override?" confirmLabel="Remove" danger reasonLabel="Reason" minReason={3} busy={busy} onClose={() => setRemoveId(null)} onConfirm={removeOvr} />
    </div>
  )
}

// ── History ────────────────────────────────────────────────────────────
function HistoryTab({ isSA, onChanged }: { isSA: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [items, setItems] = useState<A.Version[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [rb, setRb] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () =>
    A.fetchVersions()
      .then((r) => setItems(r.items))
      .catch((e) => toast.error('Could not load the history', errMsg(e)))
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const doRollback = (reason: string) => {
    if (rb == null) return
    setBusy(true)
    A.rollback(rb, reason)
      .then((r) => (toast.success(`Rolled back to version ${r.restored}`, `Recorded as version ${r.version}.`), setRb(null), load(), onChanged()))
      .catch((e) => toast.error('Rollback failed', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const show = (v: unknown) => (v === undefined ? '—' : Array.isArray(v) ? v.join(', ') || '(none)' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  if (!items) return <p className="py-6 text-[13px] text-muted">Loading the history…</p>
  return (
    <Card className="overflow-hidden">
      <div className="flex shrink-0 items-center border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4">
        <p className="text-[13px] text-muted"><span className="font-semibold text-ink tabular-nums">{items.length}</span> {items.length === 1 ? 'version' : 'versions'}</p>
      </div>
      <DataTable
        rows={items}
        rowKey={(v: A.Version) => String(v.version)}
        minWidth={900}
        empty={<EmptyState icon="history" title="No versions yet" />}
        columns={[
          { key: 'v', header: 'Version', cell: (v: A.Version) => <span className="font-medium text-ink">v{v.version}</span> },
          { key: 'at', header: 'When', cell: (v: A.Version) => fmtDT(v.at) },
          { key: 'by', header: 'By', cell: (v: A.Version) => `${v.by?.name ?? '—'} (${v.by?.role ?? ''})` },
          { key: 'kind', header: 'Type', cell: (v: A.Version) => <Badge tone={v.kind === 'rollback' ? 'warning' : v.kind === 'migration' ? 'info' : 'neutral'}>{v.kind}</Badge> },
          { key: 'reason', header: 'Reason', cell: (v: A.Version) => <span className="line-clamp-2">{v.reason}</span> },
          {
            key: 'n',
            header: 'Changes',
            cell: (v: A.Version) => (
              <Button size="sm" variant="secondary" iconRight={open === v.version ? 'x' : 'chevronDown'} onClick={() => setOpen(open === v.version ? null : v.version)}>
                {v.changeCount}
              </Button>
            ),
          },
          ...(isSA && items.length > 1 ? [{ key: 'rb', header: 'Actions', ...PIN_ACTIONS, cell: (v: A.Version) => (isSA && v.version !== items[0]?.version ? <Button size="sm" variant="secondary" icon="history" onClick={() => setRb(v.version)}>Roll back to this</Button> : null) }] : []),
        ]}
      />
      {open != null ? (
        <div className="max-h-96 overflow-auto border-t border-line p-3">
          <h4 className="mb-2 text-[13px] font-semibold text-ink">Changes in v{open}</h4>
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1">Type</th>
                <th>What</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              {(items.find((v) => v.version === open)?.changes ?? []).map((c, i) => (
                <tr key={i} className="border-b border-line align-top">
                  <td className="py-1 pr-2">{c.type}</td>
                  <td className="pr-2 text-ink">{c.ref}</td>
                  <td className="max-w-80 truncate pr-2 text-danger-700" title={show(c.before)}>{show(c.before)}</td>
                  <td className="max-w-80 truncate text-success-700" title={show(c.after)}>{show(c.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ReasonDialog
        open={rb != null}
        title={`Roll back to version ${rb}?`}
        description="Roles, permissions and user access return to that version. Roles created later are deactivated, not deleted. Recorded as a new version."
        confirmLabel="Roll back"
        danger
        reasonLabel="Reason"
        minReason={3}
        requireText="ROLLBACK"
        busy={busy}
        onClose={() => setRb(null)}
        onConfirm={doRollback}
      />
    </Card>
  )
}

// ── Super Admin ────────────────────────────────────────────────────────
function SuperAdminTab({ isSA, loginRoles }: { isSA: boolean; loginRoles: string[] }) {
  const toast = useToast()
  const [info, setInfo] = useState<A.SuperAdminDetails | null>(null)
  const [settings, setSettings] = useState<A.EngineSettings | null>(null)
  const [q, setQ] = useState('')
  const [cands, setCands] = useState<{ userId: string; name: string; role: string; status: string }[]>([])
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<{ transferId: string; toName: string; sentTo: string; devOtp?: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [resolve, setResolve] = useState<{ userId: string; name: string; role: string } | null>(null)
  const [eng, setEng] = useState<{ engine: string; ceiling: boolean } | null>(null)
  const load = () => {
    A.fetchSuperAdmin().then(setInfo).catch((e) => toast.error('Could not load the Super Admin', errMsg(e)))
    A.fetchSettings().then(setSettings).catch(() => undefined)
  }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isSA) return
    const t = setTimeout(() => A.fetchUsers(q.trim()).then((r) => setCands((r.items ?? []).filter((u) => u.role !== 'Super Admin' && u.role !== 'Franchisee' && u.status === 'Active'))).catch(() => setCands([])), 250)
    return () => clearTimeout(t)
  }, [q, isSA])

  const start = () => {
    if (!to) return toast.error('Choose who receives the Super Admin role')
    setBusy(true)
    A.startTransfer(to, reason.trim() || undefined)
      .then((r) => setPending({ transferId: r.transferId, toName: r.toName, sentTo: r.otp.sentTo, devOtp: r.otp.devOtp }))
      .catch((e) => toast.error('Could not start the transfer', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const confirm = () => {
    if (!pending) return
    setBusy(true)
    A.confirmTransfer(pending.transferId, code.trim())
      .then(() => {
        toast.success(`${pending.toName} is now the Super Admin`, 'You are now an Admin. Both of you are signed out.')
        A.clearAccessMe()
        setPending(null)
      })
      .catch((e) => toast.error('Transfer not confirmed', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const saveEngine = (why: string) => {
    if (!eng) return
    setBusy(true)
    A.saveSettings({ engine: eng.engine, ceiling: eng.ceiling }, why)
      .then((s) => (setSettings((x) => ({ ...x, ...s })), setEng(null), toast.success('Engine settings saved'), A.loadAccessMe(true)))
      .catch((e) => toast.error('Could not save', errMsg(e)))
      .finally(() => setBusy(false))
  }
  const doResolve = (why: string) => {
    if (!resolve) return
    setBusy(true)
    A.resolveConflict(resolve.userId, resolve.role, why)
      .then(() => (toast.success(`${resolve.name} is now ${resolve.role}`), setResolve(null), load()))
      .catch((e) => toast.error('Could not resolve', errMsg(e)))
      .finally(() => setBusy(false))
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="p-4">
        <h3 className="text-[15px] font-semibold text-ink">The Super Admin</h3>
        <p className="mt-1 text-[12px] text-muted">One Super Admin for the whole software decides every role and permission. The account cannot be deleted, disabled, blocked, demoted or locked out; it moves only by a transfer confirmed with an OTP.</p>
        {info?.superAdmin ? (
          <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-y-1 text-[13px]">
            <dt className="text-muted">Name</dt>
            <dd className="font-medium text-ink">{info.superAdmin.name}</dd>
            <dt className="text-muted">User id</dt>
            <dd>{info.superAdmin.userId}</dd>
            <dt className="text-muted">Email</dt>
            <dd>{info.superAdmin.email}</dd>
            <dt className="text-muted">Last sign-in</dt>
            <dd>{fmtDT(info.superAdmin.lastLoginAt)}</dd>
          </dl>
        ) : (
          <p className="mt-3 text-[13px] text-muted">{info ? 'No Super Admin found.' : 'Loading…'}</p>
        )}
        {info?.conflicts.length ? (
          <Alert tone="warning" className="mt-3" title="Duplicate Super Admin accounts">
            <p>These accounts were Super Admin too. They keep their role but cannot manage permissions until resolved.</p>
            <ul className="mt-1 space-y-1">
              {info.conflicts.map((c) => (
                <li key={c.userId} className="flex items-center gap-2">
                  <span>
                    {c.name} ({c.userId})
                  </span>
                  {isSA ? (
                    <Button size="sm" variant="secondary" onClick={() => setResolve({ userId: c.userId, name: c.name, role: 'Admin' })}>
                      Resolve
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </Card>

      <Card className="p-4">
        <h3 className="text-[15px] font-bold text-ink">Transfer the Super Admin role</h3>
        {!isSA ? (
          <p className="mt-2 text-[13px] text-muted">Only the Super Admin can transfer the role.</p>
        ) : pending ? (
          <div className="mt-3 space-y-3">
            <Alert tone="info">
              A code was sent to {pending.sentTo}. Enter it to make {pending.toName} the Super Admin. You become an Admin.
              {pending.devOtp ? <span className="block text-[11px]">Development code: {pending.devOtp}</span> : null}
            </Alert>
            <Field label="Verification code" required>
              <Input inputMode="numeric" maxLength={8} value={code} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCode(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => A.cancelTransfer(pending.transferId).finally(() => (setPending(null), setCode('')))}>
                Cancel transfer
              </Button>
              <Button variant="danger" loading={busy} disabled={code.trim().length < 4} onClick={confirm}>
                Confirm transfer
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <SearchInput value={q} onChange={setQ} placeholder="Search active staff user" aria-label="Search user" />
            <Select value={to} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTo(e.target.value)} aria-label="New Super Admin">
              <option value="">Choose the new Super Admin…</option>
              {cands.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.name} · {u.userId} · {u.role}
                </option>
              ))}
            </Select>
            <Input placeholder="Reason (optional)" value={reason} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setReason(e.target.value)} />
            <div className="flex justify-end">
              <Button variant="danger" loading={busy} disabled={!to} onClick={start}>
                Send verification code
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-4 lg:col-span-2">
        <h3 className="text-[15px] font-bold text-ink">Access engine</h3>
        <p className="mt-1 text-[12px] text-muted">
          legacy = today’s checks decide (default) · shadow = today’s checks decide and every disagreement with the new engine is logged · new = the new engine decides. Ceiling keeps the baseline action rights as a cap on Operations and Installation modules (today’s behaviour).
        </p>
        {settings ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
            <Select className="w-40" value={eng?.engine ?? settings.engine} disabled={!isSA} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEng({ engine: e.target.value, ceiling: eng?.ceiling ?? settings.ceiling })} aria-label="Engine mode">
              <option value="legacy">legacy</option>
              <option value="shadow">shadow</option>
              <option value="new">new</option>
            </Select>
            <span className="flex items-center gap-2">
              <Switch checked={eng?.ceiling ?? settings.ceiling} disabled={!isSA} label="Ceiling" onChange={(v: boolean) => setEng({ engine: eng?.engine ?? settings.engine, ceiling: v })} />
              Ceiling
            </span>
            <Badge tone={settings.shadowMismatches7d ? 'warning' : 'success'}>{settings.shadowMismatches7d ?? 0} shadow mismatch(es) in 7 days</Badge>
            {settings.migratedAt ? <span className="text-muted">Migrated {fmtDT(settings.migratedAt)}</span> : null}
          </div>
        ) : null}
      </Card>

      <ReasonDialog
        open={!!eng && isSA}
        title={`Switch the engine to “${eng?.engine}”${eng && settings && eng.ceiling !== settings.ceiling ? `, ceiling ${eng.ceiling ? 'on' : 'off'}` : ''}?`}
        description="Takes effect within seconds for every request. Recorded in the audit log."
        confirmLabel="Save"
        danger={eng?.engine === 'new'}
        reasonLabel="Reason"
        minReason={3}
        busy={busy}
        onClose={() => setEng(null)}
        onConfirm={saveEngine}
      />
      <ReasonDialog open={!!resolve} title={`Resolve ${resolve?.name}`} description="The account gets the chosen login role and is no longer a Super Admin. Its sessions end." confirmLabel="Resolve" reasonLabel="Reason" minReason={3} busy={busy} onClose={() => setResolve(null)} onConfirm={doResolve}>
        <Field label="New login role" required>
          <Select value={resolve?.role ?? 'Admin'} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setResolve((r) => (r ? { ...r, role: e.target.value } : r))}>
            {loginRoles.filter((r) => r !== 'Super Admin').map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
      </ReasonDialog>
    </div>
  )
}
