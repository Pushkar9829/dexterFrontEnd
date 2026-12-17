// Add a charge-back dispute by hand (`/operations/reconciliation/charge-back/new`) — client 14.12.2026: the same
// table-style form and the Full Funding (FFM) / Self Funding (SF) toggle as Sumit's ChargeBackDisputeForm.
// Saved through the same intake as an NPCI / bank notice (Manual), then the communication fields, Send Status
// and the uploaded documents are added to the dispute.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { uploadFile } from '@/lib/api'
import { NATURES_OF_INCIDENT, SF_NATURE_OF_INCIDENT, attachCbDocumentsAsync, importChargebacksAsync, saveCbCommunicationAsync } from '@/data/chargeBackDisputes'
import { useSites, type Site } from '@/data/network'
import { resolveSite } from '~/lib/siteRef'
import { canCrmAct, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { Alert, Button, Input, Modal, PageHeader } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useMasterOptions, type SelectOption } from '~/lib/masters'
import { CB_BASE, useRep } from './shared'

type Tab = 'FFM' | 'SF'
type Ev = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
// natures of incident / error descriptions: admin-editable masters 'cbNatureOfIncident' / 'cbErrorDescriptions' (these
// lists are their seeds and the offline fallback); "Add Option" still adds a one-off value for this form only
const NATURE_DEFAULT = [...NATURES_OF_INCIDENT, SF_NATURE_OF_INCIDENT, 'Representment Filed', 'Arbitration Accepted']
/** offline fallback with the master's hideOnForm flag */
const NATURE_FALLBACK = NATURE_DEFAULT.map((v) => (v === SF_NATURE_OF_INCIDENT ? { value: v, label: v, meta: { hideOnForm: true } } : v))
const ERROR_DEFAULT = ['POWER INTERRUPTION D TRXN STATUS JAM', 'TRXN STATUS JAM', 'SHUTTER OPEN TIMEOUT', 'PARTIAL CASH DISPENSED', 'NETWORK TIMEOUT / COMM FAIL', 'CARD RETRACTED / PURGE ERROR']
const SEND_STATUS = ['Send', 'DONE', 'Pending']
const EMPTY = { atmId: '', cardNumber: '', rrn: '', txnAmt: '', disputeAmt: '', mspRef: '', adjAmt: '', sendStatus: 'Send', nature: NATURE_DEFAULT[0]!, error: ERROR_DEFAULT[0]!, txnDate: '', txnTime: '', wlaoRemark: '', hitachiEmailDate: '', emailResponseDate: '', frRemark: '', remarks: '' }
const ctl = 'w-full min-w-0 bg-transparent text-[13px] text-ink placeholder:text-subtle focus:outline-none'

/** One row of Sumit's form: orange label cell on the left, the input on the right. */
function Row({ label, required, badge, icon, error, children, top }: { label: string; required?: boolean; badge?: string; icon?: string; error?: string; children: ReactNode; top?: boolean }) {
  return (
    <div>
      <div className={`flex flex-col overflow-hidden rounded-xl border bg-paper sm:flex-row ${top ? '' : 'sm:items-center'} ${error ? 'border-danger-300' : 'border-[#FED7AA]'}`}>
        <div className="flex shrink-0 items-center justify-between gap-2 self-stretch border-b border-[#FED7AA] bg-[#FFF5EB] px-3.5 py-2.5 sm:w-[160px] sm:border-r sm:border-b-0">
          <span className="text-[12.5px] font-semibold text-[#8C4A28]">
            {label} {required ? <span className="text-danger-600">*</span> : null}
          </span>
          {badge ? <span className="rounded border border-line bg-paper px-1.5 py-0.5 text-[10px] font-semibold text-muted">{badge}</span> : null}
        </div>
        <div className={`flex min-w-0 flex-1 gap-2 px-3 py-2 ${top ? 'items-start' : 'items-center'}`}>
          {icon ? <Icon name={icon} size={15} className="shrink-0 text-brand-600" /> : null}
          {children}
        </div>
      </div>
      {error ? <p className="mt-1 text-[12px] text-danger-700">{error}</p> : null}
    </div>
  )
}

function AddOption({ onClick, label = 'Add Option' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100">
      <Icon name="plus" size={12} /> {label}
    </button>
  )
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
  const withExtra = (base: SelectOption[], extra: string[]) => [...base, ...extra.filter((v) => !base.some((o) => o.value === v)).map((v) => ({ value: v, label: v }))]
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
  const set = (k: keyof typeof EMPTY) => (e: Ev) => (setF((p) => ({ ...p, [k]: e.target.value })), setErrors(({ [k]: _, form: __, ...rest }) => rest))
  const site = resolveSite(f.atmId)
  // FFM tab lists Full Funding sites, SF tab Self Funding sites
  const pool = useMemo(() => sites.filter((s: Site) => !!s.atmId && s.siteType === tab), [sites, tab])
  const shown = useMemo(() => pool.filter((s) => !f.atmId.trim() || s.atmId.toLowerCase().includes(f.atmId.trim().toLowerCase())).slice(0, 60), [pool, f.atmId])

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
    const reason = [f.error, `Txn amount Rs ${Number(f.txnAmt)}`, f.remarks.trim() && `Remarks: ${f.remarks.trim()}`].filter(Boolean).join(' · ')
    const res = await importChargebacksAsync(
      [{ atmId: site!.atmId, cardNumber: f.cardNumber.trim(), rrn: f.rrn.trim(), amount: String(Number(f.disputeAmt)), txnDate: f.txnDate, txnTime: f.txnTime.length === 5 ? `${f.txnTime}:00` : f.txnTime, reason, caseRef: f.mspRef.trim() || undefined }],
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
        for (const file of files) up.push({ fileId: (await uploadFile(file, { purpose: 'chargeback-evidence', ref: id })).fileId, name: file.name })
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
    <Row label="ATM ID" required badge="Searchable" icon="search" error={fe('atmId')}>
      <div className="relative flex-1">
        <input
          className={`${ctl} font-semibold`}
          value={f.atmId}
          placeholder="Search ATM ID"
          onFocus={() => setAtmOpen(true)}
          onBlur={() => setTimeout(() => setAtmOpen(false), 150)}
          onChange={(e) => (setF((p) => ({ ...p, atmId: e.target.value.toUpperCase() })), setAtmOpen(true), setErrors(({ atmId: _, ...r }) => r))}
        />
        {atmOpen && shown.length ? (
          <div className="absolute inset-x-0 top-full z-30 mt-2 max-h-56 overflow-y-auto rounded-xl border border-line bg-paper py-1 shadow-lg">
            {shown.map((s) => (
              <button type="button" key={s.siteId} onMouseDown={(e) => e.preventDefault()} onClick={() => (setF((p) => ({ ...p, atmId: s.atmId })), setAtmOpen(false))} className="w-full px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-brand-50 hover:text-brand-700">
                <span className="font-semibold">{s.atmId}</span> — {s.siteId}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {f.atmId ? (
        <button type="button" aria-label="Clear ATM ID" onClick={() => setF((p) => ({ ...p, atmId: '' }))} className="shrink-0 p-1 text-subtle hover:text-ink">
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </Row>
  )
  const text = (k: keyof typeof EMPTY, label: string, opts: { required?: boolean; icon?: string; placeholder?: string; type?: string; money?: boolean; red?: boolean; maxLength?: number } = {}) => (
    <Row label={label} required={opts.required} icon={opts.money ? undefined : (opts.icon ?? 'fileText')} error={fe(k)}>
      {opts.money ? <span className="shrink-0 text-[13px] font-semibold text-brand-600">₹</span> : null}
      <input className={`${ctl} ${opts.red ? 'font-semibold text-danger-600' : opts.money ? 'font-semibold' : ''}`} type={opts.type ?? 'text'} min={opts.money ? 0 : undefined} step={opts.type === 'time' ? 1 : undefined} inputMode={opts.money ? 'decimal' : undefined} maxLength={opts.maxLength} placeholder={opts.placeholder} value={f[k]} onChange={set(k)} />
    </Row>
  )
  const sendRow = (
    <Row label="Send Status" required icon="send">
      <select className={`${ctl} cursor-pointer font-semibold`} value={f.sendStatus} onChange={set('sendStatus')}>
        {SEND_STATUS.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </Row>
  )
  const natureRow = (
    <Row label="Nature of Incident" required icon="fileText" error={fe('nature')}>
      <select className={`${ctl} cursor-pointer`} value={f.nature} onChange={set('nature')}>
        {natures.map((n) => (
          <option key={n.value} value={n.value}>
            {n.label}
          </option>
        ))}
      </select>
      <AddOption onClick={() => (setAdding('nature'), setNewOption(''))} />
    </Row>
  )
  const errorRow = (label: string) => (
    <Row label="Error Description" required icon="fileText" error={fe('error')}>
      <select className={`${ctl} cursor-pointer`} value={f.error} onChange={set('error')}>
        {errorsList.map((n) => (
          <option key={n.value} value={n.value}>
            {n.label}
          </option>
        ))}
      </select>
      <AddOption label={label} onClick={() => (setAdding('error'), setNewOption(''))} />
    </Row>
  )
  const uploadRow = (compact: boolean) => (
    <Row label="Upload Documents" icon="file">
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg border border-line-strong bg-sunken px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-line">
            Choose Files
          </button>
          <span className="text-[12.5px] text-muted">{files.length ? `${files.length} file(s)` : 'No file chosen'}</span>
        </span>
        <button type="button" onClick={() => setShowFiles(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[12px] font-bold text-brand-700 hover:bg-brand-100">
          <Icon name="fileText" size={13} /> {compact ? 'View Uploaded Documents' : `List Of Uploaded Documents (${files.length})`}
        </button>
      </span>
    </Row>
  )
  const remarksRow = (
    <Row label="Remarks" icon="fileText" top>
      <span className="flex-1">
        <textarea rows={2} maxLength={500} className={`${ctl} resize-none`} placeholder="Enter remarks (if any)" value={f.remarks} onChange={set('remarks')} />
        <span className="block text-right text-[11px] text-subtle">{f.remarks.length}/500</span>
      </span>
    </Row>
  )
  const card = (title: string, icon: string, children: ReactNode) => (
    <section className="space-y-4 rounded-2xl border border-line bg-paper p-5 shadow-xs">
      <div className="flex items-center gap-2.5 border-b border-line pb-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-white">
          <Icon name={icon} size={16} />
        </span>
        <h3 className="text-[15px] font-bold text-ink">{title}</h3>
      </div>
      {children}
    </section>
  )

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-4 pb-12">
      <PageHeader title={tab === 'FFM' ? 'Full Funding Sites' : 'Self Funding Sites'} breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Charge Back Dispute', to: rep(CB_BASE) }]} />
      {/* client 14.12.2026: title + FFM / SF toggle as in Sumit's form */}
      <div className="flex flex-col gap-4 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs">
            <Icon name="fileText" size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">{tab === 'FFM' ? 'Full Funding Sites TXNs Charge Back Dispute' : 'Self Funding Sites Charge Back Dispute'}</h1>
            <p className="mt-0.5 text-[13px] text-muted">Register and manage charge back disputes for {tab === 'FFM' ? 'Full Funding (FFM)' : 'Self Funding (SF)'} sites with complete details.</p>
          </div>
        </div>
        <div role="tablist" aria-label="Funding type" className="flex items-center gap-1.5 self-start rounded-xl border border-brand-200 bg-brand-50/70 p-1 shadow-xs sm:self-auto">
          {(['FFM', 'SF'] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => switchTab(t)} className={`rounded-lg px-4 py-2 text-[13px] font-bold transition-all ${tab === t ? 'bg-brand-600 text-white shadow-sm' : 'text-brand-700 hover:bg-paper/80'}`}>
              {t === 'FFM' ? 'Full Funding (FFM)' : 'Self Funding (SF)'}
            </button>
          ))}
        </div>
      </div>
      {!allowed ? <Alert tone="warning">Your role cannot add charge-back disputes (CRM Executive / Admin).</Alert> : null}
      <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => (setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]), (e.target.value = ''))} />

      {tab === 'FFM'
        ? card(
            'Charge Back Dispute Details',
            'shield',
            <>
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-cols-2">
                <div className="space-y-3">
                  {atmRow}
                  {text('cardNumber', 'Card Number', { required: true, icon: 'wallet', placeholder: 'e.g. 6082********2486', maxLength: 25 })}
                  {text('rrn', 'RRN Number', { required: true, placeholder: 'e.g. 626915392411', maxLength: 12 })}
                  {text('txnAmt', 'Txn Amt (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 5000' })}
                  {text('disputeAmt', 'Dispute Amt (₹)', { required: true, type: 'number', money: true, red: true, placeholder: 'e.g. 400' })}
                  {text('mspRef', 'MSP reference No', { placeholder: 'e.g. 4192', maxLength: 60 })}
                  {text('adjAmt', 'Adj Amount (₹)', { type: 'number', money: true, placeholder: 'e.g. 0' })}
                  {sendRow}
                </div>
                <div className="space-y-3">
                  {natureRow}
                  {errorRow('Add Option')}
                  {text('txnDate', 'TXN DATE', { required: true, type: 'date', icon: 'calendar' })}
                  {text('txnTime', 'TXN TIME', { required: true, type: 'time', icon: 'clock' })}
                  {text('wlaoRemark', 'WLAO Remark', { placeholder: 'Enter WLAO Remark', maxLength: 500 })}
                  {text('hitachiEmailDate', 'Email Received Date', { type: 'date', icon: 'calendar' })}
                  {text('emailResponseDate', 'Email Response Date', { type: 'date', icon: 'calendar' })}
                </div>
              </div>
              {uploadRow(false)}
              {text('frRemark', 'FR Remark', { placeholder: 'FR Confirm No Overage Found.', maxLength: 500 })}
              {remarksRow}
            </>,
          )
        : (
          <>
            {card(
              'Dispute Details',
              'shield',
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-cols-2">
                <div className="space-y-3">
                  {atmRow}
                  {text('rrn', 'RRN Number', { required: true, placeholder: 'e.g. 629118042190', maxLength: 12 })}
                  {text('txnAmt', 'TXN Amount (₹)', { required: true, type: 'number', money: true, placeholder: 'e.g. 800' })}
                  {text('adjAmt', 'Adjusted Amount (₹)', { type: 'number', money: true, placeholder: 'e.g. 0' })}
                  {text('disputeAmt', 'Dispute Amount (₹)', { required: true, type: 'number', money: true, red: true, placeholder: 'e.g. 800' })}
                  {sendRow}
                </div>
                <div className="space-y-3">
                  {text('cardNumber', 'Card No', { required: true, icon: 'wallet', placeholder: 'e.g. 817509******6868', maxLength: 25 })}
                  {text('txnDate', 'TXN DATE', { required: true, type: 'date', icon: 'calendar' })}
                  {text('txnTime', 'TXN TIME', { required: true, type: 'time', icon: 'clock' })}
                  {errorRow('Add')}
                  {text('mspRef', 'MSP Reference No', { placeholder: 'e.g. 4192', maxLength: 60 })}
                  {uploadRow(true)}
                </div>
              </div>,
            )}
            {card(
              'Communication & Remarks',
              'message',
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {text('wlaoRemark', 'WLAO Remark', { placeholder: 'Done', maxLength: 500 })}
                {text('hitachiEmailDate', 'Email Received Date', { type: 'date', icon: 'calendar' })}
                {text('emailResponseDate', 'Email Response Date', { type: 'date', icon: 'calendar' })}
                {text('frRemark', 'FR Remark', { placeholder: 'FR Confirm No Overage Found.', maxLength: 500 })}
                <div className="lg:col-span-2">{remarksRow}</div>
              </div>,
            )}
          </>
        )}

      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}
      <div className="flex items-center justify-between gap-3">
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
            <Button variant="secondary" onClick={() => setAdding(null)}>
              Cancel
            </Button>
            <Button icon="plus" onClick={addOption} disabled={newOption.trim().length < 2}>
              Add
            </Button>
          </>
        }
      >
        <Input autoFocus value={newOption} maxLength={120} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewOption(e.target.value)} onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && addOption()} placeholder="Type the new option" />
      </Modal>
      <Modal open={showFiles} onClose={() => setShowFiles(false)} title={`Uploaded documents (${files.length})`} footer={<Button variant="secondary" onClick={() => setShowFiles(false)}>Close</Button>}>
        {files.length ? (
          <ul className="divide-y divide-line">
            {files.map((x, i) => (
              <li key={`${x.name}-${i}`} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                <span className="min-w-0 truncate text-ink">{x.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted">
                  {Math.max(1, Math.round(x.size / 1024))} KB
                  <button type="button" aria-label={`Remove ${x.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} className="p-1 text-subtle hover:text-danger-600">
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">No documents chosen yet. Use Choose Files.</p>
        )}
      </Modal>
    </div>
  )
}
