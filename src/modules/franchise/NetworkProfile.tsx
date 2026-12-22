import { accessCan, accessCanChain } from '@/lib/access'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, patch as apiPatch, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { maskAccount } from '@/lib/mask'
import { fmtSize } from '@/components/ui/Form'
import {
  ENTITY_DOCS,
  ENTITY_TYPES,
  NETWORK_STATUSES,
  completionOf,
  legalStatusOf,
  loadMasterAudit,
  mergeFranchise,
  projectStatusOf,
  useMasterAudit,
  useNetwork,
  useSites,
  type EntityType,
  type NetworkStatus,
  type ParentKind,
  type ParentRef as NetParentRef,
  TIER_CODE,
} from '@/data/network'
import { useFranchises } from '@/data/franchises'
import {
  CHILD_TIER,
  MANAGED_STATUSES,
  PARENT_KIND_LABEL,
  buildIndex,
  descendants,
  emptyRegForm,
  inrShort,
  isLocked,
  networkSites,
  parentOptions,
  parentRefOf,
  validateProfile,
  type RegErrors,
  type RegForm,
} from './network/model'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { useNetworkData } from './networkData'
import { ParentFields, RegSections } from './networkReg'
import { DecisionModal, parentLabel, raiseChangeRequest, type Act, type ChangeReq } from './NetworkApprovals'
import { FileField, Pills } from './portability'
import { csvDate, message, openFile, STATUS_FLOW, TIER_LONG, useMyRole, useRights, type ApiFranchise } from './shared'
import { Strip, StripItem } from '@/ds/Strip'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Network profile (/franchise/network/:frId, ?tab=profile|mapping|network|sites|documents|history|status). Same seven
// tabs as the current screen. Server data: the franchise (GET /franchises/:id),
// its mapping / entity / status history (GET …/history), network and sites (fresh loads), audit (GET /audit).
// Profile extras PAN / GSTIN / registered address / PIN / bank are franchise fields (PATCH /franchises/:id; the account
// number comes back masked except to Super Admin / Admin / Finance Team, and a masked echo keeps the stored number).
// Document versions: GET / POST /franchises/:id/documents (an NOC upload clears "NOC pending" on the server).
// Mapping and entity change requests: GET / POST /franchises/:id/requests, decided via /franchises/change-requests.
// The current screen filled missing PAN / mobile / bank / address with generated sample values — v2 leaves them
// empty. Every server write is awaited and success is shown only on success. No backend: current screen.

const TABS = [
  { value: 'profile', label: 'Profile' },
  { value: 'mapping', label: 'Parent mapping' },
  { value: 'network', label: 'Network' },
  { value: 'sites', label: 'Site group' },
  { value: 'documents', label: 'Documents' },
  { value: 'history', label: 'History' },
  { value: 'status', label: 'Status' },
]
type History = {
  mappingHistory?: {
    id: string
    from?: NetParentRef
    to: NetParentRef
    at: string
    by: string
    approvedBy?: string
    reason: string
    transferId?: string
  }[]
  entityHistory?: { at: string; from: string; to: string; by: string }[]
  statusHistory?: { at: string; from: string; to: string; by: string; reason?: string }[]
}
type Fr = Omit<ApiFranchise, 'entity' | 'parent'> & {
  parent: NetParentRef
  entity: EntityType
  pan?: string
  gstin?: string
  registeredAddress?: string
  pin?: string
  bank?: { name?: string; ifsc?: string; accountNo?: string; accountNoMasked?: boolean }
}
type Reqs = { data: { items: ChangeReq[] } | null; error: string | null; loading: boolean; reload: () => void }
const matches = (q: string, ...vals: (string | number | undefined)[]) =>
  !q.trim() ||
  vals.some((v) =>
    String(v ?? '')
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
const parentText = (p?: { kind: ParentKind | string; name?: string; id?: string }) =>
  !p ? '—' : p.kind === 'Company' ? 'Dexter India (Direct Company)' : `${p.kind} · ${p.name || p.id}`

export default function NetworkProfilePage() {
  if (!apiEnabled) return <NeedsBackend />
  return <NetworkProfile />
}

function NetworkProfile() {
  const { frId = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab')! : 'profile'
  const fr = useApi(() => get<Fr>(`/franchises/${encodeURIComponent(frId)}`), [frId])
  const hist = useApi(() => get<History>(`/franchises/${encodeURIComponent(frId)}/history`), [frId])
  const reqs = useApi(() => get<{ items: ChangeReq[] }>(`/franchises/${encodeURIComponent(frId)}/requests`), [frId])
  const net = useNetworkData(false)
  const reload = () => {
    fr.reload()
    hist.reload()
    reqs.reload()
  }

  if (fr.error && !fr.data)
    return (
      <div>
        <PageHeader title={frId} breadcrumbs={[{ label: 'Hierarchy', to: '/franchise/master-data/hierarchy' }]} />
        <ErrorState title="Franchise not found or not readable" message={fr.error} onRetry={fr.reload} />
      </div>
    )
  if (!fr.data) return <Loading />
  const f = fr.data
  const locked = isLocked(f.status)
  const short = TIER_CODE[f.tier]

  return (
    <div data-crisp-page className={`max-w-[1500px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {f.name}
            <Badge tone="info">{TIER_LONG[f.tier]}</Badge>
            <StatusBadge value={f.status} />
          </span>
        }
        breadcrumbs={[{ label: 'Hierarchy', to: '/franchise/master-data/hierarchy' }]}
        actions={
          <>
            <Button
              variant="brand-outline"
              size="sm"
              icon="building"
              onClick={() => navigate(`/franchise/master-data/${encodeURIComponent(f.frId)}`)}
            >
              Franchise record
            </Button>
            <Button variant="secondary" size="sm" icon="arrowLeft" onClick={() => navigate(-1)}>
              Back
            </Button>
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted tabular-nums">
        {f.code} · {f.frId} · Partner code {f.partnerCode || '—'} · Parent: {parentText(f.parent)} · {f.city}, {f.state}
      </p>
      {locked ? (
        <Alert
          tone="warning"
          className="mb-3"
          title="Mobile app login & ERP access locked"
          action={
            <Link to="/franchise/network-registrations/approvals" className="text-body font-medium text-brand-700 hover:underline">
              Open approvals
            </Link>
          }
        >
          This {short} is {f.status}. It becomes active only after Admin approval (§14 Step 4).
        </Alert>
      ) : null}
      {net.error ? (
        <Alert tone="warning" className="mb-3" title="Network not loaded">
          {net.error}
        </Alert>
      ) : null}
      <Tabs
        className="mb-4"
        tabs={TABS}
        value={tab}
        onChange={(v: string) =>
          setParams(
            (p) => {
              const q = new URLSearchParams(p)
              if (v === 'profile') q.delete('tab')
              else q.set('tab', v)
              return q
            },
            { replace: true },
          )
        }
      />
      {tab === 'profile' ? <ProfileTab f={f} reqs={reqs} onSaved={reload} /> : null}
      {tab === 'mapping' ? <MappingTab f={f} hist={hist.data} reqs={reqs} onChanged={reload} /> : null}
      {tab === 'network' ? net.loading ? <Loading /> : <NetworkTab f={f} /> : null}
      {tab === 'sites' ? net.loading ? <Loading /> : <SiteGroupTab f={f} sitesOk={net.sitesOk} /> : null}
      {tab === 'documents' ? <DocumentsTab f={f} onNocCleared={reload} /> : null}
      {tab === 'history' ? <HistoryTab f={f} hist={hist} reqs={reqs} onChanged={reload} /> : null}
      {tab === 'status' ? <StatusTab f={f} hist={hist.data} onChanged={reload} /> : null}
    </div>
  )
}

/** Card with a title, search, optional filter and Download (§22: every table has Search, Filter, Download). */
function TablePanel({
  title,
  q,
  setQ,
  filter,
  onDownload,
  extra,
  children,
}: {
  title: string
  q: string
  setQ: (v: string) => void
  filter?: { value: string; onChange: (v: string) => void; options: readonly string[]; all: string }
  onDownload: () => void
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <h3 className="mr-auto text-body font-semibold text-ink">{title}</h3>
        <Input
          className="w-44!"
          value={q}
          placeholder="Search"
          aria-label={`Search ${title}`}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
        />
        {filter ? (
          <Select
            className="w-40"
            value={filter.value}
            aria-label="Filter"
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => filter.onChange(e.target.value)}
          >
            <option value="">{filter.all}</option>
            {[...new Set(filter.options)].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        ) : null}
        <Button variant="secondary" size="sm" icon="download" onClick={onDownload}>
          Download
        </Button>
        {extra}
      </div>
      {children}
    </Card>
  )
}
const csvName = (f: Fr, what: string) => `${f.frId}-${what}-${csvDate()}`

// ── Profile ──────────────────────────────────────────────────────────────
/** The form view of the server record (never generated sample values). The account number may be masked. */
function profileOf(f: Fr): RegForm {
  return {
    ...emptyRegForm(f.tier),
    partnerCode: f.partnerCode ?? '',
    contactName: f.owner || '',
    mobile: f.contactMobile || '',
    email: f.contactEmail || '',
    pan: f.pan ?? '',
    gst: f.gstin ?? '',
    address: f.registeredAddress ?? '',
    pin: f.pin ?? '',
    bankName: f.bank?.name ?? '',
    ifsc: f.bank?.ifsc ?? '',
    accountNo: f.bank?.accountNo ?? '',
    entity: f.entity as EntityType,
    companyName: f.name,
    state: f.state,
    district: f.city,
    agreementNo: f.agreementNo ?? '',
    agreementDate: (f.agreementDate ?? '').slice(0, 10),
    agreementValidTill: (f.agreementValidTill ?? '').slice(0, 10),
    reportingManager: f.reportingManager ?? '',
    assignedTeam: f.assignedTeam ?? '',
    parentKind: f.parent.kind,
    parentId: f.parent.kind === 'Company' ? '' : f.parent.id,
    docs: {},
  }
}

function ProfileTab({ f, reqs, onSaved }: { f: Fr; reqs: Reqs; onSaved: () => void }) {
  const toast = useToast()
  const role = useMyRole()
  const allowFr = useRights('Franchise')
  const saved = useMemo(() => profileOf(f), [f])
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<RegForm>(saved)
  const [errors, setErrors] = useState<RegErrors>({})
  const [entityModal, setEntityModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const pendingEntity = reqs.data?.items.find((r) => r.type === 'entity' && r.status === 'Pending')
  // Current screen: off for Franchisee, Engineer and MIS Team; the server also needs Franchise › Edit.
  const canEdit = accessCan(
    'franchise.master',
    'Edit',
    () => allowFr('Edit') && !['Franchisee', 'Engineer', 'MIS Team'].includes(role),
    role,
  )

  const set = (p: Partial<RegForm>) => {
    setForm((x) => ({ ...x, ...p }))
    setErrors((e) => {
      const keys = Object.keys(p).filter((k) => k in e)
      if (!keys.length) return e
      const next = { ...e }
      keys.forEach((k) => delete next[k as keyof RegErrors])
      return next
    })
  }
  // the account number as returned masked (XXXX1234) and not retyped: sent back as is, the server keeps the stored number
  const keepsMaskedAccount = !!f.bank?.accountNoMasked && form.accountNo === saved.accountNo
  const save = async () => {
    const errs = validateProfile(keepsMaskedAccount ? { ...form, accountNo: '000000000' } : form, f.tier)
    setErrors(errs)
    if (Object.keys(errs).length) return void toast.error(`${Object.keys(errs).length} field(s) need attention`)
    setBusy(true)
    try {
      const next = await apiPatch<Fr>(`/franchises/${encodeURIComponent(f.frId)}`, {
        name: form.companyName.trim(),
        state: form.state,
        city: form.district,
        agreementNo: form.agreementNo || undefined,
        agreementDate: form.agreementDate || undefined,
        agreementValidTill: form.agreementValidTill || undefined,
        reportingManager: form.reportingManager || undefined,
        assignedTeam: form.assignedTeam || undefined,
        contactEmail: form.email || undefined,
        contactMobile: form.mobile || undefined,
        pan: form.pan.trim().toUpperCase(),
        gstin: form.gst.trim().toUpperCase(),
        registeredAddress: form.address.trim(),
        pin: form.pin.trim(),
        bank: { name: form.bankName, ifsc: form.ifsc.trim().toUpperCase(), accountNo: form.accountNo.trim() },
      })
      mergeFranchise(next)
      const { docs: _d, ...rest } = form
      void _d
      const changed = (Object.keys(rest) as (keyof RegForm)[]).filter((k) => String(saved[k] ?? '') !== String(form[k] ?? ''))
      setEditing(false)
      toast.success(changed.length ? `Profile saved (${changed.length} field(s) changed)` : 'Profile saved — no changes')
      onSaved()
    } catch (e) {
      toast.error('The server rejected the profile', message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {f.bank?.accountNoMasked ? (
        <p className="text-label text-muted">
          The bank account number is shown masked for your role; leave it as is to keep the stored number, or type the full number to change
          it.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {pendingEntity ? (
          <span className="mr-auto text-label text-warning-700">
            Entity change to <b>{pendingEntity.toEntity}</b> ({pendingEntity.requestId}) is awaiting approval (see History).
          </span>
        ) : null}
        {editing ? (
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
            <Button icon="check" onClick={save} loading={busy}>
              Save
            </Button>
          </>
        ) : canEdit ? (
          <Button variant="edit-outline" icon="edit" onClick={() => (setForm(saved), setErrors({}), setEditing(true))}>
            Edit profile
          </Button>
        ) : null}
      </div>
      <RegSections
        tier={f.tier}
        frId={f.frId}
        form={editing ? form : saved}
        set={set}
        errors={editing ? errors : {}}
        systemId={f.code}
        disabled={!editing || busy}
        entityLocked
        parentLocked
        parentLabel={parentText(f.parent)}
        onRequestEntityChange={canEdit && !pendingEntity ? () => setEntityModal(true) : undefined}
        hide={['kyc']}
      />
      {entityModal ? <EntityChangeModal f={f} onClose={() => setEntityModal(false)} onRaised={reqs.reload} /> : null}
    </div>
  )
}

function EntityChangeModal({ f, onClose, onRaised }: { f: Fr; onClose: () => void; onRaised: () => void }) {
  const toast = useToast()
  const [to, setTo] = useState<EntityType | ''>('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ to?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const e: typeof errors = {}
    if (!to) e.to = 'Select the new entity type'
    if (reason.trim().length < 5) e.reason = 'Enter a reason (at least 5 characters)'
    setErrors(e)
    if (!to || Object.keys(e).length) return
    setBusy(true)
    try {
      const r = await raiseChangeRequest(f.frId, { type: 'entity', entity: to, reason: reason.trim() })
      toast.success(`Entity type change request ${r.requestId} raised`, 'Awaiting Admin approval.')
      onRaised()
      onClose()
    } catch (err) {
      toast.error('The server rejected the request', message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Request entity type change"
      description={`Current: ${f.entity}. The old details are preserved in history (§5).`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Raise request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Pills<EntityType>
          label="New entity type *"
          value={to}
          options={ENTITY_TYPES.filter((e) => e !== f.entity)}
          onChange={(v) => (setTo(v), setErrors((x) => ({ ...x, to: undefined })))}
          error={errors.to}
        />
        {to ? <p className="text-label text-muted">Documents required after approval: {ENTITY_DOCS[to].join(', ')}</p> : null}
        <Field label="Reason" required error={errors.reason}>
          <Textarea
            rows={3}
            value={reason}
            invalid={!!errors.reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (
              setReason(e.target.value),
              setErrors((x) => ({ ...x, reason: undefined }))
            )}
          />
        </Field>
      </div>
    </Modal>
  )
}

// ── Parent mapping ───────────────────────────────────────────────────────
function MappingTab({ f, hist, reqs, onChanged }: { f: Fr; hist: History | null; reqs: Reqs; onChanged: () => void }) {
  const role = useMyRole()
  const [modal, setModal] = useState(false)
  const [decide, setDecide] = useState<Act | null>(null)
  const [q1, setQ1] = useState('')
  const [f1, setF1] = useState('')
  // mapping changes raised here and staff / team remaps from Master Data both move the parent (one pending at a time)
  const all = (reqs.data?.items ?? []).filter((r) => r.type === 'mapping' || r.type === 'staff-remap')
  const pending = all.find((r) => r.status === 'Pending')
  const canRequest = accessCan('franchise.mapping-requests', 'Raise', role === 'Admin' || role === 'Super Admin', role)
  const canApprove = accessCanChain('franchise.requests.mapping', 'Approve', role === 'Super Admin', role)
  const reqRows = all.filter(
    (r) => (!f1 || r.status === f1) && matches(q1, r.requestId, r.fromParent?.name, r.toParent?.name, r.reason, r.requestedBy.name),
  )
  const history = hist?.mappingHistory ?? []
  const since = history[history.length - 1]?.at ?? history[0]?.at

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center gap-4 p-4">
          <div>
            <div className="text-caption text-muted">Current parent</div>
            <div className="text-title font-semibold text-ink">{parentText(f.parent)}</div>
            <div className="text-caption text-muted">
              {PARENT_KIND_LABEL[f.parent.kind]} · mapped since {since ? fmtDate(since) : '—'}
            </div>
          </div>
          <div className="ml-auto flex flex-col items-end gap-1">
            <Button onClick={() => setModal(true)} disabled={!canRequest || !!pending || f.tier === 'Super Master' || isLocked(f.status)}>
              Request mapping change
            </Button>
            <span className="text-caption text-muted">
              {f.tier === 'Super Master'
                ? 'An SMF is always mapped to the company.'
                : pending
                  ? `Request ${pending.requestId} is pending ${pending.type === 'mapping' ? 'Super Admin' : 'Admin'} approval.`
                  : canRequest
                    ? 'Admin raises · Super Admin approves (§25).'
                    : 'Only Admin / Super Admin can raise a mapping change.'}
            </span>
          </div>
        </div>
      </Card>

      <TablePanel
        title="Mapping change requests"
        q={q1}
        setQ={setQ1}
        filter={{ value: f1, onChange: setF1, options: ['Pending', 'Approved', 'Rejected'], all: 'All status' }}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'mapping-requests'),
            ['Request', 'Kind', 'From', 'To', 'Reason', 'Requested by', 'Role', 'Requested on', 'Status', 'Decided by', 'Remark'],
            reqRows.map((r) => [
              r.requestId,
              r.type === 'mapping' ? 'Mapping change' : 'Staff / team remap',
              parentLabel(r.fromParent),
              parentLabel(r.toParent),
              r.reason,
              r.requestedBy.name,
              r.requestedBy.role,
              r.requestedAt,
              r.status,
              r.decidedBy?.name ?? '',
              r.remark ?? '',
            ]),
          )
        }
      >
        {reqs.error && !reqs.data ? (
          <p className="border-b border-line px-4 py-1.5 text-caption text-danger-700">Requests not loaded: {reqs.error}</p>
        ) : null}
        <DataTable
          rows={reqRows}
          rowKey={(r: ChangeReq) => r.requestId}
          loading={reqs.loading && !reqs.data}
          minWidth={1000}
          empty={<EmptyState icon="layers" title="No mapping change requests" />}
          columns={[
            { key: 'id', header: 'Request', cell: (r: ChangeReq) => <span className="font-medium tabular-nums">{r.requestId}</span> },
            { key: 'from', header: 'From', cell: (r: ChangeReq) => parentLabel(r.fromParent) },
            { key: 'to', header: 'To', cell: (r: ChangeReq) => parentLabel(r.toParent) },
            {
              key: 'reason',
              header: 'Reason',
              cell: (r: ChangeReq) => (
                <span className="block max-w-[16rem] whitespace-normal">
                  {r.reason}
                  {r.type === 'staff-remap' ? (
                    <span className="block text-caption text-muted">Staff / team remap (Master Data)</span>
                  ) : null}
                </span>
              ),
            },
            { key: 'by', header: 'Requested by', cell: (r: ChangeReq) => `${r.requestedBy.name} (${r.requestedBy.role})` },
            {
              key: 'at',
              header: 'Requested on',
              cell: (r: ChangeReq) => <span className="whitespace-nowrap text-muted">{fmtDateTime(r.requestedAt)}</span>,
            },
            { key: 's', header: 'Status', cell: (r: ChangeReq) => <StatusBadge value={r.status} /> },
            {
              key: 'dec',
              header: 'Decision',
              cell: (r: ChangeReq) =>
                r.decidedBy ? `${r.decidedBy.name} · ${r.decidedAt ? fmtDate(r.decidedAt) : ''}${r.remark ? ` — ${r.remark}` : ''}` : '—',
            },
            {
              key: 'act',
              header: '',
              align: 'right',
              cell: (r: ChangeReq) =>
                r.status === 'Pending' ? (
                  r.type !== 'mapping' ? (
                    <span className="text-label text-muted">Decided in System Configuration › Master data</span>
                  ) : canApprove ? (
                    <span className="flex justify-end gap-1.5">
                      <Button
                        icon="check"
                        variant="success-outline"
                        size="sm"
                        onClick={() => setDecide({ kind: 'map', id: r.requestId, approve: true })}
                      >
                        Approve
                      </Button>
                      <Button
                        icon="x"
                        size="sm"
                        variant="danger-outline"
                        onClick={() => setDecide({ kind: 'map', id: r.requestId, approve: false })}
                      >
                        Reject
                      </Button>
                    </span>
                  ) : (
                    <span className="text-subtle">Super Admin only</span>
                  )
                ) : (
                  '—'
                ),
            },
          ]}
        />
      </TablePanel>

      <MappingHistoryPanel f={f} rows={history} />

      {modal ? <MappingRequestModal f={f} onClose={() => setModal(false)} onRaised={reqs.reload} /> : null}
      {decide ? (
        <DecisionModal
          key={decide.id}
          act={decide}
          onClose={() => {
            setDecide(null)
            onChanged()
          }}
        />
      ) : null}
    </div>
  )
}

function MappingHistoryPanel({ f, rows }: { f: Fr; rows: NonNullable<History['mappingHistory']> }) {
  const [q, setQ] = useState('')
  const list = [...rows].reverse().filter((h) => matches(q, h.from?.name, h.to.name, h.reason, h.by, h.approvedBy, h.transferId))
  return (
    <TablePanel
      title="Mapping history"
      q={q}
      setQ={setQ}
      onDownload={() =>
        downloadCsv(
          csvName(f, 'mapping-history'),
          ['Date', 'Previous parent', 'New parent', 'Changed by', 'Approved by', 'Reason', 'Transfer'],
          list.map((h) => [
            h.at,
            h.from ? parentText(h.from) : '',
            parentText(h.to),
            h.by,
            h.approvedBy ?? '',
            h.reason,
            h.transferId ?? '',
          ]),
        )
      }
    >
      <DataTable
        rows={list}
        rowKey={(h: (typeof list)[number]) => `${h.id}-${h.at}`}
        minWidth={900}
        empty={<EmptyState icon="history" title="No mapping history" />}
        columns={[
          { key: 'at', header: 'Date', cell: (h: (typeof list)[number]) => <span className="whitespace-nowrap">{fmtDateTime(h.at)}</span> },
          { key: 'from', header: 'Previous parent', cell: (h: (typeof list)[number]) => (h.from ? parentText(h.from) : '—') },
          { key: 'to', header: 'New parent', cell: (h: (typeof list)[number]) => <span className="font-medium">{parentText(h.to)}</span> },
          { key: 'by', header: 'Changed by', cell: (h: (typeof list)[number]) => h.by },
          { key: 'ap', header: 'Approved by', cell: (h: (typeof list)[number]) => h.approvedBy ?? '—' },
          {
            key: 'r',
            header: 'Reason',
            cell: (h: (typeof list)[number]) => <span className="block max-w-[18rem] whitespace-normal">{h.reason}</span>,
          },
          {
            key: 't',
            header: 'Transfer',
            cell: (h: (typeof list)[number]) =>
              h.transferId ? (
                <Link className="text-brand-700 hover:underline" to={`/franchise/mapping/${encodeURIComponent(h.transferId)}`}>
                  {h.transferId}
                </Link>
              ) : (
                '—'
              ),
          },
        ]}
      />
    </TablePanel>
  )
}

function MappingRequestModal({ f, onClose, onRaised }: { f: Fr; onClose: () => void; onRaised: () => void }) {
  const toast = useToast()
  const net = useNetwork()
  const frs = useFranchises()
  const [kind, setKind] = useState<ParentKind | ''>('')
  const [pid, setPid] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ kind?: string; pid?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const e: typeof errors = {}
    if (!kind) e.kind = 'Select the new parent type'
    else if (kind !== 'Company' && !pid) e.pid = `Select the ${PARENT_KIND_LABEL[kind]}`
    const to = parentRefOf(kind, pid)
    if (to && to.id === f.parent.id && to.kind === f.parent.kind) e.pid = 'The new parent must differ from the current parent'
    if (reason.trim().length < 5) e.reason = 'Enter a reason (at least 5 characters)'
    setErrors(e)
    if (Object.keys(e).length || !to) return
    setBusy(true)
    try {
      const r = await raiseChangeRequest(f.frId, {
        type: 'mapping',
        parent: { kind: to.kind, id: to.kind === 'Company' ? undefined : to.id },
        reason: reason.trim(),
      })
      toast.success(`Mapping change request ${r.requestId} raised`, 'Awaiting Super Admin approval.')
      onRaised()
      onClose()
    } catch (err) {
      toast.error('The server rejected the request', message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Request mapping change"
      description={`Current parent: ${parentText(f.parent)}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Raise request
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ParentFields
          tier={f.tier}
          kind={kind}
          id={pid}
          kindLabel="New parent type"
          options={parentOptions(kind, net.nodes, frs, f.frId)}
          errors={{ kind: errors.kind, id: errors.pid }}
          onKind={(k) => (setKind(k), setPid(''))}
          onId={setPid}
        />
        <Field label="Reason" required error={errors.reason}>
          <Textarea
            rows={3}
            value={reason}
            invalid={!!errors.reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  )
}

// ── Network (children) ───────────────────────────────────────────────────
function NetworkTab({ f }: { f: Fr }) {
  const net = useNetwork()
  const st = useSites()
  const frs = useFranchises()
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('')
  const idx = useMemo(() => buildIndex(net.nodes, st.sites), [net.nodes, st.sites])
  const frById = useMemo(() => new Map(frs.map((x) => [x.id, x])), [frs])
  const childTier = CHILD_TIER[f.tier]
  const children = (idx.children.get(f.frId) ?? []).map((c) => {
    const desc = descendants(idx, c.frId)
    return {
      c,
      x: frById.get(c.frId),
      frCount: c.tier === 'Franchise' ? 1 : desc.filter((d) => d.tier === 'Franchise').length,
      sites: networkSites(idx, c.frId),
    }
  })
  const rows = children.filter((r) => (!flt || r.c.status === flt) && matches(q, r.c.code, r.x?.name, r.x?.city, r.c.frId))
  const allSites = networkSites(idx, f.frId)

  if (!childTier && children.length === 0)
    return (
      <Card>
        <p className="p-6 text-body text-muted">
          A franchise has no child network. Its ATM sites are listed in the <b className="text-ink">Site group</b> tab.
        </p>
      </Card>
    )
  type Row = (typeof rows)[number]
  return (
    <div className="flex flex-col gap-4">
      <Strip>
        <StripItem label={`Direct ${childTier ? TIER_CODE[childTier] : 'child'}s`} value={children.length} />
        <StripItem label="Active" value={children.filter((r) => r.c.status === 'Active').length} />
        <StripItem label="Franchises in network" value={descendants(idx, f.frId).filter((d) => d.tier === 'Franchise').length} />
        <StripItem
          label="ATM sites in network"
          value={allSites.length}
          title={`${allSites.filter((s) => s.operational).length} operational`}
        />
      </Strip>
      <TablePanel
        title={`${childTier ? TIER_LONG[childTier] : 'Child'}s under ${f.code}`}
        q={q}
        setQ={setQ}
        filter={{ value: flt, onChange: setFlt, options: NETWORK_STATUSES, all: 'All status' }}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'network'),
            ['Code', 'ID', 'Name', 'Tier', 'City', 'State', 'Status', 'FRs', 'Sites', 'Operational'],
            rows.map((r) => [
              r.c.code,
              r.c.frId,
              r.x?.name ?? '',
              r.c.tier,
              r.x?.city ?? '',
              r.x?.state ?? '',
              r.c.status,
              String(r.frCount),
              String(r.sites.length),
              String(r.sites.filter((s) => s.operational).length),
            ]),
          )
        }
      >
        <DataTable
          rows={rows}
          rowKey={(r: Row) => r.c.frId}
          minWidth={950}
          empty={<EmptyState icon="layers" title="No child franchise mapped" />}
          columns={[
            {
              key: 'code',
              header: 'Code',
              cell: (r: Row) => (
                <Link to={`/franchise/network/${encodeURIComponent(r.c.frId)}`} className="font-medium text-brand-700 hover:underline">
                  {r.c.code}
                </Link>
              ),
            },
            { key: 'name', header: 'Name', cell: (r: Row) => <span className="font-medium">{r.x?.name ?? r.c.frId}</span> },
            { key: 'tier', header: 'Tier', cell: (r: Row) => TIER_CODE[r.c.tier] },
            { key: 'city', header: 'City', cell: (r: Row) => (r.x ? `${r.x.city}, ${r.x.state}` : '—') },
            { key: 's', header: 'Status', cell: (r: Row) => <StatusBadge value={r.c.status} /> },
            { key: 'fr', header: 'FRs', cell: (r: Row) => r.frCount },
            { key: 'sites', header: 'Sites', cell: (r: Row) => <span className="font-medium">{r.sites.length}</span> },
            { key: 'op', header: 'Operational', cell: (r: Row) => r.sites.filter((s) => s.operational).length },
            { key: 'inv', header: 'Investment', cell: (r: Row) => inrShort(r.sites.reduce((a, s) => a + s.investment, 0)) },
          ]}
        />
      </TablePanel>
    </div>
  )
}

// ── Site group (§4.2 / §4.3) ─────────────────────────────────────────────
function SiteGroupTab({ f, sitesOk }: { f: Fr; sitesOk: boolean }) {
  const net = useNetwork()
  const st = useSites()
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('')
  const idx = useMemo(() => buildIndex(net.nodes, st.sites), [net.nodes, st.sites])
  const sites = useMemo(() => (f.tier === 'Franchise' ? (idx.sitesByFr.get(f.frId) ?? []) : networkSites(idx, f.frId)), [idx, f])
  const rows = sites.filter((s) => {
    const status = projectStatusOf(s)
    if (flt === 'Operational' && !s.operational) return false
    if (flt === 'Not operational' && s.operational) return false
    if (flt === 'Project pending' && status !== 'Incomplete') return false
    if (flt === 'Completed' && status !== 'Completed') return false
    return matches(q, s.siteId, s.atmId, s.location, s.engineer?.name, s.frId)
  })
  const total = sites.reduce((a, s) => a + s.investment, 0)
  const cols = [
    'Site ID',
    'ATM ID',
    ...(f.tier !== 'Franchise' ? ['FR'] : []),
    'Location',
    'Investment',
    'Current status',
    'Operational',
    'Monthly txns',
    'Settlement',
    'Legal status',
    'Engineer',
  ]
  type S = (typeof rows)[number]
  return (
    <div className="flex flex-col gap-4">
      <p className="text-label text-muted">
        {f.tier === 'Franchise' ? `Parent franchise group ${f.frId}` : `All sites in the ${TIER_CODE[f.tier]} network`} — grouping is for
        viewing and consolidated analysis only; every site keeps its own record and Site ID.
      </p>
      {!sitesOk ? (
        <Alert tone="warning" title="Sites not loaded">
          Your role cannot read the site master, so the site group may be empty.
        </Alert>
      ) : null}
      <Strip>
        <StripItem label="Total sites" value={sites.length} />
        <StripItem label="Total investment" value={inrShort(total)} />
        <StripItem label="Operational sites" value={sites.filter((s) => s.operational).length} />
        <StripItem label="Project pending" value={sites.filter((s) => !completionOf(s).complete).length} />
      </Strip>
      <TablePanel
        title="Sites"
        q={q}
        setQ={setQ}
        filter={{
          value: flt,
          onChange: setFlt,
          options: ['Operational', 'Not operational', 'Project pending', 'Completed'],
          all: 'All sites',
        }}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'site-group'),
            cols,
            rows.map((s) => [
              s.siteId,
              s.atmId,
              ...(f.tier !== 'Franchise' ? [s.frId] : []),
              s.location,
              String(s.investment),
              `${projectStatusOf(s)} (${completionOf(s).pct}%)`,
              s.operational ? 'Yes' : 'No',
              String(s.monthlyTxns),
              s.account ? `${s.account.type} · ${s.account.settlement}` : 'Not mapped',
              legalStatusOf(s),
              s.engineer?.name ?? 'Not mapped',
            ]),
          )
        }
      >
        <DataTable
          rows={rows}
          rowKey={(s: S) => s.siteId}
          minWidth={1200}
          empty={<EmptyState icon="atm" title="No sites in this group yet" />}
          columns={[
            {
              key: 'id',
              header: 'Site ID',
              cell: (s: S) => (
                <Link to={`/projects/site-master/${encodeURIComponent(s.siteId)}`} className="font-medium text-brand-700 hover:underline">
                  {s.siteId}
                </Link>
              ),
            },
            { key: 'atm', header: 'ATM ID', cell: (s: S) => <span className="font-mono">{s.atmId || 'Pending'}</span> },
            ...(f.tier !== 'Franchise'
              ? [
                  {
                    key: 'fr',
                    header: 'FR',
                    cell: (s: S) => (
                      <Link to={`/franchise/network/${encodeURIComponent(s.frId)}`} className="text-brand-700 hover:underline">
                        {s.frId}
                      </Link>
                    ),
                  },
                ]
              : []),
            { key: 'loc', header: 'Location', cell: (s: S) => s.location },
            { key: 'inv', header: 'Investment', cell: (s: S) => inrShort(s.investment) },
            {
              key: 'st',
              header: 'Current status',
              cell: (s: S) => {
                const c = completionOf(s)
                return <Badge tone={c.complete ? 'success' : 'warning'}>{c.complete ? 'Completed' : `Incomplete · ${c.pct}%`}</Badge>
              },
            },
            {
              key: 'op',
              header: 'Operational',
              cell: (s: S) => (s.operational ? <Badge tone="success">Operational</Badge> : <Badge>Not live</Badge>),
            },
            { key: 'tx', header: 'Monthly txns', cell: (s: S) => s.monthlyTxns.toLocaleString('en-IN') },
            {
              key: 'acc',
              header: 'Settlement',
              cell: (s: S) =>
                s.account ? `${s.account.type} · ${s.account.settlement} · ${maskAccount(s.account.accountNo)}` : 'Not mapped',
            },
            { key: 'legal', header: 'Legal status', cell: (s: S) => <StatusBadge value={legalStatusOf(s)} /> },
            {
              key: 'eng',
              header: 'Engineer',
              cell: (s: S) =>
                s.engineer ? `${s.engineer.name} (${s.engineer.type})` : <span className="text-warning-700">Not mapped</span>,
            },
          ]}
        />
      </TablePanel>
    </div>
  )
}

// ── Documents (agreement, KYC, NOC with versions) ────────────────────────
function DocViewerButton({ fileId }: { fileId: string }) {
  const toast = useToast()
  return (
    <Button
      size="sm"
      variant="brand-outline"
      icon="eye"
      onClick={() => openFile(fileId).catch((e) => toast.error('Could not open the file', message(e)))}
    >
      Open
    </Button>
  )
}
type DocRow = {
  docId: string
  type: string
  fileId: string
  name: string
  size: number
  version: number
  status: 'Current' | 'Superseded'
  note?: string
  uploadedByName: string
  uploadedAt: string
}
function DocumentsTab({ f, onNocCleared }: { f: Fr; onNocCleared: () => void }) {
  const toast = useToast()
  const allowFr = useRights('Franchise')
  const list = useApi(() => get<{ items: DocRow[] }>(`/franchises/${encodeURIComponent(f.frId)}/documents`), [f.frId])
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const entity = f.entity as EntityType
  const all = list.data?.items ?? []
  // latest first per type
  const docs = useMemo(() => {
    const m: Record<string, DocRow[]> = {}
    for (const d of all) (m[d.type] ??= []).push(d)
    for (const k of Object.keys(m)) m[k]!.sort((a, b) => b.version - a.version)
    return m
  }, [all])
  const types = [...new Set(['Agreement', ...(ENTITY_DOCS[entity] ?? []), 'NOC', ...Object.keys(docs)])]
  const versions = all
    .filter((v) => (!flt || v.type === flt) && matches(q, v.type, v.name, v.uploadedByName, v.note))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
  const canUpload = allowFr('Edit') && f.status !== 'Exited'
  const add = async (type: string, file: { name: string; size: number; fileId?: string }) => {
    if (!file.fileId) return void toast.error('The file was not stored on the server — upload it again')
    setBusy(type)
    try {
      const r = await post<{ document: DocRow; nocCleared: boolean }>(`/franchises/${encodeURIComponent(f.frId)}/documents`, {
        type,
        fileId: file.fileId,
      })
      toast.success(`${type} uploaded (v${r.document.version})`, r.nocCleared ? 'NOC pending cleared.' : undefined)
      list.reload()
      if (r.nocCleared) onNocCleared()
    } catch (e) {
      toast.error('The server rejected the document', message(e))
    } finally {
      setBusy(null)
    }
  }
  if (list.error && !list.data) return <ErrorState title="Documents not loaded" message={list.error} onRetry={list.reload} />
  if (!list.data) return <Loading />
  type V = DocRow
  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden">
        <CardHeader
          title="Documents"
          description={`Uploading again adds a new version; earlier versions are kept. Entity: ${f.entity}${f.nocPending ? ' · NOC pending' : ''}.`}
          icon="file"
        />
        <DataTable
          rows={types}
          rowKey={(t: string) => t}
          minWidth={980}
          columns={[
            { key: 't', header: 'Document', cell: (t: string) => <span className="font-medium">{t}</span> },
            {
              key: 'req',
              header: 'Required',
              cell: (t: string) => {
                const latest = docs[t]?.[0]
                const required = t === 'Agreement' || (ENTITY_DOCS[entity] ?? []).includes(t) || (t === 'NOC' && f.nocPending)
                return required ? (
                  <Badge tone={latest ? 'success' : 'warning'}>{latest ? 'Uploaded' : 'Pending'}</Badge>
                ) : (
                  <span className="text-subtle">Optional</span>
                )
              },
            },
            {
              key: 'file',
              header: 'Latest file',
              cell: (t: string) => {
                const l = docs[t]?.[0]
                return l ? (
                  <span className="flex items-center gap-1.5">
                    {l.name} ({fmtSize(l.size)})<DocViewerButton fileId={l.fileId} />
                  </span>
                ) : (
                  '—'
                )
              },
            },
            { key: 'v', header: 'Version', cell: (t: string) => (docs[t]?.[0] ? `v${docs[t]![0]!.version}` : '—') },
            {
              key: 'at',
              header: 'Uploaded on',
              cell: (t: string) => (docs[t]?.[0] ? <span className="whitespace-nowrap">{fmtDateTime(docs[t]![0]!.uploadedAt)}</span> : '—'),
            },
            { key: 'by', header: 'Uploaded by', cell: (t: string) => docs[t]?.[0]?.uploadedByName ?? '—' },
            {
              key: 'up',
              header: 'Upload new version',
              cell: (t: string) =>
                canUpload ? (
                  busy === t ? (
                    <span className="text-label text-muted">Saving…</span>
                  ) : (
                    <FileField
                      value={null}
                      entity="Franchise"
                      purpose="franchise-document"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(file) => file && void add(t, file)}
                    />
                  )
                ) : (
                  <span className="text-subtle">—</span>
                ),
            },
          ]}
        />
      </Card>
      <TablePanel
        title="Version list"
        q={q}
        setQ={setQ}
        filter={{ value: flt, onChange: setFlt, options: types, all: 'All documents' }}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'documents'),
            ['Document', 'Version', 'Status', 'File', 'Size', 'Uploaded on', 'Uploaded by', 'Note'],
            versions.map((v) => [v.type, `v${v.version}`, v.status, v.name, fmtSize(v.size), v.uploadedAt, v.uploadedByName, v.note ?? '']),
          )
        }
      >
        <DataTable
          rows={versions}
          rowKey={(v: V) => v.docId}
          minWidth={800}
          empty={<EmptyState icon="file" title="No documents uploaded yet" />}
          columns={[
            { key: 't', header: 'Document', cell: (v: V) => <span className="font-medium">{v.type}</span> },
            { key: 'v', header: 'Version', cell: (v: V) => `v${v.version}` },
            {
              key: 'st',
              header: 'Status',
              cell: (v: V) => <Badge tone={v.status === 'Current' ? 'success' : 'neutral'}>{v.status}</Badge>,
            },
            {
              key: 'n',
              header: 'File',
              cell: (v: V) => (
                <span className="flex items-center gap-1.5">
                  {v.name}
                  <DocViewerButton fileId={v.fileId} />
                </span>
              ),
            },
            { key: 's', header: 'Size', cell: (v: V) => fmtSize(v.size) },
            { key: 'at', header: 'Uploaded on', cell: (v: V) => <span className="whitespace-nowrap">{fmtDateTime(v.uploadedAt)}</span> },
            { key: 'by', header: 'Uploaded by', cell: (v: V) => v.uploadedByName },
          ]}
        />
      </TablePanel>
    </div>
  )
}

// ── History ──────────────────────────────────────────────────────────────
function HistoryTab({
  f,
  hist,
  reqs,
  onChanged,
}: {
  f: Fr
  hist: { data: History | null; error: string | null; loading: boolean; reload: () => void }
  reqs: Reqs
  onChanged: () => void
}) {
  const audit = useMasterAudit()
  const role = useMyRole()
  const [qe, setQe] = useState('')
  const [qa, setQa] = useState('')
  const [decide, setDecide] = useState<Act | null>(null)
  const [auditState, setAuditState] = useState<'loading' | 'ok' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    loadMasterAudit()
      .then(() => alive && setAuditState('ok'))
      .catch(() => alive && setAuditState('error'))
    return () => {
      alive = false
    }
  }, [])
  const canApprove = accessCan('franchise.master', 'Approve', role === 'Admin' || role === 'Super Admin', role)
  const entityReqs = (reqs.data?.items ?? []).filter(
    (r) => r.type === 'entity' && matches(qe, r.requestId, r.fromEntity, r.toEntity, r.reason, r.status),
  )
  const entityHist = [...(hist.data?.entityHistory ?? [])].reverse().filter((h) => matches(qe, h.from, h.to, h.by))
  const auditRows = audit.filter((a) => a.ref === f.frId && matches(qa, a.action, a.by, a.before, a.after))
  if (hist.error && !hist.data) return <ErrorState message={hist.error} onRetry={hist.reload} />
  if (!hist.data) return <Loading />
  type ER = (typeof entityReqs)[number]
  type EH = (typeof entityHist)[number]
  type AR = (typeof auditRows)[number]

  return (
    <div className="flex flex-col gap-4">
      <MappingHistoryPanel f={f} rows={hist.data.mappingHistory ?? []} />

      <TablePanel
        title="Entity type history & change requests"
        q={qe}
        setQ={setQe}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'entity-history'),
            ['Type', 'Ref', 'From', 'To', 'By', 'Date', 'Status', 'Reason / remark', 'Old details'],
            [
              ...entityHist.map((h) => ['Change', '', h.from, h.to, h.by, h.at, 'Applied', '', '']),
              ...entityReqs.map((r) => [
                'Request',
                r.requestId,
                r.fromEntity ?? '',
                r.toEntity ?? '',
                r.requestedBy.name,
                r.requestedAt,
                r.status,
                `${r.reason}${r.remark ? ` / ${r.remark}` : ''}`,
                r.oldDetails
                  ? `${r.oldDetails.companyName}; PAN ${r.oldDetails.pan ?? ''}; GST ${r.oldDetails.gstin ?? ''}; docs ${r.oldDetails.docs.join('|')}`
                  : '',
              ]),
            ],
          )
        }
      >
        {entityReqs.length + entityHist.length === 0 ? (
          <EmptyState icon="building" title="No entity type changes" description={`Current entity: ${f.entity}.`} />
        ) : (
          <>
            {entityReqs.length ? (
              <DataTable
                rows={entityReqs}
                rowKey={(r: ER) => r.requestId}
                minWidth={1100}
                columns={[
                  { key: 'id', header: 'Request', cell: (r: ER) => <span className="font-medium">{r.requestId}</span> },
                  { key: 'f', header: 'From', cell: (r: ER) => r.fromEntity ?? '—' },
                  { key: 't', header: 'To', cell: (r: ER) => r.toEntity ?? '—' },
                  { key: 'by', header: 'Requested by', cell: (r: ER) => r.requestedBy.name },
                  { key: 'at', header: 'Date', cell: (r: ER) => <span className="whitespace-nowrap">{fmtDateTime(r.requestedAt)}</span> },
                  { key: 's', header: 'Status', cell: (r: ER) => <StatusBadge value={r.status} /> },
                  {
                    key: 'r',
                    header: 'Reason',
                    cell: (r: ER) => (
                      <span className="block max-w-[14rem] whitespace-normal">
                        {r.reason}
                        {r.remark ? ` — ${r.remark}` : ''}
                      </span>
                    ),
                  },
                  {
                    key: 'old',
                    header: 'Old details preserved',
                    cell: (r: ER) =>
                      r.oldDetails ? (
                        <span className="block max-w-[16rem] whitespace-normal">
                          {r.oldDetails.companyName} · PAN {r.oldDetails.pan || '—'}
                          {r.oldDetails.gstin ? ` · GST ${r.oldDetails.gstin}` : ''}
                          {r.oldDetails.docs.length ? ` · ${r.oldDetails.docs.join(', ')}` : ''}
                        </span>
                      ) : (
                        '—'
                      ),
                  },
                  {
                    key: 'act',
                    header: '',
                    align: 'right',
                    cell: (r: ER) =>
                      r.status === 'Pending' ? (
                        canApprove ? (
                          <span className="flex justify-end gap-1.5">
                            <Button
                              icon="check"
                              variant="success-outline"
                              size="sm"
                              onClick={() => setDecide({ kind: 'ent', id: r.requestId, approve: true })}
                            >
                              Approve
                            </Button>
                            <Button
                              icon="x"
                              size="sm"
                              variant="danger-outline"
                              onClick={() => setDecide({ kind: 'ent', id: r.requestId, approve: false })}
                            >
                              Reject
                            </Button>
                          </span>
                        ) : (
                          <span className="text-subtle">Admin approval</span>
                        )
                      ) : (
                        '—'
                      ),
                  },
                ]}
              />
            ) : null}
            {entityHist.length ? (
              <DataTable
                rows={entityHist}
                rowKey={(h: EH) => `${h.at}-${h.to}`}
                minWidth={700}
                columns={[
                  { key: 'k', header: 'Applied change', cell: () => <Badge tone="success">Changed</Badge> },
                  { key: 'f', header: 'From', cell: (h: EH) => h.from },
                  { key: 't', header: 'To', cell: (h: EH) => h.to },
                  { key: 'by', header: 'Changed by', cell: (h: EH) => h.by },
                  { key: 'at', header: 'Date', cell: (h: EH) => <span className="whitespace-nowrap">{fmtDateTime(h.at)}</span> },
                ]}
              />
            ) : null}
          </>
        )}
      </TablePanel>

      <StatusLogPanel f={f} rows={hist.data.statusHistory ?? []} />

      <TablePanel
        title="Audit trail"
        q={qa}
        setQ={setQa}
        onDownload={() =>
          downloadCsv(
            csvName(f, 'audit'),
            ['Date', 'User', 'Entity', 'Action', 'Old data', 'New data'],
            auditRows.map((a) => [a.at, a.by, a.entity, a.action, a.before ?? '', a.after ?? '']),
          )
        }
      >
        {auditState === 'error' ? (
          <p className="border-b border-line px-4 py-1.5 text-caption text-warning-700">
            The server audit could not be loaded; showing entries recorded in this browser.
          </p>
        ) : null}
        <DataTable
          rows={auditRows.slice(0, 200)}
          loading={auditState === 'loading' && !auditRows.length}
          rowKey={(a: AR) => a.id}
          minWidth={900}
          empty={<EmptyState icon="history" title="No audit entries recorded for this franchise yet" />}
          columns={[
            { key: 'at', header: 'Date', cell: (a: AR) => <span className="whitespace-nowrap">{fmtDateTime(a.at)}</span> },
            { key: 'by', header: 'User', cell: (a: AR) => a.by },
            { key: 'e', header: 'Entity', cell: (a: AR) => a.entity },
            { key: 'a', header: 'Action', cell: (a: AR) => <span className="font-medium">{a.action}</span> },
            {
              key: 'b',
              header: 'Old data',
              cell: (a: AR) => <span className="block max-w-[18rem] whitespace-normal break-words">{a.before ?? '—'}</span>,
            },
            {
              key: 'n',
              header: 'New data',
              cell: (a: AR) => <span className="block max-w-[18rem] whitespace-normal break-words">{a.after ?? '—'}</span>,
            },
          ]}
        />
      </TablePanel>

      {decide ? (
        <DecisionModal
          key={decide.id}
          act={decide}
          onClose={() => {
            setDecide(null)
            onChanged()
          }}
        />
      ) : null}
    </div>
  )
}

function StatusLogPanel({ f, rows }: { f: Fr; rows: NonNullable<History['statusHistory']> }) {
  const [q, setQ] = useState('')
  const list = [...rows].reverse().filter((s) => matches(q, s.from, s.to, s.reason, s.by))
  type R = (typeof list)[number]
  return (
    <TablePanel
      title="Status changes"
      q={q}
      setQ={setQ}
      onDownload={() =>
        downloadCsv(
          csvName(f, 'status-history'),
          ['Date', 'From', 'To', 'Reason', 'By'],
          list.map((s) => [s.at, s.from, s.to, s.reason ?? '', s.by]),
        )
      }
    >
      <DataTable
        rows={list}
        rowKey={(s: R) => `${s.at}-${s.to}`}
        minWidth={700}
        empty={<EmptyState icon="history" title="No status changes recorded" />}
        columns={[
          { key: 'at', header: 'Date', cell: (s: R) => <span className="whitespace-nowrap">{fmtDateTime(s.at)}</span> },
          { key: 'f', header: 'From', cell: (s: R) => <StatusBadge value={s.from} /> },
          { key: 't', header: 'To', cell: (s: R) => <StatusBadge value={s.to} /> },
          { key: 'r', header: 'Reason', cell: (s: R) => <span className="block max-w-[24rem] whitespace-normal">{s.reason ?? '—'}</span> },
          { key: 'by', header: 'By', cell: (s: R) => s.by },
        ]}
      />
    </TablePanel>
  )
}

// ── Status ───────────────────────────────────────────────────────────────
function StatusTab({ f, hist, onChanged }: { f: Fr; hist: History | null; onChanged: () => void }) {
  const toast = useToast()
  const role = useMyRole()
  const allowFr = useRights('Franchise')
  const [to, setTo] = useState<NetworkStatus | ''>('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ to?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const locked = isLocked(f.status)
  // Current screen: Admin, Super Admin or Project Head; the server also needs Franchise › Approve.
  const canChange = accessCan(
    'franchise.master',
    'Approve',
    () => ['Admin', 'Super Admin', 'Project Head'].includes(role) && allowFr('Approve'),
    role,
  )
  const allowed = STATUS_FLOW[f.status] ?? []
  const options = MANAGED_STATUSES.filter((s) => s !== f.status)

  const save = async () => {
    const e: typeof errors = {}
    if (!to) e.to = 'Select the new status'
    else if (to === f.status) e.to = `Already ${f.status}`
    else if (to === 'Exited') e.to = 'Exit goes through Franchise exits (hand-over of the network)'
    else if (!allowed.includes(to)) e.to = `${f.status} cannot change to ${to}`
    if (reason.trim().length < 5) e.reason = 'Enter a reason (at least 5 characters)'
    setErrors(e)
    if (!to || Object.keys(e).length) return
    setBusy(true)
    try {
      const next = await post<Fr>(`/franchises/${encodeURIComponent(f.frId)}/status`, { status: to, reason: reason.trim() })
      mergeFranchise(next)
      toast.success(`Status changed to ${to}`)
      setTo('')
      setReason('')
      onChanged()
    } catch (err) {
      toast.error('The server rejected the status change', message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-label font-medium text-muted">Current status</span>
            <StatusBadge value={f.status} />
          </div>
          {locked ? (
            <p className="text-body text-muted">Status can be managed after the Admin approval of the registration.</p>
          ) : !canChange ? (
            <p className="text-body text-muted">
              Only Admin, Super Admin or Project Head (with Franchise › Approve) can change the status.
            </p>
          ) : (
            <>
              <Pills<NetworkStatus>
                label="New status *"
                value={to}
                options={options}
                onChange={(v) => (setTo(v), setErrors((x) => ({ ...x, to: undefined })))}
                error={errors.to}
                disabled={busy}
              />
              <p className="-mt-2 text-caption text-muted">
                Allowed from {f.status}: {allowed.length ? allowed.join(', ') : 'none'}.
              </p>
              {to === 'Exited' ? (
                <p className="text-label text-warning-700">
                  Exit keeps all sites, investment, account and legal history; reassign the network through{' '}
                  <Link to={`/franchise/exits/new?fr=${encodeURIComponent(f.frId)}`} className="font-medium text-brand-700 hover:underline">
                    a new exit request
                  </Link>
                  .
                </p>
              ) : null}
              <Field label="Reason" required error={errors.reason}>
                <Textarea
                  rows={3}
                  maxLength={300}
                  value={reason}
                  invalid={!!errors.reason}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (
                    setReason(e.target.value),
                    setErrors((x) => ({ ...x, reason: undefined }))
                  )}
                />
              </Field>
              <div className="flex justify-end">
                <Button icon="check" onClick={save} loading={busy}>
                  Save status
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
      <StatusLogPanel f={f} rows={hist?.statusHistory ?? []} />
    </div>
  )
}
