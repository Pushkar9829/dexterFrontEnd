// UAT 08.12.2026 franchise lifecycle: site lifecycle dashboard (Part 5) + the per-site lifecycle panel on the site record
// (LOI stage, CLF chain, cash loading register, operations handover / takeover). Data: GET /sites/lifecycle, steps-check.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useApi } from '~/lib/useApi'
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { reloadSite } from './actions'
import { Panel } from './lib'

type Cell = 'Done' | 'In Progress' | 'Pending' | 'Locked'
export type LifecycleRow = {
  siteId: string; atmId: string; frId: string; franchiseName: string; state?: string; executive?: string
  status: string; loiStage: string; clfStage: string
  loi: Cell; project: Cell; legal: Cell; settlement: Cell; payout: Cell; clf: Cell; firstTxn: Cell; handover: Cell
  operationsExecutive?: string; handoverAt?: string
  tasks: { open: number; overdue: number; byDept: Record<string, number> }
  docs?: Record<'LOI' | 'Affidavit' | 'Agreement' | 'KYC' | 'PVC', Cell>
  sd?: Cell; apna?: Cell; techLive?: Cell; cashLive?: Cell
  installStatus?: string; installId?: string
  steps?: Record<string, string>
}
const CELLS: { key: keyof LifecycleRow; label: string }[] = [
  { key: 'loi', label: 'LOI' }, { key: 'project', label: 'Project' }, { key: 'legal', label: 'Legal' }, { key: 'settlement', label: 'Settlement' },
  { key: 'payout', label: 'Payout' }, { key: 'clf', label: 'CLF' }, { key: 'firstTxn', label: 'First TXN' }, { key: 'handover', label: 'Handover' },
]
const CELL_TONE: Record<Cell, string> = { Done: 'success', 'In Progress': 'info', Pending: 'warning', Locked: 'neutral' }
const STATUS_TONE: Record<string, string> = { 'Mapping Pending': 'warning', 'Mapping Done': 'info', 'In-Pipeline': 'info', Incomplete: 'danger', Completed: 'success', 'Handed over to Operations': 'violet', 'Under Closure': 'warning', Closed: 'neutral' }
export const CellBadge = ({ c }: { c: Cell }) => <Badge tone={CELL_TONE[c] ?? 'neutral'}>{c === 'Locked' ? '🔒 Locked' : c}</Badge>
export const LifecycleStatus = ({ s }: { s?: string }) => (s ? <Badge tone={STATUS_TONE[s] ?? 'neutral'}>{s}</Badge> : <span className="text-muted">—</span>)

const VIEWS = ['all', 'pending', 'overdue', 'in progress', 'completed', 'handover pending'] as const
const DEPTS = ['Legal', 'Finance', 'Onboarding', 'Operations', 'CRM']

export default function SiteLifecycle() {
  const [q, setQ] = useState('')
  const [view, setView] = useState<string>('all')
  const [dept, setDept] = useState('')
  const [fr, setFr] = useState('')
  const data = useApi(() => get<{ items: LifecycleRow[] }>('/sites/lifecycle', { q: q || undefined, dept: dept || undefined, view: view === 'all' ? undefined : view }), [q, dept, view])
  const all = data.data?.items ?? []
  const frs = useMemo(() => [...new Map(all.map((r) => [r.frId, r.franchiseName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [all])
  const rows = useMemo(() => all.filter((r) => {
    if (fr && r.frId !== fr) return false
    if (dept && !r.tasks.byDept[dept]) return false
    if (view === 'pending') return r.status !== 'Completed' && r.status !== 'Handed over to Operations'
    if (view === 'overdue') return r.tasks.overdue > 0
    if (view === 'in progress') return r.status === 'In-Pipeline'
    if (view === 'completed') return r.status === 'Completed' || r.status === 'Handed over to Operations'
    if (view === 'handover pending') return r.firstTxn === 'Done' && r.handover !== 'Done'
    return true
  }), [all, fr, dept, view])
  const count = (s: string) => all.filter((r) => r.status === s).length

  return (
    <div className="space-y-4 p-4">
      <PageHeader title="Site lifecycle" breadcrumbs={[{ label: 'Site master', to: '/projects/site-master' }, { label: 'Site lifecycle' }]} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        {['Mapping Pending', 'Mapping Done', 'In-Pipeline', 'Incomplete', 'Completed', 'Handed over to Operations'].map((s) => (
          <Card key={s} className="p-3"><div className="text-caption text-muted">{s}</div><div className="text-page font-semibold tabular-nums">{count(s)}</div></Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
          <Field label="Search"><Input value={q} placeholder="Site / ATM ID" onChange={(e: { target: { value: string } }) => setQ(e.target.value)} /></Field>
          <Field label="Franchise"><Select value={fr} onChange={(e: { target: { value: string } }) => setFr(e.target.value)}><option value="">All</option>{frs.map(([id, n]) => <option key={id} value={id}>{n} ({id})</option>)}</Select></Field>
          <Field label="Department (open tasks)"><Select value={dept} onChange={(e: { target: { value: string } }) => setDept(e.target.value)}><option value="">All</option>{DEPTS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
          <Field label="View"><Select value={view} onChange={(e: { target: { value: string } }) => setView(e.target.value)}>{VIEWS.map((v) => <option key={v} value={v}>{v[0]!.toUpperCase() + v.slice(1)}</option>)}</Select></Field>
          <Button size="sm" variant="secondary" icon="download" className="ml-auto" onClick={() => downloadCsv('site-lifecycle', ['Site ID', 'ATM ID', 'Franchise', 'Status', 'LOI stage', 'CLF stage', ...CELLS.map((c) => c.label), 'Open tasks', 'Overdue', 'Operations executive'], rows.map((r) => [r.siteId, r.atmId, r.franchiseName, r.status, r.loiStage, r.clfStage, ...CELLS.map((c) => String(r[c.key])), String(r.tasks.open), String(r.tasks.overdue), r.operationsExecutive ?? '']))}>CSV</Button>
        </div>
        <DataTable
          loading={data.loading}
          rows={rows}
          rowKey={(r: LifecycleRow) => r.siteId}
          minWidth={1300}
          columns={[
            { key: 'site', header: 'Site', cell: (r: LifecycleRow) => <Link to={`/projects/site-master/${encodeURIComponent(r.siteId)}`} className="font-medium text-brand-700 hover:underline">{r.siteId}<span className="block text-caption text-muted">ATM {r.atmId}</span></Link> },
            { key: 'fr', header: 'Franchise', cell: (r: LifecycleRow) => <span className="block max-w-44 truncate" title={r.franchiseName}>{r.franchiseName}</span> },
            { key: 'st', header: 'Status', cell: (r: LifecycleRow) => <LifecycleStatus s={r.status} /> },
            ...CELLS.map((c) => ({ key: c.key, header: c.label, cell: (r: LifecycleRow) => <span title={c.key === 'loi' ? r.loiStage : c.key === 'clf' ? r.clfStage : undefined}><CellBadge c={r[c.key] as Cell} /></span> })),
            { key: 't', header: 'Open tasks', cell: (r: LifecycleRow) => <span className="tabular-nums">{r.tasks.open}{r.tasks.overdue ? <span className="ml-1 text-danger-700">({r.tasks.overdue} overdue)</span> : null}</span> },
          ]}
        />
      </Card>
    </div>
  )
}

const CHECKS: { key: string; label: string }[] = [
  { key: 'siteDetails', label: 'Site details verified' }, { key: 'projectCompletion', label: 'Project completion confirmed' },
  { key: 'firstTxn', label: 'First transaction verified' }, { key: 'clfLimit', label: 'CLF / dynamic limit checked' },
  { key: 'cashRegister', label: 'Cash loading register mapped' }, { key: 'documentsAccounts', label: 'Documents and accounts reviewed' },
]

/** Site record: where the site stands in the A→Z lifecycle, with the Operations actions (cash register, handover). */
export function LifecyclePanel({ siteId, row, onChanged, readOnly = false }: { siteId: string; row: LifecycleRow | null | undefined; onChanged: () => void; readOnly?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [assign, setAssign] = useState<{ name: string; employeeId: string } | null>(null)
  const [take, setTake] = useState<{ checks: Record<string, boolean>; remark: string } | null>(null)
  if (!row) return null
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      await reloadSite(siteId)
      onChanged()
      return true
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action failed')
      return false
    } finally {
      setBusy(false)
    }
  }
  const base = `/sites/${encodeURIComponent(siteId)}`
  const handoverPending = row.firstTxn === 'Done' && row.handover !== 'Done'
  return (
    <Panel title="Site lifecycle" icon="layers" description={`${row.status} · LOI: ${row.loiStage} · CLF: ${row.clfStage}`}
      action={readOnly ? null : <>
        {row.clfStage === 'Dynamic Limit Mapped' ? <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`${base}/cash-register`, {}), 'Mapped in the cash loading register')}>Map cash register</Button> : null}
        {handoverPending ? <Button size="sm" variant="secondary" onClick={() => setAssign({ name: row.operationsExecutive ?? '', employeeId: '' })}>Assign Ops executive</Button> : null}
        {handoverPending ? <Button size="sm" onClick={() => setTake({ checks: {}, remark: '' })}>Confirm takeover</Button> : null}
      </>}>
      {row.project === 'Locked' ? <div className="border-b border-line bg-warning-50 px-4 py-2 text-body text-warning-800">🔒 Project locked – LOI pending. Site installation and TIS start automatically once Legal verifies the signed LOI.</div> : null}
      {handoverPending ? <div className="border-b border-line bg-info-50 px-4 py-2 text-body text-info-800">A new ATM site has started its first transaction and is ready for operations handover.{row.operationsExecutive ? ` Assigned to ${row.operationsExecutive}.` : ''}</div> : null}
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 lg:grid-cols-8">
        {CELLS.map((c) => <div key={c.key}><div className="text-caption text-muted">{c.label}</div><CellBadge c={row[c.key] as Cell} /></div>)}
      </div>
      {row.handover === 'Done' ? <div className="px-4 pb-3 text-body text-muted">Handed over to Operations{row.operationsExecutive ? ` · ${row.operationsExecutive}` : ''}{row.handoverAt ? ` · ${new Date(row.handoverAt).toLocaleDateString('en-IN')}` : ''}</div> : null}
      {assign && !readOnly ? (
        <Modal title="Assign Operations executive" onClose={() => setAssign(null)} footer={<Button loading={busy} disabled={assign.name.trim().length < 2} onClick={async () => (await run(() => post(`${base}/handover/assign`, { name: assign.name.trim(), employeeId: assign.employeeId.trim() || undefined }), 'Operations executive assigned')) && setAssign(null)}>Assign</Button>}>
          <div className="space-y-3">
            <Field label="Name" required><Input value={assign.name} onChange={(e: { target: { value: string } }) => setAssign({ ...assign, name: e.target.value })} /></Field>
            <Field label="Employee ID"><Input value={assign.employeeId} onChange={(e: { target: { value: string } }) => setAssign({ ...assign, employeeId: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
      {take && !readOnly ? (
        <Modal title="Operations takeover" description="Confirm every check. The project is then Closed and Operations owns the site." onClose={() => setTake(null)} footer={<Button loading={busy} disabled={CHECKS.some((c) => !take.checks[c.key])} onClick={async () => (await run(() => post(`${base}/handover/takeover`, { checklist: take.checks, remark: take.remark || undefined }), 'Takeover confirmed — site handed over to Operations')) && setTake(null)}>Confirm takeover</Button>}>
          <div className="space-y-2">
            {CHECKS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-body"><input type="checkbox" checked={!!take.checks[c.key]} onChange={(e) => setTake({ ...take, checks: { ...take.checks, [c.key]: e.target.checked } })} />{c.label}</label>
            ))}
            <Field label="Remark"><Textarea value={take.remark} onChange={(e: { target: { value: string } }) => setTake({ ...take, remark: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
    </Panel>
  )
}
