import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { put } from '@/lib/api'
import { useAccess } from '@/lib/access'
import { ROLES, type Role } from '@/lib/rbac'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Button,
  Card,
  CardHeader,
  Choice,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Switch,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { PageSwitch } from '@/shell/PageSwitch'
import { PERSON_TYPES, PVC_API, PVC_PAGES, usePvcPolicy, usePvcRoles, type Policy } from './pvc'
import { errText, when } from './shared'

const LEVELS = ['None', 'Warning', 'Restricted', 'Hard block']
const LEVEL_ROWS: [keyof Policy['levels'], string][] = [
  ['notSubmitted', 'PVC not submitted'],
  ['pendingVerification', 'Waiting for verification / approval'],
  ['rejected', 'PVC rejected'],
  ['modificationRequired', 'Modification required'],
  ['expired', 'PVC expired'],
  ['expiringSoon', 'Expiring soon (still compliant)'],
]
const OPERATIONS: [string, string][] = [
  ['task.assign', 'Task assignment'],
  ['franchise.activate', 'Franchise activation'],
  ['site.assign', 'Site assignment'],
  ['cash.handling', 'Cash handling'],
  ['field.visit', 'Field visits'],
]
const REMINDERS: [keyof Policy['reminders'], string][] = [
  ['d30', '30 days before expiry'],
  ['d15', '15 days before expiry'],
  ['d7', '7 days before expiry (critical)'],
  ['daily', 'Daily in the last 7 days'],
  ['afterExpiry', 'Daily after expiry'],
  ['notSubmitted', 'Weekly while not submitted / rejected'],
]
const STAFF_ROLES = ROLES.filter((r) => r !== 'Franchisee')

/** PVC compliance policy master (spec §7-8). Everyone with Legal access reads it; Super Admin and Admin change it. */
export default function PvcPolicy() {
  const toast = useToast()
  const res = usePvcPolicy()
  const can = usePvcRoles(res.data)
  // engine 'new': verifier / approver / override roles = the approval chain legal.pvc.policy (edited in Access control)
  const rolesManaged = useAccess().engine === 'new'
  const [f, setF] = useState<Policy | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (res.data) setF(res.data)
  }, [res.data])
  if (res.error && !res.data) return <ErrorState title="Could not load the PVC policy" message={res.error} onRetry={res.reload} />
  if (!f) return <Loading />
  const ro = !can.admin
  const set = <K extends keyof Policy>(k: K, v: Policy[K]) => setF((x) => (x ? { ...x, [k]: v } : x))
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const { updatedAt: _u, updatedBy: _b, ...body } = f as Policy & { _id?: string; createdAt?: string }
      delete (body as Record<string, unknown>)._id
      delete (body as Record<string, unknown>).createdAt
      const r = await put<Policy>(`${PVC_API}/policy`, body)
      res.setData(r)
      toast.success('PVC policy saved')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const sw = (label: string, k: keyof Policy, hint?: string) => (
    <div className="flex items-center justify-between gap-3 py-2 text-body">
      <span>
        <span className="block text-ink">{label}</span>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </span>
      <Switch checked={!!f[k]} disabled={ro} onChange={(v: boolean) => set(k, v as never)} label={label} />
    </div>
  )
  const checks = (items: [string, string][], value: string[], onChange: (v: string[]) => void, locked = ro) => (
    <div className="flex flex-wrap gap-2">
      {items.map(([v, label]) => (
        <Choice key={v} disabled={locked} checked={value.includes(v)} onChange={() => onChange(toggle(value, v))}>
          {label}
        </Choice>
      ))}
    </div>
  )
  const roleChecks = (k: 'verifierRoles' | 'approverRoles' | 'overrideRoles') =>
    checks(
      STAFF_ROLES.map((r) => [r, r]),
      f[k],
      (v) => set(k, v as Role[]),
      ro || rolesManaged,
    )
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Police Verification Report (PVC)', to: '/legal/pvc' }]}
        title="Policy"
        meta={
          f.updatedAt ? (
            <span className="truncate text-xs text-muted">
              Last changed {when(f.updatedAt)}
              {f.updatedBy ? ` by ${f.updatedBy}` : ''}
            </span>
          ) : null
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/policy" />
      {ro ? (
        <Alert tone="info" className="mb-2 shrink-0 !py-1 text-label">
          <span className="block truncate" title="View only: the PVC policy is changed by Super Admin and Admin.">
            View only: the PVC policy is changed by Super Admin and Admin.
          </span>
        </Alert>
      ) : null}
      {err ? <Alert className="mb-3">{err}</Alert> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Requirement" icon="shield" />
          <div className="divide-y divide-line px-4 pb-2">
            <Field label="Policy name" htmlFor="pp-name" className="py-2">
              <Input
                id="pp-name"
                value={f.name}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('name', e.target.value)}
              />
            </Field>
            {sw('Policy active', 'active')}
            {sw('PVC mandatory', 'mandatory', 'Off = nobody is required to hold a PVC')}
            <div className="py-2">
              <p className="mb-1.5 text-label font-medium text-ink-soft">Applicable person types</p>
              {checks(
                PERSON_TYPES.map((t) => [t, t]),
                f.applicablePersonTypes,
                (v) => set('applicablePersonTypes', v),
              )}
              <p className="mt-1 text-xs text-muted">New persons of these types are PVC-mandatory; management can change it per person.</p>
            </div>
            {sw(
              'Re-upload after approval restricted',
              'reuploadAfterApprovalRestricted',
              'Approved PVCs stay locked until the renewal window or a modification request',
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Reminders and escalation" icon="bell" />
          <div className="divide-y divide-line px-4 pb-2">
            <div className="py-2">
              {checks(
                REMINDERS,
                Object.entries(f.reminders)
                  .filter(([, v]) => v)
                  .map(([k]) => k),
                (v) => set('reminders', Object.fromEntries(REMINDERS.map(([k]) => [k, v.includes(k)])) as Policy['reminders']),
              )}
            </div>
            <Field label="Expiring soon from (days before expiry)" htmlFor="pp-soon" className="py-2">
              <Input
                id="pp-soon"
                type="number"
                min={7}
                max={120}
                value={f.expiringSoonDays}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('expiringSoonDays', Number(e.target.value))}
              />
            </Field>
            {sw('Acknowledgement required', 'acknowledgementRequired')}
            {sw('Escalation enabled', 'escalationEnabled', 'Unacknowledged: manager first, then compliance')}
            <Field
              label="Escalate after (days without acknowledgement)"
              htmlFor="pp-esc"
              className="py-2"
              hint="Manager after this many days, compliance after twice as many"
            >
              <Input
                id="pp-esc"
                type="number"
                min={1}
                max={30}
                value={f.escalateAfterDays}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('escalateAfterDays', Number(e.target.value))}
              />
            </Field>
            <Field label="Compliance escalation contacts (employee IDs)" htmlFor="pp-comp" className="py-2">
              <Input
                id="pp-comp"
                value={f.complianceEmployeeIds.join(', ')}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  set(
                    'complianceEmployeeIds',
                    e.target.value
                      .split(/[,\s]+/)
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean),
                  )
                }
                placeholder="EMP-011"
              />
            </Field>
          </div>
        </Card>
        <Card>
          <CardHeader title="Compliance blocking" icon="ban" description="Login, profile and PVC upload are never blocked" />
          <div className="divide-y divide-line px-4 pb-2">
            {sw('Compliance blocking enabled', 'blockingEnabled', 'Off = warnings only')}
            {LEVEL_ROWS.map(([k, label]) => (
              <div key={k} className="flex items-center justify-between gap-3 py-2 text-body">
                <span className="text-ink">{label}</span>
                <Select
                  className="w-36"
                  value={f.levels[k]}
                  disabled={ro}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('levels', { ...f.levels, [k]: e.target.value })}
                  aria-label={label}
                >
                  {LEVELS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </Select>
              </div>
            ))}
            <div className="py-2">
              <p className="mb-1.5 text-label font-medium text-ink-soft">
                Operations stopped at “Restricted” (“Hard block” stops all of them)
              </p>
              {checks(OPERATIONS, f.restrictedOperations, (v) => set('restrictedOperations', v))}
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Who verifies, approves and overrides"
            icon="key"
            description="Submitter, verifier and approver must be three different people"
          />
          {rolesManaged ? (
            <Alert tone="info" className="mx-4 mb-1 text-label">
              Managed in{' '}
              <Link
                className="font-medium text-brand-700 underline"
                to="/identity-and-access/access-control?tab=chains&chain=legal.pvc.policy"
              >
                Access control › Approval chains
              </Link>
              : with the new access engine the Super Admin sets the verifier, approver and override roles there (chain “PVC certificate —
              PVC policy roles”). The lists below are the stored legacy lists (read-only).
            </Alert>
          ) : null}
          <div className="divide-y divide-line px-4 pb-2">
            <div className="py-2">
              <p className="mb-1.5 text-label font-medium text-ink-soft">Verifier roles (also need Legal Approve)</p>
              {roleChecks('verifierRoles')}
            </div>
            <div className="py-2">
              <p className="mb-1.5 text-label font-medium text-ink-soft">Final approval roles (management)</p>
              {roleChecks('approverRoles')}
            </div>
            {sw('Management override allowed', 'overrideAllowed')}
            <div className="py-2">
              <p className="mb-1.5 text-label font-medium text-ink-soft">Override roles</p>
              {roleChecks('overrideRoles')}
            </div>
            <Field label="Longest override (days)" htmlFor="pp-ovr" className="py-2">
              <Input
                id="pp-ovr"
                type="number"
                min={1}
                max={365}
                value={f.maxOverrideDays}
                disabled={ro}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('maxOverrideDays', Number(e.target.value))}
              />
            </Field>
            {sw('A waiver counts as compliant', 'waiverCountsAsCompliant')}
          </div>
        </Card>
      </div>
      {can.admin ? (
        <div className={`${FORM_BAR} mt-4 justify-end [&>*:first-child]:mr-0!`}>
          <Button icon="check" loading={busy} onClick={save}>
            Save policy
          </Button>
        </div>
      ) : null}
    </div>
  )
}
