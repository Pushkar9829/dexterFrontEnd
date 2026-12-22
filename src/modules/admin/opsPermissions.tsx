// Operations permission matrix (§17), user → Operations role mapping and per-user overrides.
// Same data and calls as the current Operations › Permissions screen (/ops-permissions); merged into
// Roles & permissions (Operations tab) and into each user record (Rights tab).
import { useEffect, useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { actorName, loadHierarchy, nowIso, useHierarchy, wid } from '@/data/workflow'
import {
  OPS_ACTIONS,
  OPS_MODULES,
  opsModuleLabel,
  OPS_ROLES,
  RBAC_TO_OPS,
  apiAddOverrides,
  apiRemoveOverride,
  apiSetUserRoles,
  effectiveActions,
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
} from '@/modules/operations/intel/opsData'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Choice,
  DataTable,
  EmptyState,
  Field,
  FormGrid,
  Modal,
  PIN_ACTIONS,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { useAccessMe } from './access/api'
import { fmtDT } from './shared'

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
  const blank = {
    emp: employeeId ?? ops.staff[0]?.id ?? '',
    module: 'CBR' as OpsModule,
    actions: [] as OpsAction[],
    effect: 'Grant' as 'Grant' | 'Revoke',
    reason: '',
  }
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
      const error = await ops.run(() =>
        apiAddOverrides(
          ov.actions.map((a) => ({ employeeId: ov.emp, module: ov.module, action: a, effect: ov.effect, reason: ov.reason.trim() })),
          log,
        ),
      )
      if (error) {
        setFailed(error)
        return
      }
    } else {
      const rows: PermOverride[] = ov.actions.map((a) => ({
        id: wid('POV'),
        employeeId: ov.emp,
        module: ov.module,
        action: a,
        effect: ov.effect,
        reason: ov.reason.trim(),
        by: actorName(),
        at: nowIso(),
      }))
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
      <FormGrid>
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
              <option key={m} value={m}>
                {opsModuleLabel(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Effect" required>
          <Select
            value={ov.effect}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => change({ effect: e.target.value as 'Grant' | 'Revoke' })}
          >
            <option>Grant</option>
            <option>Revoke</option>
          </Select>
        </Field>
        <Field label="Actions" required error={err.actions} className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {OPS_ACTIONS.map((a) => (
              <Choice
                key={a}
                checked={ov.actions.includes(a)}
                onChange={(on: boolean) => change({ actions: on ? [...ov.actions, a] : ov.actions.filter((x) => x !== a) })}
              >
                {a}
              </Choice>
            ))}
          </div>
        </Field>
        <Field label="Reason or approval reference" required error={err.reason} className="sm:col-span-2" htmlFor="ov-reason">
          <Textarea
            id="ov-reason"
            rows={2}
            value={ov.reason}
            invalid={!!err.reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => change({ reason: e.target.value })}
          />
        </Field>
      </FormGrid>
    </Modal>
  )
}

/** Overrides table with remove (reason required in API mode, as in the current app). */
export function OverridesTable({ ops, employeeId }: { ops: Ops; employeeId?: string }) {
  const [removing, setRemoving] = useState<PermOverride | null>(null)
  const rows = employeeId ? ops.s.overrides.filter((o) => o.employeeId === employeeId) : ops.s.overrides
  const remove = (o: PermOverride, reason: string) => {
    setRemoving(null)
    if (apiEnabled)
      return ops.run(() =>
        apiRemoveOverride(o.id, reason, `${ops.empName(o.employeeId)}: removed override ${o.effect} ${o.module} › ${o.action} (${reason})`),
      )
    permStore.set((p) => ({ ...p, overrides: p.overrides.filter((x) => x.id !== o.id) }))
    logPerm(`${ops.empName(o.employeeId)}: removed override ${o.effect} ${o.module} › ${o.action}`)
  }
  return (
    <>
      <DataTable
        rows={rows}
        rowKey={(o: PermOverride) => o.id}
        minWidth={760}
        empty={
          <EmptyState
            icon="key"
            title="No overrides"
            description="Role rights apply as they are. Add an override to grant or revoke one action for one employee."
          />
        }
        columns={[
          ...(employeeId
            ? []
            : [
                {
                  key: 'emp',
                  header: 'Employee',
                  cell: (o: PermOverride) => <span className="font-medium text-ink">{ops.empName(o.employeeId)}</span>,
                },
              ]),
          { key: 'mod', header: 'Module', cell: (o: PermOverride) => o.module },
          { key: 'act', header: 'Action', cell: (o: PermOverride) => o.action },
          {
            key: 'eff',
            header: 'Effect',
            cell: (o: PermOverride) => <Badge tone={o.effect === 'Grant' ? 'success' : 'danger'}>{o.effect}</Badge>,
          },
          { key: 'why', header: 'Reason', cell: (o: PermOverride) => <span className="text-ink-soft">{o.reason}</span> },
          {
            key: 'by',
            header: 'By',
            cell: (o: PermOverride) => (
              <span className="whitespace-nowrap text-muted">
                {o.by} · {fmtDT(o.at)}
              </span>
            ),
          },
          ...(ops.canEdit
            ? [
                {
                  key: 'rm',
                  header: 'Actions',
                  ...PIN_ACTIONS,
                  cell: (o: PermOverride) => (
                    <Button size="sm" variant="danger-outline" icon="trash" onClick={() => (apiEnabled ? setRemoving(o) : remove(o, ''))}>
                      Remove
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      <ReasonDialog
        open={!!removing}
        title="Remove override?"
        description={
          removing
            ? `${ops.empName(removing.employeeId)} · ${removing.effect} ${opsModuleLabel(removing.module)} › ${removing.action}`
            : undefined
        }
        confirmLabel="Remove override"
        tone="danger"
        label="Reason"
        minLength={3}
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
      {apiEnabled && !ops.canEdit ? (
        <Alert tone="info">Only the Super Admin or a permission manager can read the live Operations matrix. The defaults are shown.</Alert>
      ) : null}
      <Card>
        <CardHeader title="Operations roles" description="Explicit mapping; one employee can hold several roles" icon="key" />
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {OPS_ROLES.map((r) => {
            const on = roles.includes(r)
            return ops.canEdit ? (
              <Button
                key={r}
                size="sm"
                variant={on ? 'primary' : 'secondary'}
                icon={on ? 'check' : 'plus'}
                disabled={ops.busy}
                onClick={() => toggleUserRole(ops, employeeId, r)}
              >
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
                return acts.length ? (
                  <span className="text-ink-soft">{acts.join(' / ')}</span>
                ) : (
                  <span className="text-subtle">No access</span>
                )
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
