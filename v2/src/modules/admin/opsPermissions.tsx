// Operations permission matrix (§17), user → Operations role mapping and per-user overrides.
// Same data and calls as the current Operations › Permissions screen (/ops-permissions); merged into
// Roles & permissions (Operations tab) and into each user record (Rights tab).
import { useEffect, useMemo, useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { actorName, loadHierarchy, nowIso, useHierarchy, wid } from '@/data/workflow'
import {
  OPS_ACTIONS,
  OPS_MODULES,
  opsModuleLabel,
  OPS_ROLES,
  RBAC_TO_OPS,
  SPEC_TEXT,
  apiAddOverrides,
  apiRemoveOverride,
  apiResetPerms,
  apiSetMatrixCell,
  apiSetUserRoles,
  effectiveActions,
  employeeCan,
  logPerm,
  opsMeIntelLoader,
  opsMeStore,
  permLoader,
  permStore,
  usePermState,
  type OpsAction,
  type OpsModule,
  type OpsRole,
  type PermOverride,
} from '@/pages/operations/intel/opsData'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Input, Modal, PIN_ACTIONS, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useAccessMe } from './access/api'
import { ReasonDialog, fmtDT } from './shared'

export function useOpsPerms() {
  const s = usePermState()
  const load = permLoader.use()
  opsMeIntelLoader.use()
  const me = opsMeStore.use()
  const role = useRole()
  // RBAC phase 1: only the Super Admin (or a user granted Manage permissions) edits permissions; Admin reads
  const accessMe = useAccessMe()
  const canEdit = accessMe ? accessMe.canManagePermissions : role === 'Super Admin'
  const h = useHierarchy()
  useEffect(() => {
    if (apiEnabled && !h.employees.length) loadHierarchy().catch(() => undefined)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const staff = h.employees.filter((e) => e.status === 'Active')
  const empName = (id: string) => h.employees.find((e) => e.id === id)?.name ?? id
  const [busy, setBusy] = useState(false)
  /** Runs one write; resolves `null` on success or the error message on failure (never rejects). */
  const run = (fn: () => Promise<unknown>): Promise<string | null> => {
    setBusy(true)
    return fn()
      .then(
        () => null,
        (e: unknown) => (e instanceof Error && e.message ? e.message : 'Permission change failed'),
      )
      .finally(() => setBusy(false))
  }
  const opsRole = apiEnabled && me && me.role === role ? me.opsRoles.join(', ') || undefined : RBAC_TO_OPS[role]
  return { s, load, canEdit, staff, empName, busy, run, opsRole, role }
}
type Ops = ReturnType<typeof useOpsPerms>

const toggleUserRole = (ops: Ops, empId: string, r: OpsRole) => {
  if (!ops.canEdit) return
  const cur = ops.s.userRoles[empId] ?? []
  const has = cur.includes(r)
  const log = `${ops.empName(empId)}: ${has ? 'removed' : 'mapped'} role ${r}`
  if (apiEnabled) return ops.run(() => apiSetUserRoles(empId, has ? cur.filter((x) => x !== r) : [...cur, r], log))
  permStore.set((p) => ({ ...p, userRoles: { ...p.userRoles, [empId]: has ? cur.filter((x) => x !== r) : [...cur, r] } }))
  logPerm(log)
}

/** Add-override dialog. `employeeId` fixes the employee (user record); otherwise a picker is shown. */
export function OverrideDialog({ ops, open, employeeId, onClose }: { ops: Ops; open: boolean; employeeId?: string; onClose: () => void }) {
  const toast = useToast()
  const blank = { emp: employeeId ?? ops.staff[0]?.id ?? '', module: 'CBR' as OpsModule, actions: [] as OpsAction[], effect: 'Grant' as 'Grant' | 'Revoke', reason: '' }
  const [ov, setOv] = useState(blank)
  const [err, setErr] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<string | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOv(blank)
      setErr({})
      setFailed(null)
    }
  }
  /** Edit the form; the edited field's error and a previous server error go away. */
  const change = (patch: Partial<typeof blank>) => {
    setOv((x) => ({ ...x, ...patch }))
    setErr((x) => {
      const next = { ...x }
      for (const k of Object.keys(patch)) delete next[k]
      return next
    })
    setFailed(null)
  }
  const save = async () => {
    const e: Record<string, string> = {}
    if (!ov.emp) e.emp = 'Pick an employee'
    if (!ov.actions.length) e.actions = 'Pick at least one action'
    if (!ov.reason.trim()) e.reason = 'Give the reason or approval reference'
    setErr(e)
    setFailed(null)
    if (Object.keys(e).length) return
    const log = `${ops.empName(ov.emp)}: ${ov.effect} ${ov.module} › ${ov.actions.join(', ')} (${ov.reason.trim()})`
    if (apiEnabled) {
      const error = await ops.run(() => apiAddOverrides(ov.actions.map((a) => ({ employeeId: ov.emp, module: ov.module, action: a, effect: ov.effect, reason: ov.reason.trim() })), log))
      if (error) {
        setFailed(error)
        return
      }
    } else {
      const rows: PermOverride[] = ov.actions.map((a) => ({ id: wid('POV'), employeeId: ov.emp, module: ov.module, action: a, effect: ov.effect, reason: ov.reason.trim(), by: actorName(), at: nowIso() }))
      permStore.set((p) => ({ ...p, overrides: [...rows, ...p.overrides] }))
      logPerm(log)
    }
    toast.success(`${ov.actions.length} permission override${ov.actions.length > 1 ? 's' : ''} saved`)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Add permission override"
      description="Grant or revoke specific Operations actions for one employee. Access is never granted from department or designation."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={ops.busy} onClick={save}>
            Save override
          </Button>
        </>
      }
    >
      {failed ? (
        <Alert tone="error" className="mb-3" title="Override not saved">
          {failed}
        </Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {employeeId ? null : (
          <Field label="Employee" required error={err.emp} className="sm:col-span-2">
            <Select value={ov.emp} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change({ emp: e.target.value })}>
              {ops.staff.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.designation}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Module" required>
          <Select value={ov.module} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change({ module: e.target.value as OpsModule })}>
            {OPS_MODULES.map((m) => (
              <option key={m} value={m}>{opsModuleLabel(m)}</option>
            ))}
          </Select>
        </Field>
        <Field label="Effect" required>
          <Select value={ov.effect} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change({ effect: e.target.value as 'Grant' | 'Revoke' })}>
            <option>Grant</option>
            <option>Revoke</option>
          </Select>
        </Field>
        <Field label="Actions" required error={err.actions} className="sm:col-span-2">
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {OPS_ACTIONS.map((a) => (
              <label key={a} className="flex items-center gap-1.5 text-label text-ink-soft">
                <input type="checkbox" checked={ov.actions.includes(a)} onChange={() => change({ actions: ov.actions.includes(a) ? ov.actions.filter((x) => x !== a) : [...ov.actions, a] })} />
                {a}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Reason or approval reference" required error={err.reason} className="sm:col-span-2" htmlFor="ov-reason">
          <Input id="ov-reason" value={ov.reason} invalid={!!err.reason} onChange={(e: React.ChangeEvent<HTMLInputElement>) => change({ reason: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}

/** Overrides table with remove (reason required in API mode, as in the current app). */
export function OverridesTable({ ops, employeeId }: { ops: Ops; employeeId?: string }) {
  const [removing, setRemoving] = useState<PermOverride | null>(null)
  const rows = employeeId ? ops.s.overrides.filter((o) => o.employeeId === employeeId) : ops.s.overrides
  const remove = (o: PermOverride, reason: string) => {
    setRemoving(null)
    if (apiEnabled) return ops.run(() => apiRemoveOverride(o.id, reason, `${ops.empName(o.employeeId)}: removed override ${o.effect} ${o.module} › ${o.action} (${reason})`))
    permStore.set((p) => ({ ...p, overrides: p.overrides.filter((x) => x.id !== o.id) }))
    logPerm(`${ops.empName(o.employeeId)}: removed override ${o.effect} ${o.module} › ${o.action}`)
  }
  return (
    <>
      <DataTable
        rows={rows}
        rowKey={(o: PermOverride) => o.id}
        minWidth={760}
        empty={<EmptyState icon="key" title="No overrides" description="Role rights apply as they are. Add an override to grant or revoke one action for one employee." />}
        columns={[
          ...(employeeId ? [] : [{ key: 'emp', header: 'Employee', cell: (o: PermOverride) => <span className="font-medium text-ink">{ops.empName(o.employeeId)}</span> }]),
          { key: 'mod', header: 'Module', cell: (o: PermOverride) => o.module },
          { key: 'act', header: 'Action', cell: (o: PermOverride) => o.action },
          { key: 'eff', header: 'Effect', cell: (o: PermOverride) => <Badge tone={o.effect === 'Grant' ? 'success' : 'danger'}>{o.effect}</Badge> },
          { key: 'why', header: 'Reason', cell: (o: PermOverride) => <span className="text-ink-soft">{o.reason}</span> },
          { key: 'by', header: 'By', cell: (o: PermOverride) => <span className="whitespace-nowrap text-muted">{o.by} · {fmtDT(o.at)}</span> },
          ...(ops.canEdit ? [{
            key: 'rm',
            header: 'Actions',
            ...PIN_ACTIONS,
            cell: (o: PermOverride) => (
              <Button size="sm" variant="danger-outline" icon="trash" onClick={() => (apiEnabled ? setRemoving(o) : remove(o, ''))}>
                Remove
              </Button>
            ),
          }] : []),
        ]}
      />
      <ReasonDialog
        open={!!removing}
        title="Remove override?"
        description={removing ? `${ops.empName(removing.employeeId)} · ${removing.effect} ${opsModuleLabel(removing.module)} › ${removing.action}` : undefined}
        confirmLabel="Remove override"
        danger
        reasonLabel="Reason"
        minReason={3}
        onClose={() => setRemoving(null)}
        onConfirm={(r) => removing && remove(removing, r)}
      />
    </>
  )
}

/** Operations rights of one employee: role mapping, effective actions per module, overrides. Used on the user record. */
export function EmployeeOpsRights({ employeeId }: { employeeId: string }) {
  const ops = useOpsPerms()
  const [adding, setAdding] = useState(false)
  const roles = ops.s.userRoles[employeeId] ?? []
  return (
    <div className="space-y-4">
      {apiEnabled && !ops.canEdit ? <Alert tone="info">Only the Super Admin or a permission manager can read the live Operations matrix. The defaults are shown.</Alert> : null}
      <Card>
        <CardHeader title="Operations roles" description="Explicit mapping; one employee can hold several roles" icon="key" />
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {OPS_ROLES.map((r) => {
            const on = roles.includes(r)
            return ops.canEdit ? (
              <Button key={r} size="sm" variant={on ? 'primary' : 'secondary'} icon={on ? 'check' : 'plus'} disabled={ops.busy} onClick={() => toggleUserRole(ops, employeeId, r)}>
                {r}
              </Button>
            ) : (
              <Badge key={r} tone={on ? 'brand' : 'neutral'}>
                {r}
              </Badge>
            )
          })}
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Effective Operations rights" description="Role matrix plus this employee's overrides" icon="listChecks" />
        <DataTable
          rows={OPS_MODULES}
          rowKey={(m: OpsModule) => m}
          minWidth={640}
          columns={[
            { key: 'm', header: 'Module', cell: (m: OpsModule) => <span className="font-medium text-ink">{opsModuleLabel(m)}</span> },
            {
              key: 'e',
              header: 'Allowed actions',
              cell: (m: OpsModule) => {
                const acts = effectiveActions(ops.s, roles, m, employeeId)
                return acts.length ? <span className="text-ink-soft">{acts.join(' / ')}</span> : <span className="text-subtle">No access</span>
              },
            },
            {
              key: 'o',
              header: 'Overrides',
              cell: (m: OpsModule) => {
                const list = ops.s.overrides.filter((o) => o.employeeId === employeeId && o.module === m)
                return list.length ? (
                  <span className="flex flex-wrap gap-1">
                    {list.map((o) => (
                      <Badge key={o.id} tone={o.effect === 'Grant' ? 'success' : 'danger'}>
                        {o.effect === 'Grant' ? '+' : '−'} {o.action}
                      </Badge>
                    ))}
                  </span>
                ) : null
              },
            },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader
          title="Permission overrides"
          icon="shield"
          action={
            ops.canEdit ? (
              <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                Add override
              </Button>
            ) : null
          }
        />
        <OverridesTable ops={ops} employeeId={employeeId} />
      </Card>
      <OverrideDialog ops={ops} open={adding} employeeId={employeeId} onClose={() => setAdding(false)} />
    </div>
  )
}

/** Full Operations permissions (the Operations tab of Roles & permissions). */
export function OpsPermissionsPanel() {
  const toast = useToast()
  const ops = useOpsPerms()
  const [mod, setMod] = useState<OpsModule>('CBR')
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [chk, setChk] = useState<{ emp: string; module: OpsModule; action: OpsAction }>({ emp: '', module: 'CBR', action: 'Approve' })
  const chkEmp = chk.emp || ops.staff[0]?.id || ''
  const { s } = ops

  const toggleCell = (r: OpsRole, a: OpsAction) => {
    if (!ops.canEdit) return
    const has = s.matrix[mod][r].includes(a)
    const log = `${mod} · ${r}: ${has ? 'removed' : 'added'} ${a}`
    if (apiEnabled) return ops.run(() => apiSetMatrixCell(mod, r, has ? s.matrix[mod][r].filter((x) => x !== a) : [...s.matrix[mod][r], a], log))
    permStore.set((p) => ({ ...p, matrix: { ...p.matrix, [mod]: { ...p.matrix[mod], [r]: has ? p.matrix[mod][r].filter((x) => x !== a) : [...p.matrix[mod][r], a] } } }))
    logPerm(log)
  }
  const reset = (reason: string) => {
    setResetting(false)
    if (apiEnabled) return ops.run(async () => (await apiResetPerms(reason), toast.success('Operations matrix reset to the §17 defaults')))
    permStore.reset()
    logPerm('Matrix reset to the §17 proposed defaults')
    toast.success('Operations matrix reset to the §17 defaults')
  }
  const allowed = chkEmp ? employeeCan(chkEmp, chk.module, chk.action, s) : false
  const chkRoles = s.userRoles[chkEmp] ?? []
  const chkOverrides = s.overrides.filter((o) => o.employeeId === chkEmp && o.module === chk.module && o.action === chk.action)
  const history = useMemo(() => s.history.slice(0, 200), [s.history])

  return (
    <div className="space-y-4">
      <Alert tone="info" title="Two layers apply to Operations">
        An Operations action is allowed only when the role's global action right (first tab) and this matrix both permit it. Signed in as {actorName()} · {ops.role} → Operations role{' '}
        <strong>{ops.opsRole ?? 'none'}</strong>.
      </Alert>
      {ops.load.error ? <Alert tone="error">Could not load the Operations matrix: {ops.load.error}</Alert> : null}
      {apiEnabled && !ops.canEdit ? <Alert tone="warning">Your effective rights come from the server. The matrix shown is the §17 default; only Admin can read the live matrix.</Alert> : null}

      <Card className="overflow-hidden">
        <CardHeader
          title="Action matrix"
          description="Tick the actions each Operations role may perform. Control includes every action."
          icon="key"
          action={
            <span className="flex items-center gap-2">
              <Select className="w-48" value={mod} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMod(e.target.value as OpsModule)} aria-label="Operations module">
                {OPS_MODULES.map((m) => (
                  <option key={m} value={m}>{opsModuleLabel(m)}</option>
                ))}
              </Select>
              {ops.canEdit ? (
                <Button size="sm" variant="edit-outline" icon="refresh" onClick={() => (apiEnabled ? setResetting(true) : reset(''))}>
                  Reset to §17 defaults
                </Button>
              ) : null}
            </span>
          }
        />
        <DataTable
          rows={OPS_ACTIONS}
          rowKey={(a: OpsAction) => a}
          minWidth={820}
          columns={[
            { key: 'a', header: 'Action', cell: (a: OpsAction) => <span className="font-medium text-ink">{a}</span> },
            ...OPS_ROLES.map((r) => ({
              key: r,
              header: (
                <span className="block text-center">
                  {r}
                  {SPEC_TEXT[mod] ? <span className="block font-normal text-muted">{SPEC_TEXT[mod]![r]}</span> : null}
                </span>
              ),
              cell: (a: OpsAction) => (
                <span className="block text-center">
                  <input type="checkbox" aria-label={`${mod} ${r} ${a}`} checked={s.matrix[mod][r].includes(a)} disabled={!ops.canEdit || ops.busy} onChange={() => toggleCell(r, a)} />
                </span>
              ),
            })),
          ]}
        />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Matrix overview" description="All modules × roles" icon="layers" />
        <DataTable
          rows={OPS_MODULES}
          rowKey={(m: OpsModule) => m}
          minWidth={1000}
          columns={[
            { key: 'm', header: 'Module', cell: (m: OpsModule) => <span className="font-medium text-ink">{opsModuleLabel(m)}</span> },
            ...OPS_ROLES.map((r) => ({
              key: r,
              header: r,
              cell: (m: OpsModule) => (s.matrix[m][r].length ? <span className="text-label text-ink-soft">{s.matrix[m][r].join(' / ')}</span> : <span className="text-subtle">No default access</span>),
            })),
          ]}
        />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="User → Operations role mapping" description="Explicit mapping; one employee can hold several roles" icon="users" />
        <DataTable
          rows={ops.staff}
          rowKey={(e: { id: string }) => e.id}
          minWidth={820}
          empty={<EmptyState icon="users" title="No active employees" description="Employees appear here once they are added under People › Employees." />}
          columns={[
            {
              key: 'e',
              header: 'Employee',
              cell: (e: { name: string; designation: string }) => (
                <span className="block">
                  <span className="block font-medium text-ink">{e.name}</span>
                  <span className="block text-caption text-muted">{e.designation}</span>
                </span>
              ),
            },
            ...OPS_ROLES.map((r) => ({
              key: r,
              header: <span className="block text-center">{r}</span>,
              cell: (e: { id: string; name: string }) => (
                <span className="block text-center">
                  <input type="checkbox" aria-label={`${e.name} ${r}`} disabled={!ops.canEdit || ops.busy} checked={(s.userRoles[e.id] ?? []).includes(r)} onChange={() => toggleUserRole(ops, e.id, r)} />
                </span>
              ),
            })),
          ]}
        />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Per-user permission overrides"
          description="Grant or revoke specific actions for one employee"
          icon="shield"
          action={
            ops.canEdit ? (
              <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                Add override
              </Button>
            ) : (
              <Badge tone="warning">View only: only Admin can grant or revoke</Badge>
            )
          }
        />
        <OverridesTable ops={ops} />
      </Card>

      <Card>
        <CardHeader title="Access check" description="What an employee gets for one module and action" icon="checkCircle" />
        <div className="flex flex-wrap gap-2 px-4 pt-3">
          <Select className="w-56" value={chkEmp} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setChk({ ...chk, emp: e.target.value })} aria-label="Employee">
            {ops.staff.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
          <Select className="w-48" value={chk.module} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setChk({ ...chk, module: e.target.value as OpsModule })} aria-label="Module">
            {OPS_MODULES.map((m) => (
              <option key={m} value={m}>{opsModuleLabel(m)}</option>
            ))}
          </Select>
          <Select className="w-40" value={chk.action} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setChk({ ...chk, action: e.target.value as OpsAction })} aria-label="Action">
            {OPS_ACTIONS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        </div>
        <div className="px-4 py-3">
          <Alert tone={allowed ? 'success' : 'error'} title={allowed ? 'Allowed' : 'Access denied'}>
            {ops.empName(chkEmp)} · {opsModuleLabel(chk.module)} › {chk.action}. Roles: {chkRoles.length ? chkRoles.join(', ') : 'none mapped'}. Effective actions: {effectiveActions(s, chkRoles, chk.module, chkEmp).join(', ') || 'none'}
            {chkOverrides.length ? `. Override: ${chkOverrides.map((o) => o.effect).join(', ')}` : ''}
          </Alert>
        </div>
      </Card>

      <Card>
        <CardHeader title="Permission change history" description="Matrix, role mapping and override changes made in this browser" icon="history" />
        {history.length ? (
          <ul className="scrollbar-thin max-h-64 divide-y divide-line overflow-y-auto">
            {history.map((x, i) => (
              <li key={`${x.at}-${i}`} className="px-4 py-1.5 text-label text-ink-soft">
                <span className="text-muted">{fmtDT(x.at)} · {x.by}</span> · {x.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-body text-muted">No changes yet. Server-side changes are in the Audit log.</p>
        )}
      </Card>

      <OverrideDialog ops={ops} open={adding} onClose={() => setAdding(false)} />
      <ReasonDialog
        open={resetting}
        title="Reset the Operations matrix?"
        description="Every module goes back to the §17 proposed defaults. Role mapping and overrides are kept."
        confirmLabel="Reset matrix"
        danger
        reasonLabel="Reason"
        minReason={3}
        onClose={() => setResetting(false)}
        onConfirm={reset}
      />
    </div>
  )
}
