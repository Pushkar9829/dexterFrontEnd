import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useRole } from '@/lib/rbac'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Field, LinkButton, Modal, PageHeader, Select, StatCard, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { fmtDateTime } from '~/lib/dates'
import { FIN_STATUSES, STATUS, errText, inr, statusLabel, statusesOf, type FinStatus } from './lib'
import { GROUP_TITLE, REGISTERS, type Register } from './registers'

// Finance hub (spec §8.1 dashboard, §7 approval management, Part 2 PAN groups, §4.6-4.7 CLF limits, §3.6 SD ledger).
// One page, tabs in the URL (?tab=…): reached from the Finance & Accounts overview and the register pages.
type Summary = { modules: Record<string, Record<FinStatus, number>>; pendingApprovals: number }
type Dashboard = { kpis: Record<string, number>; overLimitFranchises: number }
type Approval = { register: string; label: string; recordId: string; stage: 'verify' | 'approve'; siteId?: string; atmId?: string; frId?: string; amount?: number; createdByName?: string; verifiedByName?: string; waitingSince: string; canAct: boolean }
type Group = { groupId: string; pan: string; name: string; members: string[]; directorFrIds: string[]; status: string; verifiedByName?: string; verifiedAt?: string; remarks?: string }
type GroupDetail = Group & { memberDetails: { frId: string; name: string; status?: string }[]; summary: GroupSummary; history: { at: string; byName: string; action: string; note?: string }[] }
type GroupSummary = { sd: { required: number; paid: number; refunded: number; pending: number; waiting: number }; clf: { paid: number; waiting: number }; gst: { net: number; paid: number; outstanding: number; waiting: number }; perFranchise: { frId: string; sdPaid: number; clfPaid: number; gstNet: number }[] }
type Limit = { frId: string; limit: number; utilized: number; available: number; overLimit: boolean; sites: string[] }
type LedgerRow = { siteId: string; atmId?: string; frId?: string; franchiseeName?: string; groupId?: string; required: number; received: number; refunded: number; pending: number; waiting: number; entries: number }

const KPIS: [string, string, string, 'money' | 'count', string?][] = [
  ['totalSd', 'Total security deposit', 'shield', 'money', '/finance/security-deposits'],
  ['approvedSd', 'Approved SD', 'checkCircle', 'money', '/finance/security-deposits?status=Approved'],
  ['pendingSd', 'Pending SD (required − received)', 'clock', 'money'],
  ['totalClf', 'Approved CLF', 'banknote', 'money', '/finance/clf?status=Approved'],
  ['utilizedClf', 'Utilized CLF', 'wallet', 'money'],
  ['availableClf', 'Available CLF', 'wallet', 'money'],
  ['gstInvoices', 'GST invoices', 'fileText', 'count', '/finance/gst'],
  ['pendingGstInvoices', 'Pending GST invoices', 'clock', 'count', '/finance/gst?status=Submitted'],
  ['paymentPending', 'GST payment pending', 'alertTriangle', 'money'],
  ['totalPaid', 'GST paid', 'checkCircle', 'money'],
  ['reconciledInvoices', 'Reconciled invoices', 'listChecks', 'count'],
]

export default function FinanceOverview() {
  const [params] = useSearchParams()
  const tab = params.get('tab') || 'dashboard'
  const sum = useApi(() => get<Summary>('/finance/summary'))
  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Finance"
        meta={sum.data ? <Badge tone={sum.data.pendingApprovals ? 'warning' : 'neutral'}>{sum.data.pendingApprovals} waiting for approval</Badge> : null}
        singleLine
        actions={
          <>
            <Button variant="ghost" size="sm" icon="refresh" onClick={sum.reload}>
              Refresh
            </Button>
            <LinkButton variant="ghost" size="sm" icon="settings" to="/finance/company-settings">
              Company settings
            </LinkButton>
            <LinkButton variant="secondary" size="sm" icon="wallet" to="/finance/payouts">
              Payout management
            </LinkButton>
          </>
        }
      />
      <Tabs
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
        {tab === 'approvals' ? <Approvals /> : tab === 'groups' ? <Groups /> : tab === 'limits' ? <Limits /> : tab === 'ledger' ? <Ledger /> : <DashboardTab sum={sum} />}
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
      {dash.error ? <Alert tone="error">{dash.error}</Alert> : null}
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {KPIS.map(([k, label, icon, kind, to]) => (
          <StatCard key={k} label={label} icon={icon} to={to} loading={dash.loading && !dash.data} value={dash.data ? (kind === 'money' ? inr(dash.data.kpis[k] ?? 0) : String(dash.data.kpis[k] ?? 0)) : '—'} />
        ))}
        {dash.data?.overLimitFranchises ? <StatCard label="Franchises over CLF limit" icon="alertTriangle" tone="warning" to="/finance?tab=limits" value={String(dash.data.overLimitFranchises)} /> : null}
      </div>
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
                  <span className="flex items-center gap-2">
                    <Icon name={r.icon} size={15} className="text-muted" />
                    <span className="block">
                      <span className="block font-medium text-ink">{r.title}</span>
                      <span className="block text-[11px] text-muted">{r.group ? GROUP_TITLE[r.group] : 'Finance'}</span>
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
                    <button type="button" className="tabular-nums hover:underline" title={statusLabel(s, r.key)} onClick={(e) => (e.stopPropagation(), navigate(`${r.list}?status=${s}`))}>
                      {s === 'Submitted' || s === 'Verified' ? <Badge tone="warning">{n}</Badge> : n}
                    </button>
                  ) : (
                    <span className="text-subtle">0</span>
                  )
                },
              })),
              { key: 'total', header: 'Total', align: 'right' as const, cell: (r: Register) => <span className="font-medium tabular-nums">{total(r)}</span> },
              { key: 'go', header: '', align: 'right' as const, cell: () => <Icon name="chevronRight" size={14} className="text-subtle" /> },
            ]}
          />
        )}
      </Card>
    </div>
  )
}

const LIST_PATH: Record<string, string> = { 'security-deposits': '/finance/security-deposits', clf: '/finance/clf', 'gst-invoices': '/finance/gst' }

function Approvals() {
  const navigate = useNavigate()
  const [stage, setStage] = useState<'' | 'verify' | 'approve'>('')
  const q = useApi(() => get<{ items: Approval[]; atFinance: number; atAdmin: number }>('/finance/approvals'))
  const rows = (q.data?.items ?? []).filter((i) => !stage || i.stage === stage)
  return (
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Tabs
          inline
          value={stage || 'all'}
          onChange={(v: string) => setStage(v === 'all' ? '' : (v as 'verify' | 'approve'))}
          tabs={[
            { value: 'all', label: 'All', count: q.data?.items.length },
            { value: 'verify', label: 'Pending at Finance', count: q.data?.atFinance },
            { value: 'approve', label: 'Pending at Admin', count: q.data?.atAdmin },
          ]}
        />
        <span className="text-[12px] text-muted">Security deposits, CLF and GST invoices: Finance verifies, then an Admin gives the final approval. Maker, verifier and approver are different people.</span>
      </div>
      {q.error ? (
        <ErrorState message={q.error} onRetry={q.reload} />
      ) : (
        <DataTable
          loading={q.loading && !q.data}
          rows={rows}
          rowKey={(r: Approval) => `${r.register}:${r.recordId}`}
          onRowClick={(r: Approval) => navigate(`${LIST_PATH[r.register] ?? '/finance'}/${encodeURIComponent(r.recordId)}`)}
          minWidth={900}
          empty={<EmptyState icon="checkCircle" title="Nothing waiting" description="No security deposit, CLF or GST invoice is waiting for a decision." />}
          columns={[
            { key: 'rec', header: 'Record', cell: (r: Approval) => <span className="font-medium text-ink">{r.recordId}</span> },
            { key: 'reg', header: 'Register', cell: (r: Approval) => r.label },
            { key: 'stage', header: 'Waiting for', cell: (r: Approval) => <Badge tone={r.stage === 'verify' ? 'warning' : 'info'}>{r.stage === 'verify' ? 'Finance verification' : 'Admin approval'}</Badge> },
            { key: 'site', header: 'ATM / site', cell: (r: Approval) => r.atmId ?? r.siteId ?? '—' },
            { key: 'fr', header: 'Franchise', cell: (r: Approval) => r.frId ?? '—' },
            { key: 'amt', header: 'Amount', align: 'right' as const, cell: (r: Approval) => <span className="tabular-nums">{inr(r.amount)}</span> },
            { key: 'by', header: 'Made / verified by', cell: (r: Approval) => [r.createdByName, r.verifiedByName].filter(Boolean).join(' → ') },
            { key: 'since', header: 'Waiting since', cell: (r: Approval) => fmtDateTime(r.waitingSince) },
            { key: 'me', header: '', align: 'right' as const, cell: (r: Approval) => (r.canAct ? <Badge tone="success">You can act</Badge> : <span className="text-[11px] text-muted">Someone else</span>) },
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
    <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Tabs
          inline
          value={status || 'all'}
          onChange={(v: string) => setStatus(v === 'all' ? '' : v)}
          tabs={[
            { value: 'all', label: 'All' },
            { value: 'Pending verification', label: 'Pending verification', count: list.data?.counts['Pending verification'] },
            { value: 'Verified', label: 'Verified', count: list.data?.counts.Verified },
            { value: 'Rejected', label: 'Rejected', count: list.data?.counts.Rejected },
          ]}
        />
        <span className="flex-1 text-[12px] text-muted">Franchises sharing one PAN form a group. New or changed groupings wait for manual verification.</span>
        {allow('Edit') ? (
          <Button size="sm" variant="secondary" icon="refresh" loading={busy} onClick={rebuild}>
            Rebuild from PANs
          </Button>
        ) : null}
      </div>
      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : (
        <DataTable
          loading={list.loading && !list.data}
          rows={list.data?.items ?? []}
          rowKey={(g: Group) => g.groupId}
          onRowClick={(g: Group) => setOpen(g.groupId)}
          minWidth={760}
          empty={<EmptyState icon="users" title="No franchise groups" description="Rebuild from PANs to propose groups from the franchise master." />}
          columns={[
            { key: 'id', header: 'Group ID', cell: (g: Group) => <span className="font-medium text-ink">{g.groupId}</span> },
            { key: 'name', header: 'Group', cell: (g: Group) => g.name },
            { key: 'pan', header: 'PAN', cell: (g: Group) => <span className="font-mono text-[12px]">{g.pan}</span> },
            { key: 'n', header: 'Franchises', align: 'right' as const, cell: (g: Group) => g.members.length },
            { key: 'dir', header: 'Director', cell: (g: Group) => g.directorFrIds.join(', ') || '—' },
            { key: 'st', header: 'Status', cell: (g: Group) => <Badge tone={g.status === 'Verified' ? 'success' : g.status === 'Rejected' ? 'danger' : 'warning'}>{g.status}</Badge> },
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
              <DetailList items={[{ label: 'Required', value: inr(d.summary.sd.required) }, { label: 'Received', value: inr(d.summary.sd.paid) }, { label: 'Refunded', value: inr(d.summary.sd.refunded) }, { label: 'Pending', value: inr(d.summary.sd.pending) }]} />
            </Card>
            <Card>
              <CardHeader title="CLF" tone="neutral" />
              <DetailList items={[{ label: 'Approved', value: inr(d.summary.clf.paid) }, { label: 'Waiting', value: String(d.summary.clf.waiting) }]} />
            </Card>
            <Card>
              <CardHeader title="GST" tone="neutral" />
              <DetailList items={[{ label: 'Net invoiced', value: inr(d.summary.gst.net) }, { label: 'Paid', value: inr(d.summary.gst.paid) }, { label: 'Outstanding', value: inr(d.summary.gst.outstanding) }]} />
            </Card>
          </div>
          <DataTable
            rows={d.memberDetails.map((m) => ({ ...m, ...(d.summary.perFranchise.find((p) => p.frId === m.frId) ?? { sdPaid: 0, clfPaid: 0, gstNet: 0 }) }))}
            rowKey={(m: { frId: string }) => m.frId}
            columns={[
              { key: 'fr', header: 'Franchise', cell: (m: { frId: string; name: string }) => `${m.name} (${m.frId})${d.directorFrIds.includes(m.frId) ? ' · Director' : ''}` },
              { key: 'sd', header: 'SD received', align: 'right' as const, cell: (m: { sdPaid: number }) => inr(m.sdPaid) },
              { key: 'clf', header: 'CLF approved', align: 'right' as const, cell: (m: { clfPaid: number }) => inr(m.clfPaid) },
              { key: 'gst', header: 'GST net', align: 'right' as const, cell: (m: { gstNet: number }) => inr(m.gstNet) },
            ]}
          />
          {d.status !== 'Verified' && allow('Approve') ? (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3">
              <Field label="Decision" htmlFor="grp-dec">
                <Select id="grp-dec" value={decision} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDecision(e.target.value as 'Verified' | 'Rejected')}>
                  <option>Verified</option>
                  <option>Rejected</option>
                </Select>
              </Field>
              <Field label="Remarks" hint={decision === 'Rejected' ? 'Required' : 'Optional'} htmlFor="grp-rem" className="min-w-64 flex-1">
                <Textarea id="grp-rem" rows={1} maxLength={500} value={remarks} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(e.target.value)} />
              </Field>
              <Button icon="check" loading={busy} disabled={decision === 'Rejected' && !remarks.trim()} onClick={decide}>
                Save decision
              </Button>
            </div>
          ) : d.status === 'Verified' ? (
            <p className="text-[12px] text-muted">Verified{d.verifiedByName ? ` by ${d.verifiedByName}` : ''}{d.verifiedAt ? ` on ${fmtDateTime(d.verifiedAt)}` : ''}.</p>
          ) : null}
          {d.history?.length ? (
            <ul className="space-y-1 text-[12px] text-muted">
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
  const logQ = useApi(() => (log ? get<{ items: { at: string; oldLimit: number; newLimit: number; reason: string; ref?: string; byName: string }[] }>(`/finance/clf-limits/${encodeURIComponent(log)}/log`) : Promise.resolve({ items: [] })), [log])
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
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="flex-1 text-[12px] text-muted">Self Funding sites: limit = approved CLF; utilized = cash loading in progress (not yet approved). Kept apart from the ATM's physical cash balance. Every change is logged.</span>
        {q.data?.overLimit ? <Badge tone="warning">{q.data.overLimit} over limit</Badge> : null}
        {allow('Approve') && role !== 'Franchisee' ? (
          <Button size="sm" variant="secondary" icon="alertTriangle" onClick={check}>
            Raise over-limit alerts
          </Button>
        ) : null}
      </div>
      {q.error ? (
        <ErrorState message={q.error} onRetry={q.reload} />
      ) : (
        <DataTable
          loading={q.loading && !q.data}
          rows={q.data?.items ?? []}
          rowKey={(l: Limit) => l.frId}
          onRowClick={(l: Limit) => setLog(l.frId)}
          minWidth={720}
          empty={<EmptyState icon="banknote" title="No Self Funding sites" description="Limits apply to franchises with Self Funding sites." />}
          columns={[
            { key: 'fr', header: 'Franchise', cell: (l: Limit) => <span className="font-medium text-ink">{l.frId}</span> },
            { key: 'sites', header: 'Self Funding sites', align: 'right' as const, cell: (l: Limit) => l.sites.length },
            { key: 'lim', header: 'Limit (approved CLF)', align: 'right' as const, cell: (l: Limit) => inr(l.limit) },
            { key: 'use', header: 'Utilized', align: 'right' as const, cell: (l: Limit) => inr(l.utilized) },
            { key: 'av', header: 'Available', align: 'right' as const, cell: (l: Limit) => inr(l.available) },
            { key: 'st', header: '', cell: (l: Limit) => (l.overLimit ? <Badge tone="danger">Over limit</Badge> : <Badge tone="success">Within limit</Badge>) },
          ]}
        />
      )}
      <Modal open={!!log} onClose={() => setLog(null)} title={`Limit changes · ${log ?? ''}`} description="Old and new limit on every CLF approval or correction.">
        <DataTable
          loading={logQ.loading}
          rows={logQ.data?.items ?? []}
          rowKey={(r: { at: string }) => r.at}
          empty={<p className="p-3 text-[13px] text-muted">No changes logged yet.</p>}
          columns={[
            { key: 'at', header: 'When', cell: (r: { at: string }) => fmtDateTime(r.at) },
            { key: 'ch', header: 'Old → new', cell: (r: { oldLimit: number; newLimit: number }) => `${inr(r.oldLimit)} → ${inr(r.newLimit)}` },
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
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Required SD" icon="shield" loading={q.loading && !q.data} value={k ? inr(k.required) : '—'} />
        <StatCard label="Received (approved)" icon="checkCircle" loading={q.loading && !q.data} value={k ? inr(k.received) : '—'} />
        <StatCard label="Pending balance" icon="clock" tone="warning" loading={q.loading && !q.data} value={k ? inr(k.pending) : '—'} />
        <StatCard label="Pending at Finance / Admin" icon="listChecks" loading={q.loading && !q.data} value={k ? `${k.pendingAtFinance} / ${k.pendingAtAdmin}` : '—'} />
        <StatCard label="Refunds waiting" icon="wallet" loading={q.loading && !q.data} value={k ? String(k.refundsWaiting) : '—'} />
      </div>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {q.error ? (
          <ErrorState message={q.error} onRetry={q.reload} />
        ) : (
          <DataTable
            loading={q.loading && !q.data}
            rows={q.data?.sites ?? []}
            rowKey={(r: LedgerRow) => r.siteId}
            onRowClick={(r: LedgerRow) => navigate(`/finance/security-deposits?siteId=${encodeURIComponent(r.siteId)}`)}
            minWidth={900}
            columns={[
              { key: 'site', header: 'Site / ATM', cell: (r: LedgerRow) => `${r.siteId}${r.atmId ? ` · ${r.atmId}` : ''}` },
              { key: 'fr', header: 'Franchise', cell: (r: LedgerRow) => r.franchiseeName ?? r.frId ?? '—' },
              { key: 'grp', header: 'Group', cell: (r: LedgerRow) => r.groupId ?? '—' },
              { key: 'req', header: 'Required', align: 'right' as const, cell: (r: LedgerRow) => inr(r.required) },
              { key: 'rec', header: 'Received', align: 'right' as const, cell: (r: LedgerRow) => inr(r.received) },
              { key: 'ref', header: 'Refunded', align: 'right' as const, cell: (r: LedgerRow) => inr(r.refunded) },
              { key: 'pen', header: 'Pending', align: 'right' as const, cell: (r: LedgerRow) => (r.pending ? <Badge tone="warning">{inr(r.pending)}</Badge> : <span className="text-subtle">{inr(0)}</span>) },
              { key: 'wait', header: 'Awaiting approval', align: 'right' as const, cell: (r: LedgerRow) => inr(r.waiting) },
              { key: 'n', header: 'Entries', align: 'right' as const, cell: (r: LedgerRow) => r.entries },
            ]}
          />
        )}
      </Card>
    </div>
  )
}
