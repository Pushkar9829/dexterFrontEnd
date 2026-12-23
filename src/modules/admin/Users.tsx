// Users & access: one list of every sign-in account, opening a user record with status actions,
// rights (role, data scope, Operations roles and per-user overrides), devices, sessions and login history.
// Replaces the current Users & access table + Manage dialog and the per-user half of Operations › Permissions.
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { MASTER_ACCESS, usePerms, useRole, type Role } from '@/lib/rbac'
import { maskAccount, maskEmail, maskMobile } from '@/lib/mask'
import { usePolicy, type ActiveSession, type Device, type LoginEvent, type SecurityAccount } from '@/data/security'
import { scopeStore } from './security/ops'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  LinkButton,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Loading,
  Modal,
  PageHeader,
  PersonCell,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { cx } from '@/ds/cx'
import { useToast } from '@/ds/useToast'
import { ClientList, LocalList, fmtDT, type Col } from './shared'
import {
  ACCOUNT_ACTION,
  ACCOUNT_TONE,
  LOGIN_TONE,
  accountActions,
  endSessions,
  runAccountAction,
  runDeviceAction,
  type AccountAction,
  type DeviceAction,
} from './securityActions'
import { useAccountRecord, useAccountsList } from './securityLists'
import { EmployeeOpsRights } from './opsPermissions'
import { AddUserButton } from './AddUser'
import { useAccessMe } from './access/api'
import { OrgTeam } from '@/modules/organisation/OrgTeam'

const BASE = '/identity-and-access/users-access'
const ACTION_ICON: Record<AccountAction, string> = {
  block: 'ban',
  unblock: 'checkCircle',
  disable: 'power',
  enable: 'power',
  unlock: 'lock',
  password: 'key',
  mfa: 'shield',
  logout: 'logOut',
}
const BUTTON: Record<AccountAction, string> = {
  unlock: 'Unlock',
  block: 'Block',
  unblock: 'Unblock',
  disable: 'Disable',
  enable: 'Enable',
  password: 'Set default password',
  mfa: 'Reset MFA',
  logout: 'Force sign-out',
}
const ROLE_OPTIONS = [
  'Super Admin',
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

/** Dexter: every login. The super admin of an SMF, MF or franchise: the team and roles of its own organisation. */
export function UsersList() {
  const org = useAccessMe()?.organisation
  if (!org) return <AllUsers />
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title="Users & access" meta={<Badge tone="indigo">{org.name}</Badge>} />
      <div className="flex flex-col gap-4">
        <OrgTeam />
      </div>
    </div>
  )
}

function AllUsers() {
  const load = useAccountsList()
  const navigate = useNavigate()
  const role = useRole()
  const columns: Col<SecurityAccount>[] = [
    {
      key: 'user',
      header: 'User',
      cell: (a) => <PersonCell name={a.name} secondary={`${a.id} · ${maskEmail(a.email)} · ${maskMobile(a.mobile)}`} />,
      csv: (a) => `${a.name} (${a.id})`,
    },
    {
      key: 'role',
      header: 'Role',
      cell: (a) => <span className="whitespace-nowrap text-ink-soft">{String(a.role)}</span>,
      csv: (a) => String(a.role),
    },
    { key: 'status', header: 'Status', cell: (a) => <StatusBadge value={a.status} map={ACCOUNT_TONE} />, csv: (a) => a.status },
    {
      key: 'failed',
      header: 'Failed attempts',
      align: 'right',
      cell: (a) => <span className="tabular-nums">{a.failedAttempts}</span>,
      csv: (a) => String(a.failedAttempts),
    },
    {
      key: 'mfa',
      header: 'MFA',
      cell: (a) => (
        <span className="block whitespace-nowrap">
          <span className="block text-ink-soft">{a.mfaMethod}</span>
          <span className={a.mfaEnrolled ? 'block text-caption text-success-700' : 'block text-caption text-warning-700'}>
            {a.mfaEnrolled ? 'Enrolled' : 'Not enrolled'}
          </span>
        </span>
      ),
      csv: (a) => `${a.mfaMethod} · ${a.mfaEnrolled ? 'Enrolled' : 'Not enrolled'}`,
    },
    {
      key: 'pw',
      header: 'Password',
      cell: (a) =>
        a.mustChangePassword ? (
          <Badge tone="warning">Must change</Badge>
        ) : (
          <span className="whitespace-nowrap text-muted">Changed {fmtDT(a.passwordChangedAt)}</span>
        ),
      csv: (a) => (a.mustChangePassword ? 'Must change' : 'OK'),
    },
    {
      key: 'sess',
      header: 'Live sessions',
      align: 'right',
      cell: (a) => <span className="tabular-nums">{a.liveSessions || <span className="text-subtle">0</span>}</span>,
    },
    {
      key: 'last',
      header: 'Last sign-in',
      cell: (a) => <span className="whitespace-nowrap text-muted">{fmtDT(a.lastLoginAt)}</span>,
      csv: (a) => fmtDT(a.lastLoginAt),
    },
  ]
  return (
    <ClientList
      title="Users & access"
      actions={apiEnabled && (role === 'Super Admin' || role === 'Admin') ? <AddUserButton /> : undefined}
      noun={['user', 'users']}
      rows={load.rows}
      server={load.server}
      loading={load.loading}
      error={load.error}
      onRetry={load.reload}
      rowKey={(a) => a.id}
      columns={columns}
      search={(a) => `${a.name} ${a.id} ${a.role} ${maskEmail(a.email)} ${maskMobile(a.mobile)} ${a.status} ${a.mfaMethod}`}
      searchPlaceholder="Search name, user ID or role"
      tabs={[
        { value: 'all', label: 'All', match: () => true },
        { value: 'locked', label: 'Locked', match: (a) => a.status === 'Locked' },
        { value: 'blocked', label: 'Blocked or disabled', match: (a) => a.status === 'Blocked' || a.status === 'Disabled' },
        { value: 'nomfa', label: 'MFA not enrolled', match: (a) => !a.mfaEnrolled },
        { value: 'mfa', label: 'MFA enrolled', match: (a) => a.mfaEnrolled },
      ]}
      filters={[
        // 24.12.2026: Dexter's own staff, or the logins of SMF, MF and franchises
        {
          key: 'org',
          label: 'People',
          options: ['Dexter staff', 'Network'],
          get: (a) => (a.role === 'Franchisee' ? 'Network' : 'Dexter staff'),
          width: 'w-40',
        },
        { key: 'role', label: 'Role', options: ROLE_OPTIONS, get: (a) => String(a.role), width: 'w-48' },
        { key: 'status', label: 'Status', options: ['Active', 'Locked', 'Blocked', 'Disabled'], get: (a) => a.status, width: 'w-36' },
      ]}
      exportName="security-user-accounts"
      onRowClick={(a) => navigate(`${BASE}/${encodeURIComponent(a.id)}`)}
      emptyTitle="No user accounts"
      emptyText="Accounts appear here once people are given a sign-in."
      crisp={{ columnsKey: 'users-access' }}
    />
  )
}

type ApiUser = { userId: string; employeeId?: string; franchiseId?: string }

export function UserRecord() {
  const { id = '' } = useParams()
  const rec = useAccountRecord(id)
  const { acc, devices, sessions, logins, events } = rec
  const perms = usePerms()
  const scopes = scopeStore.use()
  const toast = useToast()
  const [pending, setPending] = useState<AccountAction | null>(null)
  const [oneTime, setOneTime] = useState<string | null>(null)
  const [params] = useSearchParams()
  const tab = params.get('tab') || 'overview'

  if (!acc) {
    if (rec.loading) return <Loading />
    return (
      <>
        <PageHeader title="User not found" breadcrumbs={[{ label: 'Users & access', to: BASE }]} />
        {rec.error && !/not found/i.test(rec.error) ? (
          <ErrorState message={rec.error} onRetry={rec.reload} />
        ) : (
          <EmptyState icon="user" title="No account with this ID" description={`${id} is not in the user list.`} />
        )}
      </>
    )
  }
  const liveCount = sessions.filter((s) => s.status !== 'Terminated').length
  const role = acc.role as Role
  const employeeId = rec.extra?.employeeId
  const meta = pending ? ACCOUNT_ACTION[pending] : null

  return (
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={acc.name}
        breadcrumbs={[{ label: 'Users & access', to: BASE }]}
        meta={
          <>
            <StatusBadge value={acc.status} map={ACCOUNT_TONE} />
            <Badge>{String(acc.role)}</Badge>
          </>
        }
        // 18.12.2026 (option 1): routine fixes first, a divider, then the account-state actions. Colours
        // follow the design system: amber = reset, red = sign out / block / disable, green = unlock / unblock / enable. Same actions, labels and confirm dialogs — only grouping, icons and colour.
        actions={(() => {
          const list = accountActions(acc)
          const routine: AccountAction[] = list.filter((k) => k === 'password' || k === 'mfa' || k === 'logout')
          const state = list.filter((k) => !routine.includes(k))
          const btn = (k: AccountAction) => (
            <Button
              key={k}
              size="sm"
              icon={ACTION_ICON[k]}
              variant={
                k === 'password' || k === 'mfa'
                  ? 'edit-outline'
                  : k === 'block' || k === 'disable' || k === 'logout'
                    ? 'danger-outline'
                    : 'success-outline'
              }
              onClick={() => setPending(k)}
            >
              {BUTTON[k]}
            </Button>
          )
          return (
            <div className="flex flex-wrap items-center gap-2">
              {routine.map(btn)}
              {routine.length && state.length ? <span aria-hidden className="mx-1 h-5 w-px bg-line-strong" /> : null}
              {state.map(btn)}
            </div>
          )
        })()}
      />
      {acc.lockReason ? (
        <Alert tone="warning" className="mb-3">
          Locked {fmtDT(acc.lockedAt)}: {acc.lockReason}
        </Alert>
      ) : null}
      {rec.partError ? <p className="mb-2 text-label text-danger-700">Some data could not be loaded: {rec.partError}</p> : null}
      <Tabs
        param="tab"
        chips
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'rights', label: 'Rights' },
          { value: 'devices', label: 'Devices', count: devices.length },
          { value: 'sessions', label: 'Sessions', count: liveCount },
          { value: 'logins', label: 'Login history', count: logins.length },
          { value: 'events', label: 'Security events', count: events.length },
        ]}
      />
      {/* 18.12.2026 (UI cleanup): one clean look for every tab — crisp cards, white card headers, grey table
          headers like the list pages, no horizontal scrollbar. Content, columns and actions are unchanged. */}
      <div
        className={cx(
          'min-h-0 flex-1',
          ['devices', 'sessions', 'logins', 'events'].includes(tab)
            ? 'flex flex-col [&>section]:min-h-0 [&>section]:flex-1 [&>section]:flex [&>section]:flex-col'
            : 'scrollbar-thin overflow-y-auto pb-1',
          CRISP_SCOPE,
          'space-y-4',
        )}
      >
        <RecordBody
          tab={tab}
          acc={acc}
          role={role}
          employeeId={employeeId}
          extra={rec.extra}
          perms={perms[role] ?? []}
          scope={scopes[role]}
          devices={devices}
          sessions={sessions}
          logins={logins}
          events={events}
          liveCount={liveCount}
          reload={rec.reload}
        />
      </div>

      <ReasonDialog
        open={!!pending}
        title={meta ? `${meta.title}: ${acc.name}` : ''}
        description={meta?.note}
        confirmLabel={meta?.label ?? 'Confirm'}
        tone={meta?.danger ? 'danger' : 'primary'}
        label={meta?.reason ? 'Reason' : null}
        minLength={apiEnabled ? (meta?.minReason ?? 1) : 1}
        onClose={() => setPending(null)}
        onConfirm={(reason) => {
          const k = pending!
          setPending(null)
          void runAccountAction(k, acc, reason, setOneTime).then(rec.reload)
        }}
      />
      <Modal
        open={!!oneTime}
        onClose={() => setOneTime(null)}
        title="One-time default password"
        description={`For ${acc.name}. It will not be shown again.`}
        footer={
          <Button icon="check" onClick={() => setOneTime(null)}>
            Done
          </Button>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-sunken px-3 py-2.5">
            <code className="flex-1 font-mono text-title font-semibold tracking-wide text-ink select-all">{oneTime}</code>
            <Button
              size="sm"
              variant="secondary"
              icon="copy"
              onClick={() =>
                navigator.clipboard?.writeText(oneTime ?? '').then(
                  () => toast.success('Copied'),
                  () => toast.error('Copy failed', 'Select the text instead.'),
                )
              }
            >
              Copy
            </Button>
          </div>
          <Alert tone="warning">
            Share it over a verified channel. The account must change it at the next sign-in, and its sessions were ended.
          </Alert>
        </div>
      </Modal>
    </div>
  )
}

function RecordBody(p: {
  tab: string
  acc: SecurityAccount
  role: Role
  employeeId?: string
  extra: ApiUser | null
  perms: string[]
  scope?: string
  devices: Device[]
  sessions: ActiveSession[]
  logins: LoginEvent[]
  events: { id: string; at: string; actor: string; action: string; detail?: string; ip?: string }[]
  liveCount: number
  reload: () => void
}) {
  const { acc, tab } = p
  if (tab === 'rights') return <RightsTab {...p} />
  if (tab === 'devices') return <DevicesTab devices={p.devices} userName={acc.name} reload={p.reload} />
  if (tab === 'sessions') return <SessionsTab sessions={p.sessions} reload={p.reload} />
  if (tab === 'logins') return <LoginsTab logins={p.logins} accountId={acc.id} />
  if (tab === 'events')
    return (
      <Card className="overflow-hidden">
        <DataTable
          rows={p.events}
          rowKey={(e: { id: string }) => e.id}
          minWidth={760}
          empty={<EmptyState icon="history" title="No security events" description="Admin actions on this account show up here." />}
          columns={[
            { key: 'at', header: 'When', cell: (e: { at: string }) => <span className="whitespace-nowrap text-muted">{fmtDT(e.at)}</span> },
            { key: 'actor', header: 'By', cell: (e: { actor: string }) => <span className="font-medium text-ink">{e.actor}</span> },
            { key: 'action', header: 'Action', cell: (e: { action: string }) => e.action },
            { key: 'detail', header: 'Detail', cell: (e: { detail?: string }) => <span className="text-ink-soft">{e.detail ?? '—'}</span> },
            {
              key: 'ip',
              header: 'IP',
              cell: (e: { ip?: string }) => <span className="font-mono text-caption text-muted">{e.ip || '—'}</span>,
            },
          ]}
        />
      </Card>
    )
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Account" icon="user" />
        <DetailList
          items={[
            { label: 'User ID', value: <span className="tabular-nums">{acc.id}</span> },
            { label: 'Role', value: String(acc.role) },
            { label: 'Email', value: maskEmail(acc.email) },
            { label: 'Mobile', value: maskMobile(acc.mobile) },
            p.extra?.employeeId ? { label: 'Employee ID', value: p.extra.employeeId } : null,
            p.extra?.franchiseId ? { label: 'Franchise ID', value: p.extra.franchiseId } : null,
            { label: 'Status', value: <StatusBadge value={acc.status} map={ACCOUNT_TONE} /> },
            { label: 'Last sign-in', value: fmtDT(acc.lastLoginAt) },
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Sign-in security" icon="lock" />
        <DetailList
          items={[
            { label: 'Failed attempts', value: <span className="tabular-nums">{acc.failedAttempts}</span> },
            acc.lockReason ? { label: 'Locked', value: `${fmtDT(acc.lockedAt)} · ${acc.lockReason}` } : null,
            { label: 'MFA', value: `${acc.mfaMethod} · ${acc.mfaEnrolled ? 'Enrolled' : 'Not enrolled'}` },
            {
              label: 'Password',
              value: acc.mustChangePassword ? (
                <Badge tone="warning">Must change at next sign-in</Badge>
              ) : (
                `Changed ${fmtDT(acc.passwordChangedAt)}`
              ),
            },
            { label: 'Live sessions', value: <span className="tabular-nums">{p.liveCount}</span> },
            {
              label: 'Registered devices',
              value: <span className="tabular-nums">{p.devices.filter((d) => d.status === 'Registered').length}</span>,
            },
          ]}
        />
      </Card>
    </div>
  )
}

function RightsTab(p: { role: Role; perms: string[]; scope?: string; employeeId?: string; acc: SecurityAccount }) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={`Role rights · ${p.role}`}
          description="Global action rights, data scope and Master Data access come from the role"
          icon="key"
          action={
            <LinkButton
              to={`/identity-and-access/access-control?tab=users&user=${encodeURIComponent(p.acc.id)}`}
              size="sm"
              variant="edit-outline"
              icon="externalLink"
            >
              Edit in Access control
            </LinkButton>
          }
        />
        <DetailList
          items={[
            {
              label: 'Action rights',
              value:
                p.role === 'Super Admin' ? (
                  'Every right'
                ) : p.perms.length ? (
                  <span className="flex flex-wrap gap-1">
                    {p.perms.map((a) => (
                      <Badge key={a} tone="brand">
                        {a}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  'None'
                ),
            },
            { label: 'Data scope', value: p.scope ?? '—' },
            { label: 'Master data', value: MASTER_ACCESS[p.role] ?? '—' },
          ]}
        />
      </Card>
      {p.employeeId ? (
        <EmployeeOpsRights employeeId={p.employeeId} />
      ) : (
        <Alert tone="info" title="No Operations overrides for this account">
          Operations roles and per-user overrides are set per employee. This account is not linked to an employee record
          {apiEnabled ? '' : ' (demo mode)'}.
        </Alert>
      )}
    </div>
  )
}

function DevicesTab({ devices, userName, reload }: { devices: Device[]; userName: string; reload: () => void }) {
  const policy = usePolicy()
  const [act, setAct] = useState<{ kind: DeviceAction; d: Device } | null>(null)
  const nameOf = () => userName
  const csv = deviceCsv(nameOf)
  const columns: Col<Device>[] = [
    ...deviceColumns(nameOf)
      .filter((c) => c.key !== 'user')
      .map((c) => ({ ...c, csv: csv[c.key] })),
    // 18.12.2026: the action buttons stay pinned at the right edge, so they are never cut off.
    {
      key: 'act',
      header: '',
      align: 'right',
      className: 'sticky right-0 z-[5] bg-white shadow-[inset_1px_0_0_#dfe5ee] group-hover/row:bg-brand-50',
      headerClassName: 'right-0 z-30 shadow-[inset_1px_0_0_#dfe5ee]',
      cell: (d) => <DeviceButtons d={d} blockRooted={policy.blockRootedDevices} onAct={(kind) => setAct({ kind, d })} />,
    },
  ]
  return (
    <>
      <LocalList
        rows={devices}
        rowKey={(d) => d.id}
        columns={columns}
        search={(d) => `${d.model} ${d.id} ${d.platform} ${d.deviceIdentifier} ${maskedImei(d)} ${d.status}`}
        searchPlaceholder="Search model, ID or identifier"
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: ['Registered', 'Pending Approval', 'Deactivated', 'Rejected'],
            get: (d) => d.status,
            width: 'w-44',
          },
        ]}
        exportName={`devices-${userName.replace(/\W+/g, '-').toLowerCase()}`}
        crisp={{ columnsKey: 'user-devices' }}
        noun={['device', 'devices']}
        minWidth={900}
        emptyIcon="smartphone"
        emptyTitle="No devices"
        emptyText="Mobile app devices this user registers show up here."
      />
      <DeviceDialog act={act} userName={userName} onClose={() => setAct(null)} onDone={reload} />
    </>
  )
}

/** IMEI as displayed (masked, digits only), as on the current Device registry. */
export const maskedImei = (d: Device) => (d.imei ? maskAccount(d.imei.replace(/\D/g, '')) : '—')

export const deviceCsv = (nameOf: (d: Device) => string): Record<string, (d: Device) => string> => ({
  dev: (d) => `${d.model} (${d.id})`,
  user: (d) => nameOf(d),
  pf: (d) => d.platform,
  imei: (d) => maskedImei(d),
  sid: (d) => d.deviceIdentifier,
  att: (d) => d.attestation,
  root: (d) => (d.rooted ? 'Yes' : 'No'),
  st: (d) => d.status,
  seen: (d) => `${fmtDT(d.registeredAt)} / ${fmtDT(d.lastSeenAt)}`,
})

export const sessionCsv: Record<string, (s: ActiveSession) => string> = {
  id: (s) => s.id,
  user: (s) => `${s.name} (${s.accountId}) ${s.role}`,
  dev: (s) => `${s.device} · ${s.browser}`,
  ip: (s) => `${s.ip} ${s.location}`,
  start: (s) => fmtDT(s.startedAt),
  last: (s) => fmtDT(s.lastActiveAt),
  st: (s) => s.status,
}

export const loginCsv: Record<string, (l: LoginEvent) => string> = {
  user: (l) => `${l.name} (${l.accountId})`,
  at: (l) => fmtDT(l.at),
  out: (l) => fmtDT(l.logoutAt),
  ip: (l) => `${l.ip} ${l.location}`,
  dev: (l) => l.device,
  sid: (l) => l.sessionId,
  st: (l) => `${l.status}${l.reason ? ` — ${l.reason}` : ''}`,
}

export function deviceColumns(nameOf: (d: Device) => string) {
  return [
    {
      key: 'dev',
      header: 'Device',
      cell: (d: Device) => (
        <span className="block">
          <span className="block max-w-[16rem] truncate font-medium text-ink" title={d.model}>
            {d.model}
          </span>
          <span className="block font-mono text-caption whitespace-nowrap text-muted">{d.id}</span>
        </span>
      ),
    },
    // 19.12.2026: opens the user's record, as on Sessions, Login history and Alerts
    {
      key: 'user',
      header: 'User',
      cell: (d: Device) => (
        <Link
          to={`/identity-and-access/users-access/${encodeURIComponent(d.accountId)}`}
          className="whitespace-nowrap text-ink hover:text-brand-700"
        >
          {nameOf(d)}
        </Link>
      ),
    },
    { key: 'pf', header: 'Platform', cell: (d: Device) => d.platform },
    { key: 'imei', header: 'IMEI', cell: (d: Device) => <span className="font-mono text-caption whitespace-nowrap">{maskedImei(d)}</span> },
    {
      key: 'sid',
      header: 'Secure identifier',
      cell: (d: Device) => (
        <span className="block max-w-[12rem] truncate font-mono text-caption" title={d.deviceIdentifier}>
          {d.deviceIdentifier}
        </span>
      ),
    },
    { key: 'att', header: 'Attestation', cell: (d: Device) => <StatusBadge value={d.attestation} /> },
    {
      key: 'root',
      header: 'Rooted',
      cell: (d: Device) => (d.rooted ? <Badge tone="danger">Yes</Badge> : <span className="text-muted">No</span>),
    },
    { key: 'st', header: 'Status', cell: (d: Device) => <StatusBadge value={d.status} /> },
    {
      key: 'seen',
      header: 'Registered',
      cell: (d: Device) => (
        <span className="block whitespace-nowrap text-muted">
          {fmtDT(d.registeredAt)}
          <span className="block text-caption">Seen {fmtDT(d.lastSeenAt)}</span>
        </span>
      ),
    },
  ]
}

export function DeviceButtons({ d, blockRooted, onAct }: { d: Device; blockRooted: boolean; onAct: (k: DeviceAction) => void }) {
  if (d.status === 'Pending Approval')
    return (
      <span className="flex justify-end gap-1 whitespace-nowrap">
        <Button
          variant="success-outline"
          size="sm"
          icon="check"
          disabled={d.rooted && blockRooted}
          title={d.rooted ? 'Rooted device: blocked by policy' : undefined}
          onClick={() => onAct('approve')}
        >
          Approve
        </Button>
        <Button size="sm" variant="danger-outline" icon="x" onClick={() => onAct('reject')}>
          Reject
        </Button>
      </span>
    )
  if (d.status === 'Registered')
    return (
      <Button size="sm" variant="danger-outline" icon="power" onClick={() => onAct('deactivate')}>
        Deactivate
      </Button>
    )
  return null
}

export function DeviceDialog({
  act,
  userName,
  onClose,
  onDone,
}: {
  act: { kind: DeviceAction; d: Device } | null
  userName: string
  onClose: () => void
  onDone?: () => void
}) {
  const k = act?.kind
  // device binding on = one device per account; off = several devices are allowed
  const { deviceBinding } = usePolicy()
  return (
    <ReasonDialog
      open={!!act}
      title={
        k === 'approve'
          ? `Approve ${act?.d.model} for ${userName}?`
          : k === 'reject'
            ? 'Reject device change?'
            : `Deactivate ${act?.d.model}?`
      }
      description={
        k === 'approve'
          ? deviceBinding
            ? 'The new device becomes the registered device; the old device is deactivated and the user’s sessions are ended. A Super Admin’s old device is kept.'
            : 'The new device is registered. Several devices are allowed (device binding is off), so the old device stays active.'
          : 'Recorded in the security audit trail.'
      }
      confirmLabel={k === 'approve' ? 'Approve' : k === 'reject' ? 'Reject' : 'Deactivate'}
      tone={k !== 'approve' ? 'danger' : 'primary'}
      label={k === 'approve' ? null : 'Reason'}
      onClose={onClose}
      onConfirm={(reason) => {
        if (act) void runDeviceAction(act.kind, act.d, userName, reason).then(onDone)
        onClose()
      }}
    />
  )
}

function SessionsTab({ sessions, reload }: { sessions: ActiveSession[]; reload: () => void }) {
  const [target, setTarget] = useState<{ kind: 'one' | 'all'; s: ActiveSession } | null>(null)
  const columns: Col<ActiveSession>[] = [
    ...sessionColumns(false).map((c) => ({ ...c, csv: sessionCsv[c.key] })),
    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (s) =>
        s.status === 'Terminated' ? null : (
          <Button size="sm" variant="danger-outline" icon="power" onClick={() => setTarget({ kind: 'one', s })}>
            End session
          </Button>
        ),
    },
  ]
  return (
    <>
      <LocalList
        rows={sessions}
        rowKey={(s) => s.id}
        columns={columns}
        search={(s) => `${s.id} ${s.ip} ${s.location} ${s.device} ${s.browser} ${s.status}`}
        searchPlaceholder="Search session ID, IP or device"
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: [...new Set(sessions.map((s) => String(s.status)))].sort(),
            get: (s) => String(s.status),
            width: 'w-36',
          },
        ]}
        exportName="user-sessions"
        crisp={{ columnsKey: 'user-sessions' }}
        noun={['session', 'sessions']}
        minWidth={860}
        emptyIcon="power"
        emptyTitle="No sessions"
        emptyText="Sign-ins of this user show up here."
      />
      <SessionDialog target={target} onClose={() => setTarget(null)} onDone={reload} />
    </>
  )
}

export function sessionColumns(withUser: boolean) {
  return [
    {
      key: 'id',
      header: 'Session',
      cell: (s: ActiveSession) => <span className="font-mono text-label font-medium whitespace-nowrap text-ink">{s.id}</span>,
    },
    ...(withUser
      ? [
          {
            key: 'user',
            header: 'User',
            cell: (s: ActiveSession) => (
              <Link to={`${BASE}/${encodeURIComponent(s.accountId)}`} className="block hover:text-brand-700">
                <span className="block font-medium whitespace-nowrap text-ink">{s.name}</span>
                <span className="block text-caption whitespace-nowrap text-muted">
                  {s.accountId} · {s.role}
                </span>
              </Link>
            ),
          },
        ]
      : []),
    {
      key: 'dev',
      header: 'System and browser',
      cell: (s: ActiveSession) => (
        <span className="block">
          <span className="block max-w-[14rem] truncate text-ink-soft" title={s.device}>
            {s.device}
          </span>
          <span className="block max-w-[14rem] truncate text-caption text-muted" title={s.browser}>
            {s.browser}
          </span>
        </span>
      ),
    },
    {
      key: 'ip',
      header: 'IP and location',
      cell: (s: ActiveSession) => (
        <span className="block">
          <span className="block font-mono text-label whitespace-nowrap">{s.ip || '—'}</span>
          <span className="block max-w-[14rem] truncate text-caption text-muted" title={s.location}>
            {s.location}
          </span>
        </span>
      ),
    },
    {
      key: 'start',
      header: 'Signed in',
      cell: (s: ActiveSession) => <span className="whitespace-nowrap text-muted">{fmtDT(s.startedAt)}</span>,
    },
    {
      key: 'last',
      header: 'Last active',
      cell: (s: ActiveSession) => <span className="whitespace-nowrap text-muted">{fmtDT(s.lastActiveAt)}</span>,
    },
    { key: 'st', header: 'Status', cell: (s: ActiveSession) => <StatusBadge value={s.status} /> },
  ]
}

export function SessionDialog({
  target,
  onClose,
  onDone,
}: {
  target: { kind: 'one' | 'all'; s: ActiveSession } | null
  onClose: () => void
  onDone?: () => void
}) {
  return (
    <ReasonDialog
      open={!!target}
      title={target?.kind === 'all' ? `End all sessions of ${target.s.name}?` : `End session ${target?.s.id}?`}
      description="The user is signed out on that system immediately and must sign in again."
      confirmLabel="End session"
      tone="danger"
      label="Reason"
      onClose={onClose}
      onConfirm={(reason) => {
        if (target) void endSessions(target.kind, target.s, reason).then(onDone)
        onClose()
      }}
    />
  )
}

const LOGIN_STATUSES = ['Success', 'Failed', 'MFA Failed', 'Locked', 'Blocked']
function LoginsTab({ logins, accountId }: { logins: LoginEvent[]; accountId: string }) {
  const statuses = [...new Set([...LOGIN_STATUSES, ...logins.map((l) => String(l.status))])]
  return (
    <LocalList
      rows={logins}
      rowKey={(l) => l.id}
      columns={loginColumns(false).map((c) => ({ ...c, csv: loginCsv[c.key] }))}
      search={(l) => `${l.ip} ${l.location} ${l.device} ${l.sessionId} ${l.status} ${l.reason ?? ''}`}
      searchPlaceholder="Search IP, location, device or session"
      filters={[{ key: 'status', label: 'Status', options: statuses, get: (l) => String(l.status), width: 'w-36' }]}
      exportName={`login-history-${accountId}`}
      crisp={{ columnsKey: 'user-logins' }}
      noun={['sign-in', 'sign-ins']}
      minWidth={820}
      emptyIcon="history"
      emptyTitle="No sign-ins recorded"
      emptyText="Every sign-in attempt of this user shows up here."
    />
  )
}

export function loginColumns(withUser: boolean) {
  return [
    ...(withUser
      ? [
          {
            key: 'user',
            header: 'User',
            cell: (l: LoginEvent) => (
              <Link to={`${BASE}/${encodeURIComponent(l.accountId)}`} className="block hover:text-brand-700">
                <span className="block font-medium whitespace-nowrap text-ink">{l.name}</span>
                <span className="block text-caption whitespace-nowrap text-muted">{l.accountId}</span>
              </Link>
            ),
          },
        ]
      : []),
    { key: 'at', header: 'Sign-in', cell: (l: LoginEvent) => <span className="whitespace-nowrap">{fmtDT(l.at)}</span> },
    { key: 'out', header: 'Sign-out', cell: (l: LoginEvent) => <span className="whitespace-nowrap text-muted">{fmtDT(l.logoutAt)}</span> },
    {
      key: 'ip',
      header: 'IP and location',
      cell: (l: LoginEvent) => (
        <span className="block">
          <span className="block font-mono text-label whitespace-nowrap">{l.ip || '—'}</span>
          <span className="block max-w-[14rem] truncate text-caption text-muted" title={l.location}>
            {l.location}
          </span>
        </span>
      ),
    },
    {
      key: 'dev',
      header: 'Device',
      cell: (l: LoginEvent) => (
        <span className="block max-w-[14rem] truncate text-ink-soft" title={l.device}>
          {l.device || '—'}
        </span>
      ),
    },
    {
      key: 'sid',
      header: 'Session',
      cell: (l: LoginEvent) => <span className="font-mono text-caption whitespace-nowrap text-muted">{l.sessionId || '—'}</span>,
    },
    {
      key: 'st',
      header: 'Status',
      cell: (l: LoginEvent) => (
        <span className="block whitespace-nowrap">
          <StatusBadge value={l.status} map={LOGIN_TONE} />
          {l.reason ? (
            <span className="mt-0.5 block max-w-[14rem] truncate text-caption text-muted" title={l.reason}>
              {l.reason}
            </span>
          ) : null}
        </span>
      ),
    },
  ]
}
