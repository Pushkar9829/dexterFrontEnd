// Security logs as filterable lists: devices, live sessions, login history, alerts and the audit log.
// Same data (useSecurity / GET /security/*, /audit) and actions as the current screens.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { usePolicy, type ActiveSession, type Device, type LoginEvent, type SecurityAlert, type SecurityAuditEvent } from '@/data/security'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Button } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { ClientList, fmtDT, type Col } from './shared'
import { ALERT_TONE, SEVERITY_TONE, runAlertAction, type AlertAction, type DeviceAction } from './securityActions'
import { getSession, isNetworkCrm } from '@/lib/auth'
import { OrgAudit } from '@/modules/organisation/OrgAudit'
import { useAlertsList, useAuditList, useDevicesList, useLoginsList, useSessionsList } from './securityLists'
import {
  DeviceButtons,
  DeviceDialog,
  deviceColumns,
  deviceCsv,
  loginColumns,
  loginCsv,
  maskedImei,
  sessionColumns,
  sessionCsv,
  SessionDialog,
} from './Users'

const USER = (id: string) => `/identity-and-access/users-access/${encodeURIComponent(id)}`
const asCols = <T,>(
  cols: { key: string; header: React.ReactNode; cell: (r: T) => React.ReactNode; align?: 'right' }[],
  csv: Record<string, (r: T) => string> = {},
): Col<T>[] => cols.map((c) => ({ ...c, csv: csv[c.key] }))

/** Policy facts shown in the page's (i), one per line. */
function Facts({ items }: { items: { label: string; value: React.ReactNode; tone?: string }[] }) {
  return (
    <span className="grid gap-1.5">
      {items.map((i) => (
        <span key={i.label} className="flex items-center justify-between gap-3">
          {i.label}
          <Badge tone={i.tone ?? 'neutral'}>{i.value}</Badge>
        </span>
      ))}
    </span>
  )
}

export function DevicesPage() {
  const load = useDevicesList()
  const policy = usePolicy()
  const [act, setAct] = useState<{ kind: DeviceAction; d: Device } | null>(null)
  const nameOf = (d: Device) => d.userName ?? d.accountId
  const columns: Col<Device>[] = [
    ...asCols<Device>(deviceColumns(nameOf), deviceCsv(nameOf)),

    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (d) => <DeviceButtons d={d} blockRooted={policy.blockRootedDevices} onAct={(kind) => setAct({ kind, d })} />,
    },
  ]
  return (
    <>
      <ClientList
        title="Devices"
        noun={['device', 'devices']}
        rows={load.rows}
        server={load.server}
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        rowKey={(d) => d.id}
        columns={columns}
        search={(d) => `${d.model} ${d.id} ${nameOf(d)} ${d.deviceIdentifier} ${maskedImei(d)}`}
        searchPlaceholder="Search model, user or identifier"
        tabs={[
          { value: 'all', label: 'Device registry', match: () => true },
          { value: 'pending', label: 'Waiting for approval', match: (d) => d.status === 'Pending Approval' },
          { value: 'rooted', label: 'Rooted', match: (d) => d.rooted },
        ]}
        filters={[
          { key: 'platform', label: 'Platform', options: ['Android', 'iOS', 'Windows', 'macOS'], get: (d) => d.platform, width: 'w-36' },
          {
            key: 'status',
            label: 'Status',
            options: ['Registered', 'Pending Approval', 'Deactivated', 'Rejected'],
            get: (d) => d.status,
            width: 'w-44',
          },
          { key: 'att', label: 'Attestation', options: ['Passed', 'Failed', 'Not supported'], get: (d) => d.attestation, width: 'w-40' },
        ]}
        exportName="device-registry"
        info={
          <Facts
            items={[
              { label: 'Device binding', value: policy.deviceBinding ? 'On' : 'Off', tone: policy.deviceBinding ? 'success' : 'neutral' },
              { label: 'Device change needs approval', value: policy.deviceChangeNeedsApproval ? 'Yes' : 'No' },
              {
                label: 'Rooted devices',
                value: policy.blockRootedDevices ? 'Blocked at sign-in' : 'Allowed',
                tone: policy.blockRootedDevices ? 'success' : 'warning',
              },
            ]}
          />
        }
        emptyTitle="No devices registered"
        emptyText="Mobile app accounts work only from their registered device. Devices show up here when they first sign in."
        minWidth={1100}
        crisp={{ columnsKey: 'governance-devices' }}
      />
      <DeviceDialog act={act} userName={act ? nameOf(act.d) : ''} onClose={() => setAct(null)} onDone={load.reload} />
    </>
  )
}

// 17.12.2026: Sessions and Login history are one menu box; the switch sits in the page header (?view=history).
const SESSION_VIEWS = [
  { value: 'sessions', label: 'Live sessions' },
  { value: 'history', label: 'Login history' },
]
function SessionsViewSwitch() {
  return <Tabs chips className="!mb-0" param="view" tabs={SESSION_VIEWS} />
}
export function SessionsAndLoginsPage() {
  const [params] = useSearchParams()
  return params.get('view') === 'history' ? <LoginHistoryPage /> : <SessionsPage />
}

export function SessionsPage() {
  const load = useSessionsList()
  const policy = usePolicy()
  const [target, setTarget] = useState<{ kind: 'one' | 'all'; s: ActiveSession } | null>(null)
  const roles = load.options.roles ?? [...new Set((load.rows ?? []).map((s) => s.role))].sort()
  const columns: Col<ActiveSession>[] = [
    ...asCols<ActiveSession>(sessionColumns(true), sessionCsv),

    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (s) =>
        s.status === 'Terminated' ? (
          <span className="text-caption whitespace-nowrap text-muted">Ended</span>
        ) : (
          <span className="flex justify-end gap-1 whitespace-nowrap">
            <Button size="sm" variant="danger-outline" icon="power" onClick={() => setTarget({ kind: 'one', s })}>
              End
            </Button>
            <Button size="sm" variant="danger-outline" icon="users" onClick={() => setTarget({ kind: 'all', s })}>
              All of user
            </Button>
          </span>
        ),
    },
  ]
  return (
    <>
      <ClientList
        title="Sessions & login history"
        actions={<SessionsViewSwitch />}
        noun={['session', 'sessions']}
        rows={load.rows}
        server={load.server}
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        rowKey={(s) => s.id}
        columns={columns}
        search={(s) => `${s.id} ${s.name} ${s.accountId} ${s.ip} ${s.location} ${s.device}`}
        searchPlaceholder="Search user, session ID or IP"
        tabs={[
          { value: 'live', label: 'Live', match: (s) => s.status !== 'Terminated' },
          { value: 'idle', label: 'Idle', match: (s) => s.status === 'Idle' },
          { value: 'ended', label: 'Ended', match: (s) => s.status === 'Terminated' },
          { value: 'all', label: 'All', match: () => true },
        ]}
        filters={[{ key: 'role', label: 'Role', options: roles, get: (s) => s.role, width: 'w-44' }]}
        dateOf={(s) => s.startedAt}
        exportName="live-sessions"
        info={
          <Facts
            items={[
              { label: 'Idle timeout', value: `${policy.sessionIdleMinutes} min` },
              { label: 'Second system', value: policy.secondSystem },
              { label: 'Access token', value: `${policy.accessTokenMinutes} min` },
              { label: 'Refresh token', value: `${policy.refreshTokenDays} days` },
            ]}
          />
        }
        emptyTitle="No sessions"
        emptyText="One active session per user. All browser tabs on the same system share it."
        minWidth={1100}
        crisp={{ columnsKey: 'governance-sessions' }}
      />
      <SessionDialog target={target} onClose={() => setTarget(null)} onDone={load.reload} />
    </>
  )
}

const LOGIN_STATUSES = ['Success', 'Failed', 'MFA Failed', 'Locked', 'Blocked']
export function LoginHistoryPage() {
  const load = useLoginsList()
  const users = load.options.users ?? [...new Set((load.rows ?? []).map((l) => l.name))].sort()
  const columns = asCols<LoginEvent>(loginColumns(true), loginCsv)

  return (
    <ClientList
      title="Sessions & login history"
      actions={<SessionsViewSwitch />}
      noun={['sign-in', 'sign-ins']}
      rows={load.rows}
      server={load.server}
      loading={load.loading}
      error={load.error}
      onRetry={load.reload}
      rowKey={(l) => l.id}
      columns={columns}
      search={(l) => `${l.name} ${l.accountId} ${l.ip} ${l.location} ${l.sessionId} ${l.device}`}
      searchPlaceholder="Search user, IP, location or session"
      tabs={[
        { value: 'all', label: 'All', match: () => true },
        { value: 'ok', label: 'Successful', match: (l) => l.status === 'Success' },
        { value: 'failed', label: 'Failed', match: (l) => l.status === 'Failed' || l.status === 'MFA Failed' },
        { value: 'blocked', label: 'Blocked or locked', match: (l) => l.status === 'Blocked' || l.status === 'Locked' },
      ]}
      filters={[
        { key: 'status', label: 'Status', options: LOGIN_STATUSES, get: (l) => l.status, width: 'w-36' },
        { key: 'user', label: 'User', options: users, get: (l) => l.name, width: 'w-44' },
      ]}
      dateOf={(l) => l.at}
      exportName="login-history"
      info="Location comes from the device when the browser or phone allows it; otherwise from the IP address."
      emptyTitle="No sign-ins recorded"
      emptyText="Every sign-in attempt on the web portal and the mobile app shows up here."
      minWidth={1100}
      crisp={{ columnsKey: 'governance-logins' }}
    />
  )
}

const ALERT_KINDS = [
  'New device',
  'Unusual IP',
  'Unusual location',
  'Repeated failed logins',
  'Multiple unauthorized attempts',
  'Suspicious session',
  'Unauthorized device change',
  'Attempt limit exceeded',
  'Second-system login',
]
export function AlertsPage() {
  const load = useAlertsList()
  const policy = usePolicy()
  const [act, setAct] = useState<{ kind: AlertAction; a: SecurityAlert } | null>(null)
  const columns: Col<SecurityAlert>[] = [
    {
      key: 'kind',
      header: 'Alert',
      cell: (a) => (
        <span className="block">
          <span className="block font-medium whitespace-nowrap text-ink">{a.kind}</span>
          <span className="block font-mono text-caption whitespace-nowrap text-muted">{a.id}</span>
        </span>
      ),
      csv: (a) => `${a.kind} (${a.id})`,
    },
    {
      key: 'at',
      header: 'Raised',
      cell: (a) => <span className="whitespace-nowrap text-muted">{fmtDT(a.at)}</span>,
      csv: (a) => fmtDT(a.at),
    },
    {
      key: 'user',
      header: 'User',
      cell: (a) => (
        <Link to={USER(a.accountId)} className="block hover:text-brand-700">
          <span className="block whitespace-nowrap text-ink">{a.name}</span>
          <span className="block text-caption whitespace-nowrap text-muted">Account {a.accountStatus?.toLowerCase() ?? 'unknown'}</span>
        </Link>
      ),
      csv: (a) => a.name,
    },
    {
      key: 'detail',
      header: 'Detail',
      cell: (a) => (
        <span className="block max-w-[22rem] truncate text-ink-soft" title={a.detail}>
          {a.detail}
        </span>
      ),
      csv: (a) => a.detail,
    },
    { key: 'sev', header: 'Severity', cell: (a) => <Badge tone={SEVERITY_TONE[a.severity]}>{a.severity}</Badge>, csv: (a) => a.severity },
    {
      key: 'notified',
      header: 'Notified',
      cell: (a) => (
        <span className="block max-w-[12rem] truncate text-caption text-muted" title={a.notified.join(', ')}>
          {a.notified.join(', ')}
        </span>
      ),
      csv: (a) => a.notified.join(', '),
    },
    { key: 'st', header: 'Status', cell: (a) => <StatusBadge value={a.status} map={ALERT_TONE} />, csv: (a) => a.status },
    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (a) => (
        <span className="flex justify-end gap-1 whitespace-nowrap">
          {a.status === 'Open' ? (
            <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setAct({ kind: 'ack', a })}>
              Acknowledge
            </Button>
          ) : null}
          {a.status !== 'Resolved' ? (
            <Button variant="success-outline" size="sm" icon="check" onClick={() => setAct({ kind: 'resolve', a })}>
              Resolve
            </Button>
          ) : null}
          {a.accountStatus !== 'Blocked' ? (
            <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setAct({ kind: 'block', a })}>
              Block user
            </Button>
          ) : null}
        </span>
      ),
    },
  ]
  const k = act?.kind
  return (
    <>
      <ClientList
        title="Security alerts"
        noun={['alert', 'alerts']}
        rows={load.rows}
        server={load.server}
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        rowKey={(a) => a.id}
        columns={columns}
        search={(a) => `${a.id} ${a.kind} ${a.name} ${a.detail}`}
        searchPlaceholder="Search alert, user or detail"
        tabs={[
          { value: 'open', label: 'Open', match: (a) => a.status === 'Open' },
          { value: 'ack', label: 'Acknowledged', match: (a) => a.status === 'Acknowledged' },
          { value: 'resolved', label: 'Resolved', match: (a) => a.status === 'Resolved' },
          { value: 'all', label: 'All', match: () => true },
        ]}
        filters={[
          { key: 'kind', label: 'Kind', options: ALERT_KINDS, get: (a) => a.kind, width: 'w-48' },
          { key: 'sev', label: 'Severity', options: ['High', 'Medium', 'Low'], get: (a) => a.severity, width: 'w-36' },
        ]}
        dateOf={(a) => a.at}
        exportName="security-alerts"
        info={`Alerts go to the affected user and to ${policy.alertRecipients.join(', ') || 'nobody (set recipients in Security policy)'}.`}
        emptyTitle="No alerts"
        emptyText="New devices, unusual IPs or locations, repeated failures and suspicious sessions raise alerts here."
        minWidth={1200}
        crisp={{ columnsKey: 'governance-alerts' }}
      />
      <ReasonDialog
        open={!!act}
        title={k === 'ack' ? `Acknowledge ${act?.a.id}?` : k === 'resolve' ? `Resolve ${act?.a.id}?` : `Block ${act?.a.name}?`}
        description={k === 'block' ? 'The account is blocked immediately and all of its sessions are ended.' : act?.a.detail}
        confirmLabel={k === 'ack' ? 'Acknowledge' : k === 'resolve' ? 'Resolve' : 'Block account'}
        tone={k === 'block' ? 'danger' : 'primary'}
        label={k === 'ack' ? null : k === 'resolve' ? 'Resolution note' : 'Reason'}
        minLength={k === 'block' ? 3 : 1}
        onClose={() => setAct(null)}
        onConfirm={(note) => {
          if (act) void runAlertAction(act.kind, act.a, note).then(load.reload)
          setAct(null)
        }}
      />
    </>
  )
}

type AuditRow = SecurityAuditEvent
/** Dexter: the whole log. The super admin of an SMF, MF or franchise: what happened in its own organisation. */
export function AuditPage() {
  return isNetworkCrm(getSession()) ? <OrgAudit /> : <DexterAudit />
}
// Admin and configuration actions only. Sign-ins are the Login history page (same group); they are not repeated here.
function DexterAudit() {
  const load = useAuditList()
  const policy = usePolicy()
  const columns: Col<AuditRow>[] = [
    {
      key: 'at',
      header: 'When',
      cell: (r) => <span className="whitespace-nowrap text-muted">{fmtDT(r.at)}</span>,
      csv: (r) => fmtDT(r.at),
    },
    {
      key: 'actor',
      header: 'User',
      cell: (r) => <span className="font-medium whitespace-nowrap text-ink">{r.actor}</span>,
      csv: (r) => r.actor,
    },
    {
      key: 'action',
      header: 'Action',
      cell: (r) => (
        <span className="block max-w-[16rem] truncate text-ink" title={r.action}>
          {r.action}
        </span>
      ),
      csv: (r) => r.action,
    },
    {
      key: 'target',
      header: 'Target',
      cell: (r) => (
        <span className="block max-w-[14rem] truncate text-label font-medium text-ink-soft" title={r.target}>
          {r.target || '—'}
        </span>
      ),
      csv: (r) => r.target,
    },
    {
      key: 'detail',
      header: 'Detail',
      cell: (r) => (
        <span className="block max-w-[24rem] truncate text-ink-soft" title={r.detail}>
          {r.detail || '—'}
        </span>
      ),
      csv: (r) => r.detail ?? '',
    },
    {
      key: 'ip',
      header: 'IP',
      cell: (r) => <span className="font-mono text-caption whitespace-nowrap text-muted">{r.ip || '—'}</span>,
      csv: (r) => r.ip ?? '',
    },
    {
      key: 'id',
      header: 'Event ID',
      cell: (r) => <span className="font-mono text-caption whitespace-nowrap text-muted">{r.id}</span>,
      csv: (r) => r.id,
    },
  ]
  return (
    <ClientList
      title="Audit log"
      noun={['event', 'events']}
      rows={load.rows}
      server={load.server}
      loading={load.loading}
      error={load.error}
      onRetry={load.reload}
      rowKey={(r) => r.id}
      columns={columns}
      search={(r) => `${r.actor} ${r.action} ${r.target} ${r.detail} ${r.ip} ${r.id}`}
      searchPlaceholder="Search user, action, target or detail"
      filters={[
        { key: 'action', label: 'Action', options: load.actions, get: (r) => r.action, width: 'w-48' },
        { key: 'actor', label: 'User', options: load.people, get: (r) => r.actor, width: 'w-44' },
        ...(load.orgs.length ? [{ key: 'org', label: 'Organisation', options: load.orgs, get: () => '', width: 'w-56' }] : []),
      ]}
      dateOf={(r) => r.at}
      exportName="security-audit-trail"
      info={`Append-only: entries cannot be edited or deleted. Kept for ${policy.auditRetentionDays} days (about ${Math.round(policy.auditRetentionDays / 365)} years).`}
      emptyTitle="No audit events"
      emptyText="Account and session actions, device, permission and policy changes are recorded here. Sign-ins are in Login history."
      minWidth={1100}
      crisp={{ columnsKey: 'security-audit' }}
    />
  )
}
