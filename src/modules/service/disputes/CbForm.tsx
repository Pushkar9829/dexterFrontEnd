// Add a charge-back dispute by hand (`/operations/charge-back-dispute/new`) — client 14.12.2026: the
// fields and the Full Funding (FFM) / Self Funding (SF) toggle of Sumit's ChargeBackDisputeForm. 22.12.2026 (client): the
// orange table rows became the common form format (numbered cards, three columns, FORM_BAR); field order is unchanged.
// Saved through the same intake as an NPCI / bank notice (Manual), then the communication fields, Send Status
// and the uploaded documents are added to the dispute.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { uploadFile } from '@/lib/api'
import {
  NATURES_OF_INCIDENT,
  SF_NATURE_OF_INCIDENT,
  attachCbDocumentsAsync,
  importChargebacksAsync,
  saveCbCommunicationAsync,
} from '@/data/chargeBackDisputes'
import { useSites, type Site } from '@/data/network'
import { resolveSite } from '@/lib/siteRef'
import { canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import {
  FORM_BAR,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  FormGrid,
  Input,
  Modal,
  PageHeader,
  Segmented,
  Select,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useMasterOptions, type SelectOption } from '@/lib/masters'
import { CB_BASE, useRep } from './shared'

type Tab = 'FFM' | 'SF'
type Ev = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
// natures of incident / error descriptions: admin-editable masters 'cbNatureOfIncident' / 'cbErrorDescriptions' (these
// lists are their seeds and the offline fallback); "Add Option" still adds a one-off value for this form only
const NATURE_DEFAULT = [...NATURES_OF_INCIDENT, SF_NATURE_OF_INCIDENT, 'Representment Filed', 'Arbitration Accepted']
/** offline fallback with the master's hideOnForm flag */
const NATURE_FALLBACK = NATURE_DEFAULT.map((v) => (v === SF_NATURE_OF_INCIDENT ? { value: v, label: v, meta: { hideOnForm: true } } : v))
const ERROR_DEFAULT = [
  'POWER INTERRUPTION D TRXN STATUS JAM',
  'TRXN STATUS JAM',
  'SHUTTER OPEN TIMEOUT',
  'PARTIAL CASH DISPENSED',
  'NETWORK TIMEOUT / COMM FAIL',
  'CARD RETRACTED / PURGE ERROR',
]
const SEND_STATUS = ['Send', 'DONE', 'Pending']
const EMPTY = {
  atmId: '',
  cardNumber: '',
  rrn: '',
  txnAmt: '',
  disputeAmt: '',
  mspRef: '',
  adjAmt: '',
  sendStatus: 'Send',
  nature: NATURE_DEFAULT[0]!,
  error: ERROR_DEFAULT[0]!,
  txnDate: '',
  txnTime: '',
  wlaoRemark: '',
  hitachiEmailDate: '',
  emailResponseDate: '',
  frRemark: '',
  remarks: '',
}
export default function CbForm() {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const allowed = canCrmAct(useOpsUser())
  const { sites } = useSites()
  const [tab, setTab] = useState<Tab>('FFM')
  const [f, setF] = useState(EMPTY)
  // 'Chargeback Raised' (SF_NATURE_OF_INCIDENT) is flagged meta.hideOnForm: the SF tab saves it, the FFM list does not offer it
  const natureMaster = useMasterOptions('cbNatureOfIncident', { fallback: NATURE_FALLBACK }).options
  const errorMaster = useMasterOptions('cbErrorDescriptions', { fallback: ERROR_DEFAULT }).options
  const [extraNatures, setNatures] = useState<string[]>([])
  const [extraErrors, setErrorsList] = useState<string[]>([])
  const withExtra = (base: SelectOption[], extra: string[]) => [
    ...base,
    ...extra.filter((v) => !base.some((o) => o.value === v)).map((v) => ({ value: v, label: v })),
  ]
  const natures = withExtra(natureMaster, extraNatures)
  const errorsList = withExtra(errorMaster, extraErrors)
  const [adding, setAdding] = useState<null | 'nature' | 'error'>(null)
  const [newOption, setNewOption] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [showFiles, setShowFiles] = useState(false)
  const [atmOpen, setAtmOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof EMPTY) => (e: Ev) => (
    setF((p) => ({ ...p, [k]: e.target.value })),
    setErrors(({ [k]: _, form: __, ...rest }) => rest)
  )
  const site = resolveSite(f.atmId)
  // FFM tab lists Full Funding sites, SF tab Self Funding sites
  const pool = useMemo(() => sites.filter((s: Site) => !!s.atmId && s.siteType === tab), [sites, tab])
  const shown = useMemo(
    () => pool.filter((s) => !f.atmId.trim() || s.atmId.toLowerCase().includes(f.atmId.trim().toLowerCase())).slice(0, 60),
    [pool, f.atmId],
  )

  const switchTab = (t: Tab) => {
    if (t === tab) return
    setTab(t)
    setF((p) => ({ ...p, atmId: '', nature: t === 'SF' ? SF_NATURE_OF_INCIDENT : (natures[0]?.value ?? NATURE_DEFAULT[0]!) }))
    setErrors({})
  }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!site) e.atmId = 'Search and select an ATM ID from the Site Master'
    else if (site.siteType !== tab) e.atmId = `${site.atmId} is not a ${tab === 'FFM' ? 'Full Funding' : 'Self Funding'} site`
    if (!f.cardNumber.trim()) e.cardNumber = 'Card number is required'
    if (!/^\d{12}$/.test(f.rrn.trim())) e.rrn = 'RRN is 12 digits'
    if (!(Number(f.txnAmt) > 0)) e.txnAmt = 'Enter the transaction amount'
    if (!(Number(f.disputeAmt) > 0)) e.disputeAmt = 'Enter the dispute amount'
    if (f.adjAmt && !(Number(f.adjAmt) >= 0)) e.adjAmt = 'Zero or more'
    if (tab === 'FFM' && !f.nature) e.nature = 'Select the nature of incident'
    if (!f.error) e.error = 'Select the error description'
    if (!f.txnDate) e.txnDate = 'TXN date is required'
    if (!f.txnTime) e.txnTime = 'TXN time is required'
    return e
  }

  const save = async () => {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    const reason = [f.error, `Txn amount Rs ${Number(f.txnAmt)}`, f.remarks.trim() && `Remarks: ${f.remarks.trim()}`]
      .filter(Boolean)
      .join(' · ')
    const res = await importChargebacksAsync(
      [
        {
          atmId: site!.atmId,
          cardNumber: f.cardNumber.trim(),
          rrn: f.rrn.trim(),
          amount: String(Number(f.disputeAmt)),
          txnDate: f.txnDate,
          txnTime: f.txnTime.length === 5 ? `${f.txnTime}:00` : f.txnTime,
          reason,
          caseRef: f.mspRef.trim() || undefined,
        },
      ],
      { kind: 'Manual', raw: '' },
      'Bank',
    )
    if (res.errors.length || !res.ids.length) {
      setBusy(false)
      return setErrors({ form: res.errors.join(' · ') || 'The dispute could not be created.' })
    }
    const id = res.ids[0]!
    const notes: string[] = []
    const c = await saveCbCommunicationAsync(id, {
      natureOfIncident: tab === 'SF' ? SF_NATURE_OF_INCIDENT : f.nature,
      adjustedAmount: f.adjAmt ? Number(f.adjAmt) : undefined,
      hitachiEmailDate: f.hitachiEmailDate || undefined,
      emailResponseDate: f.emailResponseDate || undefined,
      frRemark: f.frRemark.trim() || undefined,
      wlaoRemark: f.wlaoRemark.trim() || undefined,
      sendStatus: f.sendStatus,
    })
    if (!c.ok && c.error !== 'Nothing changed') notes.push(`remarks not saved (${c.error})`)
    if (files.length) {
      try {
        const up = []
        for (const file of files)
          up.push({ fileId: (await uploadFile(file, { purpose: 'chargeback-evidence', ref: id })).fileId, name: file.name })
        const d = await attachCbDocumentsAsync(id, up)
        if (!d.ok) notes.push(`documents not attached (${d.error})`)
      } catch (x) {
        notes.push(`documents not uploaded (${x instanceof Error ? x.message : 'error'})`)
      }
    }
    setBusy(false)
    if (notes.length) toast.info(`${id} created, but ${notes.join('; ')}`)
    else toast.success(`${id} created. CRM verifies the details next.`)
    navigate(rep(`${CB_BASE}/${encodeURIComponent(id)}`))
  }

  const addOption = () => {
    const v = newOption.trim()
    if (v.length < 2) return
    if (adding === 'nature') {
      setNatures((x) => (x.includes(v) ? x : [...x, v]))
      setF((p) => ({ ...p, nature: v }))
    } else {
      setErrorsList((x) => (x.includes(v) ? x : [...x, v]))
      setF((p) => ({ ...p, error: v }))
    }
    setAdding(null)
    setNewOption('')
  }

  const fe = (k: string) => errors[k]
  const atmRow = (
    <Field label="ATM ID" required htmlFor="cb-atmId" error={fe('atmId')}>
      <div className="relative">
        <Input
          id="cb-atmId"
          className="pr-8"
          autoComplete="off"
          invalid={!!fe('atmId')}
          value={f.atmId}
          placeholder="Search ATM ID"
          onFocus={() => setAtmOpen(true)}
          onBlur={() => setTimeout(() => setAtmOpen(false), 150)}
          onChange={(e: Ev) => (
            setF((p) => ({ ...p, atmId: e.target.value.toUpperCase() })),
            setAtmOpen(true),
            setErrors(({ atmId: _, ...r }) => r)
          )}
        />
        {f.atmId ? (
          <button
            type="button"
            aria-label="Clear ATM ID"
            onClick={() => setF((p) => ({ ...p, atmId: '' }))}
            className="absolute top-1/2 right-1.5 -translate-y-1/2 p-1 text-subtle hover:text-ink"
          >
            <Icon name="x" size={14} />
          </button>
        ) : null}
        {atmOpen && shown.length ? (
          <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-line bg-paper py-1 shadow-lg">
            {shown.map((s) => (
              <button
                type="button"
                key={s.siteId}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (setF((p) => ({ ...p, atmId: s.atmId })), setAtmOpen(false))}
                className="w-full px-3 py-1.5 text-left text-body text-ink hover:bg-brand-50 hover:text-brand-700"
              >
                <span className="font-semibold">{s.atmId}</span> — {s.siteId}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </Field>
  )
  const text = (
    k: keyof typeof EMPTY,
    label: string,
    opts: { required?: boolean; placeholder?: string; type?: string; money?: boolean; maxLength?: number } = {},
  ) => (
    <Field label={label} required={opts.required} htmlFor={`cb-${k}`} error={fe(k)}>
      <Input
        id={`cb-${k}`}
        invalid={!!fe(k)}
        type={opts.type ?? 'text'}
        min={opts.money ? 0 : undefined}
        step={opts.type === 'time' ? 1 : undefined}
        inputMode={opts.money ? 'decimal' : undefined}
        maxLength={opts.maxLength}
        placeholder={opts.placeholder}
        value={f[k]}
        onChange={set(k)}
      />
    </Field>
  )
  const sendRow = (
    <Field label="Send Status" required htmlFor="cb-sendStatus">
      <Select id="cb-sendStatus" value={f.sendStatus} onChange={set('sendStatus')}>
        {SEND_STATUS.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </Select>
    </Field>
  )
  /** A list with its "Add Option" button beside it. */
  const listRow = (k: 'nature' | 'error', label: string, options: SelectOption[], addLabel: string) => (
    <Field label={label} required htmlFor={`cb-${k}`} error={fe(k)}>
      <div className="flex gap-2">
        <Select id={`cb-${k}`} className="flex-1" invalid={!!fe(k)} value={f[k]} onChange={set(k)}>
          {options.map((n) => (
            <option key={n.value} value={n.value}>
              {n.label}
            </option>
          ))}
        </Select>
        <Button variant="brand-outline" icon="plus" onClick={() => (setAdding(k), setNewOption(''))}>
          {addLabel}
        </Button>
      </div>
    </Field>
  )
  const natureRow = listRow('nature', 'Nature of Incident', natures, 'Add Option')
  const errorRow = (addLabel: string) => listRow('error', 'Error Description', errorsList, addLabel)
  const uploadRow = (compact: boolean) => (
    <Field label="Upload Documents" className="sm:col-span-2">
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <Button variant="secondary" icon="file" onClick={() => fileRef.current?.click()}>
          Choose Files
        </Button>
        <span className="text-body text-muted">{files.length ? `${files.length} file(s)` : 'No file chosen'}</span>
        <Button variant="brand-outline" icon="fileText" onClick={() => setShowFiles(true)}>
          {compact ? 'View Uploaded Documents' : `List Of Uploaded Documents (${files.length})`}
        </Button>
      </div>
    </Field>
  )
  const remarksRow = (
    <Field label="Remarks" htmlFor="cb-remarks" hint={`${f.remarks.length}/500`} className="sm:col-span-2 lg:col-span-3">
      <Textarea id="cb-remarks" rows={3} maxLength={500} placeholder="Enter remarks (if any)" value={f.remarks} onChange={set('remarks')} />
    </Field>
  )
  const card = (title: string, icon: string, children: ReactNode) => (
    <Card>
      <CardHeader title={title} icon={icon} />
      <FormGrid page>{children}</FormGrid>
    </Card>
  )

  return (
    <div data-crisp-page className={`space-y-4 ${CRISP_SCOPE}`}>
      <PageHeader
        title={tab === 'FFM' ? 'Full Funding Sites' : 'Self Funding Sites'}
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'Charge Back Dispute', to: rep(CB_BASE) },
        ]}
        info={`Register and manage charge back disputes for ${tab === 'FFM' ? 'Full Funding (FFM)' : 'Self Funding (SF)'} sites with complete details.`}
      />
      {/* client 14.12.2026: FFM / SF toggle as in Sumit's form */}
      <Segmented
        label="Funding type"
        neutral
        value={tab}
        onChange={(t: Tab) => switchTab(t)}
        options={[
          { value: 'FFM', label: 'Full Funding (FFM)' },
          { value: 'SF', label: 'Self Funding (SF)' },
        ]}
      />
      {!allowed ? <Alert tone="warning">Your role cannot add charge-back disputes (CRM Executive / Admin).</Alert> : null}
      <input
        ref={fileRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => (setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]), (e.target.value = ''))}
      />

      {tab === 'FFM' ? (
        card(
          '1. Charge Back Dispute Details',
          'shield',
          <>
            {atmRow}
            {text('cardNumber', 'Card Number', { required: true, placeholder: 'e.g. 6082********2486', maxLength: 25 })}
            {text('rrn', 'RRN Number', { required: true, placeholder: 'e.g. 626915392411', maxLength: 12 })}
            {text('txnAmt', 'Txn Amt (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 5000' })}
            {text('disputeAmt', 'Dispute Amt (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 400' })}
            {text('mspRef', 'MSP reference No', { placeholder: 'e.g. 4192', maxLength: 60 })}
            {text('adjAmt', 'Adj Amount (₹)', { type: 'number', money: true, placeholder: 'e.g. 0' })}
            {sendRow}
            {natureRow}
            {errorRow('Add Option')}
            {text('txnDate', 'TXN DATE', { required: true, type: 'date' })}
            {text('txnTime', 'TXN TIME', { required: true, type: 'time' })}
            {text('wlaoRemark', 'WLAO Remark', { placeholder: 'Enter WLAO Remark', maxLength: 500 })}
            {text('hitachiEmailDate', 'Email Received Date', { type: 'date' })}
            {text('emailResponseDate', 'Email Response Date', { type: 'date' })}
            {uploadRow(false)}
            {text('frRemark', 'FR Remark', { placeholder: 'FR Confirm No Overage Found.', maxLength: 500 })}
            {remarksRow}
          </>,
        )
      ) : (
        <>
          {card(
            '1. Dispute Details',
            'shield',
            <>
              {atmRow}
              {text('rrn', 'RRN Number', { required: true, placeholder: 'e.g. 629118042190', maxLength: 12 })}
              {text('txnAmt', 'TXN Amount (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 800' })}
              {text('adjAmt', 'Adjusted Amount (₹)', { type: 'number', money: true, placeholder: 'e.g. 0' })}
              {text('disputeAmt', 'Dispute Amount (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 800' })}
              {sendRow}
              {text('cardNumber', 'Card No', { required: true, placeholder: 'e.g. 817509******6868', maxLength: 25 })}
              {text('txnDate', 'TXN DATE', { required: true, type: 'date' })}
              {text('txnTime', 'TXN TIME', { required: true, type: 'time' })}
              {errorRow('Add')}
              {text('mspRef', 'MSP Reference No', { placeholder: 'e.g. 4192', maxLength: 60 })}
              {uploadRow(true)}
            </>,
          )}
          {card(
            '2. Communication & Remarks',
            'message',
            <>
              {text('wlaoRemark', 'WLAO Remark', { placeholder: 'Done', maxLength: 500 })}
              {text('hitachiEmailDate', 'Email Received Date', { type: 'date' })}
              {text('emailResponseDate', 'Email Response Date', { type: 'date' })}
              {text('frRemark', 'FR Remark', { placeholder: 'FR Confirm No Overage Found.', maxLength: 500 })}
              {remarksRow}
            </>,
          )}
        </>
      )}

      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}
      <div className={FORM_BAR}>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(rep(CB_BASE))}>
          Back
        </Button>
        <span className="flex gap-2">
          <Button variant="secondary" icon="download" onClick={() => navigate(rep(`${CB_BASE}/import`))}>
            Import NPCI / bank notice
          </Button>
          <Button icon="send" loading={busy} disabled={!allowed} onClick={() => void save()}>
            Submit
          </Button>
        </span>
      </div>

      <Modal
        open={!!adding}
        onClose={() => setAdding(null)}
        title={adding === 'nature' ? 'Add nature of incident' : 'Add error description'}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setAdding(null)}>
              Cancel
            </Button>
            <Button icon="plus" onClick={addOption} disabled={newOption.trim().length < 2}>
              Add
            </Button>
          </>
        }
      >
        <Input
          autoFocus
          value={newOption}
          maxLength={120}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewOption(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && addOption()}
          placeholder="Type the new option"
        />
      </Modal>
      <Modal
        open={showFiles}
        onClose={() => setShowFiles(false)}
        title={`Uploaded documents (${files.length})`}
        footer={
          <Button icon="x" variant="secondary" onClick={() => setShowFiles(false)}>
            Close
          </Button>
        }
      >
        {files.length ? (
          <ul className="divide-y divide-line">
            {files.map((x, i) => (
              <li key={`${x.name}-${i}`} className="flex items-center justify-between gap-2 py-2 text-body">
                <span className="min-w-0 truncate text-ink">{x.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted">
                  {Math.max(1, Math.round(x.size / 1024))} KB
                  <button
                    type="button"
                    aria-label={`Remove ${x.name}`}
                    onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                    className="p-1 text-subtle hover:text-danger-600"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted">No documents chosen yet. Use Choose Files.</p>
        )}
      </Modal>
    </div>
  )
}
