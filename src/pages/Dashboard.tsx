import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { useRole } from '@/lib/rbac'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Card, CardHeader, DataTable, EmptyState, ErrorState, LinkButton, PageHeader, Skeleton, StatCard } from '@/ds/ui'
import { BarList } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useApi, type Page } from '@/lib/useApi'
import { dueIn, fmtDateTime, greeting, rupees, timeAgo } from '@/lib/dates'
import { screenFor } from '@/lib/modules'
import type { WfTask } from './MyWork'
import { PRIORITY_TONE } from '@/lib/helpers'
import { TIER_SHORT, useRoleLabel } from '@/shell/ShowingSwitch'

type Summary = {
  kpis?: { key: string; title: string; value: number | null; trendPct?: number; caption: string }[]
  approvals?: {
    legal: number
    installations: number
    applications: number
    franchises?: number
    kyc: number
    expenseClaims: number
    broadcasts: number
  }
  tickets?: { name: string; value: number | null }[]
  finance?: { label: string; amountPaise: number | null }[]
  activities?: { at: string; activity: string; module: string; by?: string; status: string }[]
  asOf?: string
  /** SMF / MF in the CRM: the members below it */
  members?: Member[]
  // franchisee shape
  franchise?: { name?: string; tier?: string } | null
  sites?: number
  operational?: number
  legalActionsPending?: number
  installationsInProgress?: number
  unreadBroadcasts?: number
}
type Member = {
  frId: string
  name: string
  tier: string
  status: string
  below: number
  sites: number
  live: number
  cbrToday: number | null
}
type Notice = { id: string; at: string; title: string; details: string; module?: string; read: boolean }

const KPI: Record<string, { icon: string; to: string; tone: string; label?: string }> = {
  approvals: { icon: 'checkCircle', to: '/communication-hub/my-work', tone: 'warning', label: 'Waiting for approval' },
  complaints: { icon: 'message', to: '/operations/complaints', tone: 'brand', label: 'Open complaints' },
  tasks: { icon: 'listChecks', to: '/communication-hub/my-work', tone: 'info', label: 'Active tasks' },
  atms: { icon: 'atm', to: '/projects/site-master', tone: 'teal', label: 'ATM sites' },
  franchises: { icon: 'building', to: '/franchise/master-data', tone: 'violet', label: 'Franchises' },
  users: { icon: 'users', to: '/hrms/employees', tone: 'sky', label: 'Employees' },
}
// Work first, then the network.
const KPI_ORDER = ['approvals', 'complaints', 'tasks', 'atms', 'franchises', 'users']

const APPROVALS: { key: keyof NonNullable<Summary['approvals']>; label: string; to: string }[] = [
  { key: 'legal', label: 'Legal documents', to: '/legal/documents' },
  { key: 'installations', label: 'Site installations', to: '/projects/installation' },
  { key: 'applications', label: 'Franchise applications', to: '/franchise/registrations' },
  { key: 'franchises', label: 'Franchise network approval', to: '/franchise/network-registrations/approvals?tab=Franchises' },
  { key: 'kyc', label: 'KYC', to: '/franchise/kyc' },
  { key: 'expenseClaims', label: 'Expense claims', to: '/hrms/expenses' },
  { key: 'broadcasts', label: 'Announcements', to: '/communication-hub/announcements' },
]
const QUEUE_TO: Record<string, string> = {
  Complaints: '/operations/complaints',
  CBR: '/operations/cbr-register',
  EOD: '/operations/eod',
  'Cash Loading': '/operations/cash-loading-overview',
}

const nf = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'))

export default function Dashboard() {
  const session = getSession()
  const roleLabel = useRoleLabel(useRole())
  const summary = useApi(() => get<Summary>('/dashboard/summary'))
  // Mine first; people without assigned work (e.g. administrators) see the team's most urgent tasks instead.
  const tasks = useApi(async () => {
    try {
      const open = (p: Page<WfTask>) => p.items.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled')
      const mine = await get<Page<WfTask>>('/workflow/tasks', { mine: true, limit: 6, sort: 'dueAt' })
      if (open(mine).length) return { scope: 'mine' as const, items: open(mine) }
      const team = await get<Page<WfTask>>('/workflow/tasks', { status: 'Overdue', limit: 6, sort: 'dueAt' })
      return { scope: 'team' as const, items: open(team) }
    } catch {
      return null
    }
  })
  const notices = useApi(() =>
    get<{ items: Notice[]; unread?: number }>('/dashboard/notices', { limit: 5 }).catch(() => ({ items: [] as Notice[] })),
  )
  const s = summary.data
  const first = (session?.name ?? '').split(' ')[0]

  const openTasks = tasks.data?.items ?? []
  const teamView = tasks.data?.scope === 'team'

  return (
    <>
      <PageHeader
        title={`${greeting()}${first ? `, ${first}` : ''}`}
        meta={<Badge>{roleLabel}</Badge>}
        actions={
          s?.asOf ? (
            <span className="text-xs text-muted">
              Updated {fmtDateTime(s.asOf)}
              <button
                type="button"
                className="ml-2 rounded p-1 text-muted hover:bg-sunken hover:text-ink"
                onClick={summary.reload}
                aria-label="Refresh"
              >
                <Icon name="refresh" size={13} />
              </button>
            </span>
          ) : null
        }
      />

      {summary.error ? (
        <Card className="mb-4">
          <ErrorState message={summary.error} onRetry={summary.reload} />
        </Card>
      ) : null}

      {/* Key numbers: each opens its list */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {s?.kpis
          ? KPI_ORDER.map((k) => s.kpis!.find((x) => x.key === k))
              .filter(Boolean)
              .map((k) => {
                const m = KPI[k!.key]
                const t = k!.trendPct
                // trend vs the previous period (only the users KPI carries one today), as v1's KpiCard trend/up
                const hint = t ? (
                  <>
                    {k!.caption} ·{' '}
                    <span className={t > 0 ? 'font-medium text-success-700' : 'font-medium text-danger-700'}>
                      {t > 0 ? '▲' : '▼'} {Math.abs(t)}% vs last period
                    </span>
                  </>
                ) : (
                  k!.caption
                )
                return (
                  <StatCard
                    key={k!.key}
                    label={m?.label ?? k!.title}
                    value={nf(k!.value)}
                    hint={hint}
                    icon={m?.icon}
                    tone={m?.tone}
                    to={m?.to}
                  />
                )
              })
          : s && !s.kpis
            ? [
                <StatCard
                  key="s"
                  label="My ATM sites"
                  value={nf(s.sites)}
                  hint={`${nf(s.operational)} operational`}
                  icon="atm"
                  tone="teal"
                  to="/projects/site-master"
                />,
                <StatCard
                  key="l"
                  label="Legal actions"
                  value={nf(s.legalActionsPending)}
                  hint="Documents to sign or upload"
                  icon="scale"
                  tone="warning"
                  to="/legal/documents"
                />,
                <StatCard
                  key="i"
                  label="Installations"
                  value={nf(s.installationsInProgress)}
                  hint="In progress"
                  icon="wrench"
                  tone="info"
                  to="/projects/installation"
                />,
                <StatCard
                  key="b"
                  label="Unread announcements"
                  value={nf(s.unreadBroadcasts)}
                  hint="From Dexter India"
                  icon="megaphone"
                  tone="brand"
                  to="/communication-hub/notifications"
                />,
              ]
            : Array.from({ length: 6 }, (_, i) => <StatCard key={i} label="" loading />)}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* My work preview */}
        <Card className="xl:col-span-2">
          <CardHeader
            title={teamView ? 'Overdue across the team' : 'My work'}
            description={teamView ? 'Nothing is assigned to you; these need someone now' : 'Assigned to you, soonest due first'}
            icon="listChecks"
            tone={teamView ? 'danger' : undefined}
            action={
              <LinkButton
                to={teamView ? '/communication-hub/my-work?tab=Overdue&everyone=1' : '/communication-hub/my-work'}
                variant="brand-outline"
                size="sm"
                iconRight="arrowRight"
              >
                Open my work
              </LinkButton>
            }
          />
          {tasks.loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-5 w-full" />
              ))}
            </div>
          ) : tasks.data === null ? (
            <EmptyState
              icon="lock"
              title="Tasks are not part of your role"
              description="Ask an administrator if you should see workflow tasks."
            />
          ) : (
            <DataTable
              minWidth={560}
              rows={openTasks}
              rowKey={(t: WfTask) => t.taskId}
              empty={
                <EmptyState
                  icon="checkCircle"
                  title="Nothing waiting for you"
                  description="New tasks and approvals assigned to you will appear here."
                />
              }
              columns={[
                {
                  key: 'title',
                  header: 'Task',
                  cell: (t: WfTask) => (
                    <Link to={screenFor(t.module)} className="font-medium text-ink hover:text-brand-700">
                      {t.title}
                    </Link>
                  ),
                },
                { key: 'module', header: 'Module', cell: (t: WfTask) => <span className="text-muted">{t.module}</span> },
                {
                  key: 'due',
                  header: 'Due',
                  cell: (t: WfTask) => {
                    if (!t.dueAt) return <span className="text-subtle">—</span>
                    const d = dueIn(t.dueAt)
                    return (
                      <span className={d.overdue ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-ink-soft'}>
                        {d.text}
                      </span>
                    )
                  },
                },
                {
                  key: 'priority',
                  header: 'Priority',
                  cell: (t: WfTask) => <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>,
                },
              ]}
            />
          )}
        </Card>

        {/* Approvals waiting, by type (Dexter's own approvals) */}
        {s?.members ? null : (
          <Card>
            <CardHeader title="Waiting for approval" icon="checkCircle" tone="warning" />
            {s?.approvals ? (
              <ul className="divide-y divide-line">
                {APPROVALS.map((a) => (
                  <li key={a.key}>
                    <Link to={a.to} className="flex items-center justify-between px-4 py-2 text-body hover:bg-canvas">
                      <span className="text-ink-soft">{a.label}</span>
                      <span className="flex items-center gap-2">
                        {(s.approvals![a.key] ?? 0) > 0 ? (
                          <Badge tone="warning">{nf(s.approvals![a.key])}</Badge>
                        ) : (
                          <span className="text-subtle">0</span>
                        )}
                        <Icon name="chevronRight" size={13} className="text-subtle" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : summary.loading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-5 w-full" />
                ))}
              </div>
            ) : (
              <EmptyState icon="checkCircle" title="No approvals for your role" />
            )}
          </Card>
        )}

        {/* An SMF's or MF's own network */}
        {s?.members?.length ? (
          <Card className="xl:col-span-3">
            <CardHeader title="My network" description="Every member below you, with its own members added up" icon="building" />
            <DataTable
              minWidth={760}
              rows={s.members}
              rowKey={(m: Member) => m.frId}
              columns={[
                {
                  key: 'name',
                  header: 'Member',
                  cell: (m: Member) => (
                    <Link to={`/franchise/master-data/${encodeURIComponent(m.frId)}`} className="font-medium text-ink hover:text-brand-700">
                      {m.name}
                    </Link>
                  ),
                },
                { key: 'tier', header: 'Type', cell: (m: Member) => <span className="text-ink-soft">{TIER_SHORT[m.tier] ?? m.tier}</span> },
                {
                  key: 'below',
                  header: 'Members',
                  align: 'right',
                  cell: (m: Member) => <span className="tabular-nums">{nf(m.below)}</span>,
                },
                { key: 'sites', header: 'Sites', align: 'right', cell: (m: Member) => <span className="tabular-nums">{nf(m.sites)}</span> },
                {
                  key: 'cbr',
                  header: 'CBR today',
                  align: 'right',
                  cell: (m: Member) => (
                    <span className="tabular-nums">{m.cbrToday == null ? '—' : `${nf(m.cbrToday)} of ${nf(m.live)}`}</span>
                  ),
                },
                { key: 'status', header: 'Status', cell: (m: Member) => <StatusBadge value={m.status} /> },
              ]}
            />
          </Card>
        ) : null}

        {/* Open work queues */}
        {s?.tickets?.length ? (
          <Card>
            <CardHeader title="Open queues" description="Waiting for action" icon="inbox" />
            <div className="p-4">
              <BarList items={s.tickets.map((t) => ({ label: t.name, value: t.value ?? 0 }))} format={nf} />
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {s.tickets.map((t) => (
                  <Link key={t.name} to={QUEUE_TO[t.name] ?? '/'} className="text-brand-700 hover:text-brand-800">
                    Open {/^[A-Z]{2,}$/.test(t.name) ? t.name : t.name.toLowerCase()}
                  </Link>
                ))}
              </div>
            </div>
          </Card>
        ) : null}

        {/* Money */}
        {s?.finance?.length ? (
          <Card>
            <CardHeader
              title="Money"
              icon="wallet"
              action={
                <LinkButton to="/finance/gst" variant="brand-outline" size="sm" iconRight="arrowRight">
                  View all
                </LinkButton>
              }
            />
            <dl className="divide-y divide-line">
              {s.finance.map((f) => (
                <div key={f.label} className="flex items-center justify-between px-4 py-2.5">
                  <dt className="text-body text-muted">{f.label}</dt>
                  <dd className="text-body font-semibold text-ink tabular-nums">{rupees(f.amountPaise)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}

        {/* Latest notifications */}
        <Card>
          <CardHeader
            title="Notifications"
            icon="bell"
            action={
              <LinkButton to="/communication-hub/notifications" variant="ghost" size="sm" iconRight="arrowRight">
                All
              </LinkButton>
            }
          />
          {notices.loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-5 w-full" />
              ))}
            </div>
          ) : notices.data?.items.length ? (
            <ul className="divide-y divide-line">
              {notices.data.items.map((n) => (
                <li key={n.id} className="flex gap-2.5 px-4 py-2.5">
                  <span
                    className={
                      n.read
                        ? 'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-strong'
                        : 'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500'
                    }
                  />
                  <div className="min-w-0">
                    <p className="truncate text-body text-ink">{n.details}</p>
                    <p className="text-caption text-muted">
                      {n.module ? `${n.module} · ` : ''}
                      {timeAgo(n.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="bell" title="No notifications" description="Approvals, escalations and replies to you will show here." />
          )}
        </Card>

        {/* Recent activity */}
        {s?.activities?.length ? (
          <Card className="xl:col-span-3">
            <CardHeader
              title="Recent activity"
              description="Latest changes across the system"
              icon="history"
              action={
                <LinkButton to="/identity-and-access/audit-log" variant="brand-outline" size="sm" iconRight="arrowRight">
                  View all
                </LinkButton>
              }
            />
            <DataTable
              rows={s.activities.map((a: object, i: number) => ({ ...a, _i: i }))}
              rowKey={(a: { at: string; activity: string; _i: number }) => `${a.at}-${a.activity}-${a._i}`}
              columns={[
                {
                  key: 'at',
                  header: 'When',
                  cell: (a: { at: string }) => <span className="whitespace-nowrap text-muted tabular-nums">{fmtDateTime(a.at)}</span>,
                },
                { key: 'activity', header: 'Activity', cell: (a: { activity: string }) => a.activity },
                { key: 'module', header: 'Module', cell: (a: { module: string }) => <span className="text-ink-soft">{a.module}</span> },
                { key: 'by', header: 'By', cell: (a: { by?: string }) => a.by ?? <span className="text-subtle">—</span> },
                { key: 'status', header: 'Result', cell: (a: { status: string }) => <StatusBadge value={a.status} /> },
              ]}
            />
          </Card>
        ) : null}
      </div>

      {s && !s.kpis && !s.sites && !summary.loading ? (
        <div className="mt-4">
          <Alert tone="info">No sites are linked to your account yet.</Alert>
        </div>
      ) : null}
    </>
  )
}
