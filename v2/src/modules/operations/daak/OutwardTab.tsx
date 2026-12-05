// Daak › Outward Dak: dispatch register (Address Master pick + frozen snapshot, document, courier / AWB, charges and
// who paid, payment proof, delivery status with POD / return reason, Admin approval, HRMS expense link). Same store
// and calls as the current tab (`@/data/daakData` *Async → /courier/outward in API mode). Search / delivery status
// and the open record (`?open=ID`) live in the URL. Create / update: canManageDak; approve: Admin, not own dispatch.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { addHrmsExpense } from '@/data/hrmsExpenses'
import { apiEnabled } from '@/data/opsApi'
import { addressSnapshot, useAddresses, useHierarchy } from '@/data/workflow'
import {
  COURIER_COMPANIES, DELIVERY_STATUSES, DEPARTMENTS, DOCUMENT_TYPES, PAID_BY_KINDS,
  approveOutwardAsync, attachOutwardFileAsync, createDakExpenseAsync, createOutwardAsync, setDeliveryStatusAsync, useDaakState,
  type DeliveryStatus, type OutwardDak, type OutwardInput, type PaidByKind,
} from '@/data/daakData'
import { canApprove, canManageDak, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { searchAddresses, type PickedFile } from '@/pages/operations/recon2/util'
import { downloadCsv } from '@/lib/export'
import { Alert, Badge, Button, Card, DataTable, EmptyState, Field, Modal, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { MoneyInput, Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { onSelect } from '../shared'
import { AddressEditor } from './AddressTab'
import { AuditPanel, BASE, FileChip, FilePick, Info, SelectF, TextF, deliveryTone, expenseTone, fmtDt, rupees } from './ui'
import { ATTACHMENT_DOCUMENT_TYPES, DAK_BRANCHES, DISPATCH_BRANCHES, EMAIL_RE, outX, type OutwardExtras } from './sumitFields'

const DOC_MENU = [...new Set([...ATTACHMENT_DOCUMENT_TYPES, ...DOCUMENT_TYPES])]

/** Address Master picker — search and reuse a saved address, or add a new one. */
function AddressPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const list = useAddresses()
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const rows = useMemo(() => searchAddresses(list, q).slice(0, 8), [list, q])
  const picked = list.find((a) => a.id === value)
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[12px] font-semibold">
          Address Master ID <span className="text-danger-600">*</span>
        </span>
        <Button size="sm" variant="ghost" icon="plus" className="ml-auto" onClick={() => setAdding(true)}>
          New address
        </Button>
      </div>
      <SearchInput className="mb-2" value={q} onChange={setQ} placeholder="Search saved addresses…" aria-label="Search saved addresses" />
      <div className="max-h-44 space-y-1 overflow-y-auto">
        {rows.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={value === a.id}
            onClick={() => onChange(a.id)}
            className={`flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12px] ${value === a.id ? 'border-brand-500 bg-brand-50' : 'border-transparent hover:bg-sunken'}`}
          >
            <Icon name="mapPin" size={13} className="mt-0.5 shrink-0 text-brand-600" />
            <span className="min-w-0">
              <b>{a.id}</b> · {a.organization} — {a.name}
              <span className="block truncate text-muted">
                {a.line1}, {a.city} - {a.pin}
              </span>
            </span>
          </button>
        ))}
        {!rows.length ? <p className="text-[12px] text-muted">No saved address matches — add a new one.</p> : null}
      </div>
      {picked ? (
        <div className="mt-2 rounded-md bg-success-50 px-2.5 py-1.5 text-[12px] text-success-700">
          <b>Delivery Street Address & Pincode (frozen on save):</b> {addressSnapshot(picked)}
        </div>
      ) : null}
      {adding ? <AddressEditor onClose={() => setAdding(false)} onSaved={onChange} /> : null}
    </div>
  )
}

// Draft carries Sumit's extra fields (Dispatching Branch / Hub, Recipient Phone / Email, Handled By Staff, Dispatch Remarks / Bag Barcode, Particulars / Description)
type Draft = Omit<OutwardInput, 'copy' | 'paymentProof' | 'document'> & OutwardExtras & { copy: PickedFile | null; paymentProof: PickedFile | null }

function CreateOutwardModal({ onClose, me, people, inwardOptions }: { onClose: () => void; me: string; people: string[]; inwardOptions: string[] }) {
  const toast = useToast()
  const addresses = useAddresses()
  const [d, setD] = useState<Draft>(() => ({
    dispatchDate: new Date().toISOString().slice(0, 10), branch: DISPATCH_BRANCHES[0], recipientName: '', recipientPhone: '', recipientEmail: '', addressId: '',
    document: { name: '', type: '', reference: '', particulars: '' }, copy: null, courierCompany: '', awb: '', charges: 0, paidBy: { kind: 'Employee', name: me }, paymentProof: null,
    department: 'Operations', costCentre: '', handledBy: people.includes(me) ? me : '', remarks: '', inwardRef: '',
  }))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const pickAddress = (id: string) => {
    const a = addresses.find((x) => x.id === id)
    setD((x) => ({ ...x, addressId: id, recipientName: x.recipientName || (a ? `${a.name}, ${a.organization}` : ''), recipientPhone: x.recipientPhone || a?.phone || '' }))
  }
  const save = async () => {
    if (busy) return
    if (!d.branch) return setErr('Dispatching Branch / Hub is required.')
    if (!d.document.type) return setErr('Document Dropdown Menu is required.')
    if (d.recipientEmail && !EMAIL_RE.test(d.recipientEmail)) return setErr('Recipient Email is not a valid email address.')
    setBusy(true)
    const res = await createOutwardAsync({ ...d, copy: d.copy ?? undefined, paymentProof: d.paymentProof ?? undefined, inwardRef: d.inwardRef || undefined }).finally(() => setBusy(false))
    if (!res.ok) return setErr(res.error)
    toast.success(`Outward dak ${res.id} saved — address & courier details recorded`)
    onClose()
  }
  const paidByOptions = d.paidBy.kind === 'Employee' ? people : d.paidBy.kind === 'Department' ? DEPARTMENTS : ['Dexter India – Operations', 'Dexter India – Head Office']
  return (
    <Modal
      open
      size="2xl"
      title="New outward dak"
      description="The Outward Dak ID is generated on save"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Save & dispatch</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="text-[12px] font-semibold text-ink">1. Destination & Recipient Information</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextF label="Dispatch date" required type="date" value={d.dispatchDate} onChange={(v) => setD((x) => ({ ...x, dispatchDate: v }))} />
            <SelectF label="Dispatching Branch / Hub" required options={DISPATCH_BRANCHES} value={d.branch ?? ''} onChange={(v) => setD((x) => ({ ...x, branch: v }))} />
            <SelectF label="Courier Provider" required options={COURIER_COMPANIES} value={d.courierCompany} onChange={(v) => setD((x) => ({ ...x, courierCompany: v }))} />
            <TextF label="Docket / AWB Tracking Number" required={d.courierCompany !== 'By Hand'} placeholder="e.g. BD-994102911" value={d.awb} onChange={(v) => setD((x) => ({ ...x, awb: v }))} />
            <Field label="Postal / Courier Charges (₹)">
              {/* MoneyInput works in paise; the dak store keeps whole rupees */}
              <MoneyInput value={Math.round((d.charges || 0) * 100)} onChange={(p: number | null) => setD((x) => ({ ...x, charges: Math.max(0, (p ?? 0) / 100) }))} />
            </Field>
            <TextF label="Recipient Name / Entity" required placeholder="Franchisee / Bank Manager / Vendor" value={d.recipientName} onChange={(v) => setD((x) => ({ ...x, recipientName: v }))} />
            <TextF label="Recipient Phone" placeholder="+91 98250 XXXXX" value={d.recipientPhone ?? ''} onChange={(v) => setD((x) => ({ ...x, recipientPhone: v }))} />
            <TextF label="Recipient Email" type="email" placeholder="recipient@domain.com" value={d.recipientEmail ?? ''} onChange={(v) => setD((x) => ({ ...x, recipientEmail: v }))} />
            <SelectF label="Dispatching Department" options={DEPARTMENTS} value={d.department} onChange={(v) => setD((x) => ({ ...x, department: v }))} />
            <SelectF label="Handled By Staff" options={people} value={d.handledBy ?? ''} onChange={(v) => setD((x) => ({ ...x, handledBy: v }))} />
          </div>
          <AddressPicker value={d.addressId} onChange={pickAddress} />
          <TextF label="Dispatch Remarks / Bag Barcode" placeholder="e.g. High security sealed bag #SE-8841029" value={d.remarks ?? ''} onChange={(v) => setD((x) => ({ ...x, remarks: v }))} />
        </div>
        <div className="space-y-3">
          <div className="text-[12px] font-semibold text-ink">2. Consignment Content & Documents</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectF
              label="Document Dropdown Menu"
              required
              options={d.document.type && !DOC_MENU.includes(d.document.type) ? [...DOC_MENU, d.document.type] : DOC_MENU}
              value={d.document.type}
              onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, type: v, name: !x.document.name || x.document.name === x.document.type ? v : x.document.name } }))}
            />
            <TextF label="Document Name / Title" required placeholder="e.g. Countersigned Agreement - Agra Master" value={d.document.name} onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, name: v } }))} />
            <TextF label="Particulars / Description" className="sm:col-span-2" placeholder="Details of contents..." value={d.document.particulars ?? ''} onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, particulars: v } }))} />
            <TextF label="Document reference" placeholder="e.g. CBD-2026-1042 / AGR-…" value={d.document.reference} onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, reference: v } }))} />
            <SelectF label="Dispatching an inward dak? (optional)" options={inwardOptions} value={d.inwardRef ?? ''} onChange={(v) => setD((x) => ({ ...x, inwardRef: v }))} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold">Choose File (PDF, Image, Doc)</span>
            <FilePick label={d.copy ? 'Replace file' : 'Choose file'} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,image/*" onPick={(f) => setD((x) => ({ ...x, copy: f[0] }))} />
            {d.copy ? <FileChip name={d.copy.name} /> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectF
              label="Paid by"
              options={PAID_BY_KINDS}
              value={d.paidBy.kind}
              onChange={(v) => setD((x) => ({ ...x, paidBy: { kind: v as PaidByKind, name: v === 'Employee' ? me : v === 'Department' ? x.department : 'Dexter India – Operations' } }))}
            />
            <SelectF label={`Paid by — ${d.paidBy.kind.toLowerCase()}`} options={paidByOptions} value={d.paidBy.name} onChange={(v) => setD((x) => ({ ...x, paidBy: { ...x.paidBy, name: v } }))} />
            <TextF label="Project / site (cost centre)" className="sm:col-span-2" value={d.costCentre} onChange={(v) => setD((x) => ({ ...x, costCentre: v }))} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold">Payment proof</span>
            <FilePick label={d.paymentProof ? 'Replace receipt' : 'Upload receipt'} accept="image/*,.pdf" onPick={(f) => setD((x) => ({ ...x, paymentProof: f[0] }))} />
            {d.paymentProof ? <FileChip name={d.paymentProof.name} /> : null}
          </div>
          <Alert tone="info">
            After saving, use <b>Create HRMS expense</b> on the record to generate the linked expense / bill. Delivery status starts as <b>Dispatched</b>; Admin approval is logged separately.
          </Alert>
        </div>
      </div>
      {err ? <Alert className="mt-3">{err}</Alert> : null}
    </Modal>
  )
}

function OutwardDetail({ rec, onClose, canEdit, canApp, me }: { rec: OutwardDak; onClose: () => void; canEdit: boolean; canApp: boolean; me: string }) {
  const toast = useToast()
  const x = outX(rec)
  const { expenses } = useDaakState()
  const [tab, setTab] = useState<'details' | 'audit'>('details')
  const [status, setStatus] = useState<DeliveryStatus | ''>('')
  const [pod, setPod] = useState<PickedFile | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState('')
  const exp = expenses.find((e) => e.ref === rec.expenseRef)
  const own = [rec.trail.createdBy, rec.trail.submittedBy].includes(me)

  const applyStatus = async () => {
    if (!status) return
    setBusy('status')
    const res = await setDeliveryStatusAsync(rec.id, status, { pod: pod ?? undefined, reason }).finally(() => setBusy(''))
    if (!res.ok) return toast.error(res.error)
    toast.success(`Delivery status → ${status}`)
    setStatus('')
    setPod(null)
    setReason('')
  }
  const approve = async () => {
    setBusy('approve')
    const res = await approveOutwardAsync(rec.id).finally(() => setBusy(''))
    if (res.ok) toast.success('Dispatch approved')
    else toast.error(res.error)
  }
  const expense = async () => {
    setBusy('expense')
    const res = await createDakExpenseAsync(rec.id).finally(() => setBusy(''))
    if (!res.ok) return toast.error(res.error)
    if (apiEnabled) return toast.success(rec.charges > 0 ? `HRMS expense link: ${res.id}` : 'No charges — no expense needed')
    // Mock mode: mirror into the shared HRMS expense list (the workflow event was already emitted by createDakExpense)
    addHrmsExpense({
      source: 'Courier', refId: res.id, segment: 'Office', notify: false,
      date: rec.dispatchDate.split('-').reverse().join('.'), category: rec.courierCompany === 'India Post' ? 'Speed Post' : 'Courier & Postage Expenses',
      purpose: `${rec.document.name} to ${rec.recipientName}`, vendorRef: [rec.courierCompany, rec.awb].filter(Boolean).join(' ') || rec.id,
      amount: rec.charges, receiptName: rec.paymentProof?.name, remarks: `Outward ${rec.id}`,
      empName: rec.paidBy.name, department: rec.department,
    })
    toast.success(`HRMS expense ${res.id} created and linked`)
  }
  const attach = async (slot: 'copy' | 'paymentProof', f: PickedFile) => {
    setBusy(slot)
    const r = await attachOutwardFileAsync(rec.id, slot, f).finally(() => setBusy(''))
    if (r.ok) toast.success(slot === 'copy' ? 'Document copy uploaded' : 'Payment proof uploaded')
    else toast.error(r.error)
  }
  const fileRow = (label: string, file: OutwardDak['copy'], slot?: 'copy' | 'paymentProof') => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-32 text-[12px] font-semibold">{label}</span>
      {file ? <FileChip name={file.name} sub={fmtDt(file.at)} /> : <span className="text-[13px] text-muted">Not uploaded</span>}
      {slot && canEdit ? <FilePick label={file ? 'Replace' : 'Upload'} accept="image/*,.pdf" disabled={busy === slot} onPick={(f) => void attach(slot, f[0])} /> : null}
    </div>
  )

  return (
    <Modal open size="2xl" title={rec.id} description={`${rec.recipientName} · ${rec.courierCompany} ${rec.awb}`} onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge tone={deliveryTone(rec.deliveryStatus)} dot>{rec.deliveryStatus}</Badge>
        <Badge tone={rec.approval === 'Approved' ? 'success' : 'warning'}>{rec.approval === 'Approved' ? 'Approved' : 'Approval pending'}</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {rec.approval === 'Pending' && canApp ? (
            <Button size="sm" icon="checkCircle" loading={busy === 'approve'} disabled={own} title={own ? 'Maker-checker: you created this dispatch' : undefined} onClick={() => void approve()}>
              Approve dispatch
            </Button>
          ) : null}
          {canEdit && !rec.expenseRef && (!apiEnabled || rec.expenseStatus === 'Pending HRMS') ? (
            <Button size="sm" variant="secondary" icon="receipt" loading={busy === 'expense'} onClick={() => void expense()}>
              {apiEnabled ? 'Retry HRMS expense link' : 'Create HRMS expense'}
            </Button>
          ) : null}
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={(v: string) => setTab(v as typeof tab)}
        tabs={[
          { value: 'details', label: 'Details' },
          { value: 'audit', label: 'Audit history', count: rec.history.length },
        ]}
      />
      {tab === 'details' ? (
        <div className="mt-3 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Info k="Dispatch date">{rec.dispatchDate}</Info>
            <Info k="Dispatching Branch / Hub">{x.branch}</Info>
            <Info k="Recipient Name / Entity">{rec.recipientName}</Info>
            <Info k="Address Master ID">{rec.addressId}</Info>
            <Info k="Recipient Phone">{x.recipientPhone}</Info>
            <Info k="Recipient Email">{x.recipientEmail}</Info>
            <Info k="Dispatched by">{rec.dispatchedBy}</Info>
            <Info k="Handled By Staff">{x.handledBy}</Info>
            <Info k="Delivery Street Address & Pincode (snapshot at dispatch)" className="sm:col-span-4">
              <span className="rounded bg-success-50 px-1.5 py-0.5">{rec.addressSnapshot}</span>
            </Info>
            <Info k="Document Name / Title">{rec.document.name}</Info>
            <Info k="Document Dropdown Menu">{rec.document.type}</Info>
            <Info k="Reference">{rec.document.reference}</Info>
            <Info k="Inward ref.">{rec.inwardRef}</Info>
            <Info k="Particulars / Description" className="sm:col-span-4">{x.document.particulars}</Info>
            <Info k="Courier Provider">{rec.courierCompany}</Info>
            <Info k="Docket / AWB Tracking Number">{rec.awb}</Info>
            <Info k="Postal / Courier Charges (₹)">{rupees(rec.charges)}</Info>
            <Info k="Paid by">{rec.paidBy.kind}: {rec.paidBy.name}</Info>
            <Info k="Dispatching Department">{rec.department}</Info>
            <Info k="Project / site">{rec.costCentre}</Info>
            <Info k="Delivered at">{rec.deliveredAt ? fmtDt(rec.deliveredAt) : ''}</Info>
            <Info k="Return reason">{rec.returnReason}</Info>
            <Info k="Dispatch Remarks / Bag Barcode" className="sm:col-span-2">{x.remarks}</Info>
          </div>
          {fileRow('Document copy', rec.copy, 'copy')}
          {fileRow('Payment proof', rec.paymentProof, 'paymentProof')}
          {fileRow('Proof of delivery', rec.pod)}
          <div className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
              <Icon name="receipt" size={14} /> Expense reference (HRMS)
            </div>
            {exp ? (
              <div className="flex flex-wrap items-center gap-3 text-[13px]">
                <b className="text-brand-700">{exp.ref}</b>
                <span>
                  {exp.expenseHead} · {rupees(exp.amount)} · paid by {exp.paidBy}
                </span>
                <Badge tone={expenseTone(exp.status)}>{exp.status}</Badge>
                <Link to={`${BASE}/expenses`} className="text-brand-700 hover:underline">Linked expenses</Link>
              </div>
            ) : (
              <p className="text-[13px] text-muted">
                {apiEnabled
                  ? rec.expenseStatus === 'Not applicable' || !rec.charges
                    ? 'No charges — no expense needed.'
                    : `HRMS expense: ${rec.expenseStatus ?? 'not linked'}.`
                  : `No expense linked yet.${canEdit ? ' Use “Create HRMS expense” to generate the expense / bill reference.' : ''}`}
              </p>
            )}
          </div>
          {canEdit ? (
            <div className="rounded-lg border border-line p-3">
              <div className="mb-2 text-[13px] font-semibold">Update delivery status</div>
              <div className="flex flex-wrap items-end gap-2">
                <SelectF label="New status" className="w-44" options={DELIVERY_STATUSES.filter((s) => s !== rec.deliveryStatus)} value={status} onChange={(v) => setStatus(v as DeliveryStatus | '')} />
                {status === 'Delivered' ? (
                  <div className="flex items-center gap-2 pb-0.5">
                    <FilePick label={pod ? 'Replace POD' : 'Upload POD / acknowledgement'} accept="image/*,.pdf" onPick={(f) => setPod(f[0])} />
                    {pod ? <FileChip name={pod.name} /> : null}
                  </div>
                ) : null}
                <Button size="sm" loading={busy === 'status'} disabled={!status} onClick={() => void applyStatus()}>
                  Update
                </Button>
              </div>
              {status === 'Returned' ? (
                <Field label="Return reason" required className="mt-2">
                  <Textarea rows={2} value={reason} onChange={onSelect(setReason)} placeholder="Return reason (mandatory)" />
                </Field>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 grid gap-5 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-[12px] font-semibold">Created / approved / dispatched / delivered log</div>
            <ol className="space-y-2">
              {rec.history.map((h, i) => (
                <li key={`${h.at}-${i}`} className="rounded-md border border-line px-3 py-1.5 text-[13px]">
                  <b>{h.action}</b> {h.note ? <span className="text-ink-soft">— {h.note}</span> : null}
                  <div className="text-[11px] text-muted">
                    {fmtDt(h.at)} · {h.by}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <AuditPanel trail={rec.trail} />
        </div>
      )}
    </Modal>
  )
}

export default function OutwardTab() {
  const { outward, inward } = useDaakState()
  const h = useHierarchy()
  const u = useOpsUser()
  const canEdit = canManageDak(u)
  const people = useMemo(() => h.employees.filter((e) => e.status === 'Active').map((e) => e.name), [h.employees])
  const inwardOptions = useMemo(() => inward.filter((r) => r.status !== 'Dispatched').map((r) => r.id), [inward])
  const { values, page, update } = useUrlFilters(['q', 'status', 'branch', 'courier', 'open'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [creating, setCreating] = useState(false)
  const status = (DELIVERY_STATUSES as string[]).includes(values.status) ? (values.status as DeliveryStatus) : ''
  const open = outward.find((r) => r.id === values.open)

  const rows = useMemo(() => {
    const t = values.q.trim().toLowerCase()
    return outward.filter(
      (r) =>
        (!status || r.deliveryStatus === status) &&
        (!values.branch || outX(r).branch === values.branch) &&
        (!values.courier || r.courierCompany === values.courier) &&
        (!t || [r.id, r.recipientName, r.addressSnapshot, r.awb, r.courierCompany, r.document.name, r.document.reference, outX(r).document.particulars ?? '', outX(r).branch ?? '', outX(r).remarks ?? '', r.expenseRef ?? '', r.addressId].join(' ').toLowerCase().includes(t)),
    )
  }, [outward, values.q, status, values.branch, values.courier])
  const branches = useMemo(() => [...new Set([...DAK_BRANCHES, ...outward.map((r) => outX(r).branch ?? '').filter(Boolean)])], [outward])
  const hasFilter = Boolean(values.q || status || values.branch || values.courier)

  const exportCsv = () =>
    downloadCsv(
      'outward-dak',
      ['Outward Dak ID', 'Dispatch date', 'Dispatching Branch / Hub', 'Recipient Name / Entity', 'Recipient Phone', 'Recipient Email', 'Address ID', 'Delivery Street Address & Pincode', 'Document Name / Title', 'Document Dropdown Menu', 'Particulars / Description', 'Reference', 'Courier Provider', 'Docket / AWB Tracking Number', 'Postal / Courier Charges (₹)', 'Paid by', 'Dispatching Department', 'Handled By Staff', 'Project / site', 'Dispatch Remarks / Bag Barcode', 'Delivery status', 'POD', 'Expense ref', 'Approval'],
      rows.map((r) => { const o = outX(r); return [r.id, r.dispatchDate, o.branch ?? '', r.recipientName, o.recipientPhone ?? '', o.recipientEmail ?? '', r.addressId, r.addressSnapshot, r.document.name, r.document.type, o.document.particulars ?? '', r.document.reference, r.courierCompany, r.awb, String(r.charges), `${r.paidBy.kind}: ${r.paidBy.name}`, r.department, o.handledBy ?? '', r.costCentre, o.remarks ?? '', r.deliveryStatus, r.pod?.name ?? '', r.expenseRef ?? '', r.approval] }),
    )
  const setOpen = (id: string) => update({ open: id, page }, { replace: !id })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2">
          <Select className="w-48! shrink-0" value={status} onChange={onSelect((v) => update({ status: v }))} aria-label="Delivery status">
            <option value="">All statuses ({outward.length})</option>
            {DELIVERY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s} ({outward.filter((r) => r.deliveryStatus === s).length})
              </option>
            ))}
          </Select>
          <SearchInput className="min-w-44 flex-1" value={search.draft} onChange={search.onChange} placeholder="Search Records — Dak ID, Docket, Party, Contents, address, expense ref…" aria-label="Search Records" title="Search Records" />
          <Select className="w-44! shrink-0" value={values.branch} onChange={onSelect((v) => update({ branch: v }))} aria-label="Branch / Hub" title="Branch / Hub">
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
          <Select className="w-40! shrink-0" value={values.courier} onChange={onSelect((v) => update({ courier: v }))} aria-label="Courier Provider" title="Courier Provider">
            <option value="">All Couriers</option>
            {COURIER_COMPANIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          {hasFilter ? (
            <Button
              variant="ghost"
              size="sm"
              icon="x"
              onClick={() => {
                search.reset()
                update({ q: '', status: '', branch: '', courier: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
              Export
            </Button>
            {canEdit ? (
              <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
                New outward dak
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-muted" title="Create / update: Postal / Courier Executive or Admin">
                <Icon name="lock" size={12} /> View only
              </span>
            )}
          </div>
        </div>
        <DataTable
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: OutwardDak) => r.id}
          minWidth={1100}
          onRowClick={(r: OutwardDak) => setOpen(r.id)}
          empty={<EmptyState icon="send" title="No outward dak matches" description={hasFilter ? 'Try clearing the filters.' : undefined} />}
          columns={[
            { key: 'id', header: 'Dak ID & Date', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<><div className="font-semibold text-brand-700">{r.id}</div><div className="whitespace-nowrap text-[11px] text-muted">{r.dispatchDate}</div><div className="text-[11px] text-muted">{r.approval === 'Approved' ? 'Approved' : 'Approval pending'}</div></>) },
            { key: 'rcp', header: 'From / To (Party)', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<div className="max-w-72 truncate">{r.recipientName}<div className="truncate text-[11px] text-muted" title={r.addressSnapshot}>{r.addressId} · {r.addressSnapshot}</div></div>) },
            { key: 'br', header: 'Branch & Dept', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<>{outX(r).branch || '—'}<div className="text-[11px] text-muted">{r.department || '—'}</div></>) },
            { key: 'cour', header: 'Docket No. & Courier', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<>{r.awb || '—'}<div className="text-[11px] text-muted">{r.courierCompany}</div></>) },
            { key: 'doc', header: 'Documents in Dak', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<>{r.document.name}<div className="text-[11px] text-muted">{[r.document.type, r.document.reference].filter(Boolean).join(' · ')}</div></>) },
            { key: 'chg', header: 'Charges / paid by', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<><span className="tabular-nums">{rupees(r.charges)}</span><div className="text-[11px] text-muted">{r.paidBy.kind}: {r.paidBy.name}</div></>) },
            { key: 'exp', header: 'Expense ref.', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (r.expenseRef ? <span className="font-semibold text-success-700">{r.expenseRef}</span> : <span className="text-muted">—</span>) },
            { key: 'del', header: 'Delivery', className: 'whitespace-nowrap', cell: (r: OutwardDak) => (<><Badge tone={deliveryTone(r.deliveryStatus)} dot>{r.deliveryStatus}</Badge>{r.pod ? <div className="mt-1 text-[11px] text-success-700">POD ✓</div> : null}</>) },
            { key: 'open', header: '', className: 'whitespace-nowrap', cell: (r: OutwardDak) => <Button size="sm" variant="ghost" icon="eye" onClick={() => setOpen(r.id)}>Open</Button> },
          ]}
        />
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
      {creating ? <CreateOutwardModal onClose={() => setCreating(false)} me={u.name} people={people} inwardOptions={inwardOptions} /> : null}
      {open ? <OutwardDetail key={open.id} rec={open} onClose={() => setOpen('')} canEdit={canEdit} canApp={canApprove(u)} me={u.name} /> : null}
    </div>
  )
}
