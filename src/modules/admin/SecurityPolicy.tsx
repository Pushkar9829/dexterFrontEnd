// Security policy as a settings page (side menu + sections + one apply bar).
// Same fields, limits, validation, draft, reset and save call (PATCH /security/settings) as the current
// Central Security Administration screen. Only the layout changes; no policy behaviour changes.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { apiEnabled } from '@/lib/api'
import { createStore } from '@/lib/store'
import { ROLES } from '@/lib/rbac'
import {
  DEFAULT_POLICY,
  PENDING_DECISIONS,
  loadPolicy,
  logSecurity,
  policyStore,
  securityApi,
  usePolicy,
  type SecurityPolicy,
} from '@/data/security'
import {
  Alert,
  Badge,
  Button,
  CRISP_CARD,
  Card,
  CardHeader,
  CrispSection,
  Field,
  Input,
  PageHeader,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { MenuDetailLayout, SectionMenu } from '@/ds/kit'
import { cx } from '@/ds/cx'
import { useToast } from '@/ds/useToast'
import { fmtDT } from './shared'
import { currentUserName } from '@/lib/auth'
import { isEmail } from '@/pages/auth/validation'

type Draft = { policy: SecurityPolicy; savedAt: string; savedBy: string } | null
// Same browser key as the current screen, so a draft saved there opens here.
const draftStore = createStore<Draft>('dexter.securityPolicyDraft.v1', () => null)

type K = keyof SecurityPolicy
const LABELS: Partial<Record<K, string>> = {
  minPasswordLength: 'Minimum password length',
  requireUpper: 'Require uppercase',
  requireLower: 'Require lowercase',
  requireNumber: 'Require number',
  requireSpecial: 'Require special character',
  passwordExpiryDays: 'Password expiry (days, 0 = never)',
  passwordHistory: 'Password history (last N not reusable)',
  maxFailedAttempts: 'Maximum failed sign-in attempts',
  lockoutMinutes: 'Lockout duration (minutes, 0 = until Admin unlocks)',
  captchaAfterAttempts: 'Show CAPTCHA after N failed attempts',
  otpValidityMinutes: 'Code validity (minutes, max 5)',
  otpResendLimit: 'Code resend limit',
  otpVerifyAttempts: 'Code verification attempt limit',
  smsOtpEnabled: 'SMS code',
  emailOtpEnabled: 'Email code',
  totpEnabled: 'Authenticator app (TOTP)',
  passkeyEnabled: 'Passkey',
  mfaRequired: 'MFA requirement',
  sessionIdleMinutes: 'Session inactivity timeout (minutes)',
  accessTokenMinutes: 'Access token validity (minutes)',
  refreshTokenDays: 'Refresh token validity (days)',
  secondSystem: 'Sign-in from a second system',
  deviceBinding: 'Registered device binding (mobile app)',
  deviceChangeNeedsApproval: 'Device change needs Admin approval',
  blockRootedDevices: 'Block rooted / jailbroken devices',
  ipRiskMonitoring: 'IP, location and VPN risk monitoring',
  newDeviceVerification: 'Extra verification on a new device or unusual location',
  watermarkEnabled: 'Watermark (user ID + date and time) on the web portal',
  auditRetentionDays: 'Audit log retention (days)',
  backupFrequency: 'Backup frequency',
  rpoHours: 'Recovery point objective, RPO (hours)',
  rtoHours: 'Recovery time objective, RTO (hours)',
  alertRecipients: 'Security alert recipients',
}
const NUM_RULES: Partial<Record<K, [number, number]>> = {
  minPasswordLength: [8, 64],
  passwordExpiryDays: [0, 365],
  passwordHistory: [0, 24],
  maxFailedAttempts: [3, 10],
  lockoutMinutes: [0, 1440],
  captchaAfterAttempts: [1, 10],
  otpValidityMinutes: [1, 5],
  otpResendLimit: [1, 10],
  otpVerifyAttempts: [1, 10],
  sessionIdleMinutes: [5, 120],
  accessTokenMinutes: [5, 60],
  refreshTokenDays: [1, 30],
  auditRetentionDays: [365, 3650],
  rpoHours: [1, 168],
  rtoHours: [1, 72],
}
const fmtVal = (v: unknown) => (Array.isArray(v) ? v.join(', ') || '(none)' : typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v))

function diffPolicy(a: SecurityPolicy, b: SecurityPolicy) {
  const out: string[] = []
  for (const k of Object.keys(LABELS) as K[]) {
    if (k === 'mfaRequired') {
      new Set([...Object.keys(a.mfaRequired), ...Object.keys(b.mfaRequired)]).forEach((r) => {
        const x = !!a.mfaRequired[r]
        const y = !!b.mfaRequired[r]
        if (x !== y) out.push(`MFA for ${r}: ${x ? 'Mandatory' : 'Optional'} → ${y ? 'Mandatory' : 'Optional'}`)
      })
      continue
    }
    const x = fmtVal(a[k])
    const y = fmtVal(b[k])
    if (x !== y) out.push(`${LABELS[k]}: ${x} → ${y}`)
  }
  return out
}

function validate(p: SecurityPolicy) {
  const e: Partial<Record<K, string>> = {}
  for (const [k, [min, max]] of Object.entries(NUM_RULES) as [K, [number, number]][]) {
    const v = p[k] as number
    if (!Number.isFinite(v) || !Number.isInteger(v)) e[k] = 'Enter a whole number'
    else if (v < min || v > max) e[k] = `Must be between ${min} and ${max}`
  }
  if (!p.emailOtpEnabled && !p.smsOtpEnabled && !p.totpEnabled && !p.passkeyEnabled)
    e.emailOtpEnabled = 'Keep at least one second factor on'
  if (p.captchaAfterAttempts > p.maxFailedAttempts) e.captchaAfterAttempts = 'CAPTCHA must appear before the account locks'
  if (p.accessTokenMinutes > p.sessionIdleMinutes * 4) e.accessTokenMinutes = 'Keep the access token short (at most 4 × idle timeout)'
  if (p.alertRecipients.length === 0) e.alertRecipients = 'Add at least one recipient'
  else if (p.alertRecipients.some((r) => !isEmail(r))) e.alertRecipients = 'Every recipient must be a valid email address'
  return e
}

// 18.12.2026 (design 1, crisp cards): each section's colour, icon and the settings it holds (for the open-decision counts).
const SECTIONS: { key: string; label: string; icon: string; tone: string; fields: K[] }[] = [
  {
    key: 'password',
    label: 'Password',
    icon: 'key',
    tone: '#243d8f',
    fields: [
      'minPasswordLength',
      'passwordExpiryDays',
      'passwordHistory',
      'requireUpper',
      'requireLower',
      'requireNumber',
      'requireSpecial',
    ],
  },
  {
    key: 'lockout',
    label: 'Sign-in attempts and lockout',
    icon: 'lock',
    tone: '#243d8f',
    fields: ['maxFailedAttempts', 'lockoutMinutes', 'captchaAfterAttempts'],
  },
  {
    key: 'mfa',
    label: 'Codes and MFA',
    icon: 'shield',
    tone: '#243d8f',
    fields: [
      'otpValidityMinutes',
      'otpResendLimit',
      'otpVerifyAttempts',
      'emailOtpEnabled',
      'smsOtpEnabled',
      'totpEnabled',
      'passkeyEnabled',
    ],
  },
  {
    key: 'sessions',
    label: 'Sessions and tokens',
    icon: 'clock',
    tone: '#243d8f',
    fields: ['sessionIdleMinutes', 'accessTokenMinutes', 'refreshTokenDays', 'secondSystem'],
  },
  {
    key: 'devices',
    label: 'Devices',
    icon: 'smartphone',
    tone: '#243d8f',
    fields: ['deviceBinding', 'deviceChangeNeedsApproval', 'blockRootedDevices', 'newDeviceVerification'],
  },
  { key: 'monitoring', label: 'Monitoring and watermark', icon: 'eye', tone: '#243d8f', fields: ['ipRiskMonitoring', 'watermarkEnabled'] },
  { key: 'retention', label: 'Audit retention', icon: 'database', tone: '#243d8f', fields: ['auditRetentionDays'] },
  { key: 'alerts', label: 'Alert recipients', icon: 'bell', tone: '#243d8f', fields: ['alertRecipients'] },
]
const decisionsIn = (key: string) => (SECTIONS.find((x) => x.key === key)?.fields ?? []).filter((f) => PENDING_DECISIONS.includes(f)).length

const Decision = () => <Badge tone="warning">Needs management decision</Badge>

export default function SecurityPolicyPage() {
  const toast = useToast()
  const live = usePolicy()
  const draft = draftStore.use()
  const [form, setForm] = useState<SecurityPolicy>(() => draftStore.get()?.policy ?? policyStore.get())
  const [recipientsText, setRecipientsText] = useState(() => form.alertRecipients.join(', '))
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({})
  const [confirmReset, setConfirmReset] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loadState, setLoadState] = useState<{ loading: boolean; error: string | null }>({ loading: apiEnabled, error: null })
  const [current, setCurrent] = useState('password')
  const detailRef = useRef<HTMLDivElement>(null)

  const fetchPolicy = () => {
    if (!apiEnabled) return
    setLoadState({ loading: true, error: null })
    loadPolicy()
      .then((p) => {
        if (!draftStore.get()) {
          setForm(p)
          setRecipientsText(p.alertRecipients.join(', '))
        }
        setLoadState({ loading: false, error: null })
      })
      .catch((e: Error) => setLoadState({ loading: false, error: e.message }))
  }
  useEffect(fetchPolicy, []) // eslint-disable-line react-hooks/exhaustive-deps

  const set = <X extends K>(k: X, v: SecurityPolicy[X]) => {
    setForm((f) => ({ ...f, [k]: v }))
    // A changed field drops its old error; the "keep one second factor" error (shown on Email code) goes when any factor changes.
    const factor = ['emailOtpEnabled', 'smsOtpEnabled', 'totpEnabled', 'passkeyEnabled'].includes(k)
    setErrors((e) => ({ ...e, [k]: undefined, ...(factor ? { emailOtpEnabled: undefined } : {}) }))
  }
  const withRecipients = (): SecurityPolicy => ({
    ...form,
    alertRecipients: recipientsText
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  })
  const pending = diffPolicy(live, withRecipients())
  // Until the server copy is loaded, the form shows a cached copy: no editing or applying on top of it.
  const notLoaded = apiEnabled && (loadState.loading || !!loadState.error)

  const label = (k: K, text?: string) => (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {text ?? LABELS[k]}
      {PENDING_DECISIONS.includes(k) ? <Decision /> : null}
    </span>
  )
  const num = (k: K) => (
    <Field
      label={label(k)}
      error={errors[k]}
      hint={NUM_RULES[k] ? `Allowed ${NUM_RULES[k]![0]}–${NUM_RULES[k]![1]}` : undefined}
      htmlFor={`pol-${k}`}
      className="flex flex-col [&>label]:flex [&>label]:grow [&>label]:flex-col [&>label]:justify-end"
    >
      <Input
        id={`pol-${k}`}
        type="number"
        invalid={!!errors[k]}
        value={Number.isFinite(form[k] as number) ? String(form[k]) : ''}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(k, (e.target.value === '' ? NaN : Number(e.target.value)) as never)}
      />
    </Field>
  )
  const bool = (k: K, note?: string) => (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0 text-body text-ink">
        {label(k)}
        {note ? <p className="text-caption text-muted">{note}</p> : null}
        {errors[k] ? <p className="text-caption text-danger-700">{errors[k]}</p> : null}
      </div>
      <Switch checked={!!form[k]} onChange={(v: boolean) => set(k, v as never)} label={LABELS[k]} />
    </div>
  )
  const section = (key: string, title: string, description: ReactNode, body: ReactNode) => {
    const meta = SECTIONS.find((x) => x.key === key)
    const open = decisionsIn(key)
    return (
      <CrispSection tone={meta?.tone} icon={meta?.icon} badge={open ? <Badge tone="warning">{open} to decide</Badge> : null}>
        <Card id={`pol-sec-${key}`}>
          <CardHeader title={title} description={description} />
          <div className="px-4 pt-3 pb-4 sm:px-5">{body}</div>
        </Card>
      </CrispSection>
    )
  }

  const saveDraft = () => {
    draftStore.set({ policy: withRecipients(), savedAt: new Date().toISOString(), savedBy: currentUserName() })
    toast.info('Draft saved', 'Not applied yet. Apply changes to put the policy into effect.')
  }
  const discard = () => {
    draftStore.set(null)
    setForm(live)
    setRecipientsText(live.alertRecipients.join(', '))
    setErrors({})
  }
  const submit = () => {
    if (notLoaded)
      return toast.error(
        loadState.loading ? 'The policy is still loading from the server' : 'Load the policy from the server before applying changes',
      )
    const next = withRecipients()
    const e = validate(next)
    setErrors(e)
    if (Object.keys(e).length) return toast.error('Fix the highlighted fields before applying')
    const changes = diffPolicy(live, next)
    if (!changes.length) return toast.info('No changes to apply')
    const who = currentUserName()
    if (apiEnabled) {
      setBusy(true)
      securityApi
        .savePolicy(next)
        .then(() => {
          draftStore.set(null)
          toast.success(
            `Security policy updated (${changes.length} change${changes.length === 1 ? '' : 's'})`,
            'Recorded in the audit log.',
          )
        })
        .catch((err: Error) => toast.error('The server rejected the policy', err.message))
        .finally(() => setBusy(false))
      return
    }
    policyStore.set({ ...next, updatedAt: new Date().toISOString(), updatedBy: who })
    logSecurity({ actor: who, action: 'Security policy updated', target: 'Central security policy', detail: changes.join('; ') })
    draftStore.set(null)
    toast.success(`Security policy updated (${changes.length} change${changes.length === 1 ? '' : 's'})`)
  }
  const resetDefaults = () => {
    setConfirmReset(false)
    const who = currentUserName()
    const after = (p: SecurityPolicy) => {
      draftStore.set(null)
      setForm(p)
      setRecipientsText(p.alertRecipients.join(', '))
      setErrors({})
      toast.success('Security policy reset to defaults', 'Recorded in the audit log.')
    }
    if (apiEnabled) {
      // Server keeps its own second-system default ("Replace Previous"); the rest go back to the spec defaults.
      const body: Partial<SecurityPolicy> = { ...DEFAULT_POLICY }
      delete body.secondSystem
      securityApi
        .savePolicy(body)
        .then(() => after(policyStore.get()))
        .catch((err: Error) => toast.error('Reset failed', err.message))
      return
    }
    const changes = diffPolicy(live, DEFAULT_POLICY)
    policyStore.set({ ...DEFAULT_POLICY, updatedAt: new Date().toISOString(), updatedBy: who })
    logSecurity({
      actor: who,
      action: 'Security policy reset to defaults',
      target: 'Central security policy',
      detail: changes.join('; ') || 'No differences',
    })
    after(DEFAULT_POLICY)
  }
  // While a menu click scrolls the page, the scroll spy waits so the highlight does not run through every section on the way.
  const jumping = useRef<string | null>(null)
  const go = (key: string) => {
    setCurrent(key)
    jumping.current = key
    detailRef.current?.querySelector(`#pol-sec-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // Scroll spy: the side menu follows the section at the top of the view (wide screens scroll the detail pane, narrow ones the page).
  useEffect(() => {
    let settle: ReturnType<typeof setTimeout> | undefined
    const onScroll = (e: Event) => {
      const el = detailRef.current
      const scroller = e.target instanceof HTMLElement ? e.target : document.scrollingElement
      if (!el || !scroller || !(scroller === el || scroller.contains(el))) return
      if (jumping.current) {
        clearTimeout(settle)
        settle = setTimeout(() => (jumping.current = null), 150)
        return
      }
      const top = Math.max(scroller.getBoundingClientRect().top, 0)
      let next = SECTIONS[0].key
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) next = SECTIONS[SECTIONS.length - 1].key
      else
        for (const sec of SECTIONS) {
          const node = el.querySelector(`#pol-sec-${sec.key}`)
          if (node && node.getBoundingClientRect().top - top <= 96) next = sec.key
        }
      setCurrent(next)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      clearTimeout(settle)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [])
  const mfaRoles = [...new Set([...ROLES, ...Object.keys(form.mfaRequired)])]

  return (
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Security policy"
        info={
          <>
            One policy for the web portal and the mobile app. Only Super Admin and Admin can change it; every change is recorded in the
            audit log. Fields marked <Decision /> still need final values from Dexter management; the current values are proposals.
          </>
        }
        meta={
          <Badge>
            Applied {fmtDT(live.updatedAt)} by {live.updatedBy}
          </Badge>
        }
        singleLine
        actions={
          <Button
            variant="edit-outline"
            size="sm"
            icon="refresh"
            disabled={apiEnabled && loadState.loading}
            onClick={() => setConfirmReset(true)}
          >
            Reset to defaults
          </Button>
        }
      />
      {apiEnabled && loadState.loading ? (
        <Alert tone="info" className="mb-3">
          Loading from the server… Editing and Apply changes are off until the current policy has loaded.
        </Alert>
      ) : null}
      {loadState.error ? (
        <Alert
          tone="error"
          className="mb-3"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={fetchPolicy}>
              Retry
            </Button>
          }
        >
          Could not load the policy from the server: {loadState.error}. Changes cannot be applied until it loads.
        </Alert>
      ) : null}
      {draft ? (
        <Alert tone="warning" className="mb-3">
          An unapplied draft saved by {draft.savedBy} on {fmtDT(draft.savedAt)} is loaded in this form.
        </Alert>
      ) : null}
      <MenuDetailLayout
        detailRef={detailRef}
        menu={
          <SectionMenu
            label="Policy sections"
            current={current}
            onSelect={go}
            items={SECTIONS.map((x) => ({ ...x, count: decisionsIn(x.key) }))}
            countHint={(n: number) => `${n} setting${n === 1 ? '' : 's'} need a management decision`}
          />
        }
      >
        <fieldset disabled={notLoaded} aria-busy={apiEnabled && loadState.loading} className="contents">
          {section(
            'password',
            'Password',
            'Hashing (Argon2id) and the plain-text ban are enforced on the server',
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                {num('minPasswordLength')}
                {num('passwordExpiryDays')}
                {num('passwordHistory')}
              </div>
              <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
                {bool('requireUpper')}
                {bool('requireLower')}
                {bool('requireNumber')}
                {bool('requireSpecial')}
              </div>
            </>,
          )}
          {section(
            'lockout',
            'Sign-in attempts and lockout',
            'Locked accounts are unlocked by an Admin from Users & access',
            <div className="grid gap-4 sm:grid-cols-3">
              {num('maxFailedAttempts')}
              {num('lockoutMinutes')}
              {num('captchaAfterAttempts')}
            </div>,
          )}
          {section(
            'mfa',
            'Codes and MFA',
            'Each code works once',
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                {num('otpValidityMinutes')}
                {num('otpResendLimit')}
                {num('otpVerifyAttempts')}
              </div>
              <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
                {bool('emailOtpEnabled')}
                {bool('smsOtpEnabled', 'Kept off for now. Turn on only after the SMS gateway is integrated.')}
                {bool('totpEnabled')}
                {bool('passkeyEnabled', 'Optional additional verification.')}
              </div>
              <p className="mt-3 mb-1 text-label font-medium text-ink-soft">MFA per role (spec: mandatory for every role)</p>
              <div className="grid gap-x-6 sm:grid-cols-2">
                {mfaRoles.map((r) => (
                  <div key={r} className="flex items-center justify-between gap-3 py-1.5 text-body text-ink">
                    <span>
                      {r} <span className="text-caption text-muted">· {form.mfaRequired[r] ? 'Mandatory' : 'Optional'}</span>
                    </span>
                    <Switch
                      checked={!!form.mfaRequired[r]}
                      onChange={(v: boolean) => set('mfaRequired', { ...form.mfaRequired, [r]: v })}
                      label={`MFA for ${r}`}
                    />
                  </div>
                ))}
              </div>
            </>,
          )}
          {section(
            'sessions',
            'Sessions and tokens',
            'One active session per user; all tabs on one system share it',
            <div className="grid gap-4 sm:grid-cols-2">
              {num('sessionIdleMinutes')}
              {num('accessTokenMinutes')}
              {num('refreshTokenDays')}
              <Field label={label('secondSystem')} htmlFor="pol-secondSystem">
                <Select
                  id="pol-secondSystem"
                  value={form.secondSystem}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    set('secondSystem', e.target.value as SecurityPolicy['secondSystem'])
                  }
                >
                  <option value="Block">Block the second system</option>
                  <option value="Approved Session Transfer">Approved session transfer</option>
                  <option value="Replace Previous">Replace the previous session</option>
                </Select>
              </Field>
            </div>,
          )}
          {section(
            'devices',
            'Devices',
            'Secure device identifier and attestation alongside IMEI',
            <div className="grid gap-x-6 sm:grid-cols-2">
              {bool('deviceBinding')}
              {bool('deviceChangeNeedsApproval')}
              {bool('blockRootedDevices')}
              {bool('newDeviceVerification')}
            </div>,
          )}
          {section(
            'monitoring',
            'Monitoring and watermark',
            'Risk checks at sign-in and the on-screen watermark',
            <div className="grid gap-x-6 sm:grid-cols-2">
              {bool('ipRiskMonitoring')}
              {bool('watermarkEnabled')}
            </div>,
          )}
          {section(
            'retention',
            'Audit retention',
            'How long the audit log is kept',
            <div className="grid gap-4 sm:grid-cols-2">{num('auditRetentionDays')}</div>,
          )}
          {section(
            'alerts',
            'Alert recipients',
            'The affected user is always told as well',
            <Field
              label={label('alertRecipients')}
              error={errors.alertRecipients}
              hint="Email addresses, separated by commas"
              htmlFor="pol-alertRecipients"
            >
              <Textarea
                id="pol-alertRecipients"
                rows={2}
                invalid={!!errors.alertRecipients}
                value={recipientsText}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (
                  setRecipientsText(e.target.value),
                  setErrors((x) => ({ ...x, alertRecipients: undefined }))
                )}
              />
            </Field>,
          )}
        </fieldset>
        {/* Room after the last section so every section can scroll to the top (the side menu follows the top section). */}
        <div aria-hidden className="hidden shrink-0 lg:block" style={{ height: 'max(0px, calc(100vh - 460px))' }} />
        <Card className={cx('sticky bottom-0 z-10 shrink-0', CRISP_CARD)}>
          <div className="flex flex-wrap items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 text-label text-muted">
              {pending.length === 0 ? 'No unapplied changes.' : `${pending.length} unapplied change${pending.length === 1 ? '' : 's'}:`}
              {pending.length ? (
                <ul className="mt-1 max-h-28 list-disc overflow-y-auto pl-5 text-ink">
                  {pending.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="danger-outline" icon="x" onClick={discard} disabled={!pending.length && !draft}>
                Discard changes
              </Button>
              <Button icon="file" onClick={saveDraft} disabled={notLoaded} variant="brand-outline">
                Save draft
              </Button>
              <Button
                icon="check"
                loading={busy}
                disabled={notLoaded}
                title={notLoaded ? (loadState.loading ? 'Loading from the server…' : 'Load the policy from the server first') : undefined}
                onClick={submit}
              >
                Apply changes
              </Button>
            </div>
          </div>
        </Card>
      </MenuDetailLayout>
      <ReasonDialog
        open={confirmReset}
        title="Reset the security policy to defaults?"
        description={`Every field returns to its default and the change is audited. ${diffPolicy(live, DEFAULT_POLICY).length} field(s) differ from the defaults now.`}
        confirmLabel="Reset and apply"
        tone="danger"
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDefaults}
        label={null}
      />
    </div>
  )
}
