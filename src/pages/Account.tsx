import { useState, type FormEvent } from 'react'
import { post } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { Avatar, Button, Card, CardHeader, DetailList, Field, Input, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useAccount } from '@/shell/account'

export default function Account() {
  const s = getSession()
  const { logout } = useAccount()
  const toast = useToast()
  const [form, setForm] = useState({ current: '', next: '', again: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!form.current) errs.current = 'Enter your current password'
    if (form.next.length < 8) errs.next = 'Use at least 8 characters'
    if (form.next && form.next === form.current) errs.next = 'Choose a password different from the current one'
    if (form.again !== form.next) errs.again = 'The two passwords do not match'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await post('/auth/password/change', { currentPassword: form.current, newPassword: form.next })
      setForm({ current: '', next: '', again: '' })
      toast.success('Password changed', 'Use the new password next time you sign in.')
    } catch (err) {
      setErrors({ current: err instanceof Error ? err.message : 'Could not change the password' })
    } finally {
      setBusy(false)
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <>
      <PageHeader title="My account" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" icon="user" />
          <div className="flex items-center gap-3 px-4 py-3">
            <Avatar name={s?.name ?? ''} size={44} />
            <div>
              <p className="text-body font-semibold text-ink">{s?.name}</p>
              <p className="text-xs text-muted">{s?.role}</p>
            </div>
          </div>
          <DetailList
            items={[
              { label: 'Email', value: s?.email || '—' },
              { label: 'Mobile', value: s?.mobile || '—' },
              s?.employeeId ? { label: 'Employee ID', value: s.employeeId } : null,
              s?.franchiseId ? { label: 'Franchise ID', value: s.franchiseId } : null,
              s?.userId ? { label: 'User ID', value: s.userId } : null,
            ]}
          />
          <p className="px-4 py-3 text-xs text-muted">To change your name, email or mobile, ask an administrator.</p>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Change password" icon="key" />
            <form className="space-y-3 p-4" onSubmit={submit} noValidate>
              <Field label="Current password" htmlFor="pw-cur" error={errors.current}>
                <Input
                  id="pw-cur"
                  type="password"
                  autoComplete="current-password"
                  value={form.current}
                  onChange={set('current')}
                  invalid={!!errors.current}
                />
              </Field>
              <Field
                label="New password"
                htmlFor="pw-new"
                error={errors.next}
                hint="At least 8 characters. The security policy may ask for more."
              >
                <Input
                  id="pw-new"
                  type="password"
                  autoComplete="new-password"
                  value={form.next}
                  onChange={set('next')}
                  invalid={!!errors.next}
                />
              </Field>
              <Field label="Repeat new password" htmlFor="pw-again" error={errors.again}>
                <Input
                  id="pw-again"
                  type="password"
                  autoComplete="new-password"
                  value={form.again}
                  onChange={set('again')}
                  invalid={!!errors.again}
                />
              </Field>
              <div className="flex justify-end">
                <Button type="submit" loading={busy}>
                  Change password
                </Button>
              </div>
            </form>
          </Card>
          <Card>
            <CardHeader title="Sign out" icon="logOut" />
            <div className="flex items-center justify-between gap-3 p-4">
              <p className="text-body text-ink-soft">End this session on this device.</p>
              <Button variant="danger-outline" icon="logOut" onClick={logout}>
                Sign out
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
