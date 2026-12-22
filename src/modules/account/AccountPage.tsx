// User › My account (`/user`, `/user/my-account`, `/user/profile`, `/user/change-password`): the current app's
// user hub, My Account hub, profile and change-password pages on one page. Profile shows the signed-in
// session; the password form keeps the current page's rules (8+ characters, upper case, digit, special
// character, match, show / hide) and calls POST /auth/password/change.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { apiEnabled, post } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { Avatar, Badge, Button, Card, CardHeader, DetailList, Field, Input, LinkButton, PageHeader } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useAccount } from '@/shell/account'

export default function AccountPage() {
  const s = getSession()
  const { logout } = useAccount()
  const { pathname } = useLocation()
  const pwRef = useRef<HTMLDivElement>(null)
  // /user/change-password opens with the password form in view
  useEffect(() => {
    if (pathname === '/user/change-password') pwRef.current?.scrollIntoView({ block: 'start' })
  }, [pathname])

  return (
    <div className="space-y-3">
      <PageHeader title="My account" breadcrumbs={[{ label: 'User', to: '/user' }, { label: 'My account' }]} />
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <Card>
            <CardHeader title="Profile" icon="user" />
            <div className="flex items-center gap-3 px-4 py-3">
              <Avatar name={s?.name ?? ''} size={48} />
              <div>
                <p className="text-body font-semibold text-ink">{s?.name || '—'}</p>
                <p className="text-xs text-muted">{s?.role || '—'}</p>
              </div>
              <Badge tone="success" dot className="ml-auto">
                Signed in
              </Badge>
            </div>
            <DetailList
              items={[
                { label: 'Email', value: s?.email || '—' },
                { label: 'Mobile', value: s?.mobile ? `+91 ${s.mobile}` : '—' },
                s?.employeeId ? { label: 'Employee ID', value: <span className="font-mono">{s.employeeId}</span> } : null,
                s?.franchiseId ? { label: 'Franchise ID', value: s.franchiseId } : null,
                s?.userId ? { label: 'User ID', value: <span className="font-mono">{s.userId}</span> } : null,
              ]}
            />
            <p className="px-4 py-3 text-xs text-muted">To change your name, email or mobile, ask an administrator (Users &amp; access).</p>
          </Card>
          <Card>
            <CardHeader title="Help and support" icon="message" />
            <div className="grid gap-2 p-4 sm:grid-cols-3">
              {[
                { to: '/user/tickets', icon: 'ticket', label: 'Tickets', hint: 'Raise and track support tickets' },
                { to: '/user/help-center', icon: 'fileText', label: 'Help centre', hint: 'Guides, SOPs and FAQs' },
                { to: '/user/tour', icon: 'sparkles', label: 'Take a tour', hint: 'Walkthrough of the workspace' },
              ].map((l) => (
                <LinkButton key={l.to} to={l.to} variant="secondary" className="h-auto! flex-col items-start! gap-0.5 py-2.5! text-left">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Icon name={l.icon} size={14} /> {l.label}
                  </span>
                  <span className="text-caption font-normal text-muted">{l.hint}</span>
                </LinkButton>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-3">
          <div ref={pwRef} className="scroll-mt-4">
            <PasswordCard />
          </div>
          <Card>
            <CardHeader title="Browser-only data" icon="database" />
            <div className="flex items-center justify-between gap-3 p-4">
              <p className="text-body text-ink-soft">Import items the earlier screens kept only in this browser to the server.</p>
              <LinkButton to="/user/import-local" variant="secondary" icon="send">
                Import
              </LinkButton>
            </div>
          </Card>
          <Card>
            <CardHeader title="Sign out" icon="logOut" />
            <div className="flex items-center justify-between gap-3 p-4">
              <p className="text-body text-ink-soft">End this session on this device.</p>
              <Button variant="danger-outline" icon="logOut" onClick={() => void logout()}>
                Sign out
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function PasswordCard() {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState({ current: false, next: false, again: false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const rules = [
    { label: 'At least 8 characters long', ok: next.length >= 8 },
    { label: 'At least 1 uppercase letter (A-Z)', ok: /[A-Z]/.test(next) },
    { label: 'At least 1 numeric digit (0-9)', ok: /[0-9]/.test(next) },
    { label: 'At least 1 special character (!@#$)', ok: /[^A-Za-z0-9]/.test(next) },
    { label: 'Passwords match', ok: next.length > 0 && next === again },
  ]
  const valid = current.length > 0 && rules.every((r) => r.ok)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return setError('Meet every password rule before saving.')
    setError('')
    if (!apiEnabled) {
      // no server: same as the current app's demo mode
      toast.success('Password changed')
      setCurrent('')
      setNext('')
      setAgain('')
      return
    }
    setBusy(true)
    try {
      // the server checks the current password, the policy and the history, and ends your other sessions
      await post('/auth/password/change', { currentPassword: current, newPassword: next })
      setCurrent('')
      setNext('')
      setAgain('')
      toast.success('Password changed', 'Your other sessions were signed out.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not change the password.')
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof typeof show, label: string, value: string, set: (v: string) => void, auto: string, placeholder: string) => (
    <Field label={label} htmlFor={`pw-${key}`}>
      <div className="relative">
        <Input
          id={`pw-${key}`}
          type={show[key] ? 'text' : 'password'}
          autoComplete={auto}
          placeholder={placeholder}
          value={value}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value)}
          className="pr-9"
        />
        <button
          type="button"
          aria-label={show[key] ? 'Hide password' : 'Show password'}
          onClick={() => setShow((s) => ({ ...s, [key]: !s[key] }))}
          className="absolute inset-y-0 right-2 flex items-center text-muted hover:text-ink"
        >
          <Icon name="eye" size={15} className={show[key] ? 'text-brand-600' : ''} />
        </button>
      </div>
    </Field>
  )

  return (
    <Card>
      <CardHeader title="Change password" icon="key" />
      <form className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_220px]" onSubmit={(e) => void submit(e)} noValidate>
        <div className="space-y-3">
          {field('current', 'Current password', current, setCurrent, 'current-password', 'Your current password')}
          {field('next', 'New password', next, setNext, 'new-password', 'A new strong password')}
          {field('again', 'Confirm new password', again, setAgain, 'new-password', 'Repeat the new password')}
          {error ? <p className="text-label text-danger-700">{error}</p> : null}
          <Button type="submit" icon="lock" loading={busy} disabled={!valid}>
            Update password
          </Button>
        </div>
        <div>
          <p className="mb-2 text-label font-semibold text-ink">Password rules</p>
          <ul className="space-y-1.5 text-label">
            {rules.map((r) => (
              <li key={r.label} className={`flex items-center gap-2 ${r.ok ? 'font-medium text-success-700' : 'text-muted'}`}>
                <Icon name={r.ok ? 'checkCircle' : 'clock'} size={13} />
                {r.label}
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-md bg-warning-50 p-2 text-caption text-warning-700">
            The security policy may add more rules (history, rotation); the server checks them when you save.
          </p>
        </div>
      </form>
    </Card>
  )
}
