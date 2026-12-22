// Security mutations used by the Users, Devices, Sessions and Alerts screens.
// Same calls and rules as the current app (pages/governance/security/*): in API mode the backend does the work
// and audits it; without an API the shared store is updated and an audit entry written, exactly as before.
import { apiEnabled } from '@/lib/api'
import { toast } from '@/lib/toast'
import {
  logSecurity,
  policyStore,
  securityApi,
  securityStore,
  updateAccount,
  type ActiveSession,
  type Device,
  type SecurityAccount,
  type SecurityAlert,
} from '@/data/security'
import { terminateSession, terminateUserSessions } from './security/ops'
import { apiRun, generatePassword } from './security/util'
import { currentUserName } from '@/lib/auth'

export type AccountAction = 'block' | 'unblock' | 'disable' | 'enable' | 'unlock' | 'password' | 'mfa' | 'logout'

export const ACCOUNT_ACTION: Record<
  AccountAction,
  { title: string; label: string; danger?: boolean; reason?: boolean; minReason?: number; note: string }
> = {
  block: {
    title: 'Block account',
    label: 'Block account',
    danger: true,
    reason: true,
    minReason: 3,
    note: 'The account is blocked and signed out. Only Unblock brings it back.',
  },
  unblock: {
    title: 'Unblock account',
    label: 'Unblock',
    reason: true,
    minReason: 3,
    note: 'The account becomes active again and failed attempts are reset.',
  },
  disable: {
    title: 'Disable account',
    label: 'Disable account',
    danger: true,
    reason: true,
    note: 'The user cannot sign in and every live session is ended.',
  },
  enable: { title: 'Enable account', label: 'Enable', note: 'The user can sign in again.' },
  unlock: { title: 'Unlock account', label: 'Unlock', note: 'Clears the lock and the failed-attempt count.' },
  password: {
    title: 'Set default password',
    label: 'Generate password',
    reason: true,
    note: 'A one-time password is generated and shown once. The user must change it at next sign-in; live sessions are ended.',
  },
  mfa: {
    title: 'Reset MFA',
    label: 'Reset MFA',
    danger: true,
    reason: true,
    minReason: 3,
    note: 'Clears the second-factor enrolment and ends sessions. The code is asked (and re-enrolled) at the next sign-in.',
  },
  logout: {
    title: 'Force sign-out',
    label: 'End sessions',
    danger: true,
    reason: true,
    note: 'Every live session of this user is ended immediately.',
  },
}

/** Run an account action. `onPassword` receives the one-time password when one is issued. */
export function runAccountAction(kind: AccountAction, acc: SecurityAccount, reason: string, onPassword: (pw: string) => void) {
  const who = currentUserName()
  const why = reason ? ` — ${reason}` : ''
  if (apiEnabled) {
    const r = reason || undefined
    switch (kind) {
      case 'block':
        return apiRun(securityApi.blockUser(acc.id, reason), `${acc.name} blocked and signed out.`)
      case 'unblock':
        return apiRun(securityApi.unblockUser(acc.id, reason), `${acc.name} unblocked.`)
      case 'disable':
        return apiRun(securityApi.disableUser(acc.id, r), `${acc.name} disabled and signed out.`)
      case 'enable':
        return apiRun(securityApi.enableUser(acc.id, r), `${acc.name} enabled.`)
      case 'unlock':
        return apiRun(securityApi.unlock(acc.id, r), `${acc.name} unlocked.`)
      case 'password':
        return securityApi
          .resetPassword(acc.id, r)
          .then((pw) => (pw ? onPassword(pw) : toast(`Temporary password issued to ${acc.name}.`)))
          .catch((e: Error) => toast(e.message, 'error'))
      case 'mfa':
        return apiRun(
          securityApi.resetMfa(acc.id, reason),
          `MFA reset for ${acc.name}. Sessions ended; the code is asked and re-enrolled at the next sign-in.`,
        )
      case 'logout':
        // Awaited (the shared helper fires and forgets, so it reported "ended" before the server answered).
        return endUserSessionsApi(acc.id, acc.name, r)
    }
  }
  switch (kind) {
    case 'block':
      updateAccount(acc.id, { status: 'Blocked' }, { actor: who, action: 'Account blocked', detail: `${acc.name}${why}` })
      terminateUserSessions(acc.id, who, 'Account blocked')
      toast(`${acc.name} blocked and signed out.`)
      break
    case 'unblock':
      updateAccount(
        acc.id,
        { status: 'Active', failedAttempts: 0 },
        { actor: who, action: 'Account unblocked', detail: `${acc.name}${why}` },
      )
      toast(`${acc.name} unblocked.`)
      break
    case 'disable':
      updateAccount(acc.id, { status: 'Disabled' }, { actor: who, action: 'Account disabled', detail: `${acc.name}${why}` })
      terminateUserSessions(acc.id, who, 'Account disabled')
      toast(`${acc.name} disabled.`)
      break
    case 'enable':
      updateAccount(acc.id, { status: 'Active' }, { actor: who, action: 'Account enabled', detail: acc.name })
      toast(`${acc.name} enabled.`)
      break
    case 'unlock':
      updateAccount(
        acc.id,
        { status: 'Active', failedAttempts: 0, lockedAt: undefined, lockReason: undefined },
        { actor: who, action: 'Account unlocked', detail: `${acc.name} (was: ${acc.lockReason ?? 'locked'})` },
      )
      toast(`${acc.name} unlocked.`)
      break
    case 'password': {
      const pw = generatePassword(policyStore.get())
      updateAccount(
        acc.id,
        {
          mustChangePassword: true,
          passwordChangedAt: new Date().toISOString(),
          failedAttempts: 0,
          ...(acc.status === 'Locked' ? { status: 'Active', lockedAt: undefined, lockReason: undefined } : {}),
        },
        { actor: who, action: 'Default password set', detail: `${acc.name} — must change at next login${why}` },
      )
      terminateUserSessions(acc.id, who, 'Password reset by Admin')
      onPassword(pw)
      break
    }
    case 'mfa':
      updateAccount(
        acc.id,
        { mfaEnrolled: false },
        { actor: who, action: 'MFA reset', detail: `${acc.name} — ${acc.mfaMethod} enrolment cleared, re-enrol at next login${why}` },
      )
      toast(`MFA reset for ${acc.name}.`)
      break
    case 'logout': {
      const n = terminateUserSessions(acc.id, who, `Force logout${why}`)
      toast(n ? `${n} session(s) of ${acc.name} ended.` : `${acc.name} had no live session.`, n ? 'success' : 'info')
      break
    }
  }
  return Promise.resolve()
}

/** Which account actions apply to an account in its current state (same rules as the current Manage dialog). */
export function accountActions(a: SecurityAccount): AccountAction[] {
  const out: AccountAction[] = []
  if (a.status === 'Locked') out.push('unlock')
  out.push(a.status === 'Blocked' ? 'unblock' : 'block')
  if (a.status !== 'Blocked') out.push(a.status === 'Disabled' ? 'enable' : 'disable')
  out.push('password', 'mfa', 'logout')
  return out
}

// ── Devices ──────────────────────────────────────────────────────────────
export type DeviceAction = 'approve' | 'reject' | 'deactivate'
export function runDeviceAction(kind: DeviceAction, d: Device, user: string, reason: string) {
  const who = currentUserName()
  if (apiEnabled) {
    // Server enforces maker-checker (you cannot approve your own device) and audits the decision.
    const call =
      kind === 'approve'
        ? securityApi.approveDevice(d.id, reason || undefined)
        : kind === 'reject'
          ? securityApi.rejectDevice(d.id, reason)
          : securityApi.deactivateDevice(d.id, reason)
    return apiRun(
      call,
      kind === 'approve'
        ? `${d.model} approved for ${user}.`
        : kind === 'reject'
          ? `Device request rejected for ${user}.`
          : `${d.model} deactivated.`,
    )
  }
  const sec = securityStore.get()
  if (kind === 'approve') {
    const old = !policyStore.get().deviceBinding
      ? []
      : sec.devices.filter((x) => x.accountId === d.accountId && x.id !== d.id && x.status === 'Registered')
    securityStore.set((s) => ({
      ...s,
      devices: s.devices.map((x) =>
        x.id === d.id
          ? { ...x, status: 'Registered', approvedBy: who }
          : old.some((o) => o.id === x.id)
            ? { ...x, status: 'Deactivated' }
            : x,
      ),
      alerts: s.alerts.map((a) =>
        a.accountId === d.accountId && a.kind === 'Unauthorized device change' && a.status !== 'Resolved'
          ? { ...a, status: 'Resolved' }
          : a,
      ),
    }))
    logSecurity({
      actor: who,
      action: 'Device change approved',
      target: d.accountId,
      detail: `${user}: ${d.model} (${d.id}) registered; old device(s) deactivated: ${old.map((o) => `${o.model} (${o.id})`).join(', ') || 'none'}${reason ? ` — ${reason}` : ''}`,
    })
    if (old.length) terminateUserSessions(d.accountId, who, 'Device change approved')
    toast(`${d.model} approved for ${user}.${old.length ? ' Old device deactivated.' : ''}`)
  } else if (kind === 'reject') {
    securityStore.set((s) => ({ ...s, devices: s.devices.map((x) => (x.id === d.id ? { ...x, status: 'Rejected' } : x)) }))
    logSecurity({ actor: who, action: 'Device change rejected', target: d.accountId, detail: `${user}: ${d.model} (${d.id}) — ${reason}` })
    toast(`Device request rejected for ${user}.`, 'info')
  } else {
    securityStore.set((s) => ({ ...s, devices: s.devices.map((x) => (x.id === d.id ? { ...x, status: 'Deactivated' } : x)) }))
    logSecurity({ actor: who, action: 'Device deactivated', target: d.accountId, detail: `${user}: ${d.model} (${d.id}) — ${reason}` })
    terminateUserSessions(d.accountId, who, 'Registered device deactivated')
    toast(`${d.model} deactivated.`)
  }
  return Promise.resolve()
}

// ── Sessions ─────────────────────────────────────────────────────────────
/** API mode: end every live session of a user and report success only once the server has ended them. */
function endUserSessionsApi(accountId: string, name: string, reason?: string) {
  return securityApi
    .terminateUserSessions(accountId, reason)
    .then((n) => (n ? toast(`${n} ${n === 1 ? 'session' : 'sessions'} of ${name} ended.`) : toast(`${name} had no live session.`, 'info')))
    .catch((e: Error) => toast(e.message || 'Could not end the sessions.', 'error'))
}

export function endSessions(kind: 'one' | 'all', s: ActiveSession, reason: string) {
  if (apiEnabled) {
    if (kind === 'all') return endUserSessionsApi(s.accountId, s.name, reason)
    return apiRun(securityApi.terminateSession(s.id, reason), `Session ${s.id} ended.`)
  }
  const who = currentUserName()
  if (kind === 'one') {
    const ok = terminateSession(s.id, who, reason)
    toast(ok ? `Session ${s.id} ended.` : 'Session was already ended.', ok ? 'success' : 'info')
  } else {
    const n = terminateUserSessions(s.accountId, who, reason)
    toast(`${n} session(s) of ${s.name} ended.`)
  }
  return Promise.resolve()
}

// ── Alerts ───────────────────────────────────────────────────────────────
export type AlertAction = 'ack' | 'resolve' | 'block'
export function runAlertAction(kind: AlertAction, a: SecurityAlert, note: string) {
  if (apiEnabled) {
    if (kind === 'block')
      return apiRun(
        securityApi
          .blockUser(a.accountId, `Blocked from alert ${a.id}: ${note}`)
          .then(() => (a.status === 'Open' ? securityApi.setAlertStatus(a.id, 'Acknowledged', `Account blocked: ${note}`) : undefined)),
        `${a.name} blocked and signed out.`,
      )
    return apiRun(
      securityApi.setAlertStatus(a.id, kind === 'ack' ? 'Acknowledged' : 'Resolved', note),
      `${a.id} ${kind === 'ack' ? 'acknowledged' : 'resolved'}.`,
    )
  }
  const setStatus = (status: SecurityAlert['status'], n: string) => {
    securityStore.set((s) => ({ ...s, alerts: s.alerts.map((x) => (x.id === a.id ? { ...x, status } : x)) }))
    logSecurity({
      actor: currentUserName(),
      action: `Alert ${status.toLowerCase()}`,
      target: a.accountId,
      detail: `${a.id} ${a.kind}${n ? ` — ${n}` : ''}`,
    })
  }
  if (kind === 'ack') {
    setStatus('Acknowledged', note)
    toast(`${a.id} acknowledged.`)
  } else if (kind === 'resolve') {
    setStatus('Resolved', note)
    toast(`${a.id} resolved.`)
  } else {
    const who = currentUserName()
    updateAccount(
      a.accountId,
      { status: 'Blocked' },
      { actor: who, action: 'Account blocked from alert', detail: `${a.name} — ${a.id} ${a.kind}: ${note}` },
    )
    terminateUserSessions(a.accountId, who, `Blocked from alert ${a.id}`)
    if (a.status === 'Open') setStatus('Acknowledged', 'Account blocked')
    toast(`${a.name} blocked and signed out.`)
  }
  return Promise.resolve()
}

export const ACCOUNT_TONE: Record<string, string> = { Locked: 'warning' }
export const LOGIN_TONE: Record<string, string> = { Failed: 'warning', Locked: 'danger' }
export const ALERT_TONE: Record<string, string> = { Open: 'danger', Acknowledged: 'warning' }
export const SEVERITY_TONE: Record<string, string> = { Critical: 'danger', High: 'danger', Medium: 'warning', Low: 'info' }
