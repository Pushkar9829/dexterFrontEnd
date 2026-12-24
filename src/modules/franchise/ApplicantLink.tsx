// The applicant fills in the registration form through a link, without a login (backend onboarding/applicant.ts).
import { useState } from 'react'
import { post } from '@/lib/api'
import { fmtDayTime } from '@/lib/format'
import { isNetworkCrm } from '@/lib/auth'
import { useAccessMe } from '@/modules/admin/access/api'
import type { ApplicantType } from '@/data/applications'
import { Alert, Badge, Button, Field, Input, Modal, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { message } from './shared'

type Link = { appId: string; link: string; expiresAt: string; delivery?: { sent: boolean; message: string } }

/** Where the form is while the application is a draft. */
export function ApplicantState({ link }: { link?: { expiresAt: string; filledAt?: string } }) {
  if (!link) return null
  if (link.filledAt) return <Badge tone="success">Filled in by the applicant · {fmtDayTime(link.filledAt)}</Badge>
  return new Date(link.expiresAt).getTime() > Date.now() ? (
    <Badge tone="warning">With the applicant until {fmtDayTime(link.expiresAt)}</Badge>
  ) : (
    <Badge tone="danger">Applicant link expired</Badge>
  )
}

/** Without `app`: a new application for the applicant to fill in. */
export function ApplicantLink({
  app,
  onClose,
  onDone,
}: {
  app?: { appId: string; applicantName: string; applicantLink?: { filledAt?: string } }
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const net = isNetworkCrm()
  const tier = useAccessMe()?.organisation?.tier
  const types: ApplicantType[] = !net
    ? ['Franchise', 'Master Franchise', 'Super Master Franchise']
    : tier === 'Super Master'
      ? ['Franchise', 'Master Franchise']
      : ['Franchise']
  const [f, setF] = useState({ type: types[0] as string, name: '', email: '', mobile: '', send: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Link | null>(null)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: k === 'mobile' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value }))
    setErr({})
  }

  const make = async () => {
    const e: Record<string, string> = {}
    if (!app) {
      if (f.name.trim().length < 2) e.name = 'Enter the name of the applicant'
      if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.email.trim())) e.email = 'Enter a valid email'
      if (f.mobile && !/^[6-9]\d{9}$/.test(f.mobile)) e.mobile = 'Enter a 10-digit mobile number'
      if (f.send === 'Email' && !f.email.trim()) e.email = 'Needed to send the link by email'
      if (f.send === 'SMS' && !f.mobile) e.mobile = 'Needed to send the link by SMS'
    }
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setProblem('')
    const send = f.send || undefined
    try {
      const r = app
        ? await post<Link>(`/onboarding/applications/${encodeURIComponent(app.appId)}/link`, { send })
        : await post<Link>('/onboarding/applications/invite', {
            ...{ type: f.type, name: f.name.trim(), send },
            ...{ email: f.email.trim() || undefined, mobile: f.mobile || undefined },
          })
      setDone(r)
      onDone()
    } catch (x) {
      setProblem(message(x))
    } finally {
      setBusy(false)
    }
  }
  const copy = () =>
    navigator.clipboard.writeText(done!.link).then(
      () => toast.success('Link copied'),
      () => toast.error('Could not copy', 'Select the link and copy it.'),
    )

  const input = (k: 'name' | 'email' | 'mobile', label: string, required = false) => (
    <Field label={label} required={required} error={err[k]} htmlFor={`apl-${k}`}>
      <Input id={`apl-${k}`} value={f[k]} invalid={!!err[k]} onChange={set(k)} />
    </Field>
  )
  return (
    <Modal
      open
      size="lg"
      title={app ? `Send ${app.appId} to the applicant` : 'Send form to applicant'}
      onClose={onClose}
      footer={
        done ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button icon="send" loading={busy} onClick={make}>
              {f.send ? 'Send link' : 'Create link'}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="space-y-3">
          {done.delivery ? <Alert tone={done.delivery.sent ? 'success' : 'warning'}>{done.delivery.message}</Alert> : null}
          <Field
            label={`Link for ${done.appId}`}
            htmlFor="apl-link"
            hint={`Works until ${fmtDayTime(done.expiresAt)}. It is shown only now.`}
          >
            <div className="flex gap-2">
              <Input id="apl-link" readOnly value={done.link} onFocus={(e: React.FocusEvent<HTMLInputElement>) => e.target.select()} />
              <Button variant="brand-outline" icon="copy" onClick={copy}>
                Copy
              </Button>
            </div>
          </Field>
        </div>
      ) : (
        <div className="space-y-4">
          {problem ? <Alert tone="error">{problem}</Alert> : null}
          {app ? (
            <Alert tone="info">
              The applicant fills in this draft without a login. You then add the office details and submit it. A new link closes the
              earlier one.
            </Alert>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Category" required htmlFor="apl-type">
                <Select id="apl-type" value={f.type} onChange={set('type')}>
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </Field>
              {input('name', 'Applicant name', true)}
              {input('email', 'Email')}
              {input('mobile', 'Mobile')}
            </div>
          )}
          <Field label="Send the link by" htmlFor="apl-send">
            <Select id="apl-send" value={f.send} onChange={set('send')}>
              <option value="">Copy it myself</option>
              <option value="Email">Email</option>
              <option value="SMS">SMS</option>
            </Select>
          </Field>
        </div>
      )}
    </Modal>
  )
}
