// Master Data › Staff / team mapping (v2 of pages/masterdata/hub/StaffMapping). Every franchise is mapped under an SMF,
// an MF, a Team Leader or directly under the company (§8.6). Changes go through a request and approval (Super Admin /
// Admin); old mappings stay in history. API mode: requests are server change requests of type 'staff-remap'
// (POST /franchises/:frId/requests, GET /franchises/change-requests?type=staff-remap, approve / reject at
// /franchises/change-requests/:id — maker-checker; the server applies the remap on approval and keeps the history).
// No backend: requests live in the hub store (local, as in the current app).
import { useCallback, useMemo, useState } from 'react'
import { apiEnabled, get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useFranchises, type Franchise } from '@/data/franchises'
import {
  COMPANY,
  TEAM_LEADERS,
  loadNetwork,
  remapParent,
  networkStore,
  useNetwork,
  useSites,
  type MappingHistory,
  type NetworkNode,
  type ParentKind,
  type ParentRef,
} from '@/data/network'
import { useFrMap, useHubRights } from '../masterdata/hub/hooks'
import { actor, addStaffRequest, decideStaffRequest, useHub, type StaffMapRequest } from '../masterdata/hub/hubStore'
import { clearDraft, getDraft, saveDraft, useDraftRestore } from '../siteMeta'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Button, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { errMsg } from '@/data/bizApi'
import { useApi } from '@/lib/useApi'
import {
  DataTable,
  FilterSelect,
  FormActions,
  HubLoad,
  MiniTable,
  PageShell,
  PickField,
  ReadOnlyNote,
  TableBar,
  Tabs,
  TextAreaField,
  TextField,
  type Col,
  HistoryTab,
} from './kit'
import { Panel } from '@/ds/Panel'
import { fmtDay, todayIso } from '@/lib/format'

type Tab = 'current' | 'request' | 'approvals' | 'history'
const DRAFT = 'staff-mapping'
const kindLabel = (k: ParentKind) => (k === 'Company' ? 'Direct Company' : k)
const ALLOWED: Record<string, ParentKind[]> = {
  Franchise: ['MF', 'Team Leader', 'Company'],
  Master: ['SMF', 'Team Leader', 'Company'],
  'Super Master': ['Company'],
}
const sameParent = (a: ParentRef, b: ParentRef) => a.kind === b.kind && a.id === b.id
const KIND_OPTS = [
  { value: 'SMF', label: 'SMF' },
  { value: 'MF', label: 'MF' },
  { value: 'Team Leader', label: 'Team Leader' },
  { value: 'Company', label: 'Direct Company' },
]
type Ev = { target: { value: string } }

/** Server change request (type 'staff-remap') as the hub's request shape. */
type SrvReq = {
  requestId: string
  frId: string
  fromParent: ParentRef
  toParent: ParentRef
  reason: string
  effectiveDate?: string
  status: 'Pending' | 'Approved' | 'Rejected'
  requestedBy: { name: string }
  requestedAt: string
  decidedBy?: { name: string }
  decidedAt?: string
  remark?: string
}
const toHub = (r: SrvReq): StaffMapRequest => ({
  id: r.requestId,
  frId: r.frId,
  from: r.fromParent,
  to: r.toParent,
  reason: r.reason,
  effectiveDate: r.effectiveDate ?? r.requestedAt.slice(0, 10),
  requestedBy: r.requestedBy.name,
  requestedAt: r.requestedAt,
  status: r.status === 'Pending' ? 'Pending Approval' : r.status,
  decidedBy: r.decidedBy?.name,
  decidedAt: r.decidedAt,
  remark: r.remark,
})

export default function StaffMapping() {
  return (
    <PageShell
      refresh={['network', 'sites']}
      title="Staff / team mapping"
      info="Every franchise is mapped under an SMF, an MF, a Team Leader or directly under the company (§8.6). Changes go through a request and approval; old mappings stay in history."
    >
      <HubLoad which={['network', 'sites']}>
        <Body />
      </HubLoad>
    </PageShell>
  )
}

function Body() {
  const net = useNetwork()
  const hub = useHub()
  const frMap = useFrMap()
  const [tab, setTab] = useState<Tab>('current')
  const [prefill, setPrefill] = useState<string | null>(null)
  const nodes = useMemo(() => Object.values(net.nodes), [net])
  const srv = useApi(
    () =>
      apiEnabled ? get<{ items: SrvReq[] }>('/franchises/change-requests', { type: 'staff-remap', limit: 200 }) : Promise.resolve(null),
    [],
  )
  const requests = useMemo(() => (apiEnabled ? (srv.data?.items ?? []).map(toHub) : hub.staffRequests), [srv.data, hub.staffRequests])
  const pending = useMemo(() => requests.filter((r) => r.status === 'Pending Approval'), [requests])
  const frName = useCallback((id: string) => frMap.get(id)?.name ?? id, [frMap])

  return (
    <>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'current', label: 'Current mapping', count: nodes.length },
          { key: 'request', label: 'Change request' },
          { key: 'approvals', label: 'Mapping approval', count: pending.length },
          { key: 'history', label: 'Mapping history' },
        ]}
      />
      {tab === 'current' ? (
        <Current
          nodes={nodes}
          requests={requests}
          frMap={frMap}
          onChange={(id) => {
            setPrefill(id)
            setTab('request')
          }}
        />
      ) : null}
      {apiEnabled && srv.error ? <p className="mb-3 text-label text-danger-700">Mapping change requests not loaded: {srv.error}</p> : null}
      {tab === 'request' ? (
        <RequestForm key={prefill ?? 'blank'} initialFr={prefill} requests={requests} frName={frName} onRaised={srv.reload} />
      ) : null}
      {tab === 'approvals' ? (
        <Approvals requests={requests} frName={frName} onDecided={srv.reload} loading={apiEnabled && srv.loading && !srv.data} />
      ) : null}
      {tab === 'history' ? <History nodes={nodes} frName={frName} /> : null}
    </>
  )
}

type CurRow = { node: NetworkNode; fr?: Franchise; sites: number; pending?: StaffMapRequest }
function Current({
  nodes,
  requests,
  frMap,
  onChange,
}: {
  nodes: NetworkNode[]
  requests: StaffMapRequest[]
  frMap: Map<string, Franchise>
  onChange: (frId: string) => void
}) {
  const rights = useHubRights()
  const { sites } = useSites()
  const [q, setQ] = useState('')
  const [tier, setTier] = useState('Franchise')
  const [kind, setKind] = useState('all')
  const [approval, setApproval] = useState('all')
  const [hist, setHist] = useState<CurRow | null>(null)
  const all = useMemo<CurRow[]>(() => {
    const siteCount = new Map<string, number>()
    sites.forEach((s) => siteCount.set(s.frId, (siteCount.get(s.frId) ?? 0) + 1))
    const pend = new Map(requests.filter((r) => r.status === 'Pending Approval').map((r) => [r.frId, r]))
    return nodes.map((n) => ({ node: n, fr: frMap.get(n.frId), sites: siteCount.get(n.frId) ?? 0, pending: pend.get(n.frId) }))
  }, [nodes, sites, requests, frMap])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        (tier === 'all' || r.node.tier === tier) &&
        (kind === 'all' || r.node.parent.kind === kind) &&
        (approval === 'all' || (approval === 'pending' ? !!r.pending : !r.pending)) &&
        (!s || `${r.node.frId} ${r.node.code} ${r.fr?.name ?? ''} ${r.node.parent.id} ${r.node.parent.name}`.toLowerCase().includes(s)),
    )
  }, [all, q, tier, kind, approval])
  const cols: Col<CurRow>[] = [
    { key: 'c', header: 'Code', render: (r) => r.node.code },
    {
      key: 'n',
      header: 'Franchise',
      render: (r) => (
        <>
          <div className="font-medium text-ink">{r.fr?.name ?? r.node.frId}</div>
          <div className="text-caption text-muted">{r.node.frId}</div>
        </>
      ),
    },
    { key: 't', header: 'Tier', render: (r) => r.node.tier },
    { key: 's', header: 'Sites', render: (r) => r.sites },
    { key: 'k', header: 'Mapping type', render: (r) => kindLabel(r.node.parent.kind) },
    { key: 'pid', header: 'Current parent ID', render: (r) => r.node.parent.id },
    { key: 'pn', header: 'Parent name', render: (r) => r.node.parent.name },
    { key: 'd', header: 'Mapping date', render: (r) => fmtDay(r.node.history[0]?.at) },
    {
      key: 'p',
      header: 'Previous parent',
      render: (r) => (r.node.history[0]?.from ? `${kindLabel(r.node.history[0].from.kind)} · ${r.node.history[0].from.name}` : '—'),
    },
    {
      key: 'a',
      header: 'Mapping approval',
      render: (r) =>
        r.pending ? (
          <Badge tone="warning">Change pending</Badge>
        ) : r.node.history[0]?.approvedBy ? (
          <Badge tone="success">Approved · {r.node.history[0].approvedBy}</Badge>
        ) : (
          <Badge tone="neutral">Not recorded</Badge>
        ),
    },
    {
      key: 'x',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-1.5">
          <Button size="sm" variant="brand-outline" icon="history" onClick={() => setHist(r)}>
            History
          </Button>
          <Button
            size="sm"
            variant="edit-outline"
            icon="edit"
            disabled={!rights.full || !!r.pending || r.node.tier === 'Super Master'}
            onClick={() => onChange(r.node.frId)}
          >
            Change
          </Button>
        </div>
      ),
    },
  ]
  return (
    <>
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(r) => r.node.frId}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="FR ID, code, name, parent…"
            onDownload={() =>
              downloadCsv(
                'staff-team-mapping',
                [
                  'Code',
                  'FR ID',
                  'Franchise',
                  'Tier',
                  'Sites',
                  'Mapping type',
                  'Parent ID',
                  'Parent name',
                  'Mapping date',
                  'Previous parent',
                  'Approval',
                ],
                rows.map((r) => [
                  r.node.code,
                  r.node.frId,
                  r.fr?.name ?? '',
                  r.node.tier,
                  String(r.sites),
                  kindLabel(r.node.parent.kind),
                  r.node.parent.id,
                  r.node.parent.name,
                  r.node.history[0]?.at.slice(0, 10) ?? '',
                  r.node.history[0]?.from?.name ?? '',
                  r.pending ? 'Change pending' : (r.node.history[0]?.approvedBy ?? ''),
                ]),
              )
            }
          >
            <FilterSelect label="Tier" value={tier} onChange={setTier} options={['Super Master', 'Master', 'Franchise']} />
            <FilterSelect label="Mapping type" value={kind} onChange={setKind} options={KIND_OPTS} />
            <FilterSelect
              label="Approval"
              value={approval}
              onChange={setApproval}
              options={[
                { value: 'pending', label: 'Change pending' },
                { value: 'none', label: 'No pending change' },
              ]}
            />
          </TableBar>
        }
      />
      {hist ? (
        <Modal
          title={`Mapping history — ${hist.fr?.name ?? hist.node.frId}`}
          description={`${hist.node.code} · ${hist.node.tier}`}
          onClose={() => setHist(null)}
          size="2xl"
        >
          <HistoryTable history={hist.node.history} />
        </Modal>
      ) : null}
    </>
  )
}

function HistoryTable({ history }: { history: MappingHistory[] }) {
  if (!history.length) return <p className="text-body text-muted">No mapping history recorded.</p>
  return (
    <MiniTable headers={['Date', 'From', 'To', 'By', 'Approved by', 'Reason']}>
      {history.map((h) => (
        <tr key={h.id}>
          <td className="px-3 py-1.5 whitespace-nowrap">{fmtDay(h.at)}</td>
          <td className="px-3 py-1.5">{h.from ? `${kindLabel(h.from.kind)} · ${h.from.name}` : '—'}</td>
          <td className="px-3 py-1.5">{`${kindLabel(h.to.kind)} · ${h.to.name}`}</td>
          <td className="px-3 py-1.5">{h.by}</td>
          <td className="px-3 py-1.5">{h.approvedBy ?? '—'}</td>
          <td className="px-3 py-1.5">{h.reason}</td>
        </tr>
      ))}
    </MiniTable>
  )
}

function RequestForm({
  initialFr,
  requests,
  frName,
  onRaised,
}: {
  initialFr: string | null
  requests: StaffMapRequest[]
  frName: (id: string) => string
  onRaised: () => void
}) {
  const toast = useToast()
  const rights = useHubRights()
  const frs = useFranchises()
  const net = useNetwork()
  const blank = () => ({ fr: '', kind: '', parentId: '', reason: '', date: todayIso() })
  const [f, setF] = useState<Record<string, string>>(() => (initialFr ? { ...blank(), fr: initialFr } : { ...blank(), ...getDraft(DRAFT) }))
  // API mode: my draft from the server (per user), merged in once it loads.
  useDraftRestore(DRAFT, !initialFr, (d) => setF((x) => ({ ...x, ...d })))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }
  const node = useMemo(() => {
    const k = f.fr.trim().toLowerCase()
    return k ? Object.values(net.nodes).find((n) => n.frId.toLowerCase() === k || n.code.toLowerCase() === k) : undefined
  }, [f.fr, net])
  const smfs = useMemo(() => frs.filter((x) => x.tier === 'Super Master' && x.status === 'Active'), [frs])
  const mfs = useMemo(() => frs.filter((x) => x.tier === 'Master' && x.status === 'Active'), [frs])
  const allowed = node ? ALLOWED[node.tier] : []
  const parentOptions =
    f.kind === 'SMF'
      ? smfs.map((x) => ({ value: x.id, label: `${x.name} · ${x.id}` }))
      : f.kind === 'MF'
        ? mfs.map((x) => ({ value: x.id, label: `${x.name} · ${x.id}` }))
        : f.kind === 'Team Leader'
          ? TEAM_LEADERS.map((t) => ({ value: t.id, label: `${t.name} · ${t.id}` }))
          : []

  const target = (): ParentRef | undefined => {
    if (f.kind === 'Company') return COMPANY
    if (f.kind === 'Team Leader') {
      const t = TEAM_LEADERS.find((x) => x.id === f.parentId)
      return t ? { kind: 'Team Leader', id: t.id, name: t.name } : undefined
    }
    const p = (f.kind === 'SMF' ? smfs : mfs).find((x) => x.id === f.parentId)
    return p ? { kind: f.kind as ParentKind, id: p.id, name: p.name } : undefined
  }

  const submit = async () => {
    const e: Record<string, string> = {}
    const to = target()
    if (!f.fr.trim()) e.fr = 'Enter the FR ID or code'
    else if (!node) e.fr = 'No franchise found for this ID / code'
    else if (requests.some((r) => r.frId === node.frId && r.status === 'Pending Approval'))
      e.fr = 'A change request for this franchise is already pending approval'
    if (!f.kind) e.kind = 'Select the mapping type'
    else if (node && !allowed.includes(f.kind as ParentKind))
      e.kind = `A ${node.tier} cannot be mapped under ${kindLabel(f.kind as ParentKind)}`
    if (f.kind && f.kind !== 'Company' && !to) e.parentId = 'Select the new parent'
    if (node && to && sameParent(node.parent, to)) e.parentId = 'This is already the current parent'
    if (!f.reason.trim()) e.reason = 'Reason is required'
    else if (apiEnabled && f.reason.trim().length < 5) e.reason = 'Enter a reason (at least 5 characters)'
    if (!f.date) e.date = 'Effective date is required'
    setErrors(e)
    if (Object.values(e).some(Boolean) || !node || !to) return
    if (!apiEnabled) {
      const req = addStaffRequest({ frId: node.frId, from: node.parent, to, reason: f.reason.trim(), effectiveDate: f.date })
      void clearDraft(DRAFT)
      setF(blank())
      return void toast.success(`Request ${req.id} sent for mapping approval`)
    }
    setBusy(true)
    try {
      const req = await post<SrvReq>(`/franchises/${encodeURIComponent(node.frId)}/requests`, {
        type: 'staff-remap',
        parent: { kind: to.kind, id: to.kind === 'Company' ? undefined : to.id },
        reason: f.reason.trim(),
        effectiveDate: f.date,
      })
      void clearDraft(DRAFT)
      setF(blank())
      toast.success(`Request ${req.requestId} sent for mapping approval`)
      onRaised()
    } catch (err) {
      toast.error('The server rejected the request', errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Mapping change request"
      description="The change is applied only after approval by Super Admin / Admin. The old mapping is kept in history."
    >
      {!rights.full ? (
        <div className="mb-4">
          <ReadOnlyNote text="Only Admin / Project Head can raise mapping change requests." />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          label="FR ID or code"
          required
          value={f.fr}
          onChange={(e: Ev) => set('fr', e.target.value)}
          placeholder="e.g. FR-10012 or FR-MH-12345"
          error={errors.fr}
          disabled={!rights.full}
        />
        <TextField label="Current mapping type" value={node ? kindLabel(node.parent.kind) : ''} readOnly placeholder="Auto-fetched" />
        <TextField
          label="Current parent"
          value={node ? `${node.parent.name} (${node.parent.id})` : ''}
          readOnly
          placeholder="Auto-fetched"
        />
        <PickField
          label="New mapping type"
          required
          value={f.kind}
          onChange={(v) => {
            setF((x) => ({ ...x, kind: v, parentId: '' }))
            setErrors((x) => ({ ...x, kind: '', parentId: '' }))
          }}
          options={(node ? allowed : (['SMF', 'MF', 'Team Leader', 'Company'] as ParentKind[])).map((k) => ({
            value: k,
            label: kindLabel(k),
          }))}
          error={errors.kind}
          disabled={!rights.full}
        />
        <PickField
          label="New parent"
          required={f.kind !== 'Company'}
          value={f.kind === 'Company' ? '' : f.parentId}
          onChange={(v) => set('parentId', v)}
          options={parentOptions}
          placeholder={f.kind === 'Company' ? COMPANY.name : 'Select'}
          error={errors.parentId}
          disabled={!rights.full || !f.kind || f.kind === 'Company'}
        />
        <TextField
          label="Effective date"
          type="date"
          required
          value={f.date}
          onChange={(e: Ev) => set('date', e.target.value)}
          error={errors.date}
          disabled={!rights.full}
        />
        <TextAreaField
          className="md:col-span-3"
          label="Reason"
          required
          value={f.reason}
          onChange={(e: Ev) => set('reason', e.target.value)}
          error={errors.reason}
          disabled={!rights.full}
        />
      </div>
      {node ? (
        <p className="mt-3 text-label text-muted">
          Franchise: <b className="text-ink">{frName(node.frId)}</b> · {node.tier} · {node.code}
        </p>
      ) : null}
      <div className="mt-5">
        <FormActions
          onDraft={async () => {
            const res = await saveDraft(DRAFT, f)
            if (res.ok) toast.success('Draft saved')
            else toast.error('Draft not saved', res.error)
          }}
          onSubmit={() => void submit()}
          submitLabel={busy ? 'Submitting…' : 'Submit for approval'}
          disabled={!rights.full || busy}
        />
      </div>
    </Panel>
  )
}

function Approvals({
  requests,
  frName,
  onDecided,
  loading,
}: {
  requests: StaffMapRequest[]
  frName: (id: string) => string
  onDecided: () => void
  loading?: boolean
}) {
  const toast = useToast()
  const rights = useHubRights()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('Pending Approval')
  const [decide, setDecide] = useState<{ req: StaffMapRequest; action: 'Approved' | 'Rejected' } | null>(null)
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return requests.filter(
      (r) =>
        (status === 'all' || r.status === status) && (!s || `${r.id} ${r.frId} ${frName(r.frId)} ${r.to.name}`.toLowerCase().includes(s)),
    )
  }, [requests, q, status, frName])

  const openDecide = (req: StaffMapRequest, action: 'Approved' | 'Rejected') => {
    setRemark('')
    setErr('')
    setDecide({ req, action })
  }
  const close = () => {
    setDecide(null)
    setErr('')
    setRemark('')
  }
  const confirm = async () => {
    if (!decide) return
    if (decide.action === 'Rejected' && !remark.trim()) return setErr('A remark is required to reject')
    if (apiEnabled && decide.action === 'Rejected' && remark.trim().length < 5) return setErr('Enter a remark of at least 5 characters')
    const { req, action } = decide
    if (apiEnabled) {
      setBusy(true)
      try {
        await post(
          `/franchises/change-requests/${encodeURIComponent(req.id)}/${action === 'Approved' ? 'approve' : 'reject'}`,
          remark.trim() ? { remark: remark.trim() } : {},
        )
        if (action === 'Approved') await loadNetwork(true).catch(() => undefined) // refresh parents and mapping history
        close()
        toast.success(action === 'Approved' ? `${req.id} approved — ${frName(req.frId)} now under ${req.to.name}` : `${req.id} rejected`)
        onDecided()
      } catch (e) {
        setErr(errMsg(e))
      } finally {
        setBusy(false)
      }
      return
    }
    if (action === 'Approved') {
      const node = networkStore.get().nodes[req.frId]
      if (!node) return setErr('Franchise not found in the network')
      if (!sameParent(node.parent, req.from))
        return setErr('The mapping has changed since this request was raised. Reject it and raise a new request.')
      remapParent(req.frId, req.to, req.reason, { approvedBy: actor() })
    }
    decideStaffRequest(req.id, action, remark.trim())
    close()
    toast.success(action === 'Approved' ? `${req.id} approved — ${frName(req.frId)} now under ${req.to.name}` : `${req.id} rejected`)
  }

  const cols: Col<StaffMapRequest>[] = [
    { key: 'id', header: 'Request', render: (r) => r.id },
    {
      key: 'f',
      header: 'Franchise',
      render: (r) => (
        <>
          <div className="font-medium text-ink">{frName(r.frId)}</div>
          <div className="text-caption text-muted">{r.frId}</div>
        </>
      ),
    },
    { key: 'from', header: 'Current parent', render: (r) => `${kindLabel(r.from.kind)} · ${r.from.name}` },
    { key: 'to', header: 'New parent', render: (r) => `${kindLabel(r.to.kind)} · ${r.to.name}` },
    { key: 'r', header: 'Reason', render: (r) => r.reason },
    { key: 'e', header: 'Effective', render: (r) => fmtDay(r.effectiveDate) },
    { key: 'b', header: 'Requested', render: (r) => `${r.requestedBy} · ${fmtDay(r.requestedAt)}` },
    {
      key: 's',
      header: 'Status',
      render: (r) => (
        <>
          <StatusBadge value={r.status} />
          {r.decidedBy ? (
            <div className="mt-0.5 text-caption text-muted">
              {r.decidedBy}
              {r.remark ? ` — ${r.remark}` : ''}
            </div>
          ) : null}
        </>
      ),
    },
    {
      key: 'x',
      header: 'Actions',
      render: (r) =>
        r.status === 'Pending Approval' ? (
          <div className="flex gap-1.5">
            <Button size="sm" variant="success-outline" icon="check" disabled={!rights.admin} onClick={() => openDecide(r, 'Approved')}>
              Approve
            </Button>
            <Button size="sm" variant="danger-outline" icon="x" disabled={!rights.admin} onClick={() => openDecide(r, 'Rejected')}>
              Reject
            </Button>
          </div>
        ) : (
          '—'
        ),
    },
  ]
  return (
    <div className="space-y-3">
      {!rights.admin ? <ReadOnlyNote text="Only Super Admin / Admin can approve or reject mapping changes." /> : null}
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(r) => r.id}
        empty={loading ? 'Loading…' : 'No mapping change requests.'}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Request, franchise, parent…"
            onDownload={() =>
              downloadCsv(
                'staff-mapping-requests',
                [
                  'Request',
                  'FR ID',
                  'Franchise',
                  'From',
                  'To',
                  'Reason',
                  'Effective',
                  'Requested by',
                  'Requested on',
                  'Status',
                  'Decided by',
                  'Remark',
                ],
                rows.map((r) => [
                  r.id,
                  r.frId,
                  frName(r.frId),
                  r.from.name,
                  r.to.name,
                  r.reason,
                  r.effectiveDate,
                  r.requestedBy,
                  r.requestedAt.slice(0, 10),
                  r.status,
                  r.decidedBy ?? '',
                  r.remark ?? '',
                ]),
              )
            }
          >
            <FilterSelect label="Status" value={status} onChange={setStatus} options={['Pending Approval', 'Approved', 'Rejected']} />
          </TableBar>
        }
      />
      {decide ? (
        <Modal
          title={decide.action === 'Approved' ? 'Approve mapping change' : 'Reject mapping change'}
          description={`${decide.req.id} · ${frName(decide.req.frId)}: ${decide.req.from.name} → ${decide.req.to.name}`}
          onClose={close}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button variant={decide.action === 'Approved' ? 'primary' : 'danger'} loading={busy} onClick={() => void confirm()}>
                {decide.action === 'Approved' ? 'Approve' : 'Reject'}
              </Button>
            </>
          }
        >
          <TextAreaField
            label="Remark"
            required={decide.action === 'Rejected'}
            value={remark}
            onChange={(e: Ev) => {
              setRemark(e.target.value)
              setErr('')
            }}
            error={err}
          />
        </Modal>
      ) : null}
    </div>
  )
}

type HRow = MappingHistory & { frId: string; code: string; tier: string }
function History({ nodes, frName }: { nodes: NetworkNode[]; frName: (id: string) => string }) {
  const rows = useMemo<HRow[]>(
    () => nodes.flatMap((n) => n.history.map((h) => ({ ...h, frId: n.frId, code: n.code, tier: n.tier }))),
    [nodes],
  )
  const cols: Col<HRow>[] = [
    { key: 'd', header: 'Date', render: (h) => fmtDay(h.at) },
    { key: 'f', header: 'Franchise', render: (h) => `${frName(h.frId)} (${h.code})` },
    { key: 't', header: 'Tier', render: (h) => h.tier },
    { key: 'p', header: 'Previous parent', render: (h) => (h.from ? `${kindLabel(h.from.kind)} · ${h.from.name}` : '—') },
    { key: 'n', header: 'New parent', render: (h) => `${kindLabel(h.to.kind)} · ${h.to.name}` },
    { key: 'b', header: 'Changed by', render: (h) => h.by },
    { key: 'a', header: 'Approved by', render: (h) => h.approvedBy ?? '—' },
    { key: 'r', header: 'Reason', render: (h) => h.reason },
  ]
  return (
    <HistoryTab
      rows={rows}
      cols={cols}
      rowKey={(r) => r.id}
      date={(r) => r.at}
      text={(r) => `${r.frId} ${r.code} ${frName(r.frId)} ${r.to.name} ${r.from?.name ?? ''}`}
      filters={[
        {
          label: 'Records',
          all: 'Include initial mappings',
          start: 'changes',
          options: [{ value: 'changes', label: 'Only changes' }],
          match: (r) => !!r.from,
        },
        { label: 'New mapping type', options: KIND_OPTS, match: (r, v) => r.to.kind === v },
      ]}
      search="Franchise, parent…"
      file="staff-mapping-history"
      csv={[
        ['Date', (h) => h.at.slice(0, 10)],
        ['FR ID', (h) => h.frId],
        ['Code', (h) => h.code],
        ['Franchise', (h) => frName(h.frId)],
        ['Tier', (h) => h.tier],
        ['Previous parent', (h) => h.from?.name ?? ''],
        ['New parent', (h) => h.to.name],
        ['Changed by', (h) => h.by],
        ['Approved by', (h) => h.approvedBy ?? ''],
        ['Reason', (h) => h.reason],
      ]}
    />
  )
}
