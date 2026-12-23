// Team and roles of one organisation. The super admin of an SMF, MF or franchise opens it as Users & access; Dexter
// opens it on the franchise record (Team & access tab). Same screen, same rules; the server decides what is allowed.
import { useState } from 'react'
import { getSession } from '@/lib/auth'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { errMsg } from '@/lib/helpers'
import { Alert, Badge, Button, Card, CardHeader, Choice, DataTable, EmptyState, ErrorState, Field, Input, Loading, Modal } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { StatusBadge } from '@/ds/StatusBadge'
import { useToast } from '@/ds/useToast'
import { orgApi, type OrgData, type OrgPerson, type OrgRole } from './api'
import { Grants } from './Grants'

type Ask = { person: OrgPerson; what: 'disable' | 'enable' | 'password' | 'promote' | 'demote' }
const ASK: Record<Ask['what'], { title: string; confirm: string; tone?: 'danger' | 'success'; text: string }> = {
  disable: {
    title: 'Disable this login?',
    confirm: 'Disable',
    tone: 'danger',
    text: 'The person is signed out at once and cannot sign in.',
  },
  enable: { title: 'Enable this login?', confirm: 'Enable', tone: 'success', text: 'The person can sign in again with the same roles.' },
  password: { title: 'Set a new temporary password?', confirm: 'Set password', text: 'The person must change it at the next sign-in.' },
  promote: {
    title: 'Make super admin?',
    confirm: 'Make super admin',
    text: 'The person can then do everything open to this organisation and manage its team.',
  },
  demote: {
    title: 'Move to the team?',
    confirm: 'Move to team',
    tone: 'danger',
    text: 'The person keeps only the roles given to them and is signed out.',
  },
}

export function OrgTeam({ org, canChange = true }: { org?: string; canChange?: boolean }) {
  const api = orgApi(org)
  const toast = useToast()
  const load = useApi(api.load, [org])
  const [person, setPerson] = useState<OrgPerson | 'new' | null>(null)
  const [role, setRole] = useState<OrgRole | 'new' | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [password, setPassword] = useState<{ name: string; value: string } | null>(null)
  const d = load.data
  if (load.error && !d) return <ErrorState message={load.error} onRetry={load.reload} />
  if (!d) return <Loading />
  const dexter = !!org
  const me = getSession()?.userId
  const used = d.items.filter((x) => x.status !== 'Disabled').length
  const roleName = (key: string) => d.roles.find((r) => r.key === key)?.name ?? key
  const mayChange = (p: OrgPerson) => canChange && p.userId !== me && (p.orgTeam || dexter)
  const done = (text: string) => {
    toast.success(text)
    load.reload()
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Team"
          description={`${used} of ${d.limit} logins used`}
          icon="users"
          action={
            canChange ? (
              <Button
                size="sm"
                icon="userPlus"
                disabled={used >= d.limit || !d.roles.length}
                title={!d.roles.length ? 'Add a role first' : used >= d.limit ? 'All logins are used' : undefined}
                onClick={() => setPerson('new')}
              >
                Add person
              </Button>
            ) : null
          }
        />
        <DataTable
          minWidth={860}
          rows={d.items}
          rowKey={(p: OrgPerson) => p.userId}
          empty={
            <EmptyState icon="users" title="No logins yet" description="The super admin's login is made when Dexter approves the member." />
          }
          columns={[
            {
              key: 'name',
              header: 'Person',
              cell: (p: OrgPerson) => (
                <span className="block">
                  <span className="block font-medium text-ink">{p.name}</span>
                  <span className="block text-caption text-muted">{[p.designation, p.email, p.mobile].filter(Boolean).join(' · ')}</span>
                </span>
              ),
            },
            {
              key: 'roles',
              header: 'Role',
              cell: (p: OrgPerson) =>
                p.orgTeam ? (
                  <span className="flex flex-wrap gap-1">
                    {p.roles.length ? (
                      p.roles.map((r) => <Badge key={r}>{roleName(r)}</Badge>)
                    ) : (
                      <span className="text-subtle">No role</span>
                    )}
                  </span>
                ) : (
                  <Badge tone="indigo">{p.position}</Badge>
                ),
            },
            { key: 'self', header: 'Approves own entries', cell: (p: OrgPerson) => (p.selfApprove ? 'Yes' : 'No') },
            { key: 'status', header: 'Status', cell: (p: OrgPerson) => <StatusBadge value={p.status} /> },
            {
              key: 'last',
              header: 'Last sign-in',
              cell: (p: OrgPerson) => (
                <span className="whitespace-nowrap text-muted">{p.lastLoginAt ? fmtDateTime(p.lastLoginAt) : 'Never'}</span>
              ),
            },
            {
              key: 'act',
              header: 'Actions',
              cell: (p: OrgPerson) =>
                mayChange(p) ? (
                  <span className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setPerson(p)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="edit-outline" icon="key" onClick={() => setAsk({ person: p, what: 'password' })}>
                      Password
                    </Button>
                    {dexter ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="shield"
                        onClick={() => setAsk({ person: p, what: p.orgTeam ? 'promote' : 'demote' })}
                      >
                        {p.orgTeam ? 'Make super admin' : 'Move to team'}
                      </Button>
                    ) : null}
                    {p.status === 'Disabled' ? (
                      <Button size="sm" variant="success-outline" icon="power" onClick={() => setAsk({ person: p, what: 'enable' })}>
                        Enable
                      </Button>
                    ) : (
                      <Button size="sm" variant="danger-outline" icon="power" onClick={() => setAsk({ person: p, what: 'disable' })}>
                        Disable
                      </Button>
                    )}
                  </span>
                ) : (
                  <span className="text-subtle">{p.userId === me ? 'You' : '—'}</span>
                ),
            },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Roles"
          description="What each role may open and do. Super admins have everything open to the organisation."
          icon="shield"
          action={
            canChange ? (
              <Button size="sm" icon="plus" onClick={() => setRole('new')}>
                Add role
              </Button>
            ) : null
          }
        />
        <DataTable
          minWidth={640}
          rows={d.roles}
          rowKey={(r: OrgRole) => r.key}
          empty={<EmptyState icon="shield" title="No roles yet" description="Add a role, for example Cash staff, then add people to it." />}
          columns={[
            {
              key: 'name',
              header: 'Role',
              cell: (r: OrgRole) => (
                <span className="block">
                  <span className="block font-medium text-ink">{r.name}</span>
                  {r.description ? <span className="block text-caption text-muted">{r.description}</span> : null}
                </span>
              ),
            },
            {
              key: 'boxes',
              header: 'Can open',
              cell: (r: OrgRole) => (
                <span className="text-ink-soft">
                  {Object.keys(r.grants)
                    .map((k) => d.boxes.find((b) => b.key === k)?.label)
                    .filter(Boolean)
                    .join(', ') || 'Nothing'}
                </span>
              ),
            },
            { key: 'users', header: 'People', align: 'right', cell: (r: OrgRole) => <span className="tabular-nums">{r.users}</span> },
            { key: 'active', header: 'Status', cell: (r: OrgRole) => <StatusBadge value={r.active ? 'Active' : 'Inactive'} /> },
            {
              key: 'act',
              header: 'Actions',
              cell: (r: OrgRole) =>
                canChange ? (
                  <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setRole(r)}>
                    Edit
                  </Button>
                ) : (
                  <span className="text-subtle">—</span>
                ),
            },
          ]}
        />
      </Card>

      {person ? (
        <PersonDialog
          data={d}
          person={person === 'new' ? null : person}
          api={api}
          onClose={() => setPerson(null)}
          onSaved={(pw) => {
            setPerson(null)
            if (pw) setPassword(pw)
            done(pw ? 'Person added' : 'Changes saved')
          }}
        />
      ) : null}
      {role ? (
        <RoleDialog
          data={d}
          role={role === 'new' ? null : role}
          api={api}
          onClose={() => setRole(null)}
          onSaved={() => {
            setRole(null)
            done('Role saved')
          }}
        />
      ) : null}
      {ask ? (
        <ReasonDialog
          title={ASK[ask.what].title}
          description={`${ask.person.name}. ${ASK[ask.what].text}`}
          confirmLabel={ASK[ask.what].confirm}
          tone={ASK[ask.what].tone}
          minLength={3}
          maxLength={300}
          onClose={() => setAsk(null)}
          closeOnSuccess
          onConfirm={async (reason) => {
            const { person: p, what } = ask
            if (what === 'password') {
              const r = await api.resetPassword(p.userId, reason)
              setPassword({ name: p.name, value: r.temporaryPassword })
            } else if (what === 'promote' || what === 'demote') await api.setSuperAdmin(p.userId, what === 'promote', reason)
            else await api.setStatus(p.userId, what === 'enable' ? 'Active' : 'Disabled', reason)
            done('Saved')
          }}
        />
      ) : null}
      {password ? <PasswordOnce {...password} onClose={() => setPassword(null)} /> : null}
    </>
  )
}

function PasswordOnce({ name, value, onClose }: { name: string; value: string; onClose: () => void }) {
  const toast = useToast()
  return (
    <Modal
      title="Temporary password"
      description={name}
      icon="key"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="secondary"
            icon="copy"
            onClick={() =>
              navigator.clipboard?.writeText(value).then(
                () => toast.success('Temporary password copied'),
                () => undefined,
              )
            }
          >
            Copy password
          </Button>
          <Button icon="check" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <Alert tone="warning" title="Shown only once">
        Give this temporary password to {name}. They must change it at their first sign-in.
      </Alert>
      <p className="mt-3 rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-title tracking-wide text-ink select-all">
        {value}
      </p>
    </Modal>
  )
}

type Api = ReturnType<typeof orgApi>
function PersonDialog({
  data,
  person,
  api,
  onClose,
  onSaved,
}: {
  data: OrgData
  person: OrgPerson | null
  api: Api
  onClose: () => void
  onSaved: (password?: { name: string; value: string }) => void
}) {
  const [f, setF] = useState({
    name: person?.name ?? '',
    email: person?.email ?? '',
    mobile: person?.mobile ?? '',
    designation: person?.designation ?? '',
    roles: person?.roles ?? [],
    selfApprove: person?.selfApprove ?? false,
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: 'name' | 'email' | 'mobile' | 'designation') => (e: { target: { value: string } }) =>
    setF((c) => ({ ...c, [k]: e.target.value }))
  // a super admin of the organisation has everything; roles matter for the team only
  const team = !person || person.orgTeam

  const save = async () => {
    const e: Record<string, string> = {}
    if (f.name.trim().length < 2) e.name = 'Enter the full name.'
    if (!person && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Enter a valid e-mail address.'
    if (!person && !/^[6-9]\d{9}$/.test(f.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.'
    if (team && !f.roles.length) e.roles = 'Choose at least one role.'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    const common = {
      name: f.name.trim(),
      designation: f.designation.trim(),
      selfApprove: f.selfApprove,
      ...(team ? { roles: f.roles } : {}),
    }
    try {
      if (person) {
        await api.editPerson(person.userId, common)
        onSaved()
      } else {
        const r = await api.addPerson({ ...common, roles: f.roles, email: f.email.trim(), mobile: f.mobile.trim() })
        onSaved({ name: r.user.name, value: r.temporaryPassword })
      }
    } catch (x) {
      setErr({ form: errMsg(x) })
      setBusy(false)
    }
  }
  return (
    <Modal
      title={person ? 'Edit person' : 'Add person'}
      description={data.org.name}
      icon="userPlus"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={busy} disabled={busy}>
            {person ? 'Save changes' : 'Add person'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert tone="error">{err.form}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required error={err.name} htmlFor="op-name">
            <Input id="op-name" invalid={!!err.name} value={f.name} onChange={set('name')} maxLength={100} />
          </Field>
          <Field label="Job title" htmlFor="op-job">
            <Input id="op-job" value={f.designation} onChange={set('designation')} maxLength={80} />
          </Field>
          {person ? null : (
            <>
              <Field label="E-mail" required error={err.email} htmlFor="op-email">
                <Input id="op-email" type="email" invalid={!!err.email} value={f.email} onChange={set('email')} maxLength={120} />
              </Field>
              <Field label="Mobile" required error={err.mobile} htmlFor="op-mobile">
                <Input id="op-mobile" inputMode="numeric" maxLength={10} invalid={!!err.mobile} value={f.mobile} onChange={set('mobile')} />
              </Field>
            </>
          )}
        </div>
        {team ? (
          <Field label="Role" required error={err.roles}>
            <div className="flex flex-wrap gap-1.5">
              {data.roles
                .filter((r) => r.active || f.roles.includes(r.key))
                .map((r) => (
                  <Choice
                    key={r.key}
                    checked={f.roles.includes(r.key)}
                    onChange={(on: boolean) =>
                      setF((c) => ({ ...c, roles: on ? [...c.roles, r.key] : c.roles.filter((k) => k !== r.key) }))
                    }
                  >
                    {r.name}
                  </Choice>
                ))}
            </div>
          </Field>
        ) : null}
        <Field
          label="Approving"
          hint="Only for steps this person's role may approve. Without it, someone else must approve what this person entered."
        >
          <Choice checked={f.selfApprove} onChange={(on: boolean) => setF((c) => ({ ...c, selfApprove: on }))}>
            Can approve own entries
          </Choice>
        </Field>
      </div>
    </Modal>
  )
}

function RoleDialog({
  data,
  role,
  api,
  onClose,
  onSaved,
}: {
  data: OrgData
  role: OrgRole | null
  api: Api
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [active, setActive] = useState(role?.active ?? true)
  // only what is still inside the limit: a right Dexter has taken back is dropped on the next save
  const [grants, setGrants] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      data.boxes
        .map((b) => [b.key, (role?.grants[b.key] ?? []).filter((a) => b.actions.includes(a))] as [string, string[]])
        .filter(([, a]) => a.length),
    ),
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (name.trim().length < 2) return setError('Enter a role name.')
    setBusy(true)
    const body = {
      name: name.trim(),
      description: description.trim(),
      grants: Object.fromEntries(Object.entries(grants).filter(([, a]) => a.length)),
    }
    try {
      await (role ? api.editRole(role.key, { ...body, active }) : api.addRole(body))
      onSaved()
    } catch (x) {
      setError(errMsg(x))
      setBusy(false)
    }
  }
  return (
    <Modal
      title={role ? 'Edit role' : 'Add role'}
      description={data.org.name}
      icon="shield"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={busy} disabled={busy}>
            Save role
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role name" required htmlFor="or-name">
            <Input id="or-name" value={name} onChange={(e: { target: { value: string } }) => setName(e.target.value)} maxLength={60} />
          </Field>
          <Field label="Description" htmlFor="or-desc">
            <Input
              id="or-desc"
              value={description}
              onChange={(e: { target: { value: string } }) => setDescription(e.target.value)}
              maxLength={300}
            />
          </Field>
        </div>
        {role ? (
          <Choice checked={active} onChange={setActive}>
            Role is in use
          </Choice>
        ) : null}
        <Grants boxes={data.boxes} value={(k) => grants[k] ?? []} onChange={(k, a) => setGrants((c) => ({ ...c, [k]: a }))} />
      </div>
    </Modal>
  )
}
