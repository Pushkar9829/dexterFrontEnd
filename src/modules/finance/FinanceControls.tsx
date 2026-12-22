// Finance controls shown as extra sections of Company settings (no new sidebar box): the two-stage approval chain
// (who verifies / who gives final approval for SD, CLF and GST invoices), closed accounting periods, and per-user
// finance data scopes. Each card saves on its own; the server checks the role again and audits every change.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { get, post, put } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { ROLES } from '@/lib/rbac'
import { useRole } from '@/lib/rbac'
import { accessCan } from '@/lib/access'
import { Alert, Badge, Button, Card, CardHeader, DataTable, Field, Input, Loading, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { invalidateChains, type Chain } from './approvals'
import { errText } from './lib'
import { thisMonth } from '@/lib/format'

type Ev = React.ChangeEvent<HTMLInputElement>
const CHAIN_LABEL: Record<string, string> = {
  'security-deposits': 'Security deposits',
  clf: 'Cash loading funds (CLF)',
  'gst-invoices': 'GST invoices',
}
const STAFF_ROLES = ROLES.filter((r) => r !== 'Franchisee')

function RoleChips({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {STAFF_ROLES.map((r) => {
        const on = value.includes(r)
        return (
          <button
            key={r}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== r) : [...value, r])}
            className={`rounded-md border px-2 py-0.5 text-xs ${on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-sunken text-muted'} ${disabled ? 'cursor-default' : 'hover:border-brand-400'}`}
          >
            {r}
          </button>
        )
      })}
    </div>
  )
}

export function ApprovalChainCard({ id }: { id: string }) {
  const role = useRole()
  const toast = useToast()
  // engine 'new': each register is the approval chain finance.approval.<register>, edited in Access control (read-only here)
  const [managed, setManaged] = useState(false)
  const canEdit = !managed && accessCan('finance.approval-chain', 'Edit', role === 'Super Admin' || role === 'Admin', role)
  const [items, setItems] = useState<({ key: string } & Chain)[] | null>(null)
  const [saved, setSaved] = useState<string>('')
  const [busy, setBusy] = useState<string | null>(null)
  const load = () =>
    get<{ items: ({ key: string } & Chain)[]; managedByAccessChains?: boolean }>('/finance/approval-chain').then(
      (r) => (setItems(r.items), setSaved(JSON.stringify(r.items)), setManaged(!!r.managedByAccessChains)),
      (e: unknown) => toast.error('Approval chain not loaded', errText(e)),
    )
  useEffect(() => void load(), [])
  const setOne = (key: string, patch: Partial<Chain>) => setItems((xs) => xs?.map((x) => (x.key === key ? { ...x, ...patch } : x)) ?? xs)
  const save = async (c: { key: string } & Chain) => {
    if (!c.verify.length || !c.approve.length) return toast.error('Pick at least one role for each step')
    setBusy(c.key)
    try {
      await put(`/finance/approval-chain/${c.key}`, { verify: c.verify, approve: c.approve })
      invalidateChains()
      toast.success(`${CHAIN_LABEL[c.key] ?? c.key}: approval chain saved`)
      await load()
    } catch (e) {
      toast.error('Not saved', errText(e))
    } finally {
      setBusy(null)
    }
  }
  const was = (key: string) => (JSON.parse(saved || '[]') as ({ key: string } & Chain)[]).find((x) => x.key === key)
  return (
    <Card id={id} className="shrink-0">
      <CardHeader
        title="Finance approval chain"
        description="Two-stage approval: Finance verifies (pending at Finance), then Admin gives the final approval (pending at Admin). Maker, verifier and approver must be different people."
      />
      {managed ? (
        <Alert tone="info" className="mx-4 mt-3">
          Managed in{' '}
          <Link
            className="font-medium text-brand-700 underline"
            to="/identity-and-access/access-control?tab=chains&chain=finance.approval.security-deposits"
          >
            Access control › Approval chains
          </Link>
          : with the new access engine the Super Admin sets who verifies and approves there (chains “Finance approval chain” per register).
          The lists below are the stored legacy lists (read-only).
        </Alert>
      ) : null}
      {!items ? (
        <Loading />
      ) : (
        <div className="flex flex-col divide-y divide-line">
          {items.map((c) => {
            const dirty = JSON.stringify(was(c.key)) !== JSON.stringify(c)
            return (
              <div key={c.key} className="grid grid-cols-1 gap-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body font-semibold">{CHAIN_LABEL[c.key] ?? c.key}</span>
                  {canEdit ? (
                    <Button size="sm" icon="check" disabled={!dirty} loading={busy === c.key} onClick={() => void save(c)}>
                      Save
                    </Button>
                  ) : null}
                </div>
                <Field label="Step 1 · Verify (Finance)">
                  <RoleChips value={c.verify} disabled={!canEdit} onChange={(v) => setOne(c.key, { verify: v })} />
                </Field>
                <Field label="Step 2 · Final approval (Admin)">
                  <RoleChips value={c.approve} disabled={!canEdit} onChange={(v) => setOne(c.key, { approve: v })} />
                </Field>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

type Period = { _id: string; closed: boolean; closedAt?: string; closedByName?: string; reopenedAt?: string; reason?: string }

export function PeriodsCard({ id }: { id: string }) {
  const role = useRole()
  const toast = useToast()
  const canClose = accessCan('finance.period-lock', 'Close', role === 'Super Admin' || role === 'Admin', role)
  const canReopen = accessCan('finance.period-lock', 'Control', role === 'Super Admin', role)
  const [items, setItems] = useState<Period[] | null>(null)
  const [ym, setYm] = useState('')
  const [reopen, setReopen] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () =>
    get<{ items: Period[] }>('/finance/periods').then(
      (r) => setItems(r.items),
      (e: unknown) => toast.error('Periods not loaded', errText(e)),
    )
  useEffect(() => void load(), [])
  const close = async () => {
    if (!/^\d{4}-\d{2}$/.test(ym)) return toast.error('Pick a month')
    if (ym >= thisMonth()) return toast.error('Only a past month can be closed')
    setBusy(true)
    try {
      await post(`/finance/periods/${ym}/close`, {})
      toast.success(`${ym} closed`)
      setYm('')
      await load()
    } catch (e) {
      toast.error('Not closed', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const doReopen = async () => {
    if (!reopen) return
    setBusy(true)
    try {
      await post(`/finance/periods/${reopen}/reopen`, { reason: reason.trim() })
      toast.success(`${reopen} reopened`)
      setReopen(null)
      setReason('')
      await load()
    } catch (e) {
      toast.error('Not reopened', errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card id={id} className="shrink-0 overflow-hidden">
      <CardHeader
        title="Closed periods"
        description="Records dated in a closed month cannot be created, edited or corrected. Super Admin can reopen a month with a reason."
        action={
          canClose ? (
            <span className="flex items-center gap-1.5">
              <Input
                type="month"
                aria-label="Month to close"
                className="w-40"
                value={ym}
                max={thisMonth()}
                onChange={(e: Ev) => setYm(e.target.value)}
              />
              <Button size="sm" variant="secondary" icon="lock" disabled={!ym} loading={busy && !reopen} onClick={() => void close()}>
                Close month
              </Button>
            </span>
          ) : null
        }
      />
      {!items ? (
        <Loading />
      ) : (
        <DataTable
          rows={items}
          rowKey={(p: Period) => p._id}
          empty={<p className="p-4 text-body text-muted">No month is closed.</p>}
          columns={[
            { key: 'p', header: 'Month', cell: (p: Period) => <span className="font-mono text-body">{p._id}</span> },
            {
              key: 's',
              header: 'Status',
              cell: (p: Period) => (p.closed ? <Badge tone="neutral">Closed</Badge> : <Badge tone="success">Reopened</Badge>),
            },
            {
              key: 'b',
              header: 'Closed',
              cell: (p: Period) => (
                <span className="text-body">
                  {p.closedAt ? `${fmtDateTime(p.closedAt)}${p.closedByName ? ` · ${p.closedByName}` : ''}` : '—'}
                </span>
              ),
            },
            { key: 'r', header: 'Reason', cell: (p: Period) => <span className="text-body text-muted">{p.reason ?? '—'}</span> },
            ...(canReopen
              ? [
                  {
                    key: 'a',
                    header: '',
                    align: 'right' as const,
                    cell: (p: Period) =>
                      p.closed ? (
                        <Button icon="refresh" size="sm" variant="edit-outline" onClick={() => setReopen(p._id)}>
                          Reopen
                        </Button>
                      ) : null,
                  },
                ]
              : []),
          ]}
        />
      )}
      <Modal
        open={!!reopen}
        title={`Reopen ${reopen ?? ''}?`}
        description="Records dated in this month can be changed again. The reason is audited."
        onClose={() => (setReopen(null), setReason(''))}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => (setReopen(null), setReason(''))}>
              Cancel
            </Button>
            <Button icon="refresh" disabled={reason.trim().length < 5} loading={busy} onClick={() => void doReopen()}>
              Reopen month
            </Button>
          </>
        }
      >
        <Field label="Reason" required hint="At least 5 characters" htmlFor="fp-reason">
          <Textarea
            id="fp-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
          />
        </Field>
      </Modal>
    </Card>
  )
}

type Scope = { _id: string; userName?: string; frIds: string[]; groupIds: string[]; siteIds: string[]; updatedAt?: string }
type User = { userId: string; name: string; role: string }
const ids = (s: string) => [
  ...new Set(
    s
      .split(/[\s,]+/)
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean),
  ),
]

export function ScopesCard({ id }: { id: string }) {
  const toast = useToast()
  const [items, setItems] = useState<Scope[] | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [edit, setEdit] = useState<{ userId: string; fr: string; grp: string; site: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () =>
    get<{ items: Scope[] }>('/finance/scopes').then(
      (r) => setItems(r.items),
      (e: unknown) => toast.error('Scopes not loaded', errText(e)),
    )
  useEffect(() => {
    void load()
    fetchAll<User>('/users', { status: 'Active', sort: 'name' }, 10).then(
      (u) => setUsers(u.filter((x) => !['Super Admin', 'Admin', 'Franchisee'].includes(x.role))),
      () => setUsers([]),
    )
  }, [])
  const nameOf = (uid: string) => users.find((u) => u.userId === uid)?.name ?? items?.find((s) => s._id === uid)?.userName ?? uid
  const open = (s?: Scope) =>
    setEdit({ userId: s?._id ?? '', fr: s?.frIds.join(', ') ?? '', grp: s?.groupIds.join(', ') ?? '', site: s?.siteIds.join(', ') ?? '' })
  const save = async () => {
    if (!edit?.userId) return toast.error('Pick a user')
    setBusy(true)
    try {
      await put(`/finance/scopes/${edit.userId}`, {
        userName: nameOf(edit.userId),
        frIds: ids(edit.fr),
        groupIds: ids(edit.grp),
        siteIds: ids(edit.site),
      })
      toast.success('Finance data scope saved')
      setEdit(null)
      await load()
    } catch (e) {
      toast.error('Not saved', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const list = (xs: string[]) =>
    xs.length ? <span className="font-mono text-xs">{xs.join(', ')}</span> : <span className="text-muted">—</span>
  return (
    <Card id={id} className="shrink-0 overflow-hidden">
      <CardHeader
        title="Finance data scope"
        description="Limit a staff user to some franchises, PAN groups or sites. Users not listed here see all finance records (company-wide)."
        action={
          <Button size="sm" variant="secondary" icon="plus" onClick={() => open()}>
            Add scope
          </Button>
        }
      />
      {!items ? (
        <Loading />
      ) : (
        <DataTable
          rows={items}
          rowKey={(s: Scope) => s._id}
          empty={<p className="p-4 text-body text-muted">No scopes: every finance user sees company-wide data.</p>}
          columns={[
            {
              key: 'u',
              header: 'User',
              cell: (s: Scope) => (
                <span className="text-body">
                  {nameOf(s._id)} <span className="text-muted">({s._id})</span>
                </span>
              ),
            },
            { key: 'f', header: 'Franchises', cell: (s: Scope) => list(s.frIds) },
            { key: 'g', header: 'PAN groups', cell: (s: Scope) => list(s.groupIds) },
            { key: 's', header: 'Sites', cell: (s: Scope) => list(s.siteIds) },
            {
              key: 'a',
              header: '',
              align: 'right' as const,
              cell: (s: Scope) => (
                <Button icon="edit" size="sm" variant="edit-outline" onClick={() => open(s)}>
                  Edit
                </Button>
              ),
            },
          ]}
        />
      )}
      <Modal
        open={!!edit}
        size="lg"
        title="Finance data scope"
        description="Separate IDs with commas. Leave all three empty to give the user the company-wide view again."
        onClose={() => setEdit(null)}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} onClick={() => void save()}>
              Save scope
            </Button>
          </>
        }
      >
        {edit ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="User" required htmlFor="fs-user">
              <Select
                id="fs-user"
                value={edit.userId}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEdit({ ...edit, userId: e.target.value })}
              >
                <option value="">Select</option>
                {edit.userId && !users.some((u) => u.userId === edit.userId) ? (
                  <option value={edit.userId}>{nameOf(edit.userId)}</option>
                ) : null}
                {users.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.name} · {u.role}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Franchise IDs" hint="e.g. FR-0001, FR-0002" htmlFor="fs-fr">
              <Input id="fs-fr" value={edit.fr} onChange={(e: Ev) => setEdit({ ...edit, fr: e.target.value })} />
            </Field>
            <Field label="PAN group IDs" hint="e.g. GRP-0001 (members follow the group)" htmlFor="fs-grp">
              <Input id="fs-grp" value={edit.grp} onChange={(e: Ev) => setEdit({ ...edit, grp: e.target.value })} />
            </Field>
            <Field label="Site IDs" htmlFor="fs-site">
              <Input id="fs-site" value={edit.site} onChange={(e: Ev) => setEdit({ ...edit, site: e.target.value })} />
            </Field>
            <Alert tone="info" className="col-span-full">
              The user sees only finance records of these franchises, group members and sites.
            </Alert>
          </div>
        ) : null}
      </Modal>
    </Card>
  )
}
