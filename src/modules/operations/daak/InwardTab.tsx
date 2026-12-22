// Daak › Inward Dak: register of everything received (receipt, sender, envelope, document, ownership, storage,
// legal / site / franchise mapping, tags, scans), custody transfers and audit. Same store and calls as the current
// tab (`@/data/daakData` *Async → /courier/inward in API mode). Search / status / tag and the open record
// (`?open=ID`) live in the URL. Create / update: Postal / Courier Executive or Admin (canManageDak), as before.
import { localNow } from '@/lib/helpers'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHierarchy } from '@/data/workflow'
import {
  DAK_MODES,
  DAK_TAGS,
  ENVELOPE_TYPES,
  INWARD_STATUSES,
  RACKS,
  addInwardScansAsync,
  createInwardAsync,
  searchInward,
  setInwardStatusAsync,
  setInwardTagsAsync,
  transferCustodyAsync,
  updateInwardAsync,
  useDaakState,
  type DakMode,
  type InwardDak,
  type InwardInput,
  type InwardStatus,
} from '@/data/daakData'
import { canManageDak, useOpsUser } from '../recon/opsAccess'
import type { PickedFile } from '../recon/util'
import { downloadCsv } from '@/lib/export'
import { AuditPanel } from '@/modules/common/AuditPanel'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_CARD, PIN_ACTIONS, Alert, Button, Card, DataTable, EmptyState, Field, Modal, Pagination, Select, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { MiniTable, onSelect } from '../shared'
import { BASE, SelectF, TagPicker, Tags, TextF, fmtDt, DAK_TONE, rupees } from './ui'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import {
  BY_HAND,
  CHEQUE_BANKS,
  CHEQUE_LINK_TYPES,
  COURIER_OPTIONS,
  DAK_BRANCHES,
  DAK_DEPARTMENTS,
  DOCUMENT_CATEGORIES,
  EMAIL_RE,
  inX,
  linkChequeToDakAsync,
  type ChequeLinkInput,
  type ChequeLinkType,
  type InwardExtras,
} from './sumitFields'
import { Fact } from '@/ds/Facts'
import { FilePick, FileChip } from '@/modules/common/PickedFiles'

const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

// Draft carries Sumit's extra fields too (Receiving Branch / Hub, Sender Email ID, Cheque Included?, Remarks / Condition Notes)
type Draft = Omit<InwardInput, 'scans' | 'sender'> & InwardExtras & { scans: (PickedFile & { kind: string })[] }
const emptyDraft = (receivedBy: string): Draft => ({
  receivedAt: localNow(),
  branch: DAK_BRANCHES[0],
  mode: 'Courier',
  courierCompany: COURIER_OPTIONS[0],
  docketNo: '',
  sender: { name: '', organization: '', address: '', phone: '', email: '' },
  envelope: { number: '', type: '', identification: '' },
  documentType: '',
  description: '',
  scans: [],
  receivedBy,
  department: DAK_DEPARTMENTS[0],
  owner: '',
  rack: '',
  register: '',
  mapping: { legalRef: '', siteId: '', atmId: '', franchise: '' },
  tags: [],
  chequeIncluded: false,
  remarks: '',
})
/** Sumit's required-field checks for the receipt (branch, courier, docket for Courier, sender email format). */
function draftError(d: Draft): string {
  if (!d.branch) return 'Receiving Branch / Hub is required.'
  if (!d.courierCompany) return 'Courier Service Provider is required.'
  if (d.mode === 'Courier' && !d.docketNo.trim()) return 'Docket / AWB Tracking No. is required for Courier.'
  if (d.sender.email && !EMAIL_RE.test(d.sender.email)) return 'Sender Email ID is not a valid email address.'
  return ''
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 border-b border-line pb-1 text-caption font-bold tracking-wider text-ink-soft uppercase">{title}</div>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  )
}

/** Every inward field — used for both create and edit. Lists = admin-editable masters (System Configuration › Masters);
 *  the value on the draft stays selectable when it was deactivated (old records). The constants are the offline fallback. */
function InwardFields({ d, set, people }: { d: Draft; set: (fn: (d: Draft) => Draft) => void; people: string[] }) {
  const branchOpts = useMasterOptions('dakBranches', { current: d.branch, fallback: DAK_BRANCHES }).options
  const courierOpts = useMasterOptions('couriers', { current: d.courierCompany, fallback: COURIER_OPTIONS }).options
  const deptOpts = useMasterOptions('dakDepartments', { current: d.department, fallback: DAK_DEPARTMENTS }).options
  const envOpts = useMasterOptions('dakEnvelopeTypes', { current: d.envelope.type, fallback: ENVELOPE_TYPES }).options
  const docOpts = useMasterOptions('dakDocumentCategories', { current: d.documentType, fallback: DOCUMENT_CATEGORIES }).options
  const rackOpts = useMasterOptions('dakRacks', { current: d.rack, fallback: RACKS }).options
  const modeOpts = useMasterOptions('dakModes', { fallback: DAK_MODES }).options
  return (
    <div className="space-y-4">
      <Group title="Receipt & sender">
        <TextF
          label="Received date & time"
          required
          type="datetime-local"
          value={d.receivedAt}
          onChange={(v) => set((x) => ({ ...x, receivedAt: v }))}
        />
        <SelectF
          label="Receiving Branch / Hub"
          required
          options={branchOpts}
          value={d.branch ?? ''}
          onChange={(v) => set((x) => ({ ...x, branch: v }))}
        />
        <SelectF
          label="Courier / postal mode"
          required
          options={modeOpts}
          value={d.mode}
          onChange={(v) =>
            set((x) => ({
              ...x,
              mode: v as DakMode,
              courierCompany: v === 'Hand Delivery' ? 'Hand Delivery' : v === 'Speed Post' ? 'Speed Post' : x.courierCompany,
            }))
          }
        />
        <SelectF
          label="Courier Service Provider"
          required
          options={courierOpts}
          value={d.courierCompany}
          // Sumit's provider list carries Speed Post / Hand Delivery: keep the v2 mode in step
          onChange={(v) =>
            set((x) => ({
              ...x,
              courierCompany: v,
              mode:
                v === 'Speed Post' || v === 'Hand Delivery'
                  ? v
                  : BY_HAND.includes(x.courierCompany) || x.courierCompany === 'Speed Post'
                    ? 'Courier'
                    : x.mode,
            }))
          }
        />
        <TextF
          label="Docket / AWB Tracking No."
          required={d.mode === 'Courier'}
          placeholder="e.g. BD-882910321"
          value={d.docketNo}
          onChange={(v) => set((x) => ({ ...x, docketNo: v }))}
        />
        <TextF
          label="Sender Party Name"
          required
          placeholder="Franchisee / Vendor / Bank Name"
          value={d.sender.name}
          onChange={(v) => set((x) => ({ ...x, sender: { ...x.sender, name: v } }))}
        />
        <TextF
          label="Sender Mobile / Phone"
          placeholder="+91 98250 XXXXX"
          value={d.sender.phone}
          onChange={(v) => set((x) => ({ ...x, sender: { ...x.sender, phone: v } }))}
        />
        <TextF
          label="Sender Email ID"
          type="email"
          placeholder="sender@domain.com"
          value={d.sender.email ?? ''}
          onChange={(v) => set((x) => ({ ...x, sender: { ...x.sender, email: v } }))}
        />
        <SelectF
          label="Handled By Staff"
          required
          options={people}
          value={d.receivedBy}
          onChange={(v) => set((x) => ({ ...x, receivedBy: v }))}
        />
        <SelectF
          label="Internal Recipient Department"
          options={deptOpts}
          value={d.department}
          onChange={(v) => set((x) => ({ ...x, department: v }))}
        />
        <TextF
          label="Sender Full Address"
          className="sm:col-span-2"
          placeholder="Origin city, street and pincode"
          value={d.sender.address}
          onChange={(v) => set((x) => ({ ...x, sender: { ...x.sender, address: v } }))}
        />
        <TextF
          label="Organisation"
          value={d.sender.organization}
          onChange={(v) => set((x) => ({ ...x, sender: { ...x.sender, organization: v } }))}
        />
        <TextF
          label="Register reference"
          placeholder="Inward Register Vol-7 / Pg 49"
          value={d.register}
          onChange={(v) => set((x) => ({ ...x, register: v }))}
        />
      </Group>
      <Group title="Envelope & document">
        <TextF
          label="Envelope number"
          value={d.envelope.number}
          onChange={(v) => set((x) => ({ ...x, envelope: { ...x.envelope, number: v } }))}
        />
        <SelectF
          label="Envelope type"
          options={envOpts}
          value={d.envelope.type}
          onChange={(v) => set((x) => ({ ...x, envelope: { ...x.envelope, type: v } }))}
        />
        <TextF
          label="Identification marks"
          value={d.envelope.identification}
          onChange={(v) => set((x) => ({ ...x, envelope: { ...x.envelope, identification: v } }))}
        />
        <SelectF
          label="Document Category"
          options={docOpts}
          value={d.documentType}
          onChange={(v) => set((x) => ({ ...x, documentType: v }))}
        />
        <Field label="Description / Details" required className="sm:col-span-2">
          <Textarea
            rows={2}
            placeholder="e.g. HDFC Cheque #482019"
            value={d.description}
            onChange={onSelect((v) => set((x) => ({ ...x, description: v })))}
          />
        </Field>
        <Field label="Cheque Included?">
          <Button
            size="sm"
            variant={d.chequeIncluded ? 'primary' : 'secondary'}
            icon={d.chequeIncluded ? 'check' : undefined}
            aria-pressed={!!d.chequeIncluded}
            className="w-full"
            onClick={() => set((x) => ({ ...x, chequeIncluded: !x.chequeIncluded }))}
          >
            {d.chequeIncluded ? 'YES' : 'NO'}
          </Button>
        </Field>
      </Group>
      <Group title="Ownership & storage">
        <SelectF label="Owner (responsible person)" options={people} value={d.owner} onChange={(v) => set((x) => ({ ...x, owner: v }))} />
        <SelectF label="Rack / storage location" options={rackOpts} value={d.rack} onChange={(v) => set((x) => ({ ...x, rack: v }))} />
      </Group>
      <Group title="Legal / site / franchise mapping">
        <TextF
          label="Legal ref."
          value={d.mapping.legalRef}
          onChange={(v) => set((x) => ({ ...x, mapping: { ...x.mapping, legalRef: v } }))}
        />
        <TextF label="Site ID" value={d.mapping.siteId} onChange={(v) => set((x) => ({ ...x, mapping: { ...x.mapping, siteId: v } }))} />
        <TextF label="ATM ID" value={d.mapping.atmId} onChange={(v) => set((x) => ({ ...x, mapping: { ...x.mapping, atmId: v } }))} />
        <TextF
          label="Franchise ID"
          value={d.mapping.franchise}
          onChange={(v) => set((x) => ({ ...x, mapping: { ...x.mapping, franchise: v } }))}
        />
      </Group>
      <div>
        <div className="mb-1 flex items-center gap-1.5 text-label font-medium text-ink-soft">
          <Icon name="tag" size={13} /> Tags
        </div>
        <TagPicker value={d.tags} onChange={(tags) => set((x) => ({ ...x, tags }))} />
      </div>
      <Field label="Remarks / Condition Notes">
        <Textarea
          rows={3}
          placeholder="Sealed condition, any tears, remarks on envelope..."
          value={d.remarks ?? ''}
          onChange={onSelect((v) => set((x) => ({ ...x, remarks: v })))}
        />
      </Field>
    </div>
  )
}

function CreateInwardModal({ onClose, people, me }: { onClose: () => void; people: string[]; me: string }) {
  const toast = useToast()
  const [d, setD] = useState<Draft>(() => emptyDraft(people.includes(me) ? me : (people[0] ?? me)))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (busy) return
    const bad = draftError(d)
    if (bad) return setErr(bad)
    setBusy(true)
    const res = await createInwardAsync({ ...d, receivedAt: new Date(d.receivedAt).toISOString() }).finally(() => setBusy(false))
    if (!res.ok) return setErr(res.error)
    toast.success(`Inward dak ${res.id} recorded`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="New inward dak"
      description="The Inward Dak ID is generated on save"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save inward dak
          </Button>
        </>
      }
    >
      <InwardFields d={d} set={setD} people={people} />
      <div className="mt-4">
        <div className="mb-1 text-label font-medium text-ink-soft">Scanned copy (envelope and document — photo / PDF)</div>
        <div className="flex flex-wrap items-center gap-2">
          <FilePick
            label="Envelope scan"
            accept="image/*,.pdf"
            multiple
            onPick={(fs) => setD((x) => ({ ...x, scans: [...x.scans, ...fs.map((f) => ({ ...f, kind: 'Envelope' }))] }))}
          />
          <FilePick
            label="Document scan"
            accept="image/*,.pdf"
            multiple
            onPick={(fs) => setD((x) => ({ ...x, scans: [...x.scans, ...fs.map((f) => ({ ...f, kind: 'Document' }))] }))}
          />
          {d.scans.map((s, i) => (
            <FileChip key={`${s.name}-${i}`} name={s.name} sub={s.kind} />
          ))}
        </div>
      </div>
      {err ? <Alert className="mt-3">{err}</Alert> : null}
    </Modal>
  )
}

function InwardDetail({ rec, onClose, people, canEdit }: { rec: InwardDak; onClose: () => void; people: string[]; canEdit: boolean }) {
  const toast = useToast()
  const [tab, setTab] = useState<'details' | 'custody' | 'audit'>('details')
  const [editing, setEditing] = useState<Draft | null>(null)
  const [reason, setReason] = useState('')
  const [to, setTo] = useState('')
  const [loc, setLoc] = useState('')
  const rackOpts = useMasterOptions('dakRacks', { fallback: RACKS }).options
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const nextStatus = INWARD_STATUSES[INWARD_STATUSES.indexOf(rec.status) + 1]

  const run = async (key: string, fn: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>, ok: string) => {
    setBusy(key)
    const res = await fn().finally(() => setBusy(''))
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    if (ok) toast.success(ok)
    return true
  }
  const x = inX(rec)
  const [linking, setLinking] = useState(false)
  const { cheques } = useDaakState()
  const linked = cheques.filter((c) => c.originatingDakId === rec.id)
  const startEdit = () => {
    setEditing({
      branch: x.branch ?? '',
      chequeIncluded: !!x.chequeIncluded,
      remarks: x.remarks ?? '',
      receivedAt: toLocalInput(rec.receivedAt),
      mode: rec.mode,
      courierCompany: rec.courierCompany,
      docketNo: rec.docketNo,
      sender: rec.sender,
      envelope: rec.envelope,
      documentType: rec.documentType,
      description: rec.description,
      scans: [],
      receivedBy: rec.receivedBy,
      department: rec.department,
      owner: rec.owner,
      rack: rec.rack,
      register: rec.register,
      mapping: rec.mapping,
      tags: rec.tags,
    })
    setReason('')
  }
  const saveEdit = async () => {
    if (!editing) return
    const bad = draftError(editing)
    if (bad) return toast.error(bad)
    // the edit form re-submits the receipt time as entered; keep the stored value when it did not change (minute precision)
    const receivedAt = toLocalInput(rec.receivedAt) === editing.receivedAt ? rec.receivedAt : new Date(editing.receivedAt).toISOString()
    if (
      await run(
        'edit',
        () => updateInwardAsync(rec.id, { ...editing, scans: rec.scans, receivedAt }, reason),
        'Inward dak updated — changes logged',
      )
    )
      setEditing(null)
  }
  const advance = () => {
    if (!nextStatus || nextStatus === 'Dispatched') return
    void run('status', () => setInwardStatusAsync(rec.id, nextStatus), `Marked ${nextStatus}`)
  }
  const addScans = (fs: PickedFile[], kind: string) => void run('scan', () => addInwardScansAsync(rec.id, fs, kind), 'Scan uploaded')
  const doTransfer = async () => {
    if (await run('transfer', () => transferCustodyAsync(rec.id, to, loc, note), `Custody transferred to ${to}`)) {
      setTo('')
      setLoc('')
      setNote('')
    }
  }

  return (
    <Modal
      open
      size="2xl"
      title={rec.id}
      description={`${rec.sender.name}${rec.sender.organization ? ` · ${rec.sender.organization}` : ''}`}
      onClose={onClose}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge value={rec.status} map={DAK_TONE} />
        <span className="text-body text-muted">
          Custodian <b className="text-ink">{rec.custodian}</b>
          {rec.rack ? <> · {rec.rack}</> : null}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {canEdit && !editing && nextStatus && nextStatus !== 'Dispatched' ? (
            <Button icon="check" size="sm" loading={busy === 'status'} onClick={advance}>
              Mark {nextStatus}
            </Button>
          ) : null}
          {canEdit && !editing ? (
            <Button size="sm" variant="edit-outline" icon="edit" onClick={startEdit}>
              Edit
            </Button>
          ) : null}
          {!canEdit ? (
            <span className="inline-flex items-center gap-1 text-label text-muted">
              <Icon name="lock" size={12} /> Read only — Postal / Courier Executive or Admin can update
            </span>
          ) : null}
        </div>
      </div>
      <Tabs
        chips
        value={tab}
        onChange={(v: string) => setTab(v as typeof tab)}
        tabs={[
          { value: 'details', label: 'Details' },
          { value: 'custody', label: 'Custody & movement', count: rec.history.length },
          { value: 'audit', label: 'Audit' },
        ]}
      />

      {tab === 'details' && editing ? (
        <div className="mt-3">
          <InwardFields d={editing} set={(fn) => setEditing((x) => (x ? fn(x) : x))} people={people} />
          <div className="mt-4 rounded-lg border border-warning-600/30 bg-warning-50 p-3">
            <Field label="Modification reason" required hint="Stored in the audit trail.">
              <Textarea rows={2} value={reason} onChange={onSelect(setReason)} placeholder="Reason (mandatory)" />
            </Field>
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="danger-outline" icon="x" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button icon="check" size="sm" loading={busy === 'edit'} disabled={!reason.trim()} onClick={() => void saveEdit()}>
                Save changes
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'details' && !editing ? (
        <div className="mt-3 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Fact label="Received">{fmtDt(rec.receivedAt)}</Fact>
            <Fact label="Receiving Branch / Hub">{x.branch}</Fact>
            <Fact label="Courier Service Provider">
              {rec.mode} · {rec.courierCompany || '—'}
            </Fact>
            <Fact label="Docket / AWB Tracking No.">{rec.docketNo}</Fact>
            <Fact label="Sender Party Name" className="sm:col-span-2">
              {rec.sender.name}
              {rec.sender.organization && `, ${rec.sender.organization}`}
            </Fact>
            <Fact label="Sender Mobile / Phone">{rec.sender.phone}</Fact>
            <Fact label="Sender Email ID">{x.sender.email}</Fact>
            <Fact label="Sender Full Address" className="sm:col-span-2">
              {rec.sender.address}
            </Fact>
            <Fact label="Handled By Staff">{rec.receivedBy}</Fact>
            <Fact label="Cheque Included?">{x.chequeIncluded ? 'YES' : 'NO'}</Fact>
            <Fact label="Envelope">
              {[rec.envelope.number, rec.envelope.type].filter(Boolean).join(' · ')}
              <div className="text-label text-muted">{rec.envelope.identification}</div>
            </Fact>
            <Fact label="Document Category">{rec.documentType}</Fact>
            <Fact label="Description / Details" className="sm:col-span-4">
              {rec.description}
            </Fact>
            <Fact label="Internal Recipient Department / owner">{[rec.department, rec.owner].filter(Boolean).join(' · ')}</Fact>
            <Fact label="Rack / storage">{rec.rack}</Fact>
            <Fact label="Register reference">{rec.register}</Fact>
            <Fact label="Outward ref.">{rec.outwardRef}</Fact>
            <Fact label="Legal ref.">{rec.mapping.legalRef}</Fact>
            <Fact label="Site ID">{rec.mapping.siteId}</Fact>
            <Fact label="ATM ID">{rec.mapping.atmId}</Fact>
            <Fact label="Franchise">{rec.mapping.franchise}</Fact>
            <Fact label="Remarks / Condition Notes" className="sm:col-span-4">
              {x.remarks}
            </Fact>
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-label font-semibold">
              Cheques linked to this dak ({linked.length})
              {canEdit ? (
                <Button size="sm" variant="secondary" icon="landmark" onClick={() => setLinking(true)}>
                  Link cheque
                </Button>
              ) : null}
            </div>
            {linked.length ? (
              <ul className="space-y-1 text-label">
                {linked.map((c) => (
                  <li key={c.chequeId} className="flex flex-wrap items-center gap-2 rounded-md border border-line px-2.5 py-1">
                    <b className="text-brand-700">{c.chequeId}</b> Cheque #{c.chequeNumber}{' '}
                    <span className="text-muted">({c.bankName})</span>
                    <span className="ml-auto font-semibold tabular-nums">{rupees(c.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-body text-muted">{x.chequeIncluded ? 'Cheque declared — not linked yet.' : '— No cheques —'}</span>
            )}
          </div>
          <div>
            <div className="mb-1.5 text-label font-semibold">Tags</div>
            <TagPicker
              value={rec.tags}
              disabled={!canEdit}
              onChange={(t) =>
                void setInwardTagsAsync(rec.id, t).then((r) => {
                  if (!r.ok) toast.error(r.error)
                })
              }
            />
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-label font-semibold">
              Scanned copies
              {canEdit ? (
                <>
                  <FilePick
                    label="Add envelope scan"
                    accept="image/*,.pdf"
                    multiple
                    disabled={busy === 'scan'}
                    onPick={(fs) => addScans(fs, 'Envelope')}
                  />
                  <FilePick
                    label="Add document scan"
                    accept="image/*,.pdf"
                    multiple
                    disabled={busy === 'scan'}
                    onPick={(fs) => addScans(fs, 'Document')}
                  />
                </>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {rec.scans.length ? (
                rec.scans.map((s) => <FileChip key={s.name} name={s.name} sub={`${s.kind} · ${fmtDt(s.at)}`} />)
              ) : (
                <span className="text-body text-muted">No scan uploaded yet.</span>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'custody' ? (
        <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_280px]">
          <Card className="overflow-hidden">
            <MiniTable
              heads={['When', 'Action', 'From → To', 'Location', 'By', 'Note']}
              empty="No movement yet."
              rows={rec.history.map((h) => [
                <span className="whitespace-nowrap">{fmtDt(h.at)}</span>,
                <span className="font-medium">{h.action}</span>,
                h.from || h.to ? `${h.from ?? '—'} → ${h.to ?? '—'}` : '—',
                h.location ?? '—',
                h.by,
                h.note ?? '',
              ])}
            />
          </Card>
          <div className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center gap-1.5 text-body font-semibold">
              <Icon name="arrowLeftRight" size={14} /> Transfer custody
            </div>
            {canEdit ? (
              <div className="space-y-2.5">
                <SelectF label="Hand over to" options={people.filter((p) => p !== rec.custodian)} value={to} onChange={setTo} />
                <SelectF label="New storage location (optional)" options={rackOpts} value={loc} onChange={setLoc} />
                <TextF label="Note" value={note} onChange={setNote} />
                <Button
                  icon="send"
                  size="sm"
                  className="w-full"
                  loading={busy === 'transfer'}
                  disabled={!to}
                  onClick={() => void doTransfer()}
                >
                  Transfer custody
                </Button>
              </div>
            ) : (
              <p className="text-body text-muted">Only the Postal / Courier Executive or Admin can transfer custody.</p>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'audit' ? (
        <div className="mt-3">
          <AuditPanel trail={rec.trail} />
        </div>
      ) : null}
      {linking ? <ChequeLinkModal rec={rec} onClose={() => setLinking(false)} /> : null}
    </Modal>
  )
}

/** Sumit's "Cheque Linking Studio": enter a physical cheque found in this dak; saved to the cheques-in-custody register. */
function ChequeLinkModal({ rec, onClose }: { rec: InwardDak; onClose: () => void }) {
  const toast = useToast()
  const [c, setC] = useState<ChequeLinkInput>(() => ({
    chequeNumber: '',
    bankName: CHEQUE_BANKS[0],
    branchName: '',
    amount: 0,
    partyName: rec.sender.name,
    franchiseeId: rec.mapping.franchise,
    atmId: rec.mapping.atmId,
    linkType: 'CONTAINS',
    custodian: rec.custodian,
    vaultLocation: rec.rack,
    notes: '',
  }))
  // drawn-on bank: the 'banks' master (CHEQUE_BANKS when it is empty / offline)
  const bankMaster = useMasterOptions('banks', { current: c.bankName, fallback: CHEQUE_BANKS }).options
  const bankOpts = bankMaster.some((o) => !o.inactive) ? bankMaster : CHEQUE_BANKS
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<ChequeLinkInput>) => setC((x) => ({ ...x, ...p }))
  const save = async () => {
    if (busy) return
    setBusy(true)
    const res = await linkChequeToDakAsync(rec.id, c).finally(() => setBusy(false))
    if (!res.ok) return setErr(res.error)
    toast.success(`Cheque ${res.id} linked to ${rec.id}`)
    onClose()
  }
  return (
    <Modal
      open
      size="2xl"
      title="Cheque Linking Studio"
      description={`${rec.id} · Docket: ${rec.docketNo || '—'} • ${rec.courierCompany || rec.mode} · Sender: ${rec.sender.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="plus" loading={busy} onClick={() => void save()}>
            Link cheque
          </Button>
        </>
      }
    >
      <div className="mb-2 text-label font-semibold text-ink">Enter Physical Cheque Instrument Details</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextF
          label="Cheque Number (6 Digits)"
          required
          placeholder="e.g. 482019"
          value={c.chequeNumber}
          onChange={(v) => set({ chequeNumber: v.replace(/\D/g, '').slice(0, 6) })}
        />
        <SelectF label="Drawn On Bank" required options={bankOpts} value={c.bankName} onChange={(v) => set({ bankName: v })} />
        <TextF label="Bank Branch" value={c.branchName} onChange={(v) => set({ branchName: v })} />
        <TextF
          label="Cheque Amount (₹)"
          required
          type="number"
          min={0}
          value={c.amount ? String(c.amount) : ''}
          onChange={(v) => set({ amount: Math.max(0, Number(v) || 0) })}
        />
        <TextF label="Party / Account Name" required value={c.partyName} onChange={(v) => set({ partyName: v })} />
        <TextF label="Franchisee ID" value={c.franchiseeId} onChange={(v) => set({ franchiseeId: v })} />
        <TextF label="Associated ATM ID" value={c.atmId} onChange={(v) => set({ atmId: v })} />
        <Field label="Relationship / Link Type" required>
          <Select value={c.linkType} onChange={onSelect((v) => set({ linkType: v as ChequeLinkType }))}>
            {CHEQUE_LINK_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <TextF label="Physical Custodian Assignee" value={c.custodian} onChange={(v) => set({ custodian: v })} />
        <TextF
          label="Vault Safe / Locker ID"
          placeholder="e.g. Locker B-14, Fireproof Safe 2"
          value={c.vaultLocation}
          onChange={(v) => set({ vaultLocation: v })}
        />
        <TextF label="Verification & Linking Notes" className="sm:col-span-2" value={c.notes} onChange={(v) => set({ notes: v })} />
      </div>
      {err ? <Alert className="mt-3">{err}</Alert> : null}
    </Modal>
  )
}

export default function InwardTab() {
  const { inward, cheques } = useDaakState()
  const h = useHierarchy()
  const u = useOpsUser()
  const canEdit = canManageDak(u)
  const people = useMemo(() => h.employees.filter((e) => e.status === 'Active').map((e) => e.name), [h.employees])
  const { values, page, update } = useUrlFilters(['q', 'status', 'tag', 'branch', 'courier', 'open'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [creating, setCreating] = useState(false)
  const status = (INWARD_STATUSES as string[]).includes(values.status) ? (values.status as InwardStatus) : ''
  const open = inward.find((r) => r.id === values.open)

  const rows = useMemo(
    () =>
      searchInward(inward, values.q).filter(
        (r) =>
          (!status || r.status === status) &&
          (!values.tag || r.tags.includes(values.tag)) &&
          (!values.branch || inX(r).branch === values.branch) &&
          (!values.courier || r.courierCompany === values.courier),
      ),
    [inward, values.q, status, values.tag, values.branch, values.courier],
  )
  // filters: the masters' active values plus values found on the records
  const tagMaster = useMasterOptions('dakTags', { fallback: DAK_TAGS }).options
  const branchMaster = useMasterOptions('dakBranches', { fallback: DAK_BRANCHES }).options
  const courierFilter = useMasterOptions('couriers', { fallback: COURIER_OPTIONS }).options
  const tags = useMemo(() => [...new Set([...tagMaster.map((o) => o.value), ...inward.flatMap((r) => r.tags)])], [inward, tagMaster])
  const branches = useMemo(
    () => [...new Set([...branchMaster.map((o) => o.value), ...inward.map((r) => inX(r).branch ?? '').filter(Boolean)])],
    [inward, branchMaster],
  )
  const chequeCount = (id: string) => cheques.filter((c) => c.originatingDakId === id).length
  const hasFilter = Boolean(values.q || status || values.tag || values.branch || values.courier)

  const exportCsv = () =>
    downloadCsv(
      'inward-dak',
      [
        'Inward Dak ID',
        'Received',
        'Receiving Branch / Hub',
        'Mode',
        'Courier Service Provider',
        'Docket / AWB Tracking No.',
        'Sender Party Name',
        'Organisation',
        'Sender Mobile / Phone',
        'Sender Email ID',
        'Envelope',
        'Document',
        'Handled By Staff',
        'Internal Recipient Department',
        'Owner',
        'Custodian',
        'Rack',
        'Register',
        'Legal ref',
        'Site',
        'ATM',
        'Franchise',
        'Tags',
        'Cheque Included?',
        'Remarks / Condition Notes',
        'Status',
      ],
      rows.map((r) => [
        r.id,
        fmtDt(r.receivedAt),
        inX(r).branch ?? '',
        r.mode,
        r.courierCompany,
        r.docketNo,
        r.sender.name,
        r.sender.organization,
        r.sender.phone,
        inX(r).sender.email ?? '',
        `${r.envelope.number} ${r.envelope.type}`,
        r.description,
        r.receivedBy,
        r.department,
        r.owner,
        r.custodian,
        r.rack,
        r.register,
        r.mapping.legalRef,
        r.mapping.siteId,
        r.mapping.atmId,
        r.mapping.franchise,
        r.tags.join('; '),
        inX(r).chequeIncluded ? 'YES' : 'NO',
        inX(r).remarks ?? '',
        r.status,
      ]),
    )
  const setOpen = (id: string) => update({ open: id, page }, { replace: !id })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun="inward dak"
          view={
            <Select className="w-48! shrink-0" value={status} onChange={onSelect((v) => update({ status: v }))} aria-label="Status">
              <option value="">All statuses ({inward.length})</option>
              {INWARD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s} ({inward.filter((r) => r.status === s).length})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search Dak ID, Docket, Party, Contents, register, rack, ATM, tag…',
            label: 'Search Records',
            title: 'Search Records',
          }}
        >
          <FiltersButton
            count={[values.branch, values.courier, values.tag].filter(Boolean).length}
            onReset={() => (search.reset(), update({ q: '', status: '', tag: '', branch: '', courier: '' }))}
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
                {courierFilter.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Tag">
              <Select value={values.tag} onChange={onSelect((v) => update({ tag: v }))} aria-label="Tag">
                <option value="">All tags</option>
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
          {canEdit ? (
            <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
              New inward dak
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
          rowKey={(r: InwardDak) => r.id}
          minWidth={1100}
          onRowClick={(r: InwardDak) => setOpen(r.id)}
          empty={
            <EmptyState
              icon="inbox"
              title="No inward dak matches the filters"
              description={hasFilter ? 'Try clearing the filters.' : undefined}
            />
          }
          columns={[
            {
              key: 'id',
              header: 'Dak ID & Date',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <>
                  <div className="font-semibold text-brand-700">{r.id}</div>
                  <div className="whitespace-nowrap text-caption text-muted">{fmtDt(r.receivedAt)}</div>
                  <div className="text-caption text-muted">{r.register || 'Not inwarded'}</div>
                </>
              ),
            },
            {
              key: 'sender',
              header: 'From / To (Party)',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <>
                  {r.sender.name}
                  <div className="text-caption text-muted">{r.sender.organization}</div>
                </>
              ),
            },
            {
              key: 'dept',
              header: 'Branch & Dept',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <>
                  {inX(r).branch || '—'}
                  <div className="text-caption text-muted">{[r.department, r.owner].filter(Boolean).join(' · ') || '—'}</div>
                </>
              ),
            },
            {
              key: 'mode',
              header: 'Docket No. & Courier',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <>
                  {r.docketNo || '—'}
                  <div className="text-caption text-muted">{[r.mode, r.courierCompany].filter(Boolean).join(' · ')}</div>
                </>
              ),
            },
            {
              key: 'doc',
              header: 'Documents in Dak',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <div className="max-w-60">
                  <div className="truncate" title={r.description}>
                    {r.description}
                  </div>
                  <div className="text-caption text-muted">
                    {r.documentType} · {r.scans.length} scan(s)
                  </div>
                </div>
              ),
            },
            {
              key: 'chq',
              header: 'Cheque Status',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => {
                const n = chequeCount(r.id)
                return n ? (
                  <>
                    <span className="font-semibold">
                      {n} Cheque{n > 1 ? 's' : ''}
                    </span>
                    <div className="text-caption">
                      <Link to={`${BASE}/cheques`} onClick={(e) => e.stopPropagation()} className="text-success-700 hover:underline">
                        Linked
                      </Link>
                    </div>
                  </>
                ) : inX(r).chequeIncluded ? (
                  <>
                    <span className="font-semibold">Cheque declared</span>
                    <div className="text-caption text-warning-700">Link Now (open record)</div>
                  </>
                ) : (
                  <span className="text-caption text-muted">— No cheques —</span>
                )
              },
            },
            {
              key: 'cust',
              header: 'Custodian / rack',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => (
                <>
                  {r.custodian}
                  <div className="text-caption text-muted">{r.rack}</div>
                </>
              ),
            },
            { key: 'tags', header: 'Tags', className: 'whitespace-nowrap', cell: (r: InwardDak) => <Tags tags={r.tags} /> },
            {
              key: 'st',
              header: 'Status',
              className: 'whitespace-nowrap',
              cell: (r: InwardDak) => <StatusBadge value={r.status} map={DAK_TONE} />,
            },
            {
              key: 'open',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: InwardDak) => (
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
      {creating ? <CreateInwardModal onClose={() => setCreating(false)} people={people} me={u.name} /> : null}
      {open ? <InwardDetail key={open.id} rec={open} onClose={() => setOpen('')} people={people} canEdit={canEdit} /> : null}
    </div>
  )
}
