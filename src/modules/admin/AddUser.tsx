// Users & access › Add user (client 17.12.2026): creates a sign-in account through POST /users (Super Admin / Admin;
// the server checks rights, the one-Super-Admin rule, franchise / employee links and audits it). The temporary password
// is shown once here; the person must change it at the first sign-in.
import { useState } from 'react'
import { post } from '@/lib/api'
import { type MfaMethod } from '@/data/security'
import { Alert, Button, Field, Input, Modal, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'

const ROLES = [
  'Admin',
  'Sub-Admin',
  'Project Head',
  'Project Team',
  'Finance Team',
  'Legal Team',
  'Operations Team',
  'MIS Team',
  'Field Officer / Team Leader',
  'Engineer',
  'Franchisee',
]
const MFA: MfaMethod[] = ['Email OTP', 'SMS OTP', 'Authenticator (TOTP)', 'Passkey']

type Form = { name: string; email: string; mobile: string; role: string; franchiseId: string; employeeId: string; mfaMethod: MfaMethod }
const EMPTY: Form = { name: '', email: '', mobile: '', role: '', franchiseId: '', employeeId: '', mfaMethod: 'Email OTP' }

export function AddUserButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" icon="userPlus" onClick={() => setOpen(true)}>
        Add user
      </Button>
      {open ? <AddUserDialog onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function AddUserDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<Form>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof Form | 'form', string>>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ userId: string; name: string; password: string } | null>(null)
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((cur) => ({ ...cur, [k]: e.target.value }))

  const validate = () => {
    const e: typeof errors = {}
    if (f.name.trim().length < 2) e.name = 'Enter the full name.'
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Enter a valid e-mail address.'
    if (!/^[6-9]\d{9}$/.test(f.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.'
    if (!f.role) e.role = 'Choose a role.'
    if (f.role === 'Franchisee' && !f.franchiseId.trim()) e.franchiseId = 'A Franchisee login must be linked to a franchise ID.'
    setErrors(e)
    return !Object.keys(e).length
  }

  const save = async () => {
    if (!validate()) return
    setBusy(true)
    try {
      const r = await post<{ user: { userId: string; name: string }; temporaryPassword: string }>('/users', {
        name: f.name.trim(),
        email: f.email.trim(),
        mobile: f.mobile.trim(),
        role: f.role,
        mfaMethod: f.mfaMethod,
        ...(f.franchiseId.trim() ? { franchiseId: f.franchiseId.trim() } : {}),
        ...(f.employeeId.trim() ? { employeeId: f.employeeId.trim() } : {}),
      })
      setDone({ userId: r.user.userId, name: r.user.name, password: r.temporaryPassword })
    } catch (err) {
      const code = (err as { code?: string }).code
      const details = (err as { details?: Record<string, unknown> }).details ?? {}
      if (code === 'DUPLICATE' && 'email' in details) setErrors({ email: 'This e-mail is already used by another user.' })
      else if (code === 'DUPLICATE' && 'mobile' in details) setErrors({ mobile: 'This mobile number is already used by another user.' })
      else if (code === 'FRANCHISE_NOT_FOUND') setErrors({ franchiseId: 'No franchise with this ID.' })
      else if (code === 'EMPLOYEE_NOT_FOUND') setErrors({ employeeId: 'No employee with this ID.' })
      else setErrors({ form: err instanceof Error ? err.message : 'Could not create the user.' })
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Modal
        title="User created"
        description={`${done.name} · ${done.userId}`}
        onClose={onClose}
        footer={
          <>
            <Button
              variant="secondary"
              icon="copy"
              onClick={() =>
                navigator.clipboard?.writeText(done.password).then(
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
          Give this temporary password to {done.name}. They must change it at their first sign-in.
        </Alert>
        <p className="mt-3 select-all rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-title tracking-wide text-ink">
          {done.password}
        </p>
      </Modal>
    )

  return (
    <Modal
      title="Add user"
      description="Creates a sign-in account. A temporary password is shown after saving."
      icon="userPlus"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="userPlus" onClick={save} loading={busy} disabled={busy}>
            Add user
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}
        <Field label="Full name" required error={errors.name} htmlFor="au-name">
          <Input id="au-name" invalid={!!errors.name} value={f.name} onChange={set('name')} maxLength={100} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="E-mail" required error={errors.email} htmlFor="au-email">
            <Input id="au-email" type="email" invalid={!!errors.email} value={f.email} onChange={set('email')} />
          </Field>
          <Field label="Mobile" required error={errors.mobile} htmlFor="au-mobile">
            <Input
              id="au-mobile"
              inputMode="numeric"
              maxLength={10}
              invalid={!!errors.mobile}
              value={f.mobile}
              onChange={set('mobile')}
              placeholder="10-digit mobile"
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role" required error={errors.role} htmlFor="au-role">
            <Select id="au-role" invalid={!!errors.role} value={f.role} onChange={set('role')}>
              <option value="">Choose a role</option>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label="Second factor (MFA)" htmlFor="au-mfa">
            <Select id="au-mfa" value={f.mfaMethod} onChange={set('mfaMethod')}>
              {MFA.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Franchise ID"
            required={f.role === 'Franchisee'}
            hint="Franchisee logins only, e.g. FR-0001"
            error={errors.franchiseId}
            htmlFor="au-fr"
          >
            <Input id="au-fr" invalid={!!errors.franchiseId} value={f.franchiseId} onChange={set('franchiseId')} maxLength={40} />
          </Field>
          <Field label="Employee ID" hint="Optional: links the login to an employee record" error={errors.employeeId} htmlFor="au-emp">
            <Input id="au-emp" invalid={!!errors.employeeId} value={f.employeeId} onChange={set('employeeId')} maxLength={40} />
          </Field>
        </div>
      </div>
    </Modal>
  )
}
