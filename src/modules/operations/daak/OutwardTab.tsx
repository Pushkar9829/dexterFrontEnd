// Daak › Outward Dak: dispatch register (Address Master pick + frozen snapshot, document, courier / AWB, charges and
// who paid, payment proof, delivery status with POD / return reason, Admin approval, HRMS expense link). Same store
// and calls as the current tab (`@/data/daakData` *Async → /courier/outward in API mode). Search / delivery status
// and the open record (`?open=ID`) live in the URL. Create / update: canManageDak; approve: Admin, not own dispatch.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { addHrmsExpense } from '@/data/hrmsExpenses'
import { apiEnabled } from '@/data/opsApi'
import { useAccess, ownEntryOk } from '@/lib/access'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'
import { addressSnapshot, useAddresses, useHierarchy } from '@/data/workflow'
import { useSites } from '@/data/network'
import {
  DELIVERY_STATUSES,
  approveOutwardAsync,
  attachOutwardFileAsync,
  createDakExpenseAsync,
  createOutwardAsync,
  daakLoader,
  setDeliveryStatusAsync,
  useDaakState,
  type DeliveryStatus,
  type OutwardCheque,
  type OutwardDak,
  type OutwardInput,
} from '@/data/daakData'
import { canApprove, canManageDak, useOpsUser } from '../recon/opsAccess'
import { searchAddresses, type PickedFile } from '../recon/util'
import { downloadCsv } from '@/lib/export'
import { AuditPanel } from '@/modules/common/AuditPanel'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  Pagination,
  SearchInput,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { onSelect } from '../shared'
import { AddressEditor } from './AddressTab'
import { BASE, ComboAdd, SelectF, TextF, fmtDt, rupees } from './ui'
import {
  BY_HAND,
  CHEQUE_BANKS,
  DAK_BRANCHES,
  DAK_DEPARTMENTS,
  DISPATCH_BRANCHES,
  EMAIL_RE,
  addDakMasterAsync,
  outX,
  useDakMasterOptions,
  withCurrent,
  type DakMasterKind,
  type OutwardExtras,
} from './sumitFields'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { fmtDay, todayIso } from '@/lib/format'
import { Fact } from '@/ds/Facts'
import { Table } from '@/ds/Table'
import { FilePick, FileChip } from '@/modules/common/PickedFiles'
import { MoneyInput } from '@/ds/RupeeInput'

/** Staff picker entry: name + employee code (Employee master id, e.g. EMP-013). */
type Staff = { id: string; name: string }
const COMPANY_PAYER = 'Dexter India – Operations'
/** "Courier charges paid by" choices on the form (UAT 16.12: Company / Employee); older records may say Department. */
const PAYER_KINDS = ['Company', 'Employee'] as const
const blankCheque = (seq: number): OutwardCheque => ({ seq, chequeNo: '', chequeDate: '', bankName: '', amount: 0, payee: '', purpose: '' })
const chequeLine = (c: OutwardCheque) =>
  `${c.seq}. #${c.chequeNo} dt ${c.chequeDate} ${c.bankName} ${rupees(c.amount)} to ${c.payee}${c.purpose ? ` (${c.purpose})` : ''}`

/** Yes / No segmented toggle. */
function YesNo({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-label font-semibold text-ink">{label}</span>
      <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-line">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`px-3 py-1 text-label ${value === v ? 'bg-brand-600 font-semibold text-white' : 'bg-paper text-ink-soft hover:bg-sunken'}`}
          >
            {v ? 'Yes' : 'No'}
          </button>
        ))}
      </div>
    </div>
  )
}

/** "Cheque details" rows (UAT 16.12): S.No, Cheque No., Cheque Date, Bank Name, Amount (₹), Payee / Issued To, Purpose / Remark. */
function ChequeRows({ rows, onChange }: { rows: OutwardCheque[]; onChange: (rows: OutwardCheque[]) => void }) {
  const set = (i: number, patch: Partial<OutwardCheque>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const renumber = (list: OutwardCheque[]) => list.map((r, j) => ({ ...r, seq: j + 1 }))
  // bank-name suggestions: the 'banks' master (CHEQUE_BANKS offline / when empty); free text still allowed
  const bankMaster = useMasterOptions('banks', { fallback: CHEQUE_BANKS }).options
  const banks = bankMaster.length ? bankMaster.map((o) => o.value) : CHEQUE_BANKS
  const cols = 'lg:grid-cols-[2.25rem_7rem_9.5rem_minmax(0,1fr)_8rem_minmax(0,1fr)_minmax(0,1fr)_2rem]'
  return (
    <div className="space-y-2">
      <div className={`hidden gap-2 px-1 text-caption font-medium text-muted lg:grid ${cols}`}>
        <span>S.No</span>
        <span>Cheque No. *</span>
        <span>Cheque Date *</span>
        <span>Bank Name *</span>
        <span>Amount (₹) *</span>
        <span>Payee / Issued To *</span>
        <span>Purpose / Remark</span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div
          key={i}
          className={`grid grid-cols-2 items-center gap-2 rounded-md border border-line p-2 sm:grid-cols-3 lg:border-0 lg:p-0 ${cols}`}
        >
          <span className="text-body font-semibold text-ink tabular-nums">
            <span className="lg:hidden">Cheque </span>
            {i + 1}
          </span>
          <Input
            aria-label={`Cheque ${i + 1} — Cheque No.`}
            inputMode="numeric"
            maxLength={6}
            placeholder="6 digits"
            value={r.chequeNo}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { chequeNo: e.target.value.replace(/\D/g, '').slice(0, 6) })}
          />
          <Input
            aria-label={`Cheque ${i + 1} — Cheque Date`}
            type="date"
            value={r.chequeDate}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { chequeDate: e.target.value })}
          />
          <Input
            aria-label={`Cheque ${i + 1} — Bank Name`}
            list="dak-cheque-banks"
            placeholder="Bank name"
            value={r.bankName}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { bankName: e.target.value })}
          />
          <MoneyInput
            aria-label={`Cheque ${i + 1} — Amount`}
            value={Math.round((r.amount || 0) * 100)}
            onChange={(p: number | null) => set(i, { amount: Math.max(0, (p ?? 0) / 100) })}
          />
          <Input
            aria-label={`Cheque ${i + 1} — Payee / Issued To`}
            placeholder="Payee / issued to"
            value={r.payee}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { payee: e.target.value })}
          />
          <Input
            aria-label={`Cheque ${i + 1} — Purpose / Remark`}
            placeholder="Purpose / remark"
            value={r.purpose}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { purpose: e.target.value })}
          />
          <Button
            size="sm"
            variant="danger-outline"
            icon="trash"
            aria-label={`Remove cheque ${i + 1}`}
            title="Remove this cheque"
            disabled={rows.length === 1}
            onClick={() => onChange(renumber(rows.filter((_, j) => j !== i)))}
          />
        </div>
      ))}
      <datalist id="dak-cheque-banks">
        {banks.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <Button size="sm" variant="secondary" icon="plus" onClick={() => onChange([...rows, blankCheque(rows.length + 1)])}>
        Add another cheque
      </Button>
    </div>
  )
}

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
        <span className="text-label font-semibold">
          Address Master ID <span className="text-danger-600">*</span>
        </span>
        <Button size="sm" variant="secondary" icon="plus" className="ml-auto" onClick={() => setAdding(true)}>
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
            className={`flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left text-label ${value === a.id ? 'border-brand-500 bg-brand-50' : 'border-transparent hover:bg-sunken'}`}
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
        {!rows.length ? <p className="text-label text-muted">No saved address matches — add a new one.</p> : null}
      </div>
      {picked ? (
        <div className="mt-2 rounded-md bg-success-50 px-2.5 py-1.5 text-label text-success-700">
          <b>Delivery Street Address & Pincode (frozen on save):</b> {addressSnapshot(picked)}
        </div>
      ) : null}
      {adding ? <AddressEditor onClose={() => setAdding(false)} onSaved={onChange} /> : null}
    </div>
  )
}

// Draft carries Sumit's extra fields (Dispatching Branch / Hub, Recipient Phone / Email, Handled By Staff, Dispatch Remarks / Bag Barcode, Particulars / Description)
type Draft = Omit<OutwardInput, 'copy' | 'paymentProof' | 'document'> &
  OutwardExtras & { copy: PickedFile | null; paymentProof: PickedFile | null }

function CreateOutwardModal({
  onClose,
  me,
  staff,
  inwardOptions,
  costCentres,
}: {
  onClose: () => void
  me: string
  staff: Staff[]
  inwardOptions: string[]
  costCentres: string[]
}) {
  const toast = useToast()
  const addresses = useAddresses()
  const courierOptions = useDakMasterOptions('courier')
  const documentOptions = useDakMasterOptions('documentType')
  // admin-editable masters: dispatching branches are the 'dakBranches' options flagged meta.dispatch
  const branchMaster = useMasterOptions('dakBranches', { fallback: DISPATCH_BRANCHES })
  const dispatchOpts = branchMaster.info ? branchMaster.options.filter((o) => o.meta?.dispatch) : branchMaster.options
  const deptOpts = useMasterOptions('dakDepartments', { fallback: DAK_DEPARTMENTS }).options
  const people = useMemo(() => staff.map((p) => p.name), [staff])
  const codeOf = (name?: string) => staff.find((p) => p.name === name)?.id ?? ''
  const [d, setD] = useState<Draft>(() => ({
    dispatchDate: todayIso(),
    branch: DISPATCH_BRANCHES[0],
    recipientName: '',
    recipientPhone: '',
    recipientEmail: '',
    addressId: '',
    document: { name: '', type: '', reference: '', particulars: '' },
    copy: null,
    courierCompany: courierOptions[0] ?? '',
    awb: '',
    charges: 0,
    paidBy: { kind: 'Company', name: COMPANY_PAYER },
    paymentProof: null,
    department: 'ATM Operations & Logistics',
    costCentre: '',
    handledBy: people.includes(me) ? me : '',
    handledByCode: people.includes(me) ? codeOf(me) : '',
    remarks: '',
    inwardRef: '',
    chequeEnclosed: false,
    cheques: [blankCheque(1)],
  }))
  const addMaster = (kind: DakMasterKind) => async (v: string) => {
    const r = await addDakMasterAsync(kind, v)
    if (!r.ok) {
      toast.error(r.error)
      return null
    }
    toast.success(`“${r.value}” added to the ${kind === 'courier' ? 'Courier Provider' : 'Document'} list`)
    return r.value
  }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const pickAddress = (id: string) => {
    const a = addresses.find((x) => x.id === id)
    setD((x) => ({
      ...x,
      addressId: id,
      recipientName: x.recipientName || (a ? `${a.name}, ${a.organization}` : ''),
      recipientPhone: x.recipientPhone || a?.phone || '',
    }))
  }
  const save = async () => {
    if (busy) return
    if (!d.branch) return setErr('Dispatching Branch / Hub is required.')
    if (!d.document.type) return setErr('Document Dropdown Menu is required.')
    if (!d.courierCompany) return setErr('Courier Provider is required.')
    if (d.recipientEmail && !EMAIL_RE.test(d.recipientEmail)) return setErr('Recipient Email is not a valid email address.')
    if (d.paidBy.kind === 'Employee' && !d.paidBy.name) return setErr('Pick the employee who paid the courier charges.')
    setBusy(true)
    const res = await createOutwardAsync({
      ...d,
      cheques: d.chequeEnclosed ? d.cheques : [],
      copy: d.copy ?? undefined,
      paymentProof: d.paymentProof ?? undefined,
      inwardRef: d.inwardRef || undefined,
    }).finally(() => setBusy(false))
    if (!res.ok) return setErr(res.error)
    toast.success(`Outward dak ${res.id} saved — address & courier details recorded`)
    onClose()
  }
  const handledCode = d.handledByCode || codeOf(d.handledBy)
  return (
    <Modal
      open
      size="lg"
      title="New outward dak"
      description="The Outward Dak ID is generated on save"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save & dispatch
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <section className="space-y-3" aria-labelledby="dak-out-s1">
          <h3 id="dak-out-s1" className="border-b border-line pb-1 text-caption font-bold tracking-wider text-ink-soft uppercase">
            1. Destination & Recipient Information
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextF
              label="Dispatch date"
              required
              type="date"
              value={d.dispatchDate}
              onChange={(v) => setD((x) => ({ ...x, dispatchDate: v }))}
            />
            <SelectF
              label="Dispatching Branch / Hub"
              required
              options={dispatchOpts}
              value={d.branch ?? ''}
              onChange={(v) => setD((x) => ({ ...x, branch: v }))}
            />
            <TextF
              label="Recipient Name / Entity"
              required
              className="sm:col-span-2"
              placeholder="Franchisee / Bank Manager / Vendor"
              value={d.recipientName}
              onChange={(v) => setD((x) => ({ ...x, recipientName: v }))}
            />
            <TextF
              label="Recipient Phone"
              placeholder="+91 98250 XXXXX"
              value={d.recipientPhone ?? ''}
              onChange={(v) => setD((x) => ({ ...x, recipientPhone: v }))}
            />
            <TextF
              label="Recipient Email"
              type="email"
              placeholder="recipient@domain.com"
              value={d.recipientEmail ?? ''}
              onChange={(v) => setD((x) => ({ ...x, recipientEmail: v }))}
            />
          </div>
          <AddressPicker value={d.addressId} onChange={pickAddress} />
          <div className="grid gap-3 sm:grid-cols-2">
            <ComboAdd
              label="Courier Provider"
              required
              options={withCurrent(courierOptions, d.courierCompany)}
              value={d.courierCompany}
              onChange={(v) => setD((x) => ({ ...x, courierCompany: v }))}
              onAdd={addMaster('courier')}
              placeholder="Search or add a courier…"
            />
            <TextF
              label="Docket / AWB Tracking Number"
              required={!BY_HAND.includes(d.courierCompany)}
              placeholder="e.g. BD-994102911"
              value={d.awb}
              onChange={(v) => setD((x) => ({ ...x, awb: v }))}
            />
            <SelectF
              label="Dispatching Department"
              options={deptOpts}
              value={d.department}
              onChange={(v) => setD((x) => ({ ...x, department: v }))}
            />
            <Field
              label="Handled By Staff"
              hint={
                handledCode ? (
                  <>
                    Employee code: <b className="font-semibold text-ink">{handledCode}</b> (auto)
                  </>
                ) : (
                  'Employee code fills in automatically'
                )
              }
            >
              <Select
                value={d.handledBy ?? ''}
                onChange={onSelect((v) => setD((x) => ({ ...x, handledBy: v, handledByCode: codeOf(v) })))}
                aria-label="Handled By Staff"
              >
                <option value="">Select</option>
                {withCurrent(people, d.handledBy).map((n) => (
                  <option key={n} value={n}>
                    {n}
                    {codeOf(n) ? ` (${codeOf(n)})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <TextF
            label="Dispatch Remarks / Bag Barcode"
            placeholder="e.g. High security sealed bag #SE-8841029"
            value={d.remarks ?? ''}
            onChange={(v) => setD((x) => ({ ...x, remarks: v }))}
          />
        </section>
        <section className="space-y-3" aria-labelledby="dak-out-s2">
          <h3 id="dak-out-s2" className="border-b border-line pb-1 text-caption font-bold tracking-wider text-ink-soft uppercase">
            2. Consignment Content & Documents
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <ComboAdd
              label="Document Dropdown Menu"
              required
              options={withCurrent(documentOptions, d.document.type)}
              value={d.document.type}
              onChange={(v) =>
                setD((x) => ({
                  ...x,
                  document: { ...x.document, type: v, name: !x.document.name || x.document.name === x.document.type ? v : x.document.name },
                }))
              }
              onAdd={addMaster('documentType')}
              placeholder="Search or add a document…"
            />
            <TextF
              label="Document Name / Title"
              required
              placeholder="e.g. Countersigned Agreement - Agra Master"
              value={d.document.name}
              onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, name: v } }))}
            />
            <Field label="Particulars / Description" className="sm:col-span-2">
              <Textarea
                rows={4}
                className="w-full"
                placeholder="Details of contents…"
                value={d.document.particulars ?? ''}
                onChange={onSelect((v) => setD((x) => ({ ...x, document: { ...x.document, particulars: v } })))}
              />
            </Field>
            <TextF
              label="Document reference"
              placeholder="e.g. CBD-2026-1042 / AGR-…"
              value={d.document.reference}
              onChange={(v) => setD((x) => ({ ...x, document: { ...x.document, reference: v } }))}
            />
            <SelectF
              label="Dispatching an inward dak? (optional)"
              options={inwardOptions}
              value={d.inwardRef ?? ''}
              onChange={(v) => setD((x) => ({ ...x, inwardRef: v }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label font-semibold">Choose File (PDF, Image, Doc)</span>
            <FilePick
              label={d.copy ? 'Replace file' : 'Choose file'}
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,image/*"
              onPick={(f) => setD((x) => ({ ...x, copy: f[0] }))}
            />
            {d.copy ? <FileChip name={d.copy.name} /> : null}
          </div>
          <div className="space-y-3 rounded-lg border border-line p-3">
            <div className="text-label font-semibold text-ink">Courier charges & cost booking</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Postal / Courier Charges (₹)">
                {/* MoneyInput works in paise; the dak store keeps whole rupees */}
                <MoneyInput
                  value={Math.round((d.charges || 0) * 100)}
                  onChange={(p: number | null) => setD((x) => ({ ...x, charges: Math.max(0, (p ?? 0) / 100) }))}
                />
              </Field>
              <Field
                label="Courier charges paid by"
                hint="Who paid the courier charges. If an employee paid, an HRMS expense can be created for reimbursement."
              >
                <Select
                  value={d.paidBy.kind}
                  aria-label="Courier charges paid by"
                  onChange={onSelect((v) =>
                    setD((x) => ({
                      ...x,
                      paidBy:
                        v === 'Employee'
                          ? { kind: 'Employee', name: people.includes(me) ? me : '' }
                          : { kind: 'Company', name: COMPANY_PAYER },
                    })),
                  )}
                >
                  {PAYER_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </Select>
              </Field>
              {d.paidBy.kind === 'Employee' ? (
                <Field
                  label="Employee who paid (for reimbursement)"
                  required
                  className="sm:col-span-2"
                  hint={
                    codeOf(d.paidBy.name)
                      ? `Employee code: ${codeOf(d.paidBy.name)} · attach the payment receipt below`
                      : 'Attach the payment receipt below.'
                  }
                >
                  <Select
                    value={d.paidBy.name}
                    aria-label="Employee who paid"
                    onChange={onSelect((v) => setD((x) => ({ ...x, paidBy: { kind: 'Employee', name: v } })))}
                  >
                    <option value="">Select</option>
                    {withCurrent(people, d.paidBy.name).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <ComboAdd
                label="Charge to site / project (cost centre) — optional"
                className="sm:col-span-2"
                options={costCentres}
                value={d.costCentre}
                onChange={(v) => setD((x) => ({ ...x, costCentre: v }))}
                onAdd={async (v) => v}
                addLabel={(v) => <>Use “{v}”</>}
                clearable
                placeholder="Search Site ID / ATM ID / location…"
                hint="Site or project this courier cost is booked against."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label font-semibold">Payment proof</span>
              <FilePick
                label={d.paymentProof ? 'Replace receipt' : 'Upload receipt'}
                accept="image/*,.pdf"
                onPick={(f) => setD((x) => ({ ...x, paymentProof: f[0] }))}
              />
              {d.paymentProof ? <FileChip name={d.paymentProof.name} /> : null}
            </div>
          </div>
        </section>
      </div>
      <section className="mt-5 space-y-3 rounded-lg border border-line p-3" aria-labelledby="dak-out-chq">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 id="dak-out-chq" className="flex items-center gap-1.5 text-label font-semibold text-ink">
            <Icon name="banknote" size={14} className="text-brand-600" /> Cheque details
          </h3>
          <YesNo
            label="Cheque enclosed?"
            value={!!d.chequeEnclosed}
            onChange={(v) => setD((x) => ({ ...x, chequeEnclosed: v, cheques: x.cheques?.length ? x.cheques : [blankCheque(1)] }))}
          />
          <span className="text-caption text-muted">
            If any cheque is sent in this dak, list each one: which cheque, to whom, and its details.
          </span>
        </div>
        {d.chequeEnclosed ? <ChequeRows rows={d.cheques ?? []} onChange={(rows) => setD((x) => ({ ...x, cheques: rows }))} /> : null}
      </section>
      <Alert tone="info" className="mt-3">
        After saving, use <b>Create HRMS expense</b> on the record to generate the linked expense / bill. Delivery status starts as{' '}
        <b>Dispatched</b>; Admin approval is logged separately.
      </Alert>
      {err ? <Alert className="mt-3">{err}</Alert> : null}
    </Modal>
  )
}

function OutwardDetail({
  rec,
  onClose,
  canEdit,
  canApp,
  me,
}: {
  rec: OutwardDak
  onClose: () => void
  canEdit: boolean
  canApp: boolean
  me: string
}) {
  const toast = useToast()
  const x = outX(rec)
  const { expenses } = useDaakState()
  const [tab, setTab] = useState<'details' | 'audit'>('details')
  const [status, setStatus] = useState<DeliveryStatus | ''>('')
  const [pod, setPod] = useState<PickedFile | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState('')
  const [signKey, setSignKey] = useState(0)
  // RBAC phase 6: admin approval = chain ops.postal.outward · Approve (legacy / shadow → today's canApprove, unchanged)
  const { canChain } = useAccess()
  // pending multi-sign approval: hide "Approve dispatch" for a user who already signed or may not sign the next step
  const signoff = useChainApproveState('ops.postal.outward', rec.approval === 'Pending' ? rec.id : null, 'Approve', signKey)
  const chainApp = canChain('ops.postal.outward', 'Approve', canApp) && !signoff.hide
  const exp = expenses.find((e) => e.ref === rec.expenseRef)
  const own = !ownEntryOk('ops.postal.outward') && [rec.trail.createdBy, rec.trail.submittedBy].includes(me)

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
    else if (res.pending) {
      // RBAC phase 6: 202 — the approval is recorded, the next approver must sign; not a failure
      toast.info(res.error)
      void daakLoader.reload()
    } else toast.error(res.error)
    setSignKey((k) => k + 1)
  }
  const expense = async () => {
    setBusy('expense')
    const res = await createDakExpenseAsync(rec.id).finally(() => setBusy(''))
    if (!res.ok) return toast.error(res.error)
    if (apiEnabled) return toast.success(rec.charges > 0 ? `HRMS expense link: ${res.id}` : 'No charges — no expense needed')
    // Mock mode: mirror into the shared HRMS expense list (the workflow event was already emitted by createDakExpense)
    addHrmsExpense({
      source: 'Courier',
      refId: res.id,
      segment: 'Office',
      notify: false,
      date: rec.dispatchDate.split('-').reverse().join('.'),
      category: rec.courierCompany === 'India Post' ? 'Speed Post' : 'Courier & Postage Expenses',
      purpose: `${rec.document.name} to ${rec.recipientName}`,
      vendorRef: [rec.courierCompany, rec.awb].filter(Boolean).join(' ') || rec.id,
      amount: rec.charges,
      receiptName: rec.paymentProof?.name,
      remarks: `Outward ${rec.id}`,
      empName: rec.paidBy.name,
      department: rec.department,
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
      <span className="w-32 text-label font-semibold">{label}</span>
      {file ? <FileChip name={file.name} sub={fmtDt(file.at)} /> : <span className="text-body text-muted">Not uploaded</span>}
      {slot && canEdit ? (
        <FilePick
          label={file ? 'Replace' : 'Upload'}
          accept="image/*,.pdf"
          disabled={busy === slot}
          onPick={(f) => void attach(slot, f[0])}
        />
      ) : null}
    </div>
  )

  return (
    <Modal open size="2xl" title={rec.id} description={`${rec.recipientName} · ${rec.courierCompany} ${rec.awb}`} onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge value={rec.deliveryStatus} />
        <Badge tone={rec.approval === 'Approved' ? 'success' : 'warning'}>
          {rec.approval === 'Approved' ? 'Approved' : 'Approval pending'}
        </Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {rec.approval === 'Pending' && chainApp ? (
            <Button
              variant="success-outline"
              size="sm"
              icon="checkCircle"
              loading={busy === 'approve'}
              disabled={own}
              title={own ? 'Maker-checker: you created this dispatch' : undefined}
              onClick={() => void approve()}
            >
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
      {rec.approval === 'Pending' ? (
        <ChainSignoffs className="mb-3" chain="ops.postal.outward" refId={rec.id} data={signoff.signoffs} />
      ) : null}
      <Tabs
        chips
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
            <Fact label="Dispatch date">{fmtDay(rec.dispatchDate)}</Fact>
            <Fact label="Dispatching Branch / Hub">{x.branch}</Fact>
            <Fact label="Recipient Name / Entity">{rec.recipientName}</Fact>
            <Fact label="Address Master ID">{rec.addressId}</Fact>
            <Fact label="Recipient Phone">{x.recipientPhone}</Fact>
            <Fact label="Recipient Email">{x.recipientEmail}</Fact>
            <Fact label="Dispatched by">{rec.dispatchedBy}</Fact>
            <Fact label="Handled By Staff">
              {x.handledBy}
              {x.handledByCode ? (
                <span className="ml-1 rounded bg-sunken px-1.5 py-0.5 text-caption font-semibold text-ink-soft">{x.handledByCode}</span>
              ) : null}
            </Fact>
            <Fact label="Delivery Street Address & Pincode (snapshot at dispatch)" className="sm:col-span-4">
              <span className="rounded bg-success-50 px-1.5 py-0.5">{rec.addressSnapshot}</span>
            </Fact>
            <Fact label="Document Name / Title">{rec.document.name}</Fact>
            <Fact label="Document Dropdown Menu">{rec.document.type}</Fact>
            <Fact label="Reference">{rec.document.reference}</Fact>
            <Fact label="Inward ref.">{rec.inwardRef}</Fact>
            <Fact label="Particulars / Description" className="sm:col-span-4">
              <span className="whitespace-pre-line">{x.document.particulars}</span>
            </Fact>
            <Fact label="Courier Provider">{rec.courierCompany}</Fact>
            <Fact label="Docket / AWB Tracking Number">{rec.awb}</Fact>
            <Fact label="Postal / Courier Charges (₹)">{rupees(rec.charges)}</Fact>
            <Fact label="Courier charges paid by">
              {rec.paidBy.kind === 'Employee'
                ? `Employee (for reimbursement): ${rec.paidBy.name}`
                : `${rec.paidBy.kind}: ${rec.paidBy.name}`}
            </Fact>
            <Fact label="Dispatching Department">{rec.department}</Fact>
            <Fact label="Charged to site / project">{rec.costCentre}</Fact>
            <Fact label="Delivered at">{rec.deliveredAt ? fmtDt(rec.deliveredAt) : ''}</Fact>
            <Fact label="Return reason">{rec.returnReason}</Fact>
            <Fact label="Dispatch Remarks / Bag Barcode" className="sm:col-span-2">
              {x.remarks}
            </Fact>
          </div>
          <div className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center gap-2 text-body font-semibold">
              <Icon name="banknote" size={14} /> Cheque details
              <Badge tone={rec.chequeEnclosed ? 'info' : 'neutral'}>
                {rec.chequeEnclosed ? `Cheque enclosed · ${rec.cheques?.length ?? 0}` : 'No cheque enclosed'}
              </Badge>
            </div>
            {rec.chequeEnclosed && rec.cheques?.length ? (
              <div className="overflow-x-auto">
                <Table dense minWidth={640}>
                  <thead>
                    <tr>
                      {['S.No', 'Cheque No.', 'Cheque Date', 'Bank Name', 'Amount (₹)', 'Payee / Issued To', 'Purpose / Remark'].map(
                        (h) => (
                          <th key={h}>{h}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rec.cheques.map((c) => (
                      <tr key={c.seq}>
                        <td className="tabular-nums">{c.seq}</td>
                        <td className="font-semibold tabular-nums">{c.chequeNo}</td>
                        <td className="whitespace-nowrap">{fmtDay(c.chequeDate)}</td>
                        <td>{c.bankName}</td>
                        <td className="tabular-nums">{rupees(c.amount)}</td>
                        <td>{c.payee}</td>
                        <td className="text-ink-soft">{c.purpose || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            ) : null}
          </div>
          {fileRow('Document copy', rec.copy, 'copy')}
          {fileRow('Payment proof', rec.paymentProof, 'paymentProof')}
          {fileRow('Proof of delivery', rec.pod)}
          <div className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center gap-2 text-body font-semibold">
              <Icon name="receipt" size={14} /> Expense reference (HRMS)
            </div>
            {exp ? (
              <div className="flex flex-wrap items-center gap-3 text-body">
                <b className="text-brand-700">{exp.ref}</b>
                <span>
                  {exp.expenseHead} · {rupees(exp.amount)} · paid by {exp.paidBy}
                </span>
                <StatusBadge value={exp.status} />
                <Link to={`${BASE}/expenses`} className="text-brand-700 hover:underline">
                  Linked expenses
                </Link>
              </div>
            ) : (
              <p className="text-body text-muted">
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
              <div className="mb-2 text-body font-semibold">Update delivery status</div>
              <div className="flex flex-wrap items-end gap-2">
                <SelectF
                  label="New status"
                  className="w-44"
                  options={DELIVERY_STATUSES.filter((s) => s !== rec.deliveryStatus)}
                  value={status}
                  onChange={(v) => setStatus(v as DeliveryStatus | '')}
                />
                {status === 'Delivered' ? (
                  <div className="flex items-center gap-2 pb-0.5">
                    <FilePick
                      label={pod ? 'Replace POD' : 'Upload POD / acknowledgement'}
                      accept="image/*,.pdf"
                      onPick={(f) => setPod(f[0])}
                    />
                    {pod ? <FileChip name={pod.name} /> : null}
                  </div>
                ) : null}
                <Button icon="check" size="sm" loading={busy === 'status'} disabled={!status} onClick={() => void applyStatus()}>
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
            <div className="mb-2 text-label font-semibold">Created / approved / dispatched / delivered log</div>
            <Timeline oldestFirst items={rec.history.map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.note }))} />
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
  const staff = useMemo(() => h.employees.filter((e) => e.status === 'Active').map((e) => ({ id: e.id, name: e.name })), [h.employees])
  const { sites } = useSites()
  /** Cost-centre picker: Site Master sites + values already used on outward dak. */
  const costCentres = useMemo(
    () => [
      ...new Set([
        ...sites.map((x) => [x.siteId, x.atmId, x.location].filter(Boolean).join(' · ')),
        ...outward.map((r) => r.costCentre).filter(Boolean),
      ]),
    ],
    [sites, outward],
  )
  const courierOptions = useDakMasterOptions('courier')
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
        (!t ||
          [
            r.id,
            r.recipientName,
            r.addressSnapshot,
            r.awb,
            r.courierCompany,
            r.document.name,
            r.document.reference,
            outX(r).document.particulars ?? '',
            outX(r).branch ?? '',
            outX(r).remarks ?? '',
            r.expenseRef ?? '',
            r.addressId,
          ]
            .join(' ')
            .toLowerCase()
            .includes(t)),
    )
  }, [outward, values.q, status, values.branch, values.courier])
  const branchMaster = useMasterOptions('dakBranches', { fallback: DAK_BRANCHES }).options
  const branches = useMemo(
    () => [...new Set([...branchMaster.map((o) => o.value), ...outward.map((r) => outX(r).branch ?? '').filter(Boolean)])],
    [outward, branchMaster],
  )
  const hasFilter = Boolean(values.q || status || values.branch || values.courier)

  const exportCsv = () =>
    downloadCsv(
      'outward-dak',
      [
        'Outward Dak ID',
        'Dispatch date',
        'Dispatching Branch / Hub',
        'Recipient Name / Entity',
        'Recipient Phone',
        'Recipient Email',
        'Address ID',
        'Delivery Street Address & Pincode',
        'Document Name / Title',
        'Document Dropdown Menu',
        'Particulars / Description',
        'Reference',
        'Courier Provider',
        'Docket / AWB Tracking Number',
        'Postal / Courier Charges (₹)',
        'Courier charges paid by',
        'Dispatching Department',
        'Handled By Staff',
        'Employee code',
        'Charge to site / project',
        'Dispatch Remarks / Bag Barcode',
        'Cheque enclosed?',
        'Cheque details',
        'Delivery status',
        'POD',
        'Expense ref',
        'Approval',
      ],
      rows.map((r) => {
        const o = outX(r)
        return [
          r.id,
          r.dispatchDate,
          o.branch ?? '',
          r.recipientName,
          o.recipientPhone ?? '',
          o.recipientEmail ?? '',
          r.addressId,
          r.addressSnapshot,
          r.document.name,
          r.document.type,
          o.document.particulars ?? '',
          r.document.reference,
          r.courierCompany,
          r.awb,
          String(r.charges),
          `${r.paidBy.kind}: ${r.paidBy.name}`,
          r.department,
          o.handledBy ?? '',
          r.handledByCode ?? '',
          r.costCentre,
          o.remarks ?? '',
          r.chequeEnclosed ? 'Yes' : 'No',
          (r.cheques ?? []).map(chequeLine).join('; '),
          r.deliveryStatus,
          r.pod?.name ?? '',
          r.expenseRef ?? '',
          r.approval,
        ]
      }),
    )
  const setOpen = (id: string) => update({ open: id, page }, { replace: !id })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun="outward dak"
          view={
            <Select
              className="w-48! shrink-0"
              value={status}
              onChange={onSelect((v) => update({ status: v }))}
              aria-label="Delivery status"
            >
              <option value="">All statuses ({outward.length})</option>
              {DELIVERY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s} ({outward.filter((r) => r.deliveryStatus === s).length})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search Dak ID, Docket, Party, Contents, address, expense ref…',
            label: 'Search Records',
            title: 'Search Records',
          }}
        >
          <FiltersButton
            count={[values.branch, values.courier].filter(Boolean).length}
            onReset={() => (search.reset(), update({ q: '', status: '', branch: '', courier: '' }))}
          >
            <FilterField label="Branch / Hub">
              <Select
                value={values.branch}
                onChange={onSelect((v) => update({ branch: v }))}
                aria-label="Branch / Hub"
                title="Branch / Hub"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Courier Provider">
              <Select
                value={values.courier}
                onChange={onSelect((v) => update({ courier: v }))}
                aria-label="Courier Provider"
                title="Courier Provider"
              >
                <option value="">All Couriers</option>
                {withCurrent(courierOptions, values.courier).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
          {canEdit ? (
            <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
              New outward dak
            </Button>
          ) : (
            <span
              className="inline-flex items-center gap-1 whitespace-nowrap text-label text-muted"
              title="Create / update: Postal / Courier Executive or Admin"
            >
              <Icon name="lock" size={12} /> View only
            </span>
          )}
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: OutwardDak) => r.id}
          minWidth={1100}
          onRowClick={(r: OutwardDak) => setOpen(r.id)}
          empty={
            <EmptyState icon="send" title="No outward dak matches" description={hasFilter ? 'Try clearing the filters.' : undefined} />
          }
          columns={[
            {
              key: 'id',
              header: 'Dak ID & Date',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  <div className="font-semibold text-brand-700">{r.id}</div>
                  <div className="whitespace-nowrap text-caption text-muted">{fmtDay(r.dispatchDate)}</div>
                  <div className="text-caption text-muted">{r.approval === 'Approved' ? 'Approved' : 'Approval pending'}</div>
                </>
              ),
            },
            {
              key: 'rcp',
              header: 'From / To (Party)',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <div className="max-w-72 truncate">
                  {r.recipientName}
                  <div className="truncate text-caption text-muted" title={r.addressSnapshot}>
                    {r.addressId} · {r.addressSnapshot}
                  </div>
                </div>
              ),
            },
            {
              key: 'br',
              header: 'Branch, Dept & Staff',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  {outX(r).branch || '—'}
                  <div className="text-caption text-muted">{r.department || '—'}</div>
                  {r.handledBy ? (
                    <div className="text-caption text-muted">
                      {r.handledBy}
                      {r.handledByCode ? ` · ${r.handledByCode}` : ''}
                    </div>
                  ) : null}
                </>
              ),
            },
            {
              key: 'cour',
              header: 'Docket No. & Courier',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  {r.awb || '—'}
                  <div className="text-caption text-muted">{r.courierCompany}</div>
                </>
              ),
            },
            {
              key: 'doc',
              header: 'Documents in Dak',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  {r.document.name}
                  <div className="text-caption text-muted">{[r.document.type, r.document.reference].filter(Boolean).join(' · ')}</div>
                  {r.chequeEnclosed && r.cheques?.length ? (
                    <div className="text-caption text-brand-700">
                      {r.cheques.length} cheque{r.cheques.length > 1 ? 's' : ''} enclosed
                    </div>
                  ) : null}
                </>
              ),
            },
            {
              key: 'chg',
              header: 'Charges / paid by',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  <span className="tabular-nums">{rupees(r.charges)}</span>
                  <div className="text-caption text-muted">
                    {r.paidBy.kind}: {r.paidBy.name}
                  </div>
                </>
              ),
            },
            {
              key: 'exp',
              header: 'Expense ref.',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) =>
                r.expenseRef ? (
                  <span className="font-semibold text-success-700">{r.expenseRef}</span>
                ) : (
                  <span className="text-muted">—</span>
                ),
            },
            {
              key: 'del',
              header: 'Delivery',
              className: 'whitespace-nowrap',
              cell: (r: OutwardDak) => (
                <>
                  <StatusBadge value={r.deliveryStatus} />
                  {r.pod ? <div className="mt-1 text-caption text-success-700">POD ✓</div> : null}
                </>
              ),
            },
            {
              key: 'open',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: OutwardDak) => (
                <Button size="sm" icon="eye" onClick={() => setOpen(r.id)} variant="brand-outline">
                  Open
                </Button>
              ),
            },
          ]}
        />
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      {creating ? (
        <CreateOutwardModal
          onClose={() => setCreating(false)}
          me={u.name}
          staff={staff}
          inwardOptions={inwardOptions}
          costCentres={costCentres}
        />
      ) : null}
      {open ? (
        <OutwardDetail key={open.id} rec={open} onClose={() => setOpen('')} canEdit={canEdit} canApp={canApprove(u)} me={u.name} />
      ) : null}
    </div>
  )
}
