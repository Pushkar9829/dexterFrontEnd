// My team: the super admin of an SMF, MF or franchise adds people and gives them the organisation's roles.
// Same endpoints and rules as Users & access in the CRM, where the roles themselves are made and changed.
import { useState } from 'react'
import { KeyRound, Pencil, Power, UserPlus, UserRound } from 'lucide-react'
import { getSession } from '@/lib/auth'
import { errMsg } from '@/lib/helpers'
import { useApi } from '@/lib/useApi'
import { orgApi, type OrgData, type OrgPerson } from '@/modules/organisation/api'
import { fmtDateTime } from '../data/mobileSession'
import { MBanner, MButton, MField, MInput, MList, MPill, MRow, MScreen, MSection, MSheet, MSkeleton, MTextarea } from '../ui'

const api = orgApi()
type Ask = { person: OrgPerson; what: 'disable' | 'enable' | 'password' }
const ASK: Record<Ask['what'], { title: string; text: string; go: string; tone: 'danger' | 'success' | 'primary' }> = {
  disable: { title: 'Disable this login?', text: 'The person is signed out at once and cannot sign in.', go: 'Disable', tone: 'danger' },
  enable: { title: 'Enable this login?', text: 'The person can sign in again with the same roles.', go: 'Enable', tone: 'success' },
  password: {
    title: 'Set a new temporary password?',
    text: 'The person must change it at the next sign-in.',
    go: 'Set password',
    tone: 'primary',
  },
}

export default function Team() {
  const load = useApi(api.load, [])
  const [open, setOpen] = useState<OrgPerson | null>(null)
  const [edit, setEdit] = useState<OrgPerson | 'new' | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [password, setPassword] = useState<{ name: string; value: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const d = load.data
  if (!d)
    return (
      <MScreen>
        {load.error ? (
          <MBanner tone="error" title="Could not load your team">
            {load.error}
          </MBanner>
        ) : (
          <MSkeleton rows={4} />
        )}
      </MScreen>
    )
  const used = d.items.filter((x) => x.status !== 'Disabled').length
  const roleNames = (p: OrgPerson) =>
    p.orgTeam ? p.roles.map((k) => d.roles.find((r) => r.key === k)?.name ?? k).join(', ') || 'No role' : p.position
  const changeable = (p: OrgPerson) => p.orgTeam && p.userId !== getSession()?.userId
  const addReady = async () => {
    setAdding(true)
    setError('')
    try {
      await api.readyRoles()
      load.reload()
    } catch (e) {
      setError(errMsg(e))
    }
    setAdding(false)
  }
  return (
    <MScreen>
      {!d.roles.length ? (
        <MBanner tone="info" title="Add roles first">
          A role says what a person may open. Start with ready roles; change them later in the CRM.
          <span className="mt-2 block">
            <MButton size="md" loading={adding} onClick={addReady}>
              Add ready roles
            </MButton>
          </span>
        </MBanner>
      ) : null}
      {error ? (
        <MBanner tone="error" title="Could not save">
          {error}
        </MBanner>
      ) : null}
      <MSection title={`People · ${used} of ${d.limit} logins used`}>
        <MList>
          {d.items.map((p) => (
            <MRow
              key={p.userId}
              icon={UserRound}
              tone={p.orgTeam ? 'sky' : 'indigo'}
              title={p.name}
              subtitle={roleNames(p)}
              right={<MPill tone={p.status === 'Active' ? 'emerald' : 'slate'}>{p.status}</MPill>}
              onClick={() => setOpen(p)}
            />
          ))}
        </MList>
      </MSection>
      <MButton block icon={UserPlus} disabled={used >= d.limit || !d.roles.length} onClick={() => setEdit('new')}>
        Add person
      </MButton>
      {used >= d.limit ? <p className="px-1 text-[12px] text-slate-500">All logins are used. Disable one to add another.</p> : null}

      <Devices />

      <MSheet open={!!open} title={open?.name} subtitle={open ? roleNames(open) : ''} onClose={() => setOpen(null)}>
        {open ? (
          <>
            <p className="text-[13px] leading-relaxed text-slate-600">
              {[open.designation, open.email, open.mobile].filter(Boolean).join(' · ')}
              <br />
              Works on: {open.worksOn.length ? open.worksOn.map((x) => x.name).join(', ') : 'everything of the organisation'}
              <br />
              Approves own entries: {open.selfApprove ? 'yes' : 'no'}
              <br />
              Last sign-in: {open.lastLoginAt ? fmtDateTime(open.lastLoginAt) : 'never'}
            </p>
            {changeable(open) ? (
              <MList>
                <MRow icon={Pencil} title="Edit" onClick={() => (setEdit(open), setOpen(null))} />
                <MRow
                  icon={KeyRound}
                  tone="amber"
                  title="New temporary password"
                  onClick={() => (setAsk({ person: open, what: 'password' }), setOpen(null))}
                />
                <MRow
                  icon={Power}
                  tone={open.status === 'Disabled' ? 'emerald' : 'rose'}
                  title={open.status === 'Disabled' ? 'Enable login' : 'Disable login'}
                  onClick={() => (setAsk({ person: open, what: open.status === 'Disabled' ? 'enable' : 'disable' }), setOpen(null))}
                />
              </MList>
            ) : (
              <p className="text-[13px] text-slate-500">
                {open.orgTeam ? 'This is your own login.' : 'Only Dexter can change a super admin.'}
              </p>
            )}
          </>
        ) : null}
      </MSheet>
      {edit ? (
        <PersonSheet
          data={d}
          person={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onSaved={(pw) => {
            setEdit(null)
            if (pw) setPassword(pw)
            load.reload()
          }}
        />
      ) : null}
      {ask ? (
        <AskSheet
          ask={ask}
          onClose={() => setAsk(null)}
          onDone={(pw) => {
            setAsk(null)
            if (pw) setPassword(pw)
            load.reload()
          }}
        />
      ) : null}
      <MSheet
        open={!!password}
        title="Temporary password"
        subtitle={password?.name}
        onClose={() => setPassword(null)}
        footer={
          <MButton block onClick={() => setPassword(null)}>
            Done
          </MButton>
        }
      >
        <p className="rounded-xl bg-slate-100 p-4 text-center font-mono text-[18px] font-bold break-all text-slate-900 select-all">
          {password?.value}
        </p>
        <p className="text-[13px] text-slate-600">Shown only now. Give it to the person; it must be changed at the first sign-in.</p>
      </MSheet>
    </MScreen>
  )
}

/** Phones and computers of the team that wait for the super admin (the owner's own device is approved by Dexter). */
function Devices() {
  const load = useApi(api.devices, [])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const waiting = (load.data?.items ?? []).filter((d) => d.status === 'Pending Approval' && d.orgTeam)
  if (!waiting.length) return null
  const decide = async (deviceId: string, what: 'approve' | 'reject') => {
    setBusy(deviceId + what)
    setError('')
    try {
      load.setData(await api.decideDevice(deviceId, what))
    } catch (e) {
      setError(errMsg(e))
    }
    setBusy('')
  }
  return (
    <MSection title={`Devices waiting for approval · ${waiting.length}`}>
      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <MList>
        {waiting.map((d) => (
          <div key={d.deviceId} className="space-y-2 p-3">
            <p className="text-[14px] font-semibold text-slate-900">{d.name}</p>
            <p className="text-[12px] text-slate-500">
              {d.model} · {fmtDateTime(d.registeredAt)}
            </p>
            <div className="flex gap-2">
              <MButton size="md" loading={busy === `${d.deviceId}approve`} disabled={!!busy} onClick={() => decide(d.deviceId, 'approve')}>
                Approve
              </MButton>
              <MButton
                size="md"
                variant="danger"
                loading={busy === `${d.deviceId}reject`}
                disabled={!!busy}
                onClick={() => decide(d.deviceId, 'reject')}
              >
                Reject
              </MButton>
            </div>
          </div>
        ))}
      </MList>
    </MSection>
  )
}

function PersonSheet({
  data,
  person,
  onClose,
  onSaved,
}: {
  data: OrgData
  person: OrgPerson | null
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
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = (k: 'name' | 'email' | 'mobile' | 'designation', label: string, p: React.InputHTMLAttributes<HTMLInputElement>) => (
    <MField label={label} required={k !== 'designation'} htmlFor={`tm-${k}`}>
      <MInput id={`tm-${k}`} value={f[k]} onChange={(e) => setF((c) => ({ ...c, [k]: e.target.value }))} {...p} />
    </MField>
  )
  const save = async () => {
    const b = { ...f, name: f.name.trim(), email: f.email.trim(), mobile: f.mobile.trim(), designation: f.designation.trim() }
    if (b.name.length < 2) return setError('Enter the full name.')
    if (!person && !/^\S+@\S+\.\S+$/.test(b.email)) return setError('Enter a valid email.')
    if (!person && !/^[6-9]\d{9}$/.test(b.mobile)) return setError('Enter a valid 10-digit mobile number.')
    if (!b.roles.length) return setError('Choose at least one role.')
    setBusy(true)
    setError('')
    try {
      if (person) {
        await api.editPerson(person.userId, { name: b.name, designation: b.designation, roles: b.roles, selfApprove: b.selfApprove })
        onSaved()
      } else {
        const r = await api.addPerson(b)
        onSaved({ name: b.name, value: r.temporaryPassword })
      }
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }
  const tick = (on: boolean, label: string, change: () => void, hint?: string) => (
    <label key={label} className="flex min-h-11 items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 text-[14px] font-medium text-slate-800">
      <input type="checkbox" checked={on} onChange={change} className="h-5 w-5 shrink-0 rounded accent-[#1453ca]" />
      <span>
        {label}
        {hint ? <span className="block text-[12px] font-normal text-slate-500">{hint}</span> : null}
      </span>
    </label>
  )
  return (
    <MSheet
      open
      title={person ? 'Edit person' : 'Add person'}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <MButton variant="secondary" block onClick={onClose} disabled={busy}>
            Cancel
          </MButton>
          <MButton block loading={busy} onClick={save}>
            {person ? 'Save' : 'Add person'}
          </MButton>
        </>
      }
    >
      {error ? (
        <MBanner tone="error" title="Check this">
          {error}
        </MBanner>
      ) : null}
      {input('name', 'Full name', { maxLength: 100, autoComplete: 'off' })}
      {person ? null : input('email', 'Email', { type: 'email', maxLength: 120, autoComplete: 'off' })}
      {person ? null : input('mobile', 'Mobile', { inputMode: 'numeric', maxLength: 10, autoComplete: 'off' })}
      {input('designation', 'Job title', { maxLength: 80 })}
      <MField label="Role" required>
        <div className="space-y-2">
          {data.roles
            .filter((r) => r.active || f.roles.includes(r.key))
            .map((r) =>
              tick(f.roles.includes(r.key), r.name, () =>
                setF((c) => ({ ...c, roles: c.roles.includes(r.key) ? c.roles.filter((x) => x !== r.key) : [...c.roles, r.key] })),
              ),
            )}
        </div>
      </MField>
      {tick(
        f.selfApprove,
        'Can approve own entries',
        () => setF((c) => ({ ...c, selfApprove: !c.selfApprove })),
        'Only for steps the role may approve.',
      )}
    </MSheet>
  )
}

function AskSheet({
  ask,
  onClose,
  onDone,
}: {
  ask: Ask
  onClose: () => void
  onDone: (password?: { name: string; value: string }) => void
}) {
  const t = ASK[ask.what]
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (reason.trim().length < 3) return setError('Give a short reason.')
    setBusy(true)
    try {
      if (ask.what === 'password') {
        const r = await api.resetPassword(ask.person.userId, reason.trim())
        return onDone({ name: ask.person.name, value: r.temporaryPassword })
      }
      await api.setStatus(ask.person.userId, ask.what === 'enable' ? 'Active' : 'Disabled', reason.trim())
      onDone()
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }
  return (
    <MSheet
      open
      title={t.title}
      subtitle={ask.person.name}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <MButton variant="secondary" block onClick={onClose} disabled={busy}>
            Cancel
          </MButton>
          <MButton variant={t.tone} block loading={busy} onClick={save}>
            {t.go}
          </MButton>
        </>
      }
    >
      <p className="text-[14px] text-slate-600">{t.text}</p>
      <MField label="Reason" required error={error} htmlFor="tm-reason">
        <MTextarea id="tm-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </MField>
    </MSheet>
  )
}
