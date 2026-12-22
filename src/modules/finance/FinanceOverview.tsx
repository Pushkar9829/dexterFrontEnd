import { accessCanChain } from '@/lib/access'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useRole } from '@/lib/rbac'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { usePageSize } from '@/lib/listState'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { FIN_STATUSES, STATUS, errText, inr, statusLabel, statusesOf, type FinStatus } from './lib'
import { GROUP_TITLE, REGISTERS, type Register } from './registers'
import { Strip, StripItem } from '@/ds/Strip'

// Finance hub (spec §8.1 dashboard, §7 approval management, Part 2 PAN groups, §4.6-4.7 CLF limits, §3.6 SD ledger).
// One page, tabs in the URL (?tab=…): reached from the Finance & Accounts overview and the register pages.
type Summary = { modules: Record<string, Record<FinStatus, number>>; pendingApprovals: number }
type Dashboard = { kpis: Record<string, number>; overLimitFranchises: number }
type Approval = {
  register: string
  label: string
  recordId: string
  stage: 'verify' | 'approve'
  siteId?: string
  atmId?: string
  frId?: string
  amount?: number
  createdByName?: string
  verifiedByName?: string
  waitingSince: string
  canAct: boolean
}
type Group = {
  groupId: string
  pan: string
  name: string
  members: string[]
  directorFrIds: string[]
  status: string
  verifiedByName?: string
  verifiedAt?: string
  remarks?: string
}
type GroupDetail = Group & {
  memberDetails: { frId: string; name: string; status?: string }[]
  summary: GroupSummary
  history: { at: string; byName: string; action: string; note?: string }[]
}
type GroupSummary = {
  sd: { required: number; paid: number; refunded: number; pending: number; waiting: number }
  clf: { paid: number; waiting: number }
  gst: { net: number; paid: number; outstanding: number; waiting: number }
  perFranchise: { frId: string; sdPaid: number; clfPaid: number; gstNet: number }[]
}
type Limit = { frId: string; limit: number; utilized: number; available: number; overLimit: boolean; sites: string[] }
type LedgerRow = {
  siteId: string
  atmId?: string
  frId?: string
  franchiseeName?: string
  groupId?: string
  required: number
  received: number
  refunded: number
  pending: number
  waiting: number
  entries: number
}

const KPIS: [string, string, string, 'money' | 'count', string?][] = [
  ['totalSd', 'Total security deposit', 'shield', 'money', '/finance/sd'],
  ['approvedSd', 'Approved SD', 'checkCircle', 'money', '/finance/sd?status=Approved'],
  ['pendingSd', 'Pending SD (required − received)', 'clock', 'money'],
  ['totalClf', 'Approved CLF', 'banknote', 'money', '/finance/clf?status=Approved'],
  ['utilizedClf', 'Utilized CLF', 'wallet', 'money'],
  ['availableClf', 'Available CLF', 'wallet', 'money'],
  ['gstInvoices', 'GST invoices', 'fileText', 'count', '/finance/gst-invoices'],
  ['pendingGstInvoices', 'Pending GST invoices', 'clock', 'count', '/finance/gst-invoices?status=Submitted'],
  ['paymentPending', 'GST payment pending', 'alertTriangle', 'money'],
  ['totalPaid', 'GST paid', 'checkCircle', 'money'],
  ['reconciledInvoices', 'Reconciled invoices', 'listChecks', 'count'],
]

export default function FinanceOverview() {
  const [params] = useSearchParams()
  const tab = params.get('tab') || 'dashboard'
  const sum = useApi(() => get<Summary>('/finance/summary'))
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Finance"
        meta={
          sum.data ? (
            <Badge tone={sum.data.pendingApprovals ? 'warning' : 'neutral'}>{sum.data.pendingApprovals} waiting for approval</Badge>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={sum.reload}>
              Refresh
            </Button>
            <LinkButton variant="brand-outline" size="sm" icon="settings" to="/system-configuration/company-settings">
              Company settings
            </LinkButton>
            <LinkButton variant="brand-outline" size="sm" icon="wallet" to="/finance/payouts">
              Payout management
            </LinkButton>
          </>
        }
      />
      <Tabs
        chips
        className="!mb-0"
        param="tab"
        tabs={[
          { value: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { value: 'approvals', label: 'Approvals', icon: 'checkCircle' },
          { value: 'groups', label: 'PAN groups', icon: 'users' },
          { value: 'limits', label: 'CLF limits', icon: 'banknote' },
          { value: 'ledger', label: 'SD ledger', icon: 'shield' },
        ]}
      />
      <div className="mt-3 flex min-h-0 flex-1 flex-col">
        {tab === 'approvals' ? (
          <Approvals />
        ) : tab === 'groups' ? (
          <Groups />
        ) : tab === 'limits' ? (
          <Limits />
        ) : tab === 'ledger' ? (
          <Ledger />
        ) : (
          <DashboardTab sum={sum} />
        )}
      </div>
    </div>
  )
}

function DashboardTab({ sum }: { sum: ReturnType<typeof useApi<Summary>> }) {
  const navigate = useNavigate()
  const dash = useApi(() => get<Dashboard>('/finance/dashboard'))
  const counts = (r: Register) => sum.data?.modules[r.key]
  const total = (r: Register) => FIN_STATUSES.reduce((a, s) => a + (counts(r)?.[s] ?? 0), 0)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {dash.error ? (
        <Alert tone="error" className="shrink-0 !py-1.5">
          {dash.error}
        </Alert>
      ) : null}
      {/* the finance figures: one slim strip (wraps to a second line rather than scrolling) */}
      <Strip wrap>
        {KPIS.map(([k, label, , kind, to]) => (
          <StripItem
            key={k}
            label={label}
            to={to}
            value={dash.data ? (kind === 'money' ? inr(dash.data.kpis[k] ?? 0) : String(dash.data.kpis[k] ?? 0)) : dash.loading ? '…' : '—'}
          />
        ))}
        {dash.data?.overLimitFranchises ? (
          <StripItem label="Franchises over CLF limit" to="/finance?tab=limits" value={String(dash.data.overLimitFranchises)} warn />
        ) : null}
      </Strip>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {sum.error && !sum.data ? (
          <ErrorState message={sum.error} onRetry={sum.reload} />
        ) : (
          <DataTable
            loading={sum.loading && !sum.data}
            rows={REGISTERS}
            rowKey={(r: Register) => r.key}
            onRowClick={(r: Register) => navigate(r.list)}
            minWidth={900}
            columns={[
              {
                key: 'name',
                header: 'Register',
                cell: (r: Register) => (
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Icon name={r.icon} size={15} className="text-muted" />
                    <span className="block">
                      <span className="block font-medium text-ink">{r.title}</span>
                      <span className="block text-caption text-muted">{r.group ? GROUP_TITLE[r.group] : 'Finance'}</span>
                    </span>
                  </span>
                ),
              },
              ...FIN_STATUSES.map((s) => ({
                key: s,
                header: s === 'Submitted' ? 'Waiting / at Finance' : STATUS[s].label,
                align: 'right' as const,
                cell: (r: Register) => {
                  if (!statusesOf(r.key).includes(s)) return <span className="text-subtle">–</span>
                  const n = counts(r)?.[s] ?? 0
                  return n ? (
                    <button
                      type="button"
                      className="tabular-nums hover:underline"
                      title={statusLabel(s, r.key)}
                      onClick={(e) => (e.stopPropagation(), navigate(`${r.list}?status=${s}`))}
                    >
                      {s === 'Submitted' || s === 'Verified' ? <Badge tone="warning">{n}</Badge> : n}
                    </button>
                  ) : (
                    <span className="text-subtle">0</span>
                  )
                },
              })),
              {
                key: 'total',
                header: 'Total',
                align: 'right' as const,
                cell: (r: Register) => <span className="font-medium tabular-nums">{total(r)}</span>,
              },
              {
                key: 'go',
                header: '',
                align: 'right' as const,
                cell: () => <Icon name="chevronRight" size={14} className="text-subtle" />,
              },
            ]}
          />
        )}
      </Card>
    </div>
  )
}

const LIST_PATH: Record<string, string> = {
  'security-deposits': '/finance/sd',
  clf: '/finance/clf',
  'gst-invoices': '/finance/gst-invoices',
}

function Approvals() {
  const navigate = useNavigate()
  const [stage, setStage] = useState<'' | 'verify' | 'approve'>('')
  const q = useApi(() => get<{ items: Approval[]; atFinance: number; atAdmin: number }>('/finance/approvals'))
  const rows = (q.data?.items ?? []).filter((i) => !stage || i.stage === stage)
  return (
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <ListBar
        count={q.data ? rows.length : null}
        noun={['record', 'records']}
        note="Finance verifies, then an Admin gives the final approval"
        hint="Security deposits, CLF and GST invoices: Finance verifies, then an Admin gives the final approval. Maker, verifier and approver are different people."
        view={
          <Select
            className="w-56! shrink-0"
            value={stage}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStage(e.target.value as '' | 'verify' | 'approve')}
            aria-label="Waiting for"
          >
            <option value="">All{q.data ? ` (${q.data.items.length})` : ''}</option>
            <option value="verify">Pending at Finance{q.data ? ` (${q.data.atFinance})` : ''}</option>
            <option value="approve">Pending at Admin{q.data ? ` (${q.data.atAdmin})` : ''}</option>
          </Select>
        }
      />
      {q.error ? (
        <ErrorState message={q.error} onRetry={q.reload} />
      ) : (
        <PagedTable
          loading={q.loading && !q.data}
          rows={rows}
          rowKey={(r: Approval) => `${r.register}:${r.recordId}`}
          onRowClick={(r: Approval) => navigate(`${LIST_PATH[r.register] ?? '/finance'}/${encodeURIComponent(r.recordId)}`)}
          minWidth={900}
          empty={
            <EmptyState
              icon="checkCircle"
              title="Nothing waiting"
              description="No security deposit, CLF or GST invoice is waiting for a decision."
            />
          }
          columns={[
            {
              key: 'rec',
              header: 'Record',
              cell: (r: Approval) => <span className="font-medium whitespace-nowrap text-ink">{r.recordId}</span>,
            },
            { key: 'reg', header: 'Register', cell: (r: Approval) => <span className="whitespace-nowrap">{r.label}</span> },
            {
              key: 'stage',
              header: 'Waiting for',
              cell: (r: Approval) => (
                <Badge tone={r.stage === 'verify' ? 'warning' : 'info'}>
                  {r.stage === 'verify' ? 'Finance verification' : 'Admin approval'}
                </Badge>
              ),
            },
            {
              key: 'site',
              header: 'ATM / site',
              cell: (r: Approval) => <span className="whitespace-nowrap">{r.atmId ?? r.siteId ?? '—'}</span>,
            },
            { key: 'fr', header: 'Franchise', cell: (r: Approval) => <span className="whitespace-nowrap">{r.frId ?? '—'}</span> },
            {
              key: 'amt',
              header: 'Amount',
              align: 'right' as const,
              cell: (r: Approval) => <span className="whitespace-nowrap tabular-nums">{inr(r.amount)}</span>,
            },
            {
              key: 'by',
              header: 'Made / verified by',
              cell: (r: Approval) => {
                const t = [r.createdByName, r.verifiedByName].filter(Boolean).join(' → ')
                return (
                  <span className="block max-w-56 truncate" title={t}>
                    {t}
                  </span>
                )
              },
            },
            {
              key: 'since',
              header: 'Waiting since',
              cell: (r: Approval) => <span className="whitespace-nowrap">{fmtDateTime(r.waitingSince)}</span>,
            },
            {
              key: 'me',
              header: '',
              align: 'right' as const,
              cell: (r: Approval) =>
                r.canAct ? (
                  <Badge tone="success">You can act</Badge>
                ) : (
                  <span className="text-caption whitespace-nowrap text-muted">Someone else</span>
                ),
            },
          ]}
        />
      )}
    </Card>
  )
}

function Groups() {
  const toast = useToast()
  const allow = useCanIn('Finance')
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const list = useApi(() => get<{ items: Group[]; counts: Record<string, number> }>('/finance/groups', status ? { status } : {}), [status])
  const [busy, setBusy] = useState(false)
  const rebuild = async () => {
    setBusy(true)
    try {
      const r = await post<{ created: number; changed: number }>('/finance/groups/rebuild', {})
      toast.success('Groups updated from franchise PANs', `${r.created} new, ${r.changed} changed — they wait for verification`)
      list.reload()
    } catch (e) {
      toast.error('Could not rebuild the groups', errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
      <CardHeader
        title="PAN groups"
        description="Franchises sharing one PAN form a group. New or changed groupings wait for manual verification."
        icon="users"
      />
      <ListBar
        className="border-t"
        count={list.data?.items.length ?? null}
        noun={['group', 'groups']}
        view={
          <Select
            className="w-52 shrink-0"
            value={status}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(e.target.value)}
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {['Pending verification', 'Verified', 'Rejected'].map((s) => (
              <option key={s} value={s}>
                {s}
                {list.data ? ` (${list.data.counts[s] ?? 0})` : ''}
              </option>
            ))}
          </Select>
        }
      >
        {allow('Edit') ? (
          <Button className="shrink-0" size="sm" variant="secondary" icon="refresh" loading={busy} onClick={rebuild}>
            Rebuild from PANs
          </Button>
        ) : null}
      </ListBar>
      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : (
        <PagedTable
          loading={list.loading && !list.data}
          rows={list.data?.items ?? []}
          rowKey={(g: Group) => g.groupId}
          onRowClick={(g: Group) => setOpen(g.groupId)}
          minWidth={760}
          empty={
            <EmptyState
              icon="users"
              title="No franchise groups"
              description="Rebuild from PANs to propose groups from the franchise master."
            />
          }
          columns={[
            {
              key: 'id',
              header: 'Group ID',
              cell: (g: Group) => <span className="font-medium whitespace-nowrap text-ink">{g.groupId}</span>,
            },
            {
              key: 'name',
              header: 'Group',
              cell: (g: Group) => (
                <span className="block max-w-64 truncate" title={g.name}>
                  {g.name}
                </span>
              ),
            },
            { key: 'pan', header: 'PAN', cell: (g: Group) => <span className="font-mono text-label whitespace-nowrap">{g.pan}</span> },
            { key: 'n', header: 'Franchises', align: 'right' as const, cell: (g: Group) => g.members.length },
            { key: 'dir', header: 'Director', cell: (g: Group) => g.directorFrIds.join(', ') || '—' },
            { key: 'st', header: 'Status', cell: (g: Group) => <StatusBadge value={g.status} /> },
          ]}
        />
      )}
      {open ? <GroupModal id={open} onClose={() => setOpen(null)} onChanged={list.reload} /> : null}
    </Card>
  )
}

function GroupModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const allow = useCanIn('Finance')
  const g = useApi(() => get<GroupDetail>(`/finance/groups/${encodeURIComponent(id)}`), [id])
  const [decision, setDecision] = useState<'Verified' | 'Rejected'>('Verified')
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const decide = async () => {
    setBusy(true)
    try {
      await post(`/finance/groups/${encodeURIComponent(id)}/verify`, { decision, remarks: remarks.trim() || undefined })
      toast.success(`Group ${id} ${decision.toLowerCase()}`)
      onChanged()
      g.reload()
    } catch (e) {
      toast.error('Could not save the decision', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const d = g.data
  return (
    <Modal open onClose={onClose} title={`Franchise group ${id}`} description={d ? `${d.name} · PAN ${d.pan}` : undefined} size="lg">
      {g.error ? <ErrorState message={g.error} onRetry={g.reload} /> : null}
      {d ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader title="Security deposit" tone="neutral" />
              <DetailList
                items={[
                  { label: 'Required', value: inr(d.summary.sd.required) },
                  { label: 'Received', value: inr(d.summary.sd.paid) },
                  { label: 'Refunded', value: inr(d.summary.sd.refunded) },
                  { label: 'Pending', value: inr(d.summary.sd.pending) },
                ]}
              />
            </Card>
            <Card>
              <CardHeader title="CLF" tone="neutral" />
              <DetailList
                items={[
                  { label: 'Approved', value: inr(d.summary.clf.paid) },
                  { label: 'Waiting', value: String(d.summary.clf.waiting) },
                ]}
              />
            </Card>
            <Card>
              <CardHeader title="GST" tone="neutral" />
              <DetailList
                items={[
                  { label: 'Net invoiced', value: inr(d.summary.gst.net) },
                  { label: 'Paid', value: inr(d.summary.gst.paid) },
                  { label: 'Outstanding', value: inr(d.summary.gst.outstanding) },
                ]}
              />
            </Card>
          </div>
          <DataTable
            rows={d.memberDetails.map((m) => ({
              ...m,
              ...(d.summary.perFranchise.find((p) => p.frId === m.frId) ?? { sdPaid: 0, clfPaid: 0, gstNet: 0 }),
            }))}
            rowKey={(m: { frId: string }) => m.frId}
            columns={[
              {
                key: 'fr',
                header: 'Franchise',
                cell: (m: { frId: string; name: string }) =>
                  `${m.name} (${m.frId})${d.directorFrIds.includes(m.frId) ? ' · Director' : ''}`,
              },
              { key: 'sd', header: 'SD received', align: 'right' as const, cell: (m: { sdPaid: number }) => inr(m.sdPaid) },
              { key: 'clf', header: 'CLF approved', align: 'right' as const, cell: (m: { clfPaid: number }) => inr(m.clfPaid) },
              { key: 'gst', header: 'GST net', align: 'right' as const, cell: (m: { gstNet: number }) => inr(m.gstNet) },
            ]}
          />
          {d.status !== 'Verified' && accessCanChain('finance.groups.verification', 'Verify', () => allow('Approve')) ? (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3">
              <Field label="Decision" htmlFor="grp-dec">
                <Select
                  id="grp-dec"
                  value={decision}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDecision(e.target.value as 'Verified' | 'Rejected')}
                >
                  <option>Verified</option>
                  <option>Rejected</option>
                </Select>
              </Field>
              <Field label="Remarks" hint={decision === 'Rejected' ? 'Required' : 'Optional'} htmlFor="grp-rem" className="min-w-64 flex-1">
                <Textarea
                  id="grp-rem"
                  rows={1}
                  maxLength={500}
                  value={remarks}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(e.target.value)}
                />
              </Field>
              <Button icon="check" loading={busy} disabled={decision === 'Rejected' && !remarks.trim()} onClick={decide}>
                Save decision
              </Button>
            </div>
          ) : d.status === 'Verified' ? (
            <p className="text-label text-muted">
              Verified{d.verifiedByName ? ` by ${d.verifiedByName}` : ''}
              {d.verifiedAt ? ` on ${fmtDateTime(d.verifiedAt)}` : ''}.
            </p>
          ) : null}
          {d.history?.length ? (
            <ul className="space-y-1 text-label text-muted">
              {d.history.slice(-6).map((h, i) => (
                <li key={i}>
                  {fmtDateTime(h.at)} · {h.byName} · {h.action}
                  {h.note ? ` — ${h.note}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

function Limits() {
  const toast = useToast()
  const role = useRole()
  const allow = useCanIn('Finance')
  const q = useApi(() => get<{ items: Limit[]; overLimit: number }>('/finance/clf-limits'))
  const [log, setLog] = useState<string | null>(null)
  const logQ = useApi(
    () =>
      log
        ? get<{ items: { at: string; oldLimit: number; newLimit: number; reason: string; ref?: string; byName: string }[] }>(
            `/finance/clf-limits/${encodeURIComponent(log)}/log`,
          )
        : Promise.resolve({ items: [] }),
    [log],
  )
  const check = async () => {
    try {
      const r = await post<{ overLimit: number }>('/finance/clf-limits/check', {})
      toast.success(r.overLimit ? `${r.overLimit} over-limit alert(s) raised to Finance` : 'No franchise is over its CLF limit')
    } catch (e) {
      toast.error('Could not run the check', errText(e))
    }
  }
  return (
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <span
          className="min-w-0 flex-1 truncate text-label text-muted"
          title="Self Funding sites: limit = approved CLF; utilized = cash loading in progress (not yet approved). Kept apart from the ATM's physical cash balance. Every change is logged."
        >
          Self Funding sites: limit = approved CLF; utilized = cash loading in progress (not yet approved). Kept apart from the ATM's
          physical cash balance. Every change is logged.
        </span>
        {q.data?.overLimit ? <Badge tone="warning">{q.data.overLimit} over limit</Badge> : null}
        {allow('Approve') && role !== 'Franchisee' ? (
          <Button className="shrink-0" size="sm" variant="secondary" icon="alertTriangle" onClick={check}>
            Raise over-limit alerts
          </Button>
        ) : null}
      </div>
      {q.error ? (
        <ErrorState message={q.error} onRetry={q.reload} />
      ) : (
        <PagedTable
          loading={q.loading && !q.data}
          rows={q.data?.items ?? []}
          rowKey={(l: Limit) => l.frId}
          onRowClick={(l: Limit) => setLog(l.frId)}
          minWidth={720}
          empty={
            <EmptyState icon="banknote" title="No Self Funding sites" description="Limits apply to franchises with Self Funding sites." />
          }
          columns={[
            {
              key: 'fr',
              header: 'Franchise',
              cell: (l: Limit) => <span className="font-medium whitespace-nowrap text-ink">{l.frId}</span>,
            },
            { key: 'sites', header: 'Self Funding sites', align: 'right' as const, cell: (l: Limit) => l.sites.length },
            {
              key: 'lim',
              header: 'Limit (approved CLF)',
              align: 'right' as const,
              cell: (l: Limit) => <span className="whitespace-nowrap tabular-nums">{inr(l.limit)}</span>,
            },
            {
              key: 'use',
              header: 'Utilized',
              align: 'right' as const,
              cell: (l: Limit) => <span className="whitespace-nowrap tabular-nums">{inr(l.utilized)}</span>,
            },
            {
              key: 'av',
              header: 'Available',
              align: 'right' as const,
              cell: (l: Limit) => <span className="whitespace-nowrap tabular-nums">{inr(l.available)}</span>,
            },
            {
              key: 'st',
              header: '',
              cell: (l: Limit) => (l.overLimit ? <Badge tone="danger">Over limit</Badge> : <Badge tone="success">Within limit</Badge>),
            },
          ]}
        />
      )}
      <Modal
        open={!!log}
        onClose={() => setLog(null)}
        title={`Limit changes · ${log ?? ''}`}
        description="Old and new limit on every CLF approval or correction."
      >
        <PagedTable
          loading={logQ.loading}
          rows={logQ.data?.items ?? []}
          rowKey={(r: { at: string }) => r.at}
          empty={<p className="p-3 text-body text-muted">No changes logged yet.</p>}
          columns={[
            { key: 'at', header: 'When', cell: (r: { at: string }) => fmtDateTime(r.at) },
            {
              key: 'ch',
              header: 'Old → new',
              cell: (r: { oldLimit: number; newLimit: number }) => `${inr(r.oldLimit)} → ${inr(r.newLimit)}`,
            },
            { key: 'why', header: 'Reason', cell: (r: { reason: string; ref?: string }) => `${r.reason}${r.ref ? ` (${r.ref})` : ''}` },
            { key: 'by', header: 'By', cell: (r: { byName: string }) => r.byName },
          ]}
        />
      </Modal>
    </Card>
  )
}

function Ledger() {
  const navigate = useNavigate()
  const q = useApi(() => get<{ kpis: Record<string, number>; sites: LedgerRow[] }>('/finance/security-deposits/ledger/summary'))
  const k = q.data?.kpis
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Strip>
        <StripItem label="Required SD" value={k ? inr(k.required) : q.loading ? '…' : '—'} />
        <StripItem label="Received (approved)" value={k ? inr(k.received) : '—'} />
        <StripItem label="Pending balance" value={k ? inr(k.pending) : '—'} warn={!!k?.pending} />
        <StripItem
          label="Pending at Finance / Admin"
          value={k ? `${k.pendingAtFinance} / ${k.pendingAtAdmin}` : '—'}
          warn={!!(k?.pendingAtFinance || k?.pendingAtAdmin)}
        />
        <StripItem label="Refunds waiting" value={k ? String(k.refundsWaiting) : '—'} warn={!!k?.refundsWaiting} />
      </Strip>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {q.error ? (
          <ErrorState message={q.error} onRetry={q.reload} />
        ) : (
          <PagedTable
            loading={q.loading && !q.data}
            rows={q.data?.sites ?? []}
            rowKey={(r: LedgerRow) => r.siteId}
            onRowClick={(r: LedgerRow) => navigate(`/finance/security-deposits?siteId=${encodeURIComponent(r.siteId)}`)}
            minWidth={900}
            columns={[
              {
                key: 'site',
                header: 'Site / ATM',
                cell: (r: LedgerRow) => <span className="whitespace-nowrap">{`${r.siteId}${r.atmId ? ` · ${r.atmId}` : ''}`}</span>,
              },
              {
                key: 'fr',
                header: 'Franchise',
                cell: (r: LedgerRow) => (
                  <span className="block max-w-56 truncate" title={r.franchiseeName ?? r.frId}>
                    {r.franchiseeName ?? r.frId ?? '—'}
                  </span>
                ),
              },
              { key: 'grp', header: 'Group', cell: (r: LedgerRow) => <span className="whitespace-nowrap">{r.groupId ?? '—'}</span> },
              {
                key: 'req',
                header: 'Required',
                align: 'right' as const,
                cell: (r: LedgerRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.required)}</span>,
              },
              {
                key: 'rec',
                header: 'Received',
                align: 'right' as const,
                cell: (r: LedgerRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.received)}</span>,
              },
              {
                key: 'ref',
                header: 'Refunded',
                align: 'right' as const,
                cell: (r: LedgerRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.refunded)}</span>,
              },
              {
                key: 'pen',
                header: 'Pending',
                align: 'right' as const,
                cell: (r: LedgerRow) =>
                  r.pending ? <Badge tone="warning">{inr(r.pending)}</Badge> : <span className="text-subtle">{inr(0)}</span>,
              },
              {
                key: 'wait',
                header: 'Awaiting approval',
                align: 'right' as const,
                cell: (r: LedgerRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.waiting)}</span>,
              },
              { key: 'n', header: 'Entries', align: 'right' as const, cell: (r: LedgerRow) => r.entries },
            ]}
          />
        )}
      </Card>
    </div>
  )
}

/** DataTable + client-side pages (the tab lists can grow past a screen; same pager as the register lists). */
function PagedTable<T>(props: React.ComponentProps<typeof DataTable> & { rows: T[] }) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = usePageSize(25)
  const total = props.rows.length
  const last = Math.max(1, Math.ceil(total / limit))
  const p = Math.min(page, last)
  return (
    <>
      <DataTable {...props} rows={props.rows.slice((p - 1) * limit, p * limit)} />
      {total > 0 ? (
        <Pagination
          page={p}
          limit={limit}
          total={total}
          onPage={(n: number) => setPage(n)}
          onLimit={(n: number) => (setLimit(n), setPage(1))}
        />
      ) : null}
    </>
  )
}
